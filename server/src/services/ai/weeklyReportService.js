/**
 * Weekly AI report.
 *
 * 1. facts(): the numbers for the last 7 days (and the 7 before, for comparison) are computed
 *    here from the user's own records - spending, food used vs wasted, nutrition logged, meals
 *    cooked and what is about to expire. No AI involved; always available.
 * 2. generate(): the AI turns ONLY those facts into a short written report with wins, things to
 *    watch and three tips. It is told not to invent numbers; the facts are returned alongside so
 *    the UI shows the real figures next to the text.
 *
 * Reports are cached per user per day in memory (cheap on the free tier); refresh regenerates.
 */
const mongoose = require('mongoose');
const { z } = require('zod');
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const Expense = require('../../models/Expense');
const FoodConsumption = require('../../models/FoodConsumption');
const NutritionRecord = require('../../models/NutritionRecord');
const UserInteraction = require('../../models/UserInteraction');
const InventoryItem = require('../../models/InventoryItem');
const { decorate } = require('../inventoryService');
const { addDays, startOfDay, isoDate } = require('../../utils/dates');
const { round } = require('../../utils/text');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const pct = (a, b) => (b ? round(((a - b) / b) * 100, 0) : null);

async function periodFacts(userId, from, to) {
  const match = { user: oid(userId), date: { $gte: from, $lt: to } };
  const [spend, food, nutrition, cooked] = await Promise.all([
    Expense.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' }, estimated: { $sum: { $cond: ['$estimated', '$amount', 0] } }, count: { $sum: 1 } } }]),
    FoodConsumption.find(match, 'name action estimatedValue rescued').lean(),
    NutritionRecord.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: process.env.TZ || 'UTC' } }, calories: { $sum: '$calories' }, protein: { $sum: '$protein' }, fiber: { $sum: '$fiber' } } },
    ]),
    UserInteraction.find({ user: oid(userId), type: 'cook', createdAt: { $gte: from, $lt: to } }, 'recipe').populate('recipe', 'title').lean(),
  ]);
  const used = food.filter((f) => f.action === 'consumed');
  const wasted = food.filter((f) => f.action !== 'consumed');
  const wastedNames = {};
  wasted.forEach((w) => { wastedNames[w.name] = (wastedNames[w.name] || 0) + 1; });
  const days = nutrition.length;
  return {
    spent: round(spend[0]?.total || 0),
    spentEstimatedShare: spend[0]?.total ? round((spend[0].estimated / spend[0].total) * 100, 0) : 0,
    itemsUsed: used.length,
    itemsWasted: wasted.length,
    wastedValue: round(wasted.reduce((a, w) => a + (w.estimatedValue || 0), 0)),
    wasteRate: food.length ? round((wasted.length / food.length) * 100, 0) : null,
    rescued: used.filter((u) => u.rescued).length,
    topWasted: Object.entries(wastedNames).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, times]) => ({ name, times })),
    nutritionDaysLogged: days,
    avgCalories: days ? Math.round(nutrition.reduce((a, d) => a + d.calories, 0) / days) : null,
    avgProtein: days ? round(nutrition.reduce((a, d) => a + d.protein, 0) / days, 0) : null,
    avgFiber: days ? round(nutrition.reduce((a, d) => a + d.fiber, 0) / days, 0) : null,
    mealsCooked: cooked.length,
    recipesCooked: [...new Set(cooked.map((c) => c.recipe?.title).filter(Boolean))].slice(0, 8),
  };
}

/** The real numbers for the last 7 days vs the 7 days before. */
async function facts(userId, prefs) {
  const end = addDays(startOfDay(), 1);
  const start = addDays(end, -7);
  const prevStart = addDays(start, -7);
  const [week, prev, items] = await Promise.all([
    periodFacts(userId, start, end),
    periodFacts(userId, prevStart, start),
    InventoryItem.find({ user: userId }).lean(),
  ]);
  const inv = items.map((i) => decorate(i, prefs.expiryAlertDays));
  const expiring = inv.filter((i) => i.status === 'expiring_soon').sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99));
  return {
    from: isoDate(start),
    to: isoDate(addDays(end, -1)),
    currency: prefs.currency,
    budget: { weekly: prefs.weeklyBudget, used: prefs.weeklyBudget ? round((week.spent / prefs.weeklyBudget) * 100, 0) : null },
    targets: { calories: prefs.nutritionTargets?.calories, protein: prefs.nutritionTargets?.protein, goal: prefs.nutritionGoal },
    week,
    previous: prev,
    change: { spent: pct(week.spent, prev.spent), itemsWasted: week.itemsWasted - prev.itemsWasted, mealsCooked: week.mealsCooked - prev.mealsCooked },
    inventory: {
      total: inv.length,
      expiringSoon: expiring.slice(0, 8).map((i) => ({ name: i.name, daysLeft: i.daysLeft })),
      expired: inv.filter((i) => i.status === 'expired').length,
    },
    hasData: Boolean(week.spent || week.itemsUsed || week.itemsWasted || week.nutritionDaysLogged || week.mealsCooked),
  };
}

const cut = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v);
const list = (v, k, n) => (Array.isArray(v) ? v.slice(0, k).map((x) => cut(x, n)) : v);
const reportZ = z.preprocess((d) => (d && typeof d === 'object' ? {
  ...d,
  headline: cut(d.headline ?? '', 120),
  summary: cut(d.summary ?? '', 600),
  wins: list(d.wins ?? [], 3, 200),
  watch: list(d.watch ?? [], 3, 200),
  tips: Array.isArray(d.tips) ? d.tips.slice(0, 3).map((t) => ({ title: cut(t?.title ?? '', 80), detail: cut(t?.detail ?? '', 300) })) : d.tips,
  next_week_focus: cut(d.next_week_focus ?? '', 200),
} : d), z.object({
  headline: z.string().min(3).max(120),
  summary: z.string().max(600),
  wins: z.array(z.string().max(200)).max(3),
  watch: z.array(z.string().max(200)).max(3),
  tips: z.array(z.object({ title: z.string().min(2).max(80), detail: z.string().max(300) })).min(1).max(3),
  next_week_focus: z.string().max(200),
}));

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'summary', 'wins', 'watch', 'tips', 'next_week_focus'],
  properties: {
    headline: { type: 'string', description: 'A short, friendly one-line verdict on the week' },
    summary: { type: 'string', description: '2-3 sentences summarising the week using the given numbers' },
    wins: { type: 'array', items: { type: 'string' }, description: 'Up to 3 things that went well (may be empty)' },
    watch: { type: 'array', items: { type: 'string' }, description: 'Up to 3 things to watch or improve (may be empty)' },
    tips: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'detail'], properties: { title: { type: 'string' }, detail: { type: 'string' } } }, description: 'Exactly 3 specific, actionable tips for next week' },
    next_week_focus: { type: 'string', description: 'One sentence: the single most useful thing to focus on next week' },
  },
};

const SYSTEM = `You are the weekly coach inside the AI Chef Mate smart-kitchen app. You write a short, encouraging weekly report from the facts provided.
Rules:
- Use ONLY the numbers in the facts. Never invent or estimate a number that is not there. Round sensibly.
- Money values are in the given currency; spending marked as estimated comes from a price database, not receipts - say "about" for those.
- If a section has no data (e.g. no nutrition logged), say so briefly and suggest logging it instead of guessing.
- Tips must be specific to this user's data: name the expiring items to use, the foods they waste most, their protein gap, their budget.
- General nutrition guidance only - no medical advice. Keep it warm, concise and practical.`;

const cache = new Map(); // key: userId|date|language -> { at, report }
const TTL = 12 * 60 * 60 * 1000;

async function generate(user, prefs, { refresh = false, language = 'en' } = {}) {
  if (!llm.isConfigured()) throw ApiError.unavailable('The AI weekly report needs an AI provider. Ask the administrator to set GEMINI_API_KEY or ANTHROPIC_API_KEY. Your numbers are still shown.', 'AI_NOT_CONFIGURED');
  const f = await facts(user._id, prefs);
  const key = `${user._id}|${f.to}|${language}`;
  const hit = cache.get(key);
  if (!refresh && hit && Date.now() - hit.at < TTL) return { facts: f, report: hit.report, generatedAt: new Date(hit.at), cached: true };

  const lang = language === 'roman_urdu' ? 'Write everything in simple Roman Urdu (Urdu in English letters).' : 'Write in simple English.';
  const report = await llm.generateJSON({
    system: SYSTEM,
    content: `User first name: ${user.name.split(' ')[0]}\n${lang}\n\nFacts for ${f.from} to ${f.to} (JSON):\n${JSON.stringify(f)}`,
    jsonSchema,
    zodSchema: reportZ,
    effort: 'low',
    maxTokens: 3000,
  });
  const at = Date.now();
  cache.set(key, { at, report });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return { facts: f, report, generatedAt: new Date(at), cached: false };
}

/** Cached report for today, if one was generated (no AI call). */
function cached(userId, to, language = 'en') {
  const hit = cache.get(`${userId}|${to}|${language}`);
  return hit && Date.now() - hit.at < TTL ? { report: hit.report, generatedAt: new Date(hit.at) } : null;
}

module.exports = { facts, generate, cached, __clearCache: () => cache.clear() };
