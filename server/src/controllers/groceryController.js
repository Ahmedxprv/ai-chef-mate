const GroceryList = require('../models/GroceryList');
const MealPlan = require('../models/MealPlan');
const UserPreference = require('../models/UserPreference');
const Expense = require('../models/Expense');
const InventoryItem = require('../models/InventoryItem');
const Activity = require('../models/Activity');
const ApiError = require('../utils/ApiError');
const { ok, created, paginate, pageMeta } = require('../utils/response');
const { itemsFromPlan } = require('../services/groceryService');
const catalogService = require('../services/catalogService');
const { costOf } = require('../services/pricingService');
const { createItem } = require('./inventoryController');
const { addDays } = require('../utils/dates');

async function findOwned(req) {
  const list = await GroceryList.findOne({ _id: req.params.id, user: req.user._id });
  if (!list) throw ApiError.notFound('Shopping list not found');
  return list;
}

async function enrichManual(item, prefs) {
  const ing = await catalogService.match(item.name);
  return {
    ...item,
    ingredient: ing?._id,
    category: item.category || ing?.category || 'other',
    estimatedCost: item.estimatedCost ?? (costOf(item.quantity, item.unit, ing, prefs) || 0),
    manual: true,
  };
}

exports.list = async (req, res) => {
  const p = paginate(req.query);
  const filter = { user: req.user._id };
  if (['active', 'completed', 'archived'].includes(req.query.status)) filter.status = req.query.status;
  const [items, total] = await Promise.all([GroceryList.find(filter).sort({ updatedAt: -1 }).skip(p.skip).limit(p.limit), GroceryList.countDocuments(filter)]);
  ok(res, items, { meta: pageMeta(p, total) });
};

exports.get = async (req, res) => ok(res, await findOwned(req));

exports.create = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const items = [];
  for (const i of req.body.items || []) items.push(await enrichManual(i, prefs));
  const list = await GroceryList.create({ user: req.user._id, name: req.body.name || 'Shopping list', items, currency: prefs.currency });
  created(res, list, 'Shopping list created');
};

exports.fromPlan = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const plan = await MealPlan.findOne({ _id: req.body.mealPlanId, user: req.user._id });
  if (!plan) throw ApiError.notFound('Meal plan not found');
  const items = await itemsFromPlan(plan, req.user._id, prefs);
  const list = await GroceryList.create({ user: req.user._id, name: req.body.name || `Groceries - ${plan.name}`, mealPlan: plan._id, items, currency: prefs.currency });
  await Activity.log(req.user._id, 'grocery_create', `Created a shopping list with ${items.length} items from "${plan.name}"`, `/app/grocery/${list._id}`);
  created(res, list, items.length ? `Shopping list created with ${items.length} items` : 'You already have everything for this plan!');
};

exports.update = async (req, res) => {
  const list = await findOwned(req);
  if (req.body.name) list.name = req.body.name;
  if (req.body.status) { list.status = req.body.status; list.completedAt = req.body.status === 'completed' ? new Date() : undefined; }
  await list.save();
  ok(res, list, { message: 'Shopping list updated' });
};

exports.remove = async (req, res) => {
  const list = await findOwned(req);
  await list.deleteOne();
  ok(res, { id: list._id }, { message: 'Shopping list deleted' });
};

exports.addItem = async (req, res) => {
  const list = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const existing = list.items.find((i) => i.name === req.body.name && i.unit === req.body.unit && !i.purchased);
  if (existing) existing.quantity += req.body.quantity;
  else list.items.push(await enrichManual(req.body, prefs));
  await list.save();
  created(res, list, 'Item added');
};

/**
 * Update an item. Marking it purchased logs an expense and (by default) adds it to the kitchen
 * inventory; un-marking reverses both.
 */
exports.updateItem = async (req, res) => {
  const list = await findOwned(req);
  const item = list.items.id(req.params.itemId);
  if (!item) throw ApiError.notFound('Item not found');
  const { purchased, addToInventory = true, ...rest } = req.body;
  Object.assign(item, rest);
  if (rest.quantity !== undefined && rest.estimatedCost === undefined && !item.manual) {
    const prefs = await UserPreference.forUser(req.user._id);
    const ing = await catalogService.match(item.name);
    item.estimatedCost = costOf(item.quantity, item.unit, ing, prefs) || 0;
  }
  let inventoryItem = null;
  if (purchased !== undefined && purchased !== item.purchased) {
    item.purchased = purchased;
    item.purchasedAt = purchased ? new Date() : undefined;
    const ref = `groc:${item._id}`;
    if (purchased) {
      await Expense.updateOne({ user: req.user._id, ref }, { $setOnInsert: { user: req.user._id, ref, amount: item.estimatedCost || 0, source: 'grocery', description: item.name, category: item.category, estimated: true, date: new Date() } }, { upsert: true });
      if (addToInventory) {
        const [prefs, catalog] = await Promise.all([UserPreference.forUser(req.user._id), catalogService.load()]);
        const ing = catalogService.matchSync(catalog, item.name);
        inventoryItem = await createItem(req.user._id, {
          name: item.name, quantity: item.quantity, unit: item.unit, category: item.category, source: 'grocery',
          expiryDate: ing?.shelfLifeDays ? addDays(new Date(), ing.shelfLifeDays) : undefined, notes: `From shopping list "${list.name}" (estimated expiry)`,
        }, prefs, catalog);
        item.inventoryItem = inventoryItem._id;
      }
    } else {
      await Expense.deleteOne({ user: req.user._id, ref });
      if (item.inventoryItem) {
        await InventoryItem.deleteOne({ _id: item.inventoryItem, user: req.user._id });
        item.inventoryItem = undefined;
      }
    }
  }
  if (list.items.length && list.items.every((i) => i.purchased) && list.status === 'active') { list.status = 'completed'; list.completedAt = new Date(); }
  if (list.status === 'completed' && list.items.some((i) => !i.purchased)) { list.status = 'active'; list.completedAt = undefined; }
  await list.save();
  ok(res, { list, inventoryItem }, { message: purchased === true ? 'Purchased and added to your kitchen' : purchased === false ? 'Marked as not purchased' : 'Item updated' });
};

exports.removeItem = async (req, res) => {
  const list = await findOwned(req);
  const item = list.items.id(req.params.itemId);
  if (!item) throw ApiError.notFound('Item not found');
  item.deleteOne();
  await list.save();
  ok(res, list, { message: 'Item removed' });
};
