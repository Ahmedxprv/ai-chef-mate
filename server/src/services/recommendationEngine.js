/**
 * Structured recommendation engine.
 *
 *  1. Hard filters  - diet type, allergies, disliked ingredients, explicit max time / meal type.
 *  2. Scoring       - weighted, explainable components (0-100):
 *        pantry match 35 | expiry rescue 20 | budget fit 15 | cuisine preference 8
 *        interaction affinity 10 | nutrition-goal fit 7 | time fit 5   (+ penalties)
 *  3. Explanations  - short reasons built only from components that actually contributed.
 *
 * Learned-preference reasons are produced only from stored UserInteraction / rating /
 * favourite data, never assumed.
 */
const Recipe = require('../models/Recipe');
const UserInteraction = require('../models/UserInteraction');
const FavouriteRecipe = require('../models/FavouriteRecipe');
const RecipeRating = require('../models/RecipeRating');
const catalogService = require('./catalogService');
const { usableInventory, indexInventory, availableQty, statusOf } = require('./inventoryService');
const { costOf } = require('./pricingService');
const { round } = require('../utils/text');
const { addDays } = require('../utils/dates');

const STAPLES = new Set(['salt', 'black pepper']); // assumed to be in every kitchen
const ALLERGEN_ALIASES = {
  dairy: ['dairy', 'milk', 'lactose'], egg: ['egg', 'eggs'], gluten: ['gluten', 'wheat'], nuts: ['nuts', 'tree nuts', 'nut'],
  peanuts: ['peanuts', 'peanut'], soy: ['soy', 'soya'], fish: ['fish'], shellfish: ['shellfish', 'shrimp', 'prawn', 'crustacean'], sesame: ['sesame'],
};

const resolve = (catalog, line) => (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);

/** Normalise user allergy strings into catalog allergen codes + raw ingredient-name terms. */
function allergyProfile(allergies = []) {
  const codes = new Set();
  const terms = new Set();
  for (const a of allergies.map((x) => String(x).toLowerCase().trim()).filter(Boolean)) {
    const code = Object.keys(ALLERGEN_ALIASES).find((k) => ALLERGEN_ALIASES[k].includes(a));
    if (code) codes.add(code);
    terms.add(a.replace(/s$/, ''));
  }
  return { codes, terms };
}

const nameHits = (name, term) => name === term || name.replace(/s$/, '') === term || name.split(' ').includes(term);

/**
 * Hard constraint check for one recipe. Returns { ok, reason, skipOptional[] }.
 * Exported so the meal planner and AI recipe validator use identical rules.
 */
function checkConstraints(recipe, prefs, catalog) {
  const diet = prefs?.dietType || 'omnivore';
  const d = recipe.diet || {};
  if (diet === 'vegan' && !d.vegan) return { ok: false, reason: 'not vegan' };
  if (diet === 'vegetarian' && !d.vegetarian) return { ok: false, reason: 'not vegetarian' };
  if (diet === 'pescatarian' && !d.pescatarian) return { ok: false, reason: 'not pescatarian' };

  const { codes, terms } = allergyProfile(prefs?.allergies);
  const dislikes = (prefs?.dislikedIngredients || []).map((x) => x.toLowerCase().trim().replace(/s$/, ''));
  const skipOptional = [];
  for (const line of recipe.ingredients) {
    const ing = resolve(catalog, line);
    const names = [line.name, ing?.name, ...(ing?.aliases || [])].filter(Boolean);
    const allergenHit = (ing?.allergens || []).some((a) => codes.has(a)) || [...terms].some((t) => names.some((n) => nameHits(n, t)));
    const dislikeHit = dislikes.some((t) => names.some((n) => nameHits(n, t)));
    if (allergenHit || dislikeHit) {
      if (line.optional) skipOptional.push(line.name);
      else return { ok: false, reason: allergenHit ? `contains ${line.name} (allergy)` : `contains ${line.name} (disliked)` };
    }
  }
  return { ok: true, skipOptional };
}

/** Load the user-specific signals used by the scorer. */
async function loadSignals(userId) {
  const since = addDays(new Date(), -90);
  const [interactions, favourites, ratings] = await Promise.all([
    UserInteraction.find({ user: userId, createdAt: { $gte: since } }).populate('recipe', 'cuisine tags').lean(),
    FavouriteRecipe.find({ user: userId }).populate('recipe', 'cuisine tags').lean(),
    RecipeRating.find({ user: userId }).populate('recipe', 'cuisine tags').lean(),
  ]);
  const favIds = new Set(favourites.map((f) => String(f.recipe?._id || f.recipe)));
  const ratingById = new Map(ratings.map((r) => [String(r.recipe?._id || r.recipe), r.rating]));
  const rejected = new Set(interactions.filter((i) => i.type === 'reject').map((i) => String(i.recipe?._id || i.recipe)));
  const recentCooked = new Set(interactions.filter((i) => i.type === 'cook' && i.createdAt > addDays(new Date(), -3)).map((i) => String(i.recipe?._id || i.recipe)));
  const cookCount = new Map();
  interactions.filter((i) => ['cook', 'plan_select'].includes(i.type)).forEach((i) => {
    const id = String(i.recipe?._id || i.recipe); cookCount.set(id, (cookCount.get(id) || 0) + 1);
  });

  // Cuisine affinity learned from positive signals (favourites, ratings >= 4, cooks)
  const cuisineAffinity = new Map();
  const bump = (r, w) => { if (r?.cuisine) cuisineAffinity.set(r.cuisine, (cuisineAffinity.get(r.cuisine) || 0) + w); };
  favourites.forEach((f) => bump(f.recipe, 2));
  ratings.forEach((r) => bump(r.recipe, r.rating >= 4 ? 1.5 : r.rating <= 2 ? -1.5 : 0));
  interactions.filter((i) => i.type === 'cook').forEach((i) => bump(i.recipe, 1));
  const learnedCuisines = new Set([...cuisineAffinity].filter(([, v]) => v >= 3).map(([k]) => k));

  return { favIds, ratingById, rejected, recentCooked, cookCount, learnedCuisines, hasHistory: interactions.length + favourites.length + ratings.length > 0 };
}

/**
 * Score one recipe. `servings` scales required quantities.
 * Returns analysis: score, reasons, missing ingredients, costs, matched / expiring usage.
 */
function scoreRecipe(recipe, ctx, { servings } = {}) {
  const { prefs, catalog, invIndex, signals, expiringKeys } = ctx;
  const scale = (servings || prefs?.householdSize || recipe.servings) / recipe.servings;
  const id = String(recipe._id);
  let required = 0;
  let haveWeight = 0;
  const missing = [];
  const usesExpiring = [];
  let missingCost = 0;
  let fullCost = 0;
  let unknownPrices = 0;

  for (const line of recipe.ingredients) {
    if (line.optional) continue;
    const ing = resolve(catalog, line);
    const need = line.quantity * scale;
    const lineCost = costOf(need, line.unit, ing, prefs);
    if (lineCost == null) unknownPrices += 1;
    fullCost += lineCost || 0;
    if (STAPLES.has(ing?.name || line.name)) continue;
    required += 1;
    const have = availableQty(invIndex, ing, line.name, line.unit);
    const ratio = have == null ? 0.5 : Math.min(1, have / need); // non-convertible units: assume partial
    haveWeight += ratio;
    const key = ing ? `id:${ing._id}` : `name:${line.name}`;
    if (ratio > 0 && expiringKeys.has(key)) usesExpiring.push({ name: line.name, daysLeft: expiringKeys.get(key) });
    if (ratio < 1) {
      const shortQty = have == null ? need : need - have;
      missing.push({ name: line.name, quantity: round(shortQty, 2), unit: line.unit, ingredient: ing?._id });
      missingCost += costOf(shortQty, line.unit, ing, prefs) || 0;
    }
  }

  const match = required ? haveWeight / required : 0;
  const components = {};
  components.pantry = 35 * match;
  components.expiry = Math.min(20, usesExpiring.reduce((s, u) => s + (u.daysLeft <= 1 ? 10 : u.daysLeft <= 2 ? 7 : 5), 0));

  const perMealBudget = prefs?.dailyBudget ? prefs.dailyBudget / (prefs.mealsPerDay || 3) : null;
  if (perMealBudget) {
    const r = missingCost / perMealBudget;
    components.budget = r <= 0.5 ? 15 : r <= 1 ? 15 * (1.5 - r) : r <= 2 ? 15 * (1 - r) / 2 : -10;
  } else components.budget = 7;

  const fav = new Set(prefs?.favouriteCuisines || []);
  components.cuisine = fav.has(recipe.cuisine) ? 8 : 0;

  let affinity = 0;
  if (signals.favIds.has(id)) affinity += 6;
  const rating = signals.ratingById.get(id);
  if (rating) affinity += (rating - 3) * 3;
  if (signals.learnedCuisines.has(recipe.cuisine) && !fav.has(recipe.cuisine)) affinity += 4;
  components.affinity = Math.max(-10, Math.min(10, affinity));

  const n = recipe.nutrition || {};
  const targets = prefs?.nutritionTargets || {};
  const mealCal = (targets.calories || 2000) / (prefs?.mealsPerDay || 3);
  let nut = 3.5;
  switch (prefs?.nutritionGoal) {
    case 'lose_weight': nut = n.calories ? (n.calories <= mealCal * 0.9 ? 7 : n.calories <= mealCal * 1.15 ? 4 : 0) : 3; break;
    case 'gain_muscle': nut = n.protein ? Math.min(7, (n.protein / Math.max(1, n.calories / 100)) * 1.4) : 3; break;
    case 'eat_healthier': nut = n.fiber ? Math.min(7, n.fiber * 0.8 - (n.sugar > 20 ? 2 : 0)) : 3; break;
    default: nut = n.calories ? (Math.abs(n.calories - mealCal) / mealCal < 0.3 ? 7 : 4) : 3;
  }
  components.nutrition = Math.max(0, nut);

  const total = (recipe.prepTime || 0) + (recipe.cookTime || 0);
  const maxT = prefs?.maxCookingTime || 60;
  components.time = total <= maxT ? 5 : total <= maxT * 1.5 ? 0 : -8;

  let penalty = 0;
  if (signals.rejected.has(id)) penalty -= 30;
  if (signals.recentCooked.has(id)) penalty -= 10;
  components.penalty = penalty;

  const score = Math.max(0, Math.min(100, Object.values(components).reduce((a, b) => a + b, 0)));

  // ---- explanations (only from components that contributed) ----
  const reasons = [];
  if (match >= 0.99) reasons.push('You already have every ingredient');
  else if (match >= 0.6) reasons.push(`Uses ${Math.round(match * 100)}% ingredients already in your kitchen`);
  if (usesExpiring.length) reasons.push(`Uses ${usesExpiring.slice(0, 2).map((u) => u.name).join(' and ')} before ${usesExpiring.length > 1 ? 'they expire' : 'it expires'}`);
  if (perMealBudget && missingCost <= perMealBudget) reasons.push(missingCost === 0 ? 'Costs nothing extra to make' : 'Fits your per-meal budget');
  if (components.cuisine > 0) reasons.push(`Matches your favourite cuisine (${recipe.cuisine})`);
  if (signals.favIds.has(id)) reasons.push('One of your favourites');
  else if (rating >= 4) reasons.push(`You rated it ${rating}/5`);
  else if (signals.learnedCuisines.has(recipe.cuisine) && !fav.has(recipe.cuisine)) reasons.push(`You often enjoy ${recipe.cuisine} dishes`);
  if (components.nutrition >= 6 && prefs?.nutritionGoal && prefs.nutritionGoal !== 'maintain') reasons.push({ lose_weight: 'Lighter option for your weight goal', gain_muscle: 'High protein for your muscle goal', eat_healthier: 'High in fibre' }[prefs.nutritionGoal]);
  if (total <= 20) reasons.push(`Ready in ${total} minutes`);

  return {
    score: round(score, 1),
    components: Object.fromEntries(Object.entries(components).map(([k, v]) => [k, round(v, 1)])),
    reasons: reasons.slice(0, 3),
    pantryMatch: round(match, 2),
    missing,
    usesExpiring,
    estimatedCost: round(missingCost, 2),
    fullCost: round(fullCost, 2),
    costComplete: unknownPrices === 0,
    servings: servings || prefs?.householdSize || recipe.servings,
    scale,
  };
}

/** Build the shared scoring context for one user. */
async function buildContext(userId, prefs) {
  const [catalog, inventory, signals] = await Promise.all([catalogService.load(), usableInventory(userId), loadSignals(userId)]);
  const invIndex = indexInventory(inventory, catalog);
  const alertDays = prefs?.expiryAlertDays ?? 3;
  const expiringKeys = new Map();
  for (const [key, items] of invIndex) {
    for (const it of items) {
      const s = statusOf(it, alertDays);
      if (s.status === 'expiring_soon') expiringKeys.set(key, Math.min(expiringKeys.get(key) ?? 99, s.daysLeft));
    }
  }
  return { prefs, catalog, inventory, invIndex, signals, expiringKeys };
}

/** Recipes visible to a user: the public catalog plus their own private recipes. */
const visibleRecipesQuery = (userId) => ({ $or: [{ createdBy: null }, { createdBy: userId }] });

/**
 * Main entry point.
 * options: mealType, maxTime, cuisine, limit, expiringOnly, budgetOnly, includeExcluded, ctx (reuse)
 */
async function recommend(userId, prefs, options = {}) {
  const ctx = options.ctx || (await buildContext(userId, prefs));
  const filter = { ...visibleRecipesQuery(userId) };
  if (options.mealType) filter.mealTypes = options.mealType;
  if (options.cuisine) filter.cuisine = options.cuisine;
  const recipes = options.recipes || (await Recipe.find(filter).lean({ virtuals: true }));

  const results = [];
  const excluded = [];
  for (const r of recipes) {
    const c = checkConstraints(r, prefs, ctx.catalog);
    if (!c.ok) { excluded.push({ id: r._id, title: r.title, reason: c.reason }); continue; }
    const total = (r.prepTime || 0) + (r.cookTime || 0);
    if (options.maxTime && total > options.maxTime) continue;
    const a = scoreRecipe(r, ctx, { servings: options.servings });
    if (options.expiringOnly && !a.usesExpiring.length) continue;
    if (options.budgetOnly && prefs?.dailyBudget && a.estimatedCost > prefs.dailyBudget / (prefs.mealsPerDay || 3)) continue;
    if (c.skipOptional.length) a.reasons.push(`Skip optional: ${c.skipOptional.join(', ')}`);
    results.push({ recipe: slimRecipe(r), ...a });
  }
  results.sort((x, y) => y.score - x.score || x.estimatedCost - y.estimatedCost);
  const limit = options.limit || 12;
  return { items: results.slice(0, limit), total: results.length, ...(options.includeExcluded ? { excluded } : {}) };
}

const slimRecipe = (r) => ({
  _id: r._id, title: r.title, slug: r.slug, description: r.description, imageUrl: r.imageUrl, cuisine: r.cuisine,
  mealTypes: r.mealTypes, tags: r.tags, servings: r.servings, prepTime: r.prepTime, cookTime: r.cookTime,
  totalTime: (r.prepTime || 0) + (r.cookTime || 0), difficulty: r.difficulty, nutrition: r.nutrition, diet: r.diet,
  allergens: r.allergens, ratingAvg: r.ratingAvg, ratingCount: r.ratingCount, source: r.source,
});

module.exports = { recommend, scoreRecipe, buildContext, checkConstraints, allergyProfile, visibleRecipesQuery, slimRecipe, STAPLES };
