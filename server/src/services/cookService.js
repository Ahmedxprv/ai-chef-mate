const InventoryItem = require('../models/InventoryItem');
const NutritionRecord = require('../models/NutritionRecord');
const UserInteraction = require('../models/UserInteraction');
const Activity = require('../models/Activity');
const catalogService = require('./catalogService');
const { consumeItem, keyFor } = require('./inventoryService');
const { convert } = require('../utils/units');
const { startOfDay } = require('../utils/dates');
const { round } = require('../utils/text');
const { STAPLES } = require('./recommendationEngine');

/**
 * Record that a recipe was cooked:
 *  - deducts matching, non-expired inventory (soonest expiry first) -> consumption ledger,
 *  - logs a nutrition record for one person's serving x `servingsEaten`,
 *  - stores a "cook" interaction for personalisation.
 */
async function cookRecipe({ user, prefs, recipe, servings, mealType, deductInventory = true, logNutrition = true, date, mealPlanId, servingsEaten = 1 }) {
  const catalog = await catalogService.load();
  const batch = servings || prefs.householdSize || recipe.servings;
  const scale = batch / recipe.servings;
  const deducted = [];
  const notInKitchen = [];

  if (deductInventory) {
    const items = await InventoryItem.find({ user: user._id, quantity: { $gt: 0 }, $or: [{ expiryDate: null }, { expiryDate: { $gte: startOfDay() } }] }).sort({ expiryDate: 1 });
    const byKey = new Map();
    for (const it of items) {
      const ing = (it.ingredient && catalog.byId.get(String(it.ingredient))) || catalogService.matchSync(catalog, it.name);
      const k = keyFor(ing, it.name);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push({ it, ing });
    }
    for (const line of recipe.ingredients) {
      if (line.optional) continue;
      const ing = (line.ingredient && catalog.byId.get(String(line.ingredient))) || catalogService.matchSync(catalog, line.name);
      let need = line.quantity * scale;
      const entries = byKey.get(keyFor(ing, line.name)) || [];
      if (!entries.length) { if (!STAPLES.has(ing?.name || line.name)) notInKitchen.push(line.name); continue; }
      for (const { it } of entries) {
        if (need <= 0.0001 || it.quantity <= 0) continue;
        const availInLineUnit = convert(it.quantity, it.unit, line.unit, ing || {});
        if (availInLineUnit == null) continue;
        const take = Math.min(availInLineUnit, need);
        const takeInItemUnit = convert(take, line.unit, it.unit, ing || {});
        await consumeItem(it, { quantity: takeInItemUnit, action: 'consumed', recipe: recipe._id, prefs });
        deducted.push({ name: it.name, quantity: round(takeInItemUnit, 2), unit: it.unit });
        need -= take;
      }
    }
  }

  let record = null;
  if (logNutrition) {
    const n = recipe.nutrition || {};
    record = await NutritionRecord.create({
      user: user._id,
      date: date || new Date(),
      mealType: mealType || (recipe.mealTypes?.[0] ?? 'lunch'),
      recipe: recipe._id,
      name: recipe.title,
      servings: servingsEaten,
      calories: round((n.calories || 0) * servingsEaten, 0),
      protein: round((n.protein || 0) * servingsEaten, 1),
      carbs: round((n.carbs || 0) * servingsEaten, 1),
      fat: round((n.fat || 0) * servingsEaten, 1),
      fiber: round((n.fiber || 0) * servingsEaten, 1),
      isEstimated: true,
      dataCompleteness: n.completeness ?? 1,
      mealPlan: mealPlanId,
    });
  }

  await UserInteraction.create({ user: user._id, recipe: recipe._id, type: 'cook' });
  await Activity.log(user._id, 'recipe_cook', `Cooked ${recipe.title}${deducted.length ? ` and used ${deducted.length} kitchen item${deducted.length > 1 ? 's' : ''}` : ''}`, `/app/recipes/${recipe._id}`);
  return { deducted, notInKitchen, nutritionRecord: record };
}

module.exports = { cookRecipe };
