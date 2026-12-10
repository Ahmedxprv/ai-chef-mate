const Ingredient = require('../models/Ingredient');
const ApiError = require('../utils/ApiError');
const { ok } = require('../utils/response');
const { escapeRegex } = require('../utils/text');
const { addDays } = require('../utils/dates');
const catalogService = require('../services/catalogService');
const { SUPPORTED_UNITS } = require('../utils/units');

const PUBLIC_FIELDS = 'name aliases category defaultUnit price priceUnit nutritionPer100g allergens isVegetarian isVegan shelfLifeDays defaultStorage dataSource gramsPerPiece';

/** Autocomplete search over the food database. */
exports.search = async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const filter = q ? { $or: [{ name: { $regex: escapeRegex(q), $options: 'i' } }, { aliases: { $regex: escapeRegex(q), $options: 'i' } }] } : {};
  const items = await Ingredient.find(filter, PUBLIC_FIELDS).sort({ name: 1 }).limit(Math.min(100, Number(req.query.limit) || 20)).lean();
  ok(res, items);
};

/** Resolve a free-text name to a catalog ingredient and suggest category/unit/expiry. */
exports.match = async (req, res) => {
  const name = String(req.query.name || '').trim().slice(0, 80);
  if (!name) throw ApiError.badRequest('name is required');
  const ing = await catalogService.match(name);
  ok(res, ing ? {
    matched: true,
    ingredient: { _id: ing._id, name: ing.name, category: ing.category, defaultUnit: ing.defaultUnit, defaultStorage: ing.defaultStorage, shelfLifeDays: ing.shelfLifeDays },
    suggestedExpiry: addDays(new Date(), ing.shelfLifeDays || 7),
  } : { matched: false });
};

exports.get = async (req, res) => {
  const ing = await Ingredient.findById(req.params.id, PUBLIC_FIELDS).lean();
  if (!ing) throw ApiError.notFound('Ingredient not found');
  ok(res, ing);
};

exports.meta = async (req, res) => ok(res, { categories: Ingredient.CATEGORIES, units: SUPPORTED_UNITS, storage: ['fridge', 'freezer', 'pantry', 'counter'] });
