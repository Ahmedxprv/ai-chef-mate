const InventoryItem = require('../models/InventoryItem');
const UserPreference = require('../models/UserPreference');
const Expense = require('../models/Expense');
const Activity = require('../models/Activity');
const ApiError = require('../utils/ApiError');
const { ok, created, pageMeta } = require('../utils/response');
const { escapeRegex } = require('../utils/text');
const catalogService = require('../services/catalogService');
const { decorate, consumeItem } = require('../services/inventoryService');
const { costOf } = require('../services/pricingService');
const { uploadImage } = require('../services/storageService');

const STATUS_ORDER = { expired: 0, expiring_soon: 1, low_stock: 2, fresh: 3 };

async function findOwned(req) {
  const item = await InventoryItem.findOne({ _id: req.params.id, user: req.user._id });
  if (!item) throw ApiError.notFound('Inventory item not found');
  return item;
}

/** Shared create logic (manual add, bulk save from recognition, grocery purchase). */
async function createItem(userId, data, prefs, catalog) {
  const ing = catalogService.matchSync(catalog, data.name);
  const item = await InventoryItem.create({
    ...data,
    user: userId,
    ingredient: ing?._id,
    category: data.category || ing?.category || 'other',
    storageLocation: data.storageLocation || ing?.defaultStorage || 'pantry',
    initialQuantity: data.quantity,
  });
  const amount = data.cost != null ? data.cost : costOf(data.quantity, data.unit, ing, prefs);
  if (amount && data.source !== 'grocery') {
    await Expense.create({ user: userId, amount, date: item.purchaseDate, source: 'inventory', description: item.name, category: item.category, estimated: data.cost == null, ref: `inv:${item._id}` });
  }
  return item;
}

exports.createItem = createItem;

exports.list = async (req, res) => {
  const q = req.validatedQuery;
  const prefs = await UserPreference.forUser(req.user._id);
  const filter = { user: req.user._id };
  if (q.search) filter.name = { $regex: escapeRegex(q.search), $options: 'i' };
  if (q.category) filter.category = q.category;
  if (q.storage) filter.storageLocation = q.storage;
  // Status depends on "today", so it is computed per item; kitchen inventories are small.
  let items = (await InventoryItem.find(filter).lean({ virtuals: true })).map((i) => decorate(i, prefs.expiryAlertDays));
  if (q.status) items = items.filter((i) => (q.status === 'low_stock' ? i.flags.includes('low_stock') : i.status === q.status));
  const far = new Date(8640000000000000);
  const sorters = {
    expiry: (a, b) => (a.expiryDate ? new Date(a.expiryDate) : far) - (b.expiryDate ? new Date(b.expiryDate) : far) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    name: (a, b) => a.name.localeCompare(b.name),
    recent: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    quantity: (a, b) => a.quantity - b.quantity,
  };
  items.sort(sorters[q.sort]);
  const total = items.length;
  const start = (q.page - 1) * q.limit;
  ok(res, items.slice(start, start + q.limit), { meta: pageMeta(q, total) });
};

exports.summary = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const items = (await InventoryItem.find({ user: req.user._id }).lean()).map((i) => decorate(i, prefs.expiryAlertDays));
  const byCategory = {};
  const byStorage = {};
  items.forEach((i) => { byCategory[i.category] = (byCategory[i.category] || 0) + 1; byStorage[i.storageLocation] = (byStorage[i.storageLocation] || 0) + 1; });
  ok(res, {
    total: items.length,
    fresh: items.filter((i) => i.status === 'fresh').length,
    expiringSoon: items.filter((i) => i.status === 'expiring_soon').length,
    expired: items.filter((i) => i.status === 'expired').length,
    lowStock: items.filter((i) => i.flags.includes('low_stock')).length,
    byCategory,
    byStorage,
    alertDays: prefs.expiryAlertDays,
  });
};

exports.get = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  ok(res, decorate(await findOwned(req), prefs.expiryAlertDays));
};

exports.create = async (req, res) => {
  const [prefs, catalog] = await Promise.all([UserPreference.forUser(req.user._id), catalogService.load()]);
  const item = await createItem(req.user._id, req.body, prefs, catalog);
  await Activity.log(req.user._id, 'inventory_add', `Added ${item.quantity} ${item.unit} ${item.name} to your kitchen`, '/app/inventory');
  created(res, decorate(item, prefs.expiryAlertDays), 'Ingredient added');
};

exports.bulkCreate = async (req, res) => {
  const [prefs, catalog] = await Promise.all([UserPreference.forUser(req.user._id), catalogService.load()]);
  const items = [];
  for (const data of req.body.items) items.push(await createItem(req.user._id, data, prefs, catalog));
  await Activity.log(req.user._id, 'inventory_add', `Added ${items.length} ingredient${items.length > 1 ? 's' : ''} to your kitchen`, '/app/inventory');
  created(res, items.map((i) => decorate(i, prefs.expiryAlertDays)), `${items.length} ingredients added`);
};

exports.update = async (req, res) => {
  const item = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  if (req.body.name && req.body.name !== item.name) {
    const ing = await catalogService.match(req.body.name);
    item.ingredient = ing?._id;
  }
  Object.assign(item, req.body);
  await item.save();
  ok(res, decorate(item, prefs.expiryAlertDays), { message: 'Ingredient updated' });
};

exports.remove = async (req, res) => {
  const item = await findOwned(req);
  await item.deleteOne();
  ok(res, { id: item._id }, { message: 'Ingredient removed' });
};

exports.consume = async (req, res) => {
  const item = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const result = await consumeItem(item, { ...req.body, action: 'consumed', prefs });
  await Activity.log(req.user._id, 'inventory_consume', `Used ${result.entry.quantity} ${result.entry.unit} ${item.name}`, '/app/inventory');
  ok(res, { removed: result.removed, item: result.removed ? null : decorate(result.item, prefs.expiryAlertDays), entry: result.entry }, { message: 'Usage recorded' });
};

exports.discard = async (req, res) => {
  const item = await findOwned(req);
  const prefs = await UserPreference.forUser(req.user._id);
  const isExpired = item.expiryDate && item.expiryDate < new Date();
  const result = await consumeItem(item, { quantity: req.body.quantity, action: req.body.action || (isExpired ? 'expired' : 'discarded'), reason: req.body.reason, prefs });
  await Activity.log(req.user._id, 'inventory_discard', `Recorded ${item.name} as ${result.entry.action}`, '/app/waste');
  ok(res, { removed: result.removed, item: result.removed ? null : decorate(result.item, prefs.expiryAlertDays), entry: result.entry }, { message: 'Waste recorded' });
};

exports.uploadImage = async (req, res) => {
  const { url, provider } = await uploadImage(req.file.buffer, req.file.mimetype, 'inventory');
  created(res, { url, provider }, 'Image uploaded');
};
