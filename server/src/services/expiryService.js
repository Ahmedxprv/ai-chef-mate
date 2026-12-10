const InventoryItem = require('../models/InventoryItem');
const Notification = require('../models/Notification');
const UserPreference = require('../models/UserPreference');
const User = require('../models/User');
const { statusOf } = require('./inventoryService');
const { isoDate } = require('../utils/dates');
const env = require('../config/env');

/** Create a notification once per dedupeKey (duplicate inserts are ignored). */
async function notifyOnce(user, data) {
  try {
    await Notification.updateOne({ user, dedupeKey: data.dedupeKey }, { $setOnInsert: { user, ...data } }, { upsert: true });
  } catch (e) {
    if (e.code !== 11000) throw e;
  }
}

/**
 * Scan one user's kitchen and raise expiry / expired / low-stock notifications.
 * Idempotent: dedupe keys include the item id and the relevant date or quantity.
 */
async function scanUser(userId) {
  const prefs = await UserPreference.forUser(userId);
  const alertDays = prefs.expiryAlertDays ?? 3;
  const items = await InventoryItem.find({ user: userId }).lean();
  const counts = { expiring: 0, expired: 0, lowStock: 0 };
  for (const item of items) {
    const s = statusOf(item, alertDays);
    if (s.status === 'expiring_soon' && prefs.notifications?.expiry !== false) {
      counts.expiring += 1;
      const when = s.daysLeft === 0 ? 'today' : s.daysLeft === 1 ? 'tomorrow' : `in ${s.daysLeft} days`;
      await notifyOnce(userId, {
        type: 'expiry',
        title: `${cap(item.name)} expires ${when}`,
        message: `Use your ${item.name} (${item.quantity} ${item.unit}) soon. We've found recipes that use it.`,
        link: '/app/waste',
        dedupeKey: `expiry:${item._id}:${isoDate(item.expiryDate)}:${s.daysLeft <= 1 ? 'urgent' : 'soon'}`,
      });
    } else if (s.status === 'expired' && prefs.notifications?.expiry !== false) {
      counts.expired += 1;
      await notifyOnce(userId, {
        type: 'expired',
        title: `${cap(item.name)} has expired`,
        message: `Your ${item.name} passed its expiry date. Check it and record it as discarded if it is no longer safe to eat.`,
        link: '/app/inventory?status=expired',
        dedupeKey: `expired:${item._id}:${isoDate(item.expiryDate)}`,
      });
    }
    if (s.flags.includes('low_stock') && prefs.notifications?.lowStock !== false) {
      counts.lowStock += 1;
      await notifyOnce(userId, {
        type: 'low_stock',
        title: `Running low on ${item.name}`,
        message: `Only ${item.quantity} ${item.unit} of ${item.name} left. Add it to your shopping list?`,
        link: '/app/grocery',
        dedupeKey: `low:${item._id}:${item.quantity}`,
      });
    }
  }
  await User.updateOne({ _id: userId }, { lastExpiryScanAt: new Date() });
  return counts;
}

/** Scan if the last scan is older than `minutes` (used on dashboard / notification fetch). */
async function scanIfStale(user, minutes = 30) {
  if (user.lastExpiryScanAt && Date.now() - new Date(user.lastExpiryScanAt).getTime() < minutes * 60000) return null;
  return scanUser(user._id);
}

let timer = null;
/** Background scheduler: periodically scans every user who has inventory. */
function startScheduler() {
  if (env.isTest || timer) return;
  const run = async () => {
    try {
      const userIds = await InventoryItem.distinct('user');
      for (const id of userIds) await scanUser(id);
    } catch (e) {
      console.error('[expiry-scheduler]', e.message);
    }
  };
  timer = setInterval(run, env.expiryScanIntervalMinutes * 60000);
  timer.unref();
  setTimeout(run, 5000).unref();
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

module.exports = { scanUser, scanIfStale, startScheduler, notifyOnce };
