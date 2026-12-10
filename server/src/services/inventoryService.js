const InventoryItem = require('../models/InventoryItem');
const FoodConsumption = require('../models/FoodConsumption');
const { daysBetween, startOfDay } = require('../utils/dates');
const { convert } = require('../utils/units');
const { costOf } = require('./pricingService');
const catalogService = require('./catalogService');
const { round } = require('../utils/text');

/**
 * Status of an inventory item.
 *  expired       expiryDate before today
 *  expiring_soon expiryDate within `alertDays`
 *  low_stock     quantity at/below its threshold (or zero)
 *  fresh         otherwise
 * `flags` can hold several (e.g. expiring_soon + low_stock); `status` is the most urgent.
 */
function statusOf(item, alertDays = 3, now = new Date()) {
  const flags = [];
  let daysLeft = null;
  if (item.expiryDate) {
    daysLeft = daysBetween(now, item.expiryDate);
    if (daysLeft < 0) flags.push('expired');
    else if (daysLeft <= alertDays) flags.push('expiring_soon');
  }
  if (item.quantity <= 0 || (item.lowStockThreshold > 0 && item.quantity <= item.lowStockThreshold)) flags.push('low_stock');
  const status = flags.includes('expired') ? 'expired' : flags.includes('expiring_soon') ? 'expiring_soon' : flags.includes('low_stock') ? 'low_stock' : 'fresh';
  return { status, flags, daysLeft };
}

const decorate = (item, alertDays) => {
  const o = item.toObject ? item.toObject({ virtuals: true }) : { ...item };
  return { ...o, ...statusOf(o, alertDays) };
};

/** Non-expired, in-stock items - the only ones recommended for cooking. */
async function usableInventory(userId, now = new Date()) {
  return InventoryItem.find({
    user: userId,
    quantity: { $gt: 0 },
    $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }, { expiryDate: { $gte: startOfDay(now) } }],
  }).lean();
}

/**
 * Index inventory by catalog ingredient id (falling back to normalised name) so recipe lines
 * can be matched regardless of naming differences.
 */
function indexInventory(items, catalog) {
  const map = new Map();
  for (const it of items) {
    const ing = (it.ingredient && catalog.byId.get(String(it.ingredient))) || catalogService.matchSync(catalog, it.name);
    const key = ing ? `id:${ing._id}` : `name:${it.name}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ ...it, _ing: ing });
  }
  return map;
}

const keyFor = (ing, name) => (ing ? `id:${ing._id}` : `name:${String(name).toLowerCase()}`);

/** Quantity of an ingredient available (expressed in `unit`); null if not convertible. */
function availableQty(invIndex, ing, name, unit) {
  const entries = invIndex.get(keyFor(ing, name)) || [];
  let total = 0;
  let convertible = false;
  for (const e of entries) {
    const q = convert(e.quantity, e.unit, unit, ing || {});
    if (q != null) { total += q; convertible = true; }
  }
  return entries.length ? (convertible ? total : null) : 0;
}

/**
 * Deduct quantity of an inventory item and record it in the consumption ledger.
 * Items reaching zero are removed unless they are tracked staples (lowStockThreshold > 0).
 */
async function consumeItem(item, { quantity, unit, action = 'consumed', reason = '', recipe, prefs }) {
  const catalog = await catalogService.load();
  const ing = (item.ingredient && catalog.byId.get(String(item.ingredient))) || catalogService.matchSync(catalog, item.name);
  let qty = quantity == null ? item.quantity : Number(quantity);
  if (unit && unit !== item.unit) {
    const c = convert(qty, unit, item.unit, ing || {});
    if (c == null) throw Object.assign(new Error(`Cannot convert ${unit} to ${item.unit}`), { status: 400, code: 'UNIT_MISMATCH' });
    qty = c;
  }
  qty = Math.min(qty, item.quantity);
  const { status } = statusOf(item, prefs?.expiryAlertDays ?? 3);
  const entry = await FoodConsumption.create({
    user: item.user,
    inventoryItem: item._id,
    ingredient: ing?._id,
    name: item.name,
    category: item.category,
    quantity: round(qty, 3),
    unit: item.unit,
    action,
    estimatedValue: costOf(qty, item.unit, ing, prefs) || 0,
    rescued: action === 'consumed' && status === 'expiring_soon',
    recipe,
    reason,
  });
  item.quantity = round(item.quantity - qty, 3);
  let removed = false;
  if (item.quantity <= 0 && !(item.lowStockThreshold > 0)) {
    await item.deleteOne();
    removed = true;
  } else {
    item.quantity = Math.max(0, item.quantity);
    await item.save();
  }
  return { entry, removed, item };
}

module.exports = { statusOf, decorate, usableInventory, indexInventory, availableQty, keyFor, consumeItem };
