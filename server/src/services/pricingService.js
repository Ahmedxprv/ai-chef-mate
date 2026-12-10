const { convert } = require('../utils/units');
const { round } = require('../utils/text');

/**
 * Price estimates come from the editable ingredient price database (Ingredient.price per
 * Ingredient.priceUnit, in the base currency) with optional per-user overrides.
 * They are ESTIMATES, never live grocery prices.
 */
function unitPrice(ing, prefs) {
  if (!ing) return null;
  const override = prefs?.priceOverrides?.get ? prefs.priceOverrides.get(String(ing._id)) : prefs?.priceOverrides?.[String(ing._id)];
  const base = override != null ? override : ing.price;
  return base == null ? null : base;
}

/** Estimated cost (user currency) of `quantity unit` of an ingredient; null when it cannot be converted. */
function costOf(quantity, unit, ing, prefs) {
  const price = unitPrice(ing, prefs);
  if (price == null || !quantity) return price == null ? null : 0;
  const qtyInPriceUnit = convert(quantity, unit, ing.priceUnit, ing);
  if (qtyInPriceUnit == null) return null;
  const rate = prefs?.currencyRate || 1;
  return round(qtyInPriceUnit * price * rate, 2);
}

module.exports = { unitPrice, costOf };
