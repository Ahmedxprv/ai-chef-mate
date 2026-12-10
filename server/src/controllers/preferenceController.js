const UserPreference = require('../models/UserPreference');
const Ingredient = require('../models/Ingredient');
const ApiError = require('../utils/ApiError');
const { ok } = require('../utils/response');
const { escapeRegex } = require('../utils/text');
const env = require('../config/env');

exports.get = async (req, res) => ok(res, await UserPreference.forUser(req.user._id));

exports.update = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const { nutritionTargets, notifications, ...rest } = req.body;
  Object.assign(prefs, rest);
  if (nutritionTargets) prefs.nutritionTargets = { ...prefs.nutritionTargets.toObject(), ...nutritionTargets };
  if (notifications) prefs.notifications = { ...prefs.notifications.toObject(), ...notifications };
  await prefs.save();
  ok(res, prefs, { message: 'Preferences saved' });
};

/** Editable price database: catalog prices with the user's overrides applied. */
exports.listPrices = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const filter = {};
  if (req.query.search) filter.name = { $regex: escapeRegex(String(req.query.search).slice(0, 60)), $options: 'i' };
  if (req.query.category) filter.category = String(req.query.category);
  const items = await Ingredient.find(filter, 'name category price priceUnit').sort({ category: 1, name: 1 }).lean();
  const rate = prefs.currencyRate || 1;
  ok(res, {
    baseCurrency: env.prices.baseCurrency,
    currency: prefs.currency,
    currencyRate: rate,
    note: 'Prices are editable estimates, not live grocery prices.',
    items: items.map((i) => {
      const override = prefs.priceOverrides.get(String(i._id));
      return { _id: i._id, name: i.name, category: i.category, priceUnit: i.priceUnit, defaultPrice: i.price, override: override ?? null, effectivePrice: Math.round((override ?? i.price) * rate * 100) / 100 };
    }),
  });
};

exports.setPrice = async (req, res) => {
  const ing = await Ingredient.findById(req.params.ingredientId);
  if (!ing) throw ApiError.notFound('Ingredient not found');
  const prefs = await UserPreference.forUser(req.user._id);
  // Overrides are entered in the user's currency and stored in base currency
  if (req.body.price == null) prefs.priceOverrides.delete(String(ing._id));
  else prefs.priceOverrides.set(String(ing._id), req.body.price / (prefs.currencyRate || 1));
  await prefs.save();
  ok(res, { ingredientId: ing._id, override: prefs.priceOverrides.get(String(ing._id)) ?? null }, { message: req.body.price == null ? 'Price reset to default' : 'Price updated' });
};
