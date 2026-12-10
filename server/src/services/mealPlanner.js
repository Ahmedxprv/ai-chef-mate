/**
 * Budget-aware meal planner.
 *
 * Greedy slot-by-slot selection over the recommendation engine's scores, with:
 *  - a virtual inventory that is depleted as meals are planned (so two meals cannot both
 *    "use" the same 200 g of chicken),
 *  - a running budget: each slot gets (remaining day budget / remaining slots); weekly plans
 *    carry unused budget forward,
 *  - variety penalties for repeating recipes,
 *  - post-hoc warnings when the estimate still exceeds the budget.
 * All costs are estimates from the editable price database.
 */
const Recipe = require('../models/Recipe');
const { buildContext, scoreRecipe, checkConstraints, visibleRecipesQuery } = require('./recommendationEngine');
const catalogService = require('./catalogService');
const { convert } = require('../utils/units');
const { round } = require('../utils/text');
const { addDays, startOfDay } = require('../utils/dates');

function slotsFor(prefs) {
  const n = prefs?.mealsPerDay || 3;
  const slots = n <= 2 ? ['lunch', 'dinner'] : ['breakfast', 'lunch', 'dinner'];
  if (n >= 4 || prefs?.includeSnacks) slots.push('snack');
  return slots;
}

/** Deep-copy the inventory index so planning can deplete it without touching real data. */
function cloneIndex(invIndex) {
  const m = new Map();
  for (const [k, items] of invIndex) m.set(k, items.map((i) => ({ ...i })));
  return m;
}

function deplete(invIndex, recipe, scale, catalog) {
  for (const line of recipe.ingredients) {
    if (line.optional) continue;
    const ing = (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);
    const key = ing ? `id:${ing._id}` : `name:${line.name}`;
    let need = line.quantity * scale;
    for (const e of invIndex.get(key) || []) {
      if (need <= 0) break;
      const have = convert(e.quantity, e.unit, line.unit, ing || {});
      if (have == null || have <= 0) continue;
      const take = Math.min(have, need);
      const takeInItemUnit = convert(take, line.unit, e.unit, ing || {});
      e.quantity = Math.max(0, e.quantity - (takeInItemUnit || 0));
      need -= take;
    }
  }
}

const perPerson = (recipe) => ({
  calories: recipe.nutrition?.calories || 0,
  protein: recipe.nutrition?.protein || 0,
  carbs: recipe.nutrition?.carbs || 0,
  fat: recipe.nutrition?.fat || 0,
});

/** Pick the best recipe for a slot. */
function pickForSlot({ candidates, ctx, servings, slotBudget, usedOn, dayIndex, dayCuisines, exclude = new Set() }) {
  let best = null;
  for (const r of candidates) {
    const id = String(r._id);
    if (exclude.has(id)) continue;
    const a = scoreRecipe(r, ctx, { servings });
    let s = a.score;
    if (slotBudget > 0 && a.estimatedCost > slotBudget) s -= Math.min(40, 25 * (a.estimatedCost / slotBudget - 1));
    if (usedOn.has(id)) s -= dayIndex - usedOn.get(id) <= 3 ? 45 : 15;
    if (dayCuisines.has(r.cuisine)) s -= 3;
    if (!best || s > best.planScore) best = { recipe: r, analysis: a, planScore: s };
  }
  return best;
}

function buildEntry(mealType, recipe, a, servings) {
  return {
    mealType,
    recipe: recipe._id,
    servings,
    estimatedCost: a.estimatedCost,
    fullCost: a.fullCost,
    ...perPerson(recipe),
    missingIngredients: a.missing.map((m) => m.name),
    reason: a.reasons[0] || '',
    status: 'planned',
  };
}

async function loadCandidates(userId, prefs, catalog) {
  const recipes = await Recipe.find(visibleRecipesQuery(userId)).lean({ virtuals: true });
  return recipes.filter((r) => checkConstraints(r, prefs, catalog).ok);
}

/**
 * Generate a daily or weekly plan (not saved). Returns { days, totalCost, budget, warnings }.
 */
async function generatePlan(userId, prefs, { type = 'weekly', startDate = new Date(), lockedDays = null } = {}) {
  const ctx = await buildContext(userId, prefs);
  const candidates = await loadCandidates(userId, prefs, ctx.catalog);
  const slots = slotsFor(prefs);
  const numDays = type === 'daily' ? 1 : 7;
  const servings = prefs?.householdSize || 1;
  const rate = 1; // budgets are already in the user's currency
  const dayBudget = type === 'daily' ? prefs.dailyBudget * rate : (prefs.weeklyBudget ? prefs.weeklyBudget / 7 : prefs.dailyBudget) * rate;
  const planBudget = type === 'daily' ? prefs.dailyBudget : prefs.weeklyBudget || prefs.dailyBudget * 7;

  const vctx = { ...ctx, invIndex: cloneIndex(ctx.invIndex) };
  const usedOn = new Map();
  const days = [];
  let carry = 0;
  const warnings = [];

  for (let d = 0; d < numDays; d += 1) {
    const date = addDays(startOfDay(startDate), d);
    let remaining = dayBudget + carry;
    const meals = [];
    const dayCuisines = new Set();
    for (let s = 0; s < slots.length; s += 1) {
      const mealType = slots[s];
      const pool = candidates.filter((r) => (r.mealTypes || []).includes(mealType));
      const locked = lockedDays?.[d]?.find((m) => m.mealType === mealType && m.locked);
      let choice;
      if (locked) {
        const r = candidates.find((c) => String(c._id) === String(locked.recipe));
        if (r) choice = { recipe: r, analysis: scoreRecipe(r, vctx, { servings }) };
      }
      if (!choice) {
        const slotBudget = remaining / (slots.length - s);
        choice = pickForSlot({ candidates: pool, ctx: vctx, servings, slotBudget, usedOn, dayIndex: d, dayCuisines });
      }
      if (!choice) { warnings.push(`No suitable ${mealType} recipes match your preferences.`); continue; }
      const { recipe, analysis } = choice;
      const entry = buildEntry(mealType, recipe, analysis, servings);
      if (locked) entry.locked = true;
      meals.push(entry);
      remaining -= analysis.estimatedCost;
      usedOn.set(String(recipe._id), d);
      dayCuisines.add(recipe.cuisine);
      deplete(vctx.invIndex, recipe, analysis.scale, ctx.catalog);
    }
    const totalCost = round(meals.reduce((a, m) => a + m.estimatedCost, 0), 2);
    if (type === 'weekly') carry = Math.max(-dayBudget, dayBudget + carry - totalCost) ;
    days.push({ date, meals, totalCost, totalCalories: Math.round(meals.reduce((a, m) => a + m.calories, 0)) });
  }

  const totalCost = round(days.reduce((a, d) => a + d.totalCost, 0), 2);
  warnings.push(...budgetWarnings(days, totalCost, planBudget, type, prefs));
  return { days, totalCost, budget: round(planBudget, 2), warnings: [...new Set(warnings)] };
}

function budgetWarnings(days, totalCost, planBudget, type, prefs) {
  const out = [];
  const cur = prefs?.currency || 'USD';
  if (planBudget > 0 && totalCost > planBudget) {
    out.push(`Estimated ${type} cost ${cur} ${totalCost.toFixed(2)} exceeds your ${type} budget of ${cur} ${planBudget.toFixed(2)} by ${cur} ${(totalCost - planBudget).toFixed(2)}. Try replacing the most expensive meals with cheaper alternatives.`);
  }
  if (type === 'weekly' && prefs?.dailyBudget) {
    const over = days.filter((d) => d.totalCost > prefs.dailyBudget);
    if (over.length) out.push(`${over.length} day(s) exceed your daily budget of ${cur} ${prefs.dailyBudget.toFixed(2)}.`);
  }
  return out;
}

/**
 * Re-evaluate costs / missing ingredients of an existing plan in order, after a meal changed.
 * Mutates and returns the plan document.
 */
async function recomputePlan(plan, userId, prefs) {
  const ctx = await buildContext(userId, prefs);
  const vctx = { ...ctx, invIndex: cloneIndex(ctx.invIndex) };
  const ids = plan.days.flatMap((d) => d.meals.map((m) => m.recipe));
  const recipes = new Map((await Recipe.find({ _id: { $in: ids } }).lean({ virtuals: true })).map((r) => [String(r._id), r]));
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const r = recipes.get(String(meal.recipe));
      if (!r) continue;
      if (meal.status === 'cooked') continue; // already paid for and eaten
      const a = scoreRecipe(r, vctx, { servings: meal.servings });
      Object.assign(meal, { estimatedCost: a.estimatedCost, fullCost: a.fullCost, missingIngredients: a.missing.map((m) => m.name), ...perPerson(r) });
      deplete(vctx.invIndex, r, a.scale, ctx.catalog);
    }
    day.totalCost = round(day.meals.reduce((a, m) => a + (m.estimatedCost || 0), 0), 2);
    day.totalCalories = Math.round(day.meals.reduce((a, m) => a + (m.calories || 0), 0));
  }
  plan.totalCost = round(plan.days.reduce((a, d) => a + d.totalCost, 0), 2);
  plan.warnings = budgetWarnings(plan.days, plan.totalCost, plan.budget, plan.type, prefs);
  return plan;
}

/** Rank alternatives for one slot (used for "replace meal" and "cheaper alternatives"). */
async function alternativesFor(userId, prefs, { mealType, excludeIds = [], limit = 6, cheaperThan = null, servings }) {
  const ctx = await buildContext(userId, prefs);
  const candidates = (await loadCandidates(userId, prefs, ctx.catalog)).filter((r) => (r.mealTypes || []).includes(mealType));
  const exclude = new Set(excludeIds.map(String));
  const scored = candidates
    .filter((r) => !exclude.has(String(r._id)))
    .map((r) => ({ recipe: r, analysis: scoreRecipe(r, ctx, { servings }) }))
    .filter((x) => cheaperThan == null || x.analysis.estimatedCost < cheaperThan);
  scored.sort((a, b) => (cheaperThan != null ? a.analysis.estimatedCost - b.analysis.estimatedCost : 0) || b.analysis.score - a.analysis.score);
  return scored.slice(0, limit);
}

module.exports = { generatePlan, recomputePlan, alternativesFor, slotsFor, buildEntry, perPerson };
