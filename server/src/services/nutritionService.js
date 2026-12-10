const { toGrams } = require('../utils/units');
const { round } = require('../utils/text');
const catalogService = require('./catalogService');

const KEYS = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar'];
const emptyTotals = () => Object.fromEntries(KEYS.map((k) => [k, 0]));

/** Nutrition of a quantity of one ingredient. Returns null when data/conversion is missing. */
function nutritionFor(quantity, unit, ing) {
  if (!ing || !ing.nutritionPer100g || ing.nutritionPer100g.calories == null) return null;
  const grams = toGrams(quantity, unit, ing);
  if (grams == null) return null;
  const f = grams / 100;
  const out = { grams };
  for (const k of KEYS) out[k] = (ing.nutritionPer100g[k] || 0) * f;
  return out;
}

/**
 * Per-serving nutrition for a list of recipe ingredients.
 * completeness = share of ingredient lines with usable nutrition data, so the UI can flag
 * estimates that are missing data.
 */
function recipeNutrition(ingredients, servings, catalog) {
  const totals = emptyTotals();
  let known = 0;
  let counted = 0;
  const missing = [];
  for (const line of ingredients) {
    if (line.optional) continue;
    counted += 1;
    const ing = (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);
    const n = nutritionFor(line.quantity, line.unit, ing);
    if (!n) { missing.push(line.name); continue; }
    known += 1;
    for (const k of KEYS) totals[k] += n[k];
  }
  const s = Math.max(1, servings || 1);
  const perServing = Object.fromEntries(KEYS.map((k) => [k, round(totals[k] / s, k === 'calories' ? 0 : 1)]));
  return { ...perServing, completeness: counted ? round(known / counted, 2) : 0, missing };
}

/** Diet flags and allergens derived from the ingredient database. */
function deriveDiet(ingredients, catalog) {
  const diet = { vegetarian: true, vegan: true, pescatarian: true };
  const allergens = new Set();
  for (const line of ingredients) {
    if (line.optional) continue;
    const ing = (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);
    if (!ing) { diet.vegan = false; continue; } // unknown ingredient: do not claim vegan
    if (!ing.isVegetarian) diet.vegetarian = false;
    if (!ing.isVegan) diet.vegan = false;
    if (!ing.isPescatarianOk) diet.pescatarian = false;
    (ing.allergens || []).forEach((a) => allergens.add(a));
  }
  return { diet, allergens: [...allergens] };
}

/** Sum a list of nutrition-bearing objects. */
function sum(records) {
  const t = emptyTotals();
  for (const r of records) for (const k of KEYS) t[k] += Number(r[k]) || 0;
  return Object.fromEntries(KEYS.map((k) => [k, round(t[k], k === 'calories' ? 0 : 1)]));
}

module.exports = { KEYS, nutritionFor, recipeNutrition, deriveDiet, sum };
