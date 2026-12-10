const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const FoodConsumption = require('../models/FoodConsumption');
const UserInteraction = require('../models/UserInteraction');
const NutritionRecord = require('../models/NutritionRecord');
const { addDays, startOfDay, startOfMonth, startOfWeek, isoDate } = require('../utils/dates');
const { round } = require('../utils/text');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** List of month keys for the last `n` months, oldest first. */
function monthKeys(n) {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i -= 1) out.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  return out;
}

const ymGroup = (field) => ({ $dateToString: { format: '%Y-%m', date: `$${field}`, timezone: process.env.TZ || 'UTC' } });

async function monthlyExpenses(userId, months) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  const rows = await Expense.aggregate([
    { $match: { user: oid(userId), date: { $gte: since } } },
    { $group: { _id: ymGroup('date'), total: { $sum: '$amount' }, estimated: { $sum: { $cond: ['$estimated', '$amount', 0] } } } },
  ]);
  const map = new Map(rows.map((r) => [r._id, r]));
  return monthKeys(months).map((m) => ({ month: m, total: round(map.get(m)?.total || 0), estimated: round(map.get(m)?.estimated || 0) }));
}

async function weeklyBudgetUsage(userId, weeklyBudget, weeks = 8) {
  const start = addDays(startOfWeek(), -7 * (weeks - 1));
  const rows = await Expense.find({ user: userId, date: { $gte: start } }, 'amount date').lean();
  const out = [];
  for (let w = 0; w < weeks; w += 1) {
    const ws = addDays(start, w * 7);
    const we = addDays(ws, 7);
    const spent = rows.filter((r) => r.date >= ws && r.date < we).reduce((a, r) => a + r.amount, 0);
    out.push({ week: isoDate(ws), spent: round(spent), budget: weeklyBudget, usage: weeklyBudget ? round((spent / weeklyBudget) * 100, 0) : null });
  }
  return out;
}

async function wasteSummary(userId, months) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  const rows = await FoodConsumption.aggregate([
    { $match: { user: oid(userId), date: { $gte: since } } },
    { $group: { _id: { m: ymGroup('date'), a: '$action' }, value: { $sum: '$estimatedValue' }, count: { $sum: 1 }, rescued: { $sum: { $cond: ['$rescued', 1, 0] } } } },
  ]);
  const byMonth = new Map(monthKeys(months).map((m) => [m, { month: m, consumedValue: 0, wastedValue: 0, consumedCount: 0, wastedCount: 0, rescuedCount: 0 }]));
  for (const r of rows) {
    const e = byMonth.get(r._id.m);
    if (!e) continue;
    if (r._id.a === 'consumed') { e.consumedValue += r.value; e.consumedCount += r.count; e.rescuedCount += r.rescued; } else { e.wastedValue += r.value; e.wastedCount += r.count; }
  }
  const trend = [...byMonth.values()].map((e) => {
    const totalCount = e.consumedCount + e.wastedCount;
    return { ...e, consumedValue: round(e.consumedValue), wastedValue: round(e.wastedValue), wasteRate: totalCount ? round((e.wastedCount / totalCount) * 100, 1) : null };
  });
  const cur = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  // Reduction is only reported when both months have recorded activity.
  const reduction = cur?.wasteRate != null && prev?.wasteRate != null ? round(prev.wasteRate - cur.wasteRate, 1) : null;
  return { trend, current: cur, previous: prev, wasteRateChange: reduction };
}

async function topIngredients(userId, months, limit = 10) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  return FoodConsumption.aggregate([
    { $match: { user: oid(userId), action: 'consumed', date: { $gte: since } } },
    { $group: { _id: '$name', times: { $sum: 1 }, value: { $sum: '$estimatedValue' }, category: { $first: '$category' } } },
    { $sort: { times: -1, value: -1 } },
    { $limit: limit },
    { $project: { _id: 0, name: '$_id', times: 1, value: { $round: ['$value', 2] }, category: 1 } },
  ]);
}

async function wastedIngredients(userId, months, limit = 10) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  return FoodConsumption.aggregate([
    { $match: { user: oid(userId), action: { $in: ['expired', 'discarded'] }, date: { $gte: since } } },
    { $group: { _id: '$name', times: { $sum: 1 }, value: { $sum: '$estimatedValue' } } },
    { $sort: { times: -1, value: -1 } },
    { $limit: limit },
    { $project: { _id: 0, name: '$_id', times: 1, value: { $round: ['$value', 2] } } },
  ]);
}

async function consumptionByCategory(userId, months) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  return FoodConsumption.aggregate([
    { $match: { user: oid(userId), action: 'consumed', date: { $gte: since } } },
    { $group: { _id: '$category', times: { $sum: 1 }, value: { $sum: '$estimatedValue' } } },
    { $sort: { value: -1 } },
    { $project: { _id: 0, category: '$_id', times: 1, value: { $round: ['$value', 2] } } },
  ]);
}

async function topRecipes(userId, months, limit = 8) {
  const since = new Date(new Date().getFullYear(), new Date().getMonth() - months + 1, 1);
  return UserInteraction.aggregate([
    { $match: { user: oid(userId), type: { $in: ['cook', 'plan_select'] }, createdAt: { $gte: since } } },
    { $group: { _id: '$recipe', cooked: { $sum: { $cond: [{ $eq: ['$type', 'cook'] }, 1, 0] } }, planned: { $sum: { $cond: [{ $eq: ['$type', 'plan_select'] }, 1, 0] } } } },
    { $addFields: { total: { $add: ['$cooked', '$planned'] } } },
    { $sort: { total: -1 } },
    { $limit: limit },
    { $lookup: { from: 'recipes', localField: '_id', foreignField: '_id', as: 'r' } },
    { $unwind: '$r' },
    { $project: { _id: 0, recipeId: '$_id', title: '$r.title', imageUrl: '$r.imageUrl', cooked: 1, planned: 1, total: 1 } },
  ]);
}

async function nutritionHistory(userId, days = 30) {
  const since = startOfDay(addDays(new Date(), -(days - 1)));
  const rows = await NutritionRecord.aggregate([
    { $match: { user: oid(userId), date: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: process.env.TZ || 'UTC' } }, calories: { $sum: '$calories' }, protein: { $sum: '$protein' }, carbs: { $sum: '$carbs' }, fat: { $sum: '$fat' }, fiber: { $sum: '$fiber' }, meals: { $sum: 1 } } },
  ]);
  const map = new Map(rows.map((r) => [r._id, r]));
  const out = [];
  for (let i = 0; i < days; i += 1) {
    const key = isoDate(addDays(since, i));
    const r = map.get(key);
    out.push({ date: key, calories: Math.round(r?.calories || 0), protein: round(r?.protein || 0, 1), carbs: round(r?.carbs || 0, 1), fat: round(r?.fat || 0, 1), fiber: round(r?.fiber || 0, 1), meals: r?.meals || 0 });
  }
  return out;
}

async function overview(userId, prefs, months = 6) {
  const [expenses, weekly, waste, ingredients, wasted, categories, recipes, nutrition] = await Promise.all([
    monthlyExpenses(userId, months),
    weeklyBudgetUsage(userId, prefs.weeklyBudget),
    wasteSummary(userId, months),
    topIngredients(userId, months),
    wastedIngredients(userId, months),
    consumptionByCategory(userId, months),
    topRecipes(userId, months),
    nutritionHistory(userId, 30),
  ]);
  const thisMonth = expenses[expenses.length - 1]?.total || 0;
  const lastMonth = expenses[expenses.length - 2]?.total || 0;
  return {
    months,
    currency: prefs.currency,
    summary: {
      spentThisMonth: thisMonth,
      spentLastMonth: lastMonth,
      spentThisWeek: weekly[weekly.length - 1]?.spent || 0,
      weeklyBudget: prefs.weeklyBudget,
      wasteRate: waste.current?.wasteRate ?? null,
      wasteRateChange: waste.wasteRateChange,
      itemsRescued: waste.trend.reduce((a, t) => a + t.rescuedCount, 0),
      wastedValue: round(waste.trend.reduce((a, t) => a + t.wastedValue, 0)),
    },
    monthlyExpenses: expenses,
    weeklyBudget: weekly,
    wasteTrend: waste.trend,
    topIngredients: ingredients,
    wastedIngredients: wasted,
    consumptionByCategory: categories,
    topRecipes: recipes,
    nutritionHistory: nutrition,
  };
}

module.exports = { overview, monthlyExpenses, weeklyBudgetUsage, wasteSummary, nutritionHistory, monthKey, startOfMonth };
