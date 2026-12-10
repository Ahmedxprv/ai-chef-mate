const Recipe = require('../models/Recipe');
const catalogService = require('./catalogService');
const { usableInventory, indexInventory, availableQty } = require('./inventoryService');
const { costOf } = require('./pricingService');
const { STAPLES } = require('./recommendationEngine');
const { convert, toBase, prettify } = require('../utils/units');
const { round } = require('../utils/text');

/**
 * Turn a meal plan into a shopping list:
 *  1. sum required quantities per ingredient across all planned (not cooked/skipped) meals,
 *     converted to one comparable unit per ingredient;
 *  2. subtract what is already in the kitchen (non-expired stock only);
 *  3. price the remainder with the price database.
 * Ingredients already available in sufficient quantity are not added.
 */
async function itemsFromPlan(plan, userId, prefs) {
  const catalog = await catalogService.load();
  const inv = indexInventory(await usableInventory(userId), catalog);
  const ids = plan.days.flatMap((d) => d.meals.filter((m) => m.status === 'planned').map((m) => m.recipe));
  const recipes = new Map((await Recipe.find({ _id: { $in: ids } }).lean()).map((r) => [String(r._id), r]));

  const need = new Map(); // key -> { ing, name, unit, quantity, category }
  for (const day of plan.days) {
    for (const meal of day.meals) {
      if (meal.status !== 'planned') continue;
      const r = recipes.get(String(meal.recipe));
      if (!r) continue;
      const scale = (meal.servings || r.servings) / r.servings;
      for (const line of r.ingredients) {
        if (line.optional) continue;
        const ing = (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);
        if (STAPLES.has(ing?.name || line.name)) continue;
        const key = ing ? `id:${ing._id}` : `name:${line.name}`;
        const qty = line.quantity * scale;
        const cur = need.get(key);
        if (!cur) {
          // aggregate in the ingredient's default unit when possible
          const unit = ing?.defaultUnit && convert(qty, line.unit, ing.defaultUnit, ing) != null ? ing.defaultUnit : line.unit;
          need.set(key, { ing, name: ing?.name || line.name, unit, quantity: convert(qty, line.unit, unit, ing || {}) ?? qty, category: ing?.category || 'other' });
        } else {
          const add = convert(qty, line.unit, cur.unit, ing || {});
          cur.quantity += add ?? 0;
        }
      }
    }
  }

  const items = [];
  for (const n of need.values()) {
    const have = availableQty(inv, n.ing, n.name, n.unit) || 0;
    let short = n.quantity - have;
    if (short <= 0.0001) continue;
    // round up count units, keep 2 decimals otherwise
    const b = toBase(1, n.unit);
    if (b?.dim === 'count') short = Math.ceil(short - 0.05);
    const pretty = prettify(short, n.unit);
    const qty = niceQty(pretty.quantity, pretty.unit);
    items.push({
      ingredient: n.ing?._id,
      name: n.name,
      category: n.category,
      quantity: qty,
      unit: pretty.unit,
      estimatedCost: costOf(qty, pretty.unit, n.ing, prefs) || 0,
      manual: false,
    });
  }
  items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  return items;
}

/** Shopping-friendly rounding: 133.33 ml -> 135 ml, 0.333 kg -> 0.35 kg. Always rounds up. */
function niceQty(q, unit) {
  if (['g', 'ml'].includes(unit)) return q >= 100 ? Math.ceil(q / 5) * 5 : Math.ceil(q);
  if (['kg', 'l'].includes(unit)) return Math.ceil(q * 20) / 20;
  return Math.ceil(q * 4) / 4;
}

module.exports = { itemsFromPlan, niceQty };
