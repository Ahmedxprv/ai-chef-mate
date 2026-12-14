/**
 * AI cooking assistant. Builds a compact, user-scoped context (inventory, preferences,
 * budget, today's plan) and sends it with the conversation. Only the requesting user's
 * data is ever included.
 */
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const MealPlan = require('../../models/MealPlan');
const Expense = require('../../models/Expense');
const { usableInventory, statusOf } = require('../inventoryService');
const { startOfDay, endOfDay, startOfWeek } = require('../../utils/dates');

async function buildContext(user, prefs) {
  const [inventory, plan, spent] = await Promise.all([
    usableInventory(user._id),
    MealPlan.findOne({ user: user._id, status: 'active', startDate: { $lte: endOfDay() }, endDate: { $gte: startOfDay() } }).populate('days.meals.recipe', 'title').lean(),
    Expense.aggregate([{ $match: { user: user._id, date: { $gte: startOfWeek() } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
  ]);
  const items = inventory.map((i) => ({ ...i, s: statusOf(i, prefs.expiryAlertDays) })).sort((a, b) => (a.s.daysLeft ?? 999) - (b.s.daysLeft ?? 999));
  const today = plan?.days.find((d) => startOfDay(d.date).getTime() === startOfDay().getTime());
  const weekSpent = spent[0]?.total || 0;
  return [
    `User first name: ${user.name.split(' ')[0]}`,
    `Diet: ${prefs.dietType}. Allergies: ${prefs.allergies.join(', ') || 'none'}. Dislikes: ${prefs.dislikedIngredients.join(', ') || 'none'}.`,
    `Favourite cuisines: ${prefs.favouriteCuisines.join(', ') || 'any'}. Max cooking time: ${prefs.maxCookingTime} min. Household: ${prefs.householdSize}.`,
    `Budget: daily ${prefs.dailyBudget} ${prefs.currency}, weekly ${prefs.weeklyBudget} ${prefs.currency}; spent this week (estimated): ${weekSpent.toFixed(2)} ${prefs.currency}; remaining: ${Math.max(0, prefs.weeklyBudget - weekSpent).toFixed(2)} ${prefs.currency}.`,
    `Nutrition goal: ${prefs.nutritionGoal}; daily targets ${prefs.nutritionTargets.calories} kcal, ${prefs.nutritionTargets.protein} g protein.`,
    `Kitchen inventory (${items.length} items, soonest expiry first): ${items.slice(0, 50).map((i) => `${i.name} ${i.quantity}${i.unit}${i.s.daysLeft != null ? ` (expires in ${i.s.daysLeft}d)` : ''}`).join('; ') || 'empty'}.`,
    `Today's meal plan: ${today ? today.meals.map((m) => `${m.mealType}: ${m.recipe?.title || 'unknown'}`).join(', ') : 'none'}.`,
  ].join('\n');
}

const SYSTEM = `You are Chef Mate, the friendly cooking assistant inside the AI Chef Mate smart-kitchen app.
Help with cooking, recipes, substitutions, meal ideas, budgeting groceries, food storage and reducing food waste.
Use the user context below when relevant: prefer ingredients they already have, especially those expiring soon, and respect their diet, allergies and budget strictly.
Never suggest ingredients they are allergic to. Never suggest eating food that has expired; advise them to check and discard it if unsafe.
Costs you mention are rough estimates, not live prices. You are not a doctor or dietitian: give general nutrition information only, no medical advice or diagnosis.
Keep replies concise and practical. Use short markdown lists for recipes (ingredients, then numbered steps).
If a question is unrelated to food, cooking or kitchen management, politely steer back.`;

/** Context block for questions asked from cooking mode. */
function cookingContext(c) {
  if (!c?.recipe) return '';
  const lines = [`The user is cooking "${c.recipe}" right now${c.servings ? ` for ${c.servings} serving${c.servings > 1 ? 's' : ''}` : ''} and asked from cooking mode (they may have messy hands - answer briefly and practically, 2-5 sentences or a very short list).`];
  if (c.step) lines.push(`They are on step ${c.step}${c.totalSteps ? ` of ${c.totalSteps}` : ''}: "${c.stepText || ''}"`);
  else if (c.step === 0) lines.push('They are gathering ingredients before starting.');
  if (c.ingredients?.length) lines.push(`Recipe ingredients: ${c.ingredients.join('; ')}.`);
  return `\n${lines.join('\n')}`;
}

async function reply(user, prefs, history, { page, cooking } = {}) {
  if (!llm.isConfigured()) throw ApiError.unavailable('The AI assistant is not configured on this server. Try the recipe recommendations or expiry suggestions instead.', 'AI_NOT_CONFIGURED');
  const context = await buildContext(user, prefs);
  const messages = history.slice(-20).map((m) => ({ role: m.role, content: m.content }));
  // `page` is a short label of the app screen the user is on (from the floating chat widget).
  const where = page ? `\nThe user is currently looking at the "${String(page).replace(/[^\w &/-]/g, '').slice(0, 60)}" page of the app.` : '';
  return llm.chat({ system: `${SYSTEM}\n\n<user_context>\n${context}${where}${cookingContext(cooking)}\n</user_context>`, messages, effort: 'low', maxTokens: 4000 });
}

module.exports = { reply, buildContext };
