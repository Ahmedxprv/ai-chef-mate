const NutritionRecord = require('../models/NutritionRecord');
const Recipe = require('../models/Recipe');
const UserPreference = require('../models/UserPreference');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/response');
const { startOfDay, endOfDay, addDays, isoDate } = require('../utils/dates');
const { sum } = require('../services/nutritionService');
const { round } = require('../utils/text');
const { visibleRecipesQuery } = require('../services/recommendationEngine');
const { nutritionHistory } = require('../services/analyticsService');

const DISCLAIMER = 'Nutrition values are estimates calculated from an ingredient database and may be incomplete. This app does not provide medical or dietary advice.';

exports.log = async (req, res) => {
  const b = req.body;
  let data = { user: req.user._id, date: b.date || new Date(), mealType: b.mealType, servings: b.servings, notes: b.notes || '' };
  if (b.recipeId) {
    const recipe = await Recipe.findOne({ _id: b.recipeId, ...visibleRecipesQuery(req.user._id) }).lean();
    if (!recipe) throw ApiError.notFound('Recipe not found');
    const n = recipe.nutrition || {};
    data = { ...data, recipe: recipe._id, name: recipe.title, calories: round((n.calories || 0) * b.servings, 0), protein: round((n.protein || 0) * b.servings, 1), carbs: round((n.carbs || 0) * b.servings, 1), fat: round((n.fat || 0) * b.servings, 1), fiber: round((n.fiber || 0) * b.servings, 1), isEstimated: true, dataCompleteness: n.completeness ?? 1 };
  } else {
    const provided = ['calories', 'protein', 'carbs', 'fat'].filter((k) => b[k] != null).length;
    data = { ...data, name: b.name, calories: b.calories || 0, protein: b.protein || 0, carbs: b.carbs || 0, fat: b.fat || 0, fiber: b.fiber || 0, isEstimated: false, dataCompleteness: provided / 4 };
  }
  created(res, await NutritionRecord.create(data), 'Meal logged');
};

exports.list = async (req, res) => {
  const q = req.validatedQuery;
  const to = endOfDay(q.to || new Date());
  const from = startOfDay(q.from || addDays(to, -(q.days - 1)));
  const records = await NutritionRecord.find({ user: req.user._id, date: { $gte: from, $lte: to } }).sort({ date: -1 }).populate('recipe', 'title imageUrl').lean();
  ok(res, records);
};

exports.remove = async (req, res) => {
  const r = await NutritionRecord.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!r) throw ApiError.notFound('Record not found');
  ok(res, { id: r._id }, { message: 'Entry removed' });
};

/** Daily summary: totals vs targets, plus a meal-wise breakdown. */
exports.daily = async (req, res) => {
  const day = req.query.date ? new Date(String(req.query.date)) : new Date();
  if (Number.isNaN(day.getTime())) throw ApiError.badRequest('Invalid date');
  const prefs = await UserPreference.forUser(req.user._id);
  const records = await NutritionRecord.find({ user: req.user._id, date: { $gte: startOfDay(day), $lte: endOfDay(day) } }).sort({ date: 1 }).populate('recipe', 'title imageUrl').lean();
  const totals = sum(records);
  const targets = prefs.nutritionTargets.toObject ? prefs.nutritionTargets.toObject() : prefs.nutritionTargets;
  const byMeal = ['breakfast', 'lunch', 'dinner', 'snack'].map((m) => {
    const rs = records.filter((r) => r.mealType === m);
    return { mealType: m, ...sum(rs), records: rs };
  });
  const progress = Object.fromEntries(['calories', 'protein', 'carbs', 'fat', 'fiber'].map((k) => [k, targets[k] ? round((totals[k] / targets[k]) * 100, 0) : null]));
  ok(res, {
    date: isoDate(day), totals, targets, progress, byMeal,
    incomplete: records.some((r) => (r.dataCompleteness ?? 1) < 1),
    disclaimer: DISCLAIMER,
  });
};

exports.weekly = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 7));
  const history = await nutritionHistory(req.user._id, days);
  const logged = history.filter((d) => d.meals > 0);
  const avg = logged.length ? Object.fromEntries(['calories', 'protein', 'carbs', 'fat', 'fiber'].map((k) => [k, round(logged.reduce((a, d) => a + d[k], 0) / logged.length, k === 'calories' ? 0 : 1)])) : null;
  ok(res, { days: history, averages: avg, daysLogged: logged.length, targets: prefs.nutritionTargets, disclaimer: DISCLAIMER });
};
