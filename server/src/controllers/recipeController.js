const mongoose = require('mongoose');
const Recipe = require('../models/Recipe');
const FavouriteRecipe = require('../models/FavouriteRecipe');
const RecipeRating = require('../models/RecipeRating');
const UserInteraction = require('../models/UserInteraction');
const UserPreference = require('../models/UserPreference');
const Activity = require('../models/Activity');
const ApiError = require('../utils/ApiError');
const { ok, created, pageMeta } = require('../utils/response');
const { escapeRegex } = require('../utils/text');
const engine = require('../services/recommendationEngine');
const { buildRecipe } = require('../services/recipeBuilder');
const { cookRecipe } = require('../services/cookService');
const aiRecipeService = require('../services/ai/aiRecipeService');
const dishRecognitionService = require('../services/ai/dishRecognitionService');
const recipeAdapterService = require('../services/ai/recipeAdapterService');
const { uploadImage } = require('../services/storageService');
const SUBSTITUTIONS = require('../data/substitutions');
const { statusOf } = require('../services/inventoryService');

async function findVisible(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Recipe not found');
  const recipe = await Recipe.findOne({ _id: req.params.id, ...engine.visibleRecipesQuery(req.user._id) }).lean({ virtuals: true });
  if (!recipe) throw ApiError.notFound('Recipe not found');
  return recipe;
}

const prefsOf = (req) => UserPreference.forUser(req.user._id);

exports.list = async (req, res) => {
  const q = req.validatedQuery;
  const prefs = await prefsOf(req);
  const filter = { ...engine.visibleRecipesQuery(req.user._id) };
  const and = [];
  if (q.search) {
    const rx = { $regex: escapeRegex(q.search), $options: 'i' };
    and.push({ $or: [{ title: rx }, { description: rx }, { cuisine: rx }, { tags: rx }, { 'ingredients.name': rx }] });
  }
  if (q.cuisine) filter.cuisine = q.cuisine;
  if (q.mealType) filter.mealTypes = q.mealType;
  if (q.difficulty) filter.difficulty = q.difficulty;
  if (q.diet) filter[`diet.${q.diet}`] = true;
  if (q.mine === 'true') filter.createdBy = req.user._id;
  if (q.favourites === 'true') {
    const favs = await FavouriteRecipe.find({ user: req.user._id }, 'recipe').lean();
    filter._id = { $in: favs.map((f) => f.recipe) };
  }
  if (and.length) filter.$and = and;

  let recipes = await Recipe.find(filter).lean({ virtuals: true });
  if (q.maxTime) recipes = recipes.filter((r) => r.prepTime + r.cookTime <= q.maxTime);

  const ctx = await engine.buildContext(req.user._id, prefs);
  let hidden = 0;
  if (q.respectPreferences === 'true') {
    const before = recipes.length;
    recipes = recipes.filter((r) => engine.checkConstraints(r, prefs, ctx.catalog).ok);
    hidden = before - recipes.length;
  }
  const analysed = recipes.map((r) => {
    const a = engine.scoreRecipe(r, ctx);
    return { ...engine.slimRecipe(r), estimatedCost: a.estimatedCost, fullCost: a.fullCost, pantryMatch: a.pantryMatch, missingCount: a.missing.length };
  });
  const sorters = {
    popular: (a, b) => b.ratingCount - a.ratingCount || b.ratingAvg - a.ratingAvg || b.pantryMatch - a.pantryMatch,
    rating: (a, b) => b.ratingAvg - a.ratingAvg,
    time: (a, b) => a.totalTime - b.totalTime,
    calories: (a, b) => (a.nutrition?.calories || 0) - (b.nutrition?.calories || 0),
    newest: (a, b) => String(b._id).localeCompare(String(a._id)),
    cost: (a, b) => a.fullCost - b.fullCost,
  };
  analysed.sort(sorters[q.sort]);
  const favSet = new Set((await FavouriteRecipe.find({ user: req.user._id }, 'recipe').lean()).map((f) => String(f.recipe)));
  const start = (q.page - 1) * q.limit;
  const page = analysed.slice(start, start + q.limit).map((r) => ({ ...r, isFavourite: favSet.has(String(r._id)) }));
  ok(res, page, { meta: { ...pageMeta(q, analysed.length), hiddenByPreferences: hidden, currency: prefs.currency } });
};

exports.cuisines = async (req, res) => ok(res, (await Recipe.distinct('cuisine', engine.visibleRecipesQuery(req.user._id))).sort());

exports.get = async (req, res) => {
  const recipe = await findVisible(req);
  const prefs = await prefsOf(req);
  const ctx = await engine.buildContext(req.user._id, prefs);
  const servings = Number(req.query.servings) > 0 ? Math.min(50, Number(req.query.servings)) : undefined;
  const analysis = engine.scoreRecipe(recipe, ctx, { servings });
  const constraint = engine.checkConstraints(recipe, prefs, ctx.catalog);
  const [fav, myRating, reviews] = await Promise.all([
    FavouriteRecipe.exists({ user: req.user._id, recipe: recipe._id }),
    RecipeRating.findOne({ user: req.user._id, recipe: recipe._id }).lean(),
    RecipeRating.find({ recipe: recipe._id, review: { $ne: '' } }).sort({ createdAt: -1 }).limit(5).populate('user', 'name').lean(),
  ]);
  // Substitution suggestions: recipe-specific first, then the general guide for missing items
  const subs = new Map((recipe.substitutions || []).map((s) => [s.ingredient, s.alternatives]));
  for (const m of analysis.missing) if (!subs.has(m.name) && SUBSTITUTIONS[m.name]) subs.set(m.name, SUBSTITUTIONS[m.name]);
  UserInteraction.create({ user: req.user._id, recipe: recipe._id, type: 'view' }).catch(() => null);
  ok(res, {
    recipe,
    analysis,
    substitutions: [...subs].map(([ingredient, alternatives]) => ({ ingredient, alternatives, missing: analysis.missing.some((m) => m.name === ingredient) })),
    isFavourite: Boolean(fav),
    myRating: myRating ? { rating: myRating.rating, review: myRating.review } : null,
    reviews: reviews.map((r) => ({ name: r.user?.name?.split(' ')[0] || 'User', rating: r.rating, review: r.review, createdAt: r.createdAt })),
    warnings: constraint.ok ? (constraint.skipOptional.length ? [`Skip optional ingredients that conflict with your preferences: ${constraint.skipOptional.join(', ')}`] : []) : [`This recipe does not fit your preferences: it ${constraint.reason}.`],
    currency: prefs.currency,
  });
};

exports.create = async (req, res) => {
  const { doc, unmatched } = await buildRecipe({ ...req.body, createdBy: req.user._id, isPublic: false });
  const recipe = await Recipe.create(doc);
  await Activity.log(req.user._id, 'recipe_create', `Saved ${req.body.source === 'ai' ? 'AI-generated ' : ''}recipe "${recipe.title}"`, `/app/recipes/${recipe._id}`);
  created(res, { recipe, warnings: unmatched.length ? [`Not in the food database (excluded from nutrition): ${unmatched.join(', ')}`] : [] }, 'Recipe saved');
};

exports.update = async (req, res) => {
  const existing = await Recipe.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!existing) throw ApiError.notFound('Recipe not found or not editable');
  const { doc } = await buildRecipe({ ...req.body, createdBy: req.user._id, isPublic: false });
  delete doc.slug;
  Object.assign(existing, doc);
  await existing.save();
  ok(res, existing, { message: 'Recipe updated' });
};

exports.remove = async (req, res) => {
  const existing = await Recipe.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!existing) throw ApiError.notFound('Recipe not found or not deletable');
  await Promise.all([existing.deleteOne(), FavouriteRecipe.deleteMany({ recipe: existing._id }), RecipeRating.deleteMany({ recipe: existing._id })]);
  ok(res, { id: existing._id }, { message: 'Recipe deleted' });
};

exports.toggleFavourite = async (req, res) => {
  const recipe = await findVisible(req);
  const removed = await FavouriteRecipe.findOneAndDelete({ user: req.user._id, recipe: recipe._id });
  if (!removed) {
    await FavouriteRecipe.create({ user: req.user._id, recipe: recipe._id });
    await Activity.log(req.user._id, 'recipe_save', `Saved ${recipe.title} to favourites`, `/app/recipes/${recipe._id}`);
  }
  await UserInteraction.create({ user: req.user._id, recipe: recipe._id, type: removed ? 'unfavourite' : 'favourite' });
  ok(res, { isFavourite: !removed }, { message: removed ? 'Removed from favourites' : 'Added to favourites' });
};

exports.favourites = async (req, res) => {
  const favs = await FavouriteRecipe.find({ user: req.user._id }).sort({ createdAt: -1 }).populate('recipe').lean();
  ok(res, favs.filter((f) => f.recipe).map((f) => ({ ...engine.slimRecipe(f.recipe), isFavourite: true, savedAt: f.createdAt })));
};

exports.rate = async (req, res) => {
  const recipe = await findVisible(req);
  await RecipeRating.findOneAndUpdate({ user: req.user._id, recipe: recipe._id }, { rating: req.body.rating, review: req.body.review || '' }, { upsert: true, new: true, setDefaultsOnInsert: true });
  const [agg] = await RecipeRating.aggregate([{ $match: { recipe: recipe._id } }, { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  await Recipe.updateOne({ _id: recipe._id }, { ratingAvg: Math.round(agg.avg * 10) / 10, ratingCount: agg.count });
  await UserInteraction.create({ user: req.user._id, recipe: recipe._id, type: 'rate', value: req.body.rating });
  ok(res, { ratingAvg: Math.round(agg.avg * 10) / 10, ratingCount: agg.count, myRating: req.body.rating }, { message: 'Thanks for rating!' });
};

exports.reject = async (req, res) => {
  const recipe = await findVisible(req);
  await UserInteraction.create({ user: req.user._id, recipe: recipe._id, type: 'reject' });
  ok(res, null, { message: "Got it - we'll show this less often" });
};

exports.cook = async (req, res) => {
  const recipe = await findVisible(req);
  const prefs = await prefsOf(req);
  const result = await cookRecipe({ user: req.user, prefs, recipe, ...req.body });
  ok(res, result, { message: result.deducted.length ? `Enjoy! ${result.deducted.length} kitchen items updated.` : 'Enjoy your meal!' });
};

exports.recommendations = async (req, res) => {
  const q = req.validatedQuery;
  const prefs = await prefsOf(req);
  const result = await engine.recommend(req.user._id, prefs, { ...q, expiringOnly: q.expiringOnly === 'true', budgetOnly: q.budgetOnly === 'true' });
  ok(res, result.items, { meta: { total: result.total, currency: prefs.currency, engine: 'rule-based scoring v1 (pantry, expiry, budget, preferences, interactions, nutrition)' } });
};

/** Expiry-focused: recipes that use what is about to go off. */
exports.expiringRecommendations = async (req, res) => {
  const prefs = await prefsOf(req);
  const ctx = await engine.buildContext(req.user._id, prefs);
  const expiring = ctx.inventory
    .map((i) => ({ ...i, ...statusOf(i, prefs.expiryAlertDays) }))
    .filter((i) => i.status === 'expiring_soon')
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const result = expiring.length ? await engine.recommend(req.user._id, prefs, { ctx, expiringOnly: true, limit: Number(req.query.limit) || 8 }) : { items: [] };
  ok(res, { expiring: expiring.map((i) => ({ _id: i._id, name: i.name, quantity: i.quantity, unit: i.unit, daysLeft: i.daysLeft, expiryDate: i.expiryDate })), recipes: result.items });
};

exports.aiGenerate = async (req, res) => {
  const prefs = await prefsOf(req);
  ok(res, await aiRecipeService.generate(req.user._id, prefs, req.body), { message: 'Recipe generated - review it before saving' });
};

/**
 * POST /api/recipes/from-photo (multipart: image, servings?, hint?)
 * Identifies a prepared dish and returns an unsaved recipe draft with pantry match, estimated
 * cost, nutrition and explicit diet/allergy warnings. The photo is stored so a saved recipe can use it.
 */
exports.fromPhoto = async (req, res) => {
  const prefs = await prefsOf(req);
  const servings = Math.min(12, Math.max(1, parseInt(req.body.servings, 10) || 0)) || undefined;
  const result = await dishRecognitionService.analyze(req.user._id, prefs, req.file.buffer, req.file.mimetype, { servings, hint: req.body.hint });
  let imageUrl = null;
  if (result.isDish) {
    try { imageUrl = (await uploadImage(req.file.buffer, req.file.mimetype, 'dishes')).url; } catch { imageUrl = null; }
    if (imageUrl) result.draft.imageUrl = imageUrl;
  }
  const message = result.isDish ? `Looks like ${result.dishName} - review the recipe before saving` : 'This photo does not look like a prepared dish. Try a clear photo of the plate.';
  ok(res, { ...result, imageUrl, currency: prefs.currency }, { message });
};


/**
 * POST /api/recipes/:id/adapt { goal, note? }
 * Returns an unsaved AI-adapted draft with the list of changes and a before/after comparison
 * computed from our own nutrition and price data.
 */
exports.adapt = async (req, res) => {
  const recipe = await findVisible(req);
  const prefs = await prefsOf(req);
  const result = await recipeAdapterService.adapt(req.user._id, prefs, recipe, req.body);
  ok(res, { ...result, currency: prefs.currency }, { message: `${result.goalLabel} version ready - review it before saving` });
};
