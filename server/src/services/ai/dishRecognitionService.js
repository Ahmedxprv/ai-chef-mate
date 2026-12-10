/**
 * Dish photo -> recipe ("What's this dish?").
 *
 * The vision model identifies a prepared dish in a photo and reconstructs a home-cookable recipe
 * (ingredients with quantities, steps, timings). The result then goes through the SAME pipeline
 * as AI-generated recipes: zod validation -> catalogue matching -> nutrition / diet / allergens
 * computed from OUR database -> pantry match + estimated cost for this user.
 *
 * Unlike AI generation, a dish that conflicts with the user's diet or allergies is NOT rejected
 * (the photo is what it is) - the conflicts are returned as explicit warnings instead, and the
 * UI shows them prominently. Nothing is saved here; the user reviews and saves the draft.
 */
const { z } = require('zod');
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const { recipeZ, jsonSchema: recipeJsonSchema } = require('./aiRecipeService');
const { buildRecipe } = require('../recipeBuilder');
const { checkConstraints, buildContext, scoreRecipe } = require('../recommendationEngine');
const catalogService = require('../catalogService');

/** Clamp over-long model output into the schema's limits instead of failing the whole request. */
const cut = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v);
const take = (v, n) => (Array.isArray(v) ? v.slice(0, n) : v);
function clampOutput(d) {
  if (!d || typeof d !== 'object') return d;
  const out = { ...d, dish_name: cut(d.dish_name ?? '', 100), observations: cut(d.observations ?? '', 400), other_possibilities: take(d.other_possibilities ?? [], 3)?.map((x) => cut(x, 80)) };
  if (typeof out.confidence === 'number') out.confidence = Math.min(1, Math.max(0, out.confidence));
  const r = d.recipe;
  if (r && typeof r === 'object') {
    out.recipe = {
      ...r,
      title: cut(r.title, 100),
      description: cut(r.description, 400),
      cuisine: cut(r.cuisine, 40),
      servings: typeof r.servings === 'number' ? Math.min(12, Math.max(1, Math.round(r.servings))) : r.servings,
      prep_time_minutes: typeof r.prep_time_minutes === 'number' ? Math.round(r.prep_time_minutes) : r.prep_time_minutes,
      cook_time_minutes: typeof r.cook_time_minutes === 'number' ? Math.round(r.cook_time_minutes) : r.cook_time_minutes,
      ingredients: take(r.ingredients, 25),
      steps: take(r.steps, 15)?.map((x) => cut(x, 600)),
      tags: take(r.tags ?? [], 8)?.map((x) => cut(x, 30)),
      substitutions: take(r.substitutions ?? [], 8)?.map((x) => ({ ...x, alternatives: take(x?.alternatives ?? [], 4) })),
    };
  }
  return out;
}

const resultZ = z.preprocess(clampOutput, z.object({
  is_prepared_dish: z.boolean(),
  dish_name: z.string().max(100),
  confidence: z.number().min(0).max(1),
  other_possibilities: z.array(z.string().max(80)).max(3),
  observations: z.string().max(400),
  recipe: recipeZ.nullable(),
}));

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['is_prepared_dish', 'dish_name', 'confidence', 'other_possibilities', 'observations', 'recipe'],
  properties: {
    is_prepared_dish: { type: 'boolean', description: 'true only if the photo shows a cooked/prepared dish or drink' },
    dish_name: { type: 'string', description: 'Most likely common name of the dish, e.g. "Chicken Biryani"; empty if not a dish' },
    confidence: { type: 'number', description: '0-1, how sure you are about the dish identity' },
    other_possibilities: { type: 'array', items: { type: 'string' }, description: 'Up to 3 other dishes it could be' },
    observations: { type: 'string', description: 'One or two sentences on what is visible (components, garnish, texture) that led to the identification' },
    recipe: { anyOf: [recipeJsonSchema, { type: 'null' }], description: 'A faithful home-style recipe for this dish; null if not a dish' },
  },
};

const SYSTEM = `You are an expert chef and food analyst for a smart-kitchen app.
Look at the photo, identify the prepared dish, and write a realistic home-style recipe that reproduces it.
- Base the recipe on what is visible (main components, sauce colour, garnish) plus the standard way the dish is made.
- Give accurate quantities for the stated servings using only the allowed units. Use plain singular grocery names for ingredients (no preparation words).
- Mark garnishes and nice-to-have items as optional.
- If the photo does not show a prepared dish (e.g. raw groceries, a person, an object), set is_prepared_dish to false, dish_name to "", and recipe to null.
- Be honest about uncertainty in confidence; do not invent unusual ingredients you cannot justify.`;

/** Explain every conflict with the user's diet, allergies and dislikes (not just the first). */
function conflictsFor(doc, prefs, catalog) {
  const warnings = [];
  const diet = prefs?.dietType || 'omnivore';
  const dietKey = { vegan: 'isVegan', vegetarian: 'isVegetarian', pescatarian: 'isPescatarianOk' }[diet];
  if (dietKey && !doc.diet?.[diet]) {
    const offending = doc.ingredients
      .map((l) => ({ l, ing: l.ingredient ? catalog.byId.get(String(l.ingredient)) : null }))
      .filter(({ ing }) => ing && ing[dietKey] === false)
      .map(({ l }) => l.name);
    warnings.push({ type: 'diet', message: `Not ${diet}${offending.length ? `: contains ${offending.join(', ')}` : ''}.` });
  }
  // prefs may be a Mongoose document - spread would drop its fields, so copy what we need explicitly.
  const omni = { dietType: 'omnivore', allergies: prefs?.allergies || [], dislikedIngredients: prefs?.dislikedIngredients || [] };
  for (const line of doc.ingredients) {
    const r = checkConstraints({ diet: {}, ingredients: [{ ...line, optional: false }] }, omni, catalog);
    if (!r.ok) {
      const allergy = /allergy/.test(r.reason);
      warnings.push({ type: allergy ? 'allergy' : 'dislike', message: allergy ? `Contains ${line.name} - listed in your allergies.${line.optional ? ' It is optional, so you can leave it out.' : ''}` : `Contains ${line.name}, which you dislike.${line.optional ? ' It is optional.' : ''}` });
    }
  }
  return warnings;
}

async function analyze(userId, prefs, buffer, mimetype, opts = {}) {
  if (!llm.isConfigured()) throw ApiError.unavailable('Dish recognition needs an AI provider. Ask the administrator to set GEMINI_API_KEY or ANTHROPIC_API_KEY.', 'AI_NOT_CONFIGURED');
  const servings = opts.servings || prefs.householdSize || 2;
  const hint = opts.hint ? String(opts.hint).slice(0, 200) : '';

  const raw = await llm.generateJSON({
    system: SYSTEM,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mimetype, data: buffer.toString('base64') } },
      { type: 'text', text: `Identify this dish and give its recipe for ${servings} serving${servings > 1 ? 's' : ''}.${hint ? `\nThe user says: "${hint}" (use it if it fits what you see).` : ''}` },
    ],
    jsonSchema,
    zodSchema: resultZ,
    effort: 'medium',
    maxTokens: 8000,
  });

  if (!raw.is_prepared_dish || !raw.recipe) {
    return { isDish: false, dishName: '', confidence: raw.confidence, otherPossibilities: [], observations: raw.observations, draft: null, analysis: null, warnings: [] };
  }

  const r = raw.recipe;
  const { doc, unmatched } = await buildRecipe({
    title: r.title || raw.dish_name,
    description: r.description,
    cuisine: r.cuisine,
    mealTypes: r.meal_types,
    servings: r.servings,
    prepTime: r.prep_time_minutes,
    cookTime: r.cook_time_minutes,
    difficulty: r.difficulty,
    ingredients: r.ingredients,
    steps: r.steps,
    tags: [...new Set([...r.tags.map((t) => t.toLowerCase()), 'from-photo'])].slice(0, 10),
    substitutions: r.substitutions,
    source: 'ai',
  });

  const catalog = await catalogService.load();
  const ctx = await buildContext(userId, prefs);
  const analysis = scoreRecipe({ ...doc, _id: 'draft' }, ctx, { servings: doc.servings });

  const warnings = conflictsFor(doc, prefs, catalog).map((w) => ({ ...w, severity: w.type === 'allergy' ? 'critical' : 'warning' }));
  if (raw.confidence < 0.55) warnings.push({ type: 'uncertain', severity: 'info', message: 'The AI is not very sure which dish this is - check the name and ingredients before cooking.' });
  const unknown = unmatched.filter((n) => !/^(water|ice|hot water|cold water)$/i.test(n));
  if (unknown.length) warnings.push({ type: 'data', severity: 'info', message: `Nutrition and cost exclude ingredients not in our food database: ${unknown.join(', ')}.` });

  return {
    isDish: true,
    dishName: raw.dish_name || doc.title,
    confidence: Math.round(raw.confidence * 100) / 100,
    otherPossibilities: raw.other_possibilities,
    observations: raw.observations,
    draft: doc,
    analysis: { estimatedCost: analysis.estimatedCost, fullCost: analysis.fullCost, costComplete: analysis.costComplete, missing: analysis.missing, pantryMatch: analysis.pantryMatch, usesExpiring: analysis.usesExpiring },
    warnings,
  };
}

module.exports = { analyze };
