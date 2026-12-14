/**
 * AI recipe adapter: rewrite an existing recipe for a goal (vegetarian, cheaper, healthier,
 * use my pantry, quicker, Roman Urdu, or a free-text request).
 *
 * Same safety pipeline as AI generation: zod validation -> catalogue matching -> nutrition,
 * diet flags and allergens from OUR database -> hard constraint check. On top of that, the
 * goal itself is verified where we can (a "vegetarian" version must really be vegetarian), and
 * the before/after comparison (cost, calories, protein, time, pantry match) is computed by our
 * own engine - not taken from the model. Nothing is saved; the user saves the draft if they like it.
 */
const { z } = require('zod');
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const { recipeZ, jsonSchema: recipeJsonSchema } = require('./aiRecipeService');
const { buildRecipe } = require('../recipeBuilder');
const { checkConstraints, buildContext, scoreRecipe } = require('../recommendationEngine');
const { statusOf } = require('../inventoryService');

const GOALS = {
  vegetarian: { label: 'Vegetarian', ask: 'Make it fully vegetarian (no meat, poultry or fish; eggs and dairy are fine). Replace animal protein with a satisfying vegetarian protein and adjust spices and cooking times.' },
  vegan: { label: 'Vegan', ask: 'Make it fully vegan (no meat, fish, eggs, dairy, honey or ghee). Replace each animal product with a sensible plant-based alternative.' },
  cheaper: { label: 'Cheaper', ask: 'Make it noticeably cheaper while keeping it tasty: swap expensive ingredients for affordable staples, cut costly optional extras, and prefer what is already in the pantry.' },
  healthier: { label: 'Healthier', ask: 'Make it healthier: less oil/butter/sugar/refined carbs, more vegetables, fibre and lean protein, while keeping the character of the dish.' },
  pantry: { label: 'Use my pantry', ask: 'Rework it so it uses as many ingredients from the user\'s pantry as possible (especially items expiring soon) and needs as little shopping as possible.' },
  quicker: { label: 'Quicker', ask: 'Make it faster to cook (aim for about half the total time) using shortcuts, smaller cuts, fewer steps or quicker methods.' },
  roman_urdu: { label: 'Roman Urdu', ask: 'Keep the same dish and ingredients, but write the title, description and every step in simple Roman Urdu (Urdu in English letters, e.g. "Pyaz ko sunehri hone tak bhoon lein"). Keep ingredient names in plain English so they match the food database.' },
  custom: { label: 'Custom', ask: '' },
};

const cut = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v);
const outZ = z.preprocess((d) => (d && typeof d === 'object' ? {
  ...d,
  summary: cut(d.summary ?? '', 300),
  changes: Array.isArray(d.changes) ? d.changes.slice(0, 10).map((c) => ({ change: cut(c?.change ?? '', 160), reason: cut(c?.reason ?? '', 200) })) : d.changes,
  recipe: d.recipe && typeof d.recipe === 'object' ? { ...d.recipe, title: cut(d.recipe.title, 100), description: cut(d.recipe.description, 400), steps: Array.isArray(d.recipe.steps) ? d.recipe.steps.slice(0, 15).map((s) => cut(s, 600)) : d.recipe.steps } : d.recipe,
} : d), z.object({
  summary: z.string().max(300),
  changes: z.array(z.object({ change: z.string().min(2).max(160), reason: z.string().max(200) })).max(10),
  recipe: recipeZ,
}));

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'changes', 'recipe'],
  properties: {
    summary: { type: 'string', description: 'One or two sentences on how the recipe was adapted' },
    changes: {
      type: 'array',
      description: 'The concrete changes, most important first',
      items: { type: 'object', additionalProperties: false, required: ['change', 'reason'], properties: { change: { type: 'string', description: 'e.g. "Chicken breast -> chickpeas"' }, reason: { type: 'string' } } },
    },
    recipe: recipeJsonSchema,
  },
};

const SYSTEM = `You are a professional recipe developer for a smart-kitchen app. You adapt an existing recipe to a goal.
Keep what makes the dish itself unless the goal requires changing it. Quantities must be realistic for the stated servings, using only the allowed units.
Use plain singular grocery names for ingredients (no preparation words). Never include an ingredient the user is allergic to, and respect their diet exactly.
List every meaningful change with a short reason. Do not claim exact prices or calorie numbers - the app calculates those itself.`;

/** Compact view of a recipe for the prompt and for comparisons. */
const recipeForPrompt = (r) => ({
  title: r.title,
  description: r.description,
  cuisine: r.cuisine,
  meal_types: r.mealTypes,
  servings: r.servings,
  prep_time_minutes: r.prepTime,
  cook_time_minutes: r.cookTime,
  difficulty: r.difficulty,
  ingredients: r.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, optional: Boolean(i.optional) })),
  steps: r.steps,
});

function facts(recipe, ctx, servings) {
  const a = scoreRecipe({ ...recipe, _id: recipe._id || 'draft' }, ctx, { servings });
  const n = recipe.nutrition || {};
  return {
    fullCost: a.fullCost,
    toBuyCost: a.estimatedCost,
    costComplete: a.costComplete,
    pantryMatch: a.pantryMatch,
    missingCount: a.missing.length,
    calories: Math.round(n.calories || 0),
    protein: n.protein ?? 0,
    totalTime: (recipe.prepTime || 0) + (recipe.cookTime || 0),
    vegetarian: Boolean(recipe.diet?.vegetarian),
    vegan: Boolean(recipe.diet?.vegan),
  };
}

async function adapt(userId, prefs, recipe, { goal, note } = {}) {
  if (!llm.isConfigured()) throw ApiError.unavailable('Recipe adaptation needs an AI provider. Ask the administrator to set GEMINI_API_KEY or ANTHROPIC_API_KEY.', 'AI_NOT_CONFIGURED');
  const g = GOALS[goal];
  if (!g) throw ApiError.badRequest('Unknown adaptation goal');
  const request = String(note || '').trim().slice(0, 300);
  if (goal === 'custom' && !request) throw ApiError.badRequest('Describe how you want the recipe changed');

  const ctx = await buildContext(userId, prefs);
  const pantry = ctx.inventory
    .map((i) => ({ ...i, s: statusOf(i, prefs.expiryAlertDays) }))
    .sort((a, b) => (a.s.daysLeft ?? 999) - (b.s.daysLeft ?? 999))
    .slice(0, 40)
    .map((i) => `${i.name} (${i.quantity} ${i.unit}${i.s.status === 'expiring_soon' ? `, expires in ${i.s.daysLeft}d` : ''})`)
    .join('; ');

  const constraints = [
    `Diet: ${prefs.dietType}.`,
    prefs.allergies?.length ? `ALLERGIES - must never include: ${prefs.allergies.join(', ')}.` : null,
    prefs.dislikedIngredients?.length ? `Avoid disliked ingredients: ${prefs.dislikedIngredients.join(', ')}.` : null,
    `Keep ${recipe.servings} servings.`,
  ].filter(Boolean).join('\n');

  const content = `Original recipe (JSON):\n${JSON.stringify(recipeForPrompt(recipe))}\n\nGoal: ${g.ask || request}${goal !== 'custom' && request ? `\nAlso: ${request}` : ''}\n\nUser pantry: ${pantry || 'empty'}\n\nConstraints:\n${constraints}`;

  const raw = await llm.generateJSON({ system: SYSTEM, content, jsonSchema, zodSchema: outZ, effort: 'medium', maxTokens: 8000 });
  const r = raw.recipe;
  const baseTags = (recipe.tags || []).filter((t) => t !== 'adapted');
  const { doc, unmatched } = await buildRecipe({
    title: r.title,
    description: r.description,
    cuisine: r.cuisine || recipe.cuisine,
    mealTypes: r.meal_types,
    servings: r.servings,
    prepTime: r.prep_time_minutes,
    cookTime: r.cook_time_minutes,
    difficulty: r.difficulty,
    ingredients: r.ingredients,
    steps: r.steps,
    tags: [...new Set([...baseTags, ...r.tags.map((t) => t.toLowerCase()), 'adapted'])].slice(0, 10),
    substitutions: r.substitutions,
    imageUrl: recipe.imageUrl || '',
    source: 'ai',
  });

  // Never trust the model on safety or on the goal: verify with our own data.
  const check = checkConstraints(doc, prefs, ctx.catalog);
  if (!check.ok) throw new ApiError(422, `The adapted recipe was rejected because it ${check.reason}. Please try again.`, 'AI_CONSTRAINT_VIOLATION');
  if (goal === 'vegetarian' && !doc.diet?.vegetarian) throw new ApiError(422, 'The AI version still contains meat or fish, so it was rejected. Please try again.', 'AI_GOAL_NOT_MET');
  if (goal === 'vegan' && (!doc.diet?.vegan || unmatched.length)) throw new ApiError(422, 'The AI version could not be verified as vegan, so it was rejected. Please try again.', 'AI_GOAL_NOT_MET');

  const servings = recipe.servings;
  const before = facts(recipe, ctx, servings);
  const after = facts({ ...doc, _id: 'draft' }, ctx, servings);
  const analysis = scoreRecipe({ ...doc, _id: 'draft' }, ctx, { servings: doc.servings });

  const warnings = [];
  if (goal === 'cheaper' && before.costComplete && after.costComplete && after.fullCost >= before.fullCost) warnings.push('By our price database this version is not cheaper than the original.');
  if (goal === 'healthier' && after.calories > before.calories * 1.05) warnings.push('By our nutrition database this version has more calories per serving than the original.');
  if (goal === 'quicker' && after.totalTime >= before.totalTime) warnings.push('This version does not take less time than the original.');
  if (unmatched.length) warnings.push(`Nutrition and cost exclude ingredients not in our food database: ${unmatched.join(', ')}.`);

  return {
    goal,
    goalLabel: g.label,
    summary: raw.summary,
    changes: raw.changes,
    draft: doc,
    comparison: { before, after },
    analysis: { estimatedCost: analysis.estimatedCost, fullCost: analysis.fullCost, missing: analysis.missing, pantryMatch: analysis.pantryMatch },
    warnings,
  };
}

module.exports = { adapt, GOALS };
