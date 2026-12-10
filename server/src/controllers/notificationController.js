const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const { ok, paginate, pageMeta } = require('../utils/response');
const { scanIfStale } = require('../services/expiryService');

exports.list = async (req, res) => {
  await scanIfStale(req.user, 15);
  const p = paginate(req.query);
  const filter = { user: req.user._id };
  if (req.query.unread === 'true') filter.read = false;
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  ok(res, items, { meta: { ...pageMeta(p, total), unread } });
};

exports.unreadCount = async (req, res) => {
  await scanIfStale(req.user, 15);
  ok(res, { unread: await Notification.countDocuments({ user: req.user._id, read: false }) });
};

exports.markRead = async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { read: true }, { new: true });
  if (!n) throw ApiError.notFound('Notification not found');
  ok(res, n);
};

exports.markAllRead = async (req, res) => {
  const r = await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  ok(res, { updated: r.modifiedCount }, { message: 'All caught up' });
};

exports.remove = async (req, res) => {
  const n = await Notification.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!n) throw ApiError.notFound('Notification not found');
  ok(res, { id: n._id });
};
