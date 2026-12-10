const crypto = require('crypto');
const catalogService = require('./catalogService');
const { recipeNutrition, deriveDiet } = require('./nutritionService');
const { slugify } = require('../utils/text');
const { unitInfo } = require('../utils/units');

/**
 * Normalise a recipe payload (seed, user-created or AI-generated) into a Recipe document:
 * resolves catalog ingredient references, and derives nutrition, diet flags and allergens
 * from the ingredient database (never trusting values supplied by the client or the AI).
 */
async function buildRecipe(raw, { unique = true } = {}) {
  const catalog = await catalogService.load();
  const ingredients = raw.ingredients.map((l) => {
    const ing = catalogService.matchSync(catalog, l.name);
    return {
      ingredient: ing?._id,
      name: (ing?.name || l.name).toLowerCase().trim(),
      quantity: Number(l.quantity),
      unit: unitInfo(l.unit) ? String(l.unit).toLowerCase() : 'pc',
      optional: Boolean(l.optional),
      note: l.note || '',
    };
  });
  const nutrition = recipeNutrition(ingredients, raw.servings, catalog);
  const { diet, allergens } = deriveDiet(ingredients, catalog);
  const unmatched = ingredients.filter((l) => !l.ingredient).map((l) => l.name);
  const base = slugify(raw.title);
  return {
    doc: {
      ...raw,
      slug: unique ? `${base}-${crypto.randomBytes(3).toString('hex')}` : base,
      ingredients,
      nutrition: { calories: nutrition.calories, protein: nutrition.protein, carbs: nutrition.carbs, fat: nutrition.fat, fiber: nutrition.fiber, sugar: nutrition.sugar, completeness: nutrition.completeness },
      diet,
      allergens,
    },
    unmatched,
  };
}

/** Parse the compact seed ingredient line format: "200 g pasta | 1 pc eggs ?" */
function parseSeedLines(str) {
  return str.split('|').map((s) => s.trim()).filter(Boolean).map((s) => {
    const optional = /\?$/.test(s);
    const m = s.replace(/\s*\?$/, '').match(/^([\d.]+)\s+(\S+)\s+(.+)$/);
    if (!m) throw new Error(`Bad ingredient line: ${s}`);
    return { quantity: Number(m[1]), unit: m[2], name: m[3], optional };
  });
}

module.exports = { buildRecipe, parseSeedLines };
