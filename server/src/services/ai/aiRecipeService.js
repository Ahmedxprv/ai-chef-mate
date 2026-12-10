/**
 * AI recipe generation with a strict validation pipeline:
 *   prompt (with user constraints) -> JSON-schema constrained output -> zod validation
 *   -> catalog matching -> nutrition/diet/allergen derivation from OUR database
 *   -> hard-constraint check (diet, allergies, dislikes) -> returned as an unsaved draft.
 * A draft that violates a constraint is rejected, never shown as safe.
 */
const { z } = require('zod');
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const { buildRecipe } = require('../recipeBuilder');
const { checkConstraints, buildContext, scoreRecipe } = require('../recommendationEngine');
const catalogService = require('../catalogService');
const { statusOf } = require('../inventoryService');
const { SUPPORTED_UNITS } = require('../../utils/units');

const recipeZ = z.object({
  title: z.string().min(3).max(100),
  description: z.string().min(10).max(400),
  cuisine: z.string().min(2).max(40),
  meal_types: z.array(z.enum(['breakfast', 'lunch', 'dinner', 'snack'])).min(1).max(4),
  servings: z.number().int().min(1).max(12),
  prep_time_minutes: z.number().int().min(0).max(600),
  cook_time_minutes: z.number().int().min(0).max(600),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  ingredients: z.array(z.object({
    name: z.string().min(2).max(60),
    quantity: z.number().positive().max(10000),
    unit: z.enum(SUPPORTED_UNITS),
    optional: z.boolean(),
  })).min(2).max(25),
  steps: z.array(z.string().min(5).max(600)).min(2).max(15),
  tags: z.array(z.string().max(30)).max(8),
  substitutions: z.array(z.object({ ingredient: z.string().max(60), alternatives: z.array(z.string().max(80)).max(4) })).max(8),
});

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'description', 'cuisine', 'meal_types', 'servings', 'prep_time_minutes', 'cook_time_minutes', 'difficulty', 'ingredients', 'steps', 'tags', 'substitutions'],
  properties: {
    title: { type: 'string' },
    description: { type: 'string', description: '1-2 appetising sentences' },
    cuisine: { type: 'string' },
    meal_types: { type: 'array', items: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] } },
    servings: { type: 'integer' },
    prep_time_minutes: { type: 'integer' },
    cook_time_minutes: { type: 'integer' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
    ingredients: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'quantity', 'unit', 'optional'],
        properties: {
          name: { type: 'string', description: 'Plain singular grocery name without preparation words, e.g. "onion", "chicken breast"' },
          quantity: { type: 'number' },
          unit: { type: 'string', enum: SUPPORTED_UNITS },
          optional: { type: 'boolean' },
        },
      },
    },
    steps: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
    substitutions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ingredient', 'alternatives'], properties: { ingredient: { type: 'string' }, alternatives: { type: 'array', items: { type: 'string' } } } } },
  },
};

async function generate(userId, prefs, opts = {}) {
  if (!llm.isConfigured()) throw ApiError.unavailable('AI recipe generation is not configured. Browse the recipe library or use the recommendation engine instead.', 'AI_NOT_CONFIGURED');
  const catalog = await catalogService.load();
  const ctx = await buildContext(userId, prefs);
  const pantry = ctx.inventory.map((i) => ({ ...i, s: statusOf(i, prefs.expiryAlertDays) }));
  pantry.sort((a, b) => (a.s.daysLeft ?? 999) - (b.s.daysLeft ?? 999));

  const focus = (opts.ingredients || []).map((s) => String(s).toLowerCase().trim()).filter(Boolean).slice(0, 15);
  const pantryList = opts.useInventory !== false
    ? pantry.slice(0, 40).map((i) => `${i.name} (${i.quantity} ${i.unit}${i.s.status === 'expiring_soon' ? `, expires in ${i.s.daysLeft}d` : ''})`).join('; ')
    : 'not provided';
  const perMeal = prefs.dailyBudget ? (prefs.dailyBudget / (prefs.mealsPerDay || 3)).toFixed(2) : null;

  const constraints = [
    `Diet: ${prefs.dietType}${prefs.dietType === 'vegetarian' ? ' (no meat or fish; eggs and dairy allowed)' : ''}.`,
    prefs.allergies?.length ? `ALLERGIES - must never include: ${prefs.allergies.join(', ')}.` : null,
    prefs.dislikedIngredients?.length ? `Avoid disliked ingredients: ${prefs.dislikedIngredients.join(', ')}.` : null,
    `Max total time: ${opts.maxTime || prefs.maxCookingTime} minutes.`,
    opts.cuisine ? `Cuisine: ${opts.cuisine}.` : prefs.favouriteCuisines?.length ? `Preferred cuisines: ${prefs.favouriteCuisines.join(', ')}.` : null,
    opts.mealType ? `Meal type: ${opts.mealType}.` : null,
    `Servings: ${opts.servings || prefs.householdSize || 2}.`,
    perMeal ? `Keep it affordable: aim for ingredients to buy costing under about ${perMeal} ${prefs.currency} per meal; prefer what is in the pantry.` : null,
    prefs.nutritionGoal !== 'maintain' ? `Nutrition goal: ${prefs.nutritionGoal.replace('_', ' ')}.` : null,
  ].filter(Boolean).join('\n');

  const content = `Create one home-cookable recipe.\n\nPantry: ${pantryList}\n${focus.length ? `Must feature: ${focus.join(', ')}\n` : ''}${opts.prioritiseExpiring !== false ? 'Prioritise pantry items that expire soonest.\n' : ''}${opts.notes ? `User notes: ${String(opts.notes).slice(0, 300)}\n` : ''}\nConstraints:\n${constraints}`;

  const raw = await llm.generateJSON({
    system: 'You are a professional recipe developer for a smart-kitchen app. Recipes must be realistic, safe and cookable at home with accurate quantities. Use metric or common kitchen units from the allowed list. Never include an ingredient the user is allergic to, and respect the diet exactly.',
    content,
    jsonSchema,
    zodSchema: recipeZ,
    effort: 'medium',
  });

  const { doc, unmatched } = await buildRecipe({
    title: raw.title,
    description: raw.description,
    cuisine: raw.cuisine,
    mealTypes: raw.meal_types,
    servings: raw.servings,
    prepTime: raw.prep_time_minutes,
    cookTime: raw.cook_time_minutes,
    difficulty: raw.difficulty,
    ingredients: raw.ingredients,
    steps: raw.steps,
    tags: raw.tags.map((t) => t.toLowerCase()),
    substitutions: raw.substitutions,
    source: 'ai',
  });

  // Never trust the model on safety: re-check with our own rules and data.
  const check = checkConstraints(doc, prefs, catalog);
  if (!check.ok) throw new ApiError(422, `The generated recipe was rejected because it ${check.reason}. Please try again.`, 'AI_CONSTRAINT_VIOLATION');
  if (prefs.dietType === 'vegan' && unmatched.length) throw new ApiError(422, 'The generated recipe used ingredients we could not verify as vegan. Please try again.', 'AI_CONSTRAINT_VIOLATION');

  const analysis = scoreRecipe({ ...doc, _id: 'draft' }, ctx, { servings: doc.servings });
  return {
    draft: doc,
    analysis: { estimatedCost: analysis.estimatedCost, fullCost: analysis.fullCost, missing: analysis.missing, pantryMatch: analysis.pantryMatch, usesExpiring: analysis.usesExpiring },
    warnings: unmatched.length ? [`Nutrition and cost exclude ingredients not in our food database: ${unmatched.join(', ')}.`] : [],
  };
}

module.exports = { generate, recipeZ, jsonSchema };
