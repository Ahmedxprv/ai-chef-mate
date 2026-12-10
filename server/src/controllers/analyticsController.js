const UserPreference = require('../models/UserPreference');
const FoodConsumption = require('../models/FoodConsumption');
const { ok, paginate, pageMeta } = require('../utils/response');
const analytics = require('../services/analyticsService');

exports.overview = async (req, res) => {
  const months = [3, 6, 12].includes(Number(req.query.months)) ? Number(req.query.months) : 6;
  const prefs = await UserPreference.forUser(req.user._id);
  ok(res, await analytics.overview(req.user._id, prefs, months));
};

/** Food waste page: waste summary + the consumption / waste ledger. */
exports.waste = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const summary = await analytics.wasteSummary(req.user._id, 6);
  ok(res, { ...summary, currency: prefs.currency });
};

exports.ledger = async (req, res) => {
  const p = paginate(req.query);
  const filter = { user: req.user._id };
  if (['consumed', 'discarded', 'expired'].includes(req.query.action)) filter.action = req.query.action;
  const [items, total] = await Promise.all([FoodConsumption.find(filter).sort({ date: -1 }).skip(p.skip).limit(p.limit).populate('recipe', 'title').lean(), FoodConsumption.countDocuments(filter)]);
  ok(res, items, { meta: pageMeta(p, total) });
};
