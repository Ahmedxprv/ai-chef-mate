const MealPlan = require('../models/MealPlan');
const Recipe = require('../models/Recipe');
const UserPreference = require('../models/UserPreference');
const UserInteraction = require('../models/UserInteraction');
const Activity = require('../models/Activity');
const ApiError = require('../utils/ApiError');
const { ok, created, paginate, pageMeta } = require('../utils/response');
const { startOfDay, endOfDay, addDays } = require('../utils/dates');
const planner = require('../services/mealPlanner');
const engine = require('../services/recommendationEngine');
const { cookRecipe } = require('../services/cookService');
const { notifyOnce } = require('../services/expiryService');

const RECIPE_FIELDS = 'title imageUrl cuisine prepTime cookTime difficulty servings nutrition mealTypes ratingAvg';

async function findOwned(req, populate = false) {
  const q = MealPlan.findOne({ _id: req.params.id, user: req.user._id });
  if (populate) q.populate('days.meals.recipe', RECIPE_FIELDS);
  const plan = await q;
  if (!plan) throw ApiError.notFound('Meal plan not found');
  return plan;
}

const findMeal = (plan, mealId) => {
  for (const day of plan.days) {
    const meal = day.meals.id(mealId);
    if (meal) return { day, meal };
  }
  throw ApiError.notFound('Meal not found in this plan');
};

const populated = (id) => MealPlan.findById(id).populate('days.meals.recipe', RECIPE_FIELDS);

exports.generate = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const { type, name } = req.body;
  const startDate = startOfDay(req.body.startDate || new Date());
  const result = await planner.generatePlan(req.user._id, prefs, { type, startDate });
  if (!result.days.some((d) => d.meals.length)) throw ApiError.badRequest('No recipes match your current preferences. Try relaxing your diet, allergy or cooking-time settings.');
  const endDate = endOfDay(addDays(startDate, result.days.length - 1));
  // Archive active plans that overlap with the new one
  await MealPlan.updateMany({ user: req.user._id, status: 'active', startDate: { $lte: endDate }, endDate: { $gte: startDate } }, { status: 'archived' });
  const plan = await MealPlan.create({
    user: req.user._id,
    name: name || (type === 'daily' ? `Plan for ${startDate.toDateString()}` : `Week of ${startDate.toDateString()}`),
    type, startDate, endDate,
    days: result.days,
    currency: prefs.currency,
    budget: result.budget,
    totalCost: result.totalCost,
    warnings: result.warnings,
  });
  await UserInteraction.insertMany(result.days.flatMap((d) => d.meals.map((m) => ({ user: req.user._id, recipe: m.recipe, type: 'plan_select' }))));
  await Activity.log(req.user._id, 'plan_create', `Generated a ${type} meal plan (est. ${prefs.currency} ${result.totalCost.toFixed(2)})`, `/app/planner/${plan._id}`);
  if (result.budget > 0 && result.totalCost > result.budget && prefs.notifications?.budget !== false) {
    await notifyOnce(req.user._id, { type: 'budget', title: 'Meal plan is over budget', message: result.warnings[0], link: `/app/planner/${plan._id}`, dedupeKey: `budget:plan:${plan._id}` });
  }
  created(res, await populated(plan._id), 'Meal plan generated');
};

exports.list = async (req, res) => {
  const p = paginate(req.query);
  const filter = { user: req.user._id };
  if (['active', 'archived'].includes(req.query.status)) filter.status = req.query.status;
  const [items, total] = await Promise.all([
    MealPlan.find(filter, 'name type startDate endDate totalCost budget currency status warnings createdAt').sort({ startDate: -1 }).skip(p.skip).limit(p.limit).lean(),
    MealPlan.countDocuments(filter),
  ]);
  ok(res, items, { meta: pageMeta(p, total) });
};

exports.current = async (req, res) => {
  const plan = await MealPlan.findOne({ user: req.user._id, status: 'active', startDate: { $lte: endOfDay() }, endDate: { $gte: startOfDay() } })
    .sort({ createdAt: -1 }).populate('days.meals.recipe', RECIPE_FIELDS);
  ok(res, plan);
};

exports.get = async (req, res) => ok(res, await findOwned(req, true));

exports.remove = async (req, res) => {
  const plan = await findOwned(req);
  await plan.deleteOne();
  ok(res, { id: plan._id }, { message: 'Meal plan deleted' });
};

/** Mark a meal cooked/skipped, change servings or lock it. Cooking deducts inventory & logs nutrition. */
exports.updateMeal = async (req, res) => {
  const plan = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const { day, meal } = findMeal(plan, req.params.mealId);
  let cookResult = null;
  if (req.body.status === 'cooked' && meal.status !== 'cooked') {
    const recipe = await Recipe.findById(meal.recipe).lean();
    if (!recipe) throw ApiError.notFound('Recipe no longer exists');
    cookResult = await cookRecipe({ user: req.user, prefs, recipe, servings: meal.servings, mealType: meal.mealType, date: day.date, mealPlanId: plan._id });
  }
  if (req.body.locked !== undefined) meal.locked = req.body.locked;
  if (req.body.servings) meal.servings = req.body.servings;
  if (req.body.status) meal.status = req.body.status;
  if (req.body.servings || req.body.status === 'skipped' || req.body.status === 'planned') await planner.recomputePlan(plan, req.user._id, prefs);
  await plan.save();
  ok(res, { plan: await populated(plan._id), cook: cookResult }, { message: req.body.status === 'cooked' ? 'Marked as cooked' : 'Meal updated' });
};

/** Replace one meal without regenerating the rest of the plan. */
exports.replaceMeal = async (req, res) => {
  const plan = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const { day, meal } = findMeal(plan, req.params.mealId);
  if (meal.status === 'cooked') throw ApiError.badRequest('This meal has already been cooked');
  const oldRecipe = meal.recipe;
  let recipe;
  let analysis;
  if (req.body.recipeId) {
    recipe = await Recipe.findOne({ _id: req.body.recipeId, ...engine.visibleRecipesQuery(req.user._id) }).lean({ virtuals: true });
    if (!recipe) throw ApiError.notFound('Recipe not found');
    const ctx = await engine.buildContext(req.user._id, prefs);
    const check = engine.checkConstraints(recipe, prefs, ctx.catalog);
    if (!check.ok) throw ApiError.badRequest(`That recipe does not fit your preferences: it ${check.reason}`);
    analysis = engine.scoreRecipe(recipe, ctx, { servings: meal.servings });
  } else {
    const sameDay = day.meals.map((m) => m.recipe);
    const [best] = await planner.alternativesFor(req.user._id, prefs, { mealType: meal.mealType, excludeIds: [...sameDay, oldRecipe], limit: 1, servings: meal.servings });
    if (!best) throw ApiError.badRequest('No alternative recipes match your preferences for this meal');
    ({ recipe, analysis } = best);
  }
  Object.assign(meal, planner.buildEntry(meal.mealType, recipe, analysis, meal.servings), { locked: false });
  await planner.recomputePlan(plan, req.user._id, prefs);
  await plan.save();
  await UserInteraction.create({ user: req.user._id, recipe: oldRecipe, type: req.body.reject ? 'reject' : 'plan_replace' });
  await UserInteraction.create({ user: req.user._id, recipe: recipe._id, type: 'plan_select' });
  ok(res, await populated(plan._id), { message: `Swapped in ${recipe.title}` });
};

/** Cheaper / alternative recipes for one slot. */
exports.alternatives = async (req, res) => {
  const plan = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const { day, meal } = findMeal(plan, req.params.mealId);
  const cheaper = req.query.cheaper === 'true';
  const alts = await planner.alternativesFor(req.user._id, prefs, {
    mealType: meal.mealType,
    excludeIds: day.meals.map((m) => m.recipe),
    cheaperThan: cheaper ? meal.estimatedCost : null,
    servings: meal.servings,
    limit: 6,
  });
  ok(res, alts.map(({ recipe, analysis }) => ({
    recipe: engine.slimRecipe(recipe),
    estimatedCost: analysis.estimatedCost,
    saving: Math.max(0, Math.round((meal.estimatedCost - analysis.estimatedCost) * 100) / 100),
    score: analysis.score,
    reasons: analysis.reasons,
    missing: analysis.missing.map((m) => m.name),
  })));
};

/** Regenerate all unlocked meals of a plan (locked meals are kept). */
exports.regenerate = async (req, res) => {
  const plan = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const lockedDays = plan.days.map((d) => d.meals.filter((m) => m.locked || m.status === 'cooked').map((m) => ({ mealType: m.mealType, recipe: m.recipe, locked: true })));
  const result = await planner.generatePlan(req.user._id, prefs, { type: plan.type, startDate: plan.startDate, lockedDays });
  // keep cooked status on locked/cooked meals
  result.days.forEach((d, i) => d.meals.forEach((m) => {
    const prev = plan.days[i]?.meals.find((pm) => pm.mealType === m.mealType && String(pm.recipe) === String(m.recipe) && (pm.locked || pm.status === 'cooked'));
    if (prev) Object.assign(m, { status: prev.status, locked: prev.locked });
  }));
  plan.days = result.days;
  plan.totalCost = result.totalCost;
  plan.warnings = result.warnings;
  plan.budget = result.budget;
  await plan.save();
  ok(res, await populated(plan._id), { message: 'Plan regenerated (locked meals kept)' });
};
