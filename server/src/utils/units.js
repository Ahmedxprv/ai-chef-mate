/**
 * Unit conversion. Every quantity is reduced to a base unit of one of three
 * dimensions: mass (g), volume (ml) or count (pc). Cross-dimension conversion
 * (e.g. 2 eggs -> grams) uses per-ingredient data from the catalog:
 *   gramsPerPiece  - average weight of one piece
 *   densityGPerMl  - grams per millilitre (defaults to 1 for liquids)
 */
const UNITS = {
  g: { dim: 'mass', f: 1 }, gram: { dim: 'mass', f: 1 }, grams: { dim: 'mass', f: 1 },
  kg: { dim: 'mass', f: 1000 }, mg: { dim: 'mass', f: 0.001 },
  oz: { dim: 'mass', f: 28.35 }, lb: { dim: 'mass', f: 453.6 },
  ml: { dim: 'volume', f: 1 }, l: { dim: 'volume', f: 1000 }, litre: { dim: 'volume', f: 1000 }, liter: { dim: 'volume', f: 1000 },
  cup: { dim: 'volume', f: 240 }, cups: { dim: 'volume', f: 240 },
  tbsp: { dim: 'volume', f: 15 }, tsp: { dim: 'volume', f: 5 },
  pc: { dim: 'count', f: 1 }, pcs: { dim: 'count', f: 1 }, piece: { dim: 'count', f: 1 }, pieces: { dim: 'count', f: 1 },
  dozen: { dim: 'count', f: 12 }, clove: { dim: 'count', f: 1 }, cloves: { dim: 'count', f: 1 },
  slice: { dim: 'count', f: 1 }, slices: { dim: 'count', f: 1 }, pack: { dim: 'count', f: 1 }, bunch: { dim: 'count', f: 1 },
  can: { dim: 'count', f: 1 },
};

const SUPPORTED_UNITS = ['g', 'kg', 'mg', 'oz', 'lb', 'ml', 'l', 'cup', 'tbsp', 'tsp', 'pc', 'dozen', 'clove', 'slice', 'pack', 'bunch', 'can'];
const BASE = { mass: 'g', volume: 'ml', count: 'pc' };

const unitInfo = (unit) => UNITS[String(unit || '').toLowerCase().trim()] || null;

/** Convert to the base unit of the unit's own dimension. */
function toBase(quantity, unit) {
  const info = unitInfo(unit);
  if (!info) return null;
  return { value: Number(quantity) * info.f, dim: info.dim, unit: BASE[info.dim] };
}

/** Convert a quantity to grams using ingredient catalog hints. Returns null if impossible. */
function toGrams(quantity, unit, ing = {}) {
  const b = toBase(quantity, unit);
  if (!b) return null;
  if (b.dim === 'mass') return b.value;
  if (b.dim === 'volume') return b.value * (ing.densityGPerMl || 1);
  if (b.dim === 'count') return ing.gramsPerPiece ? b.value * ing.gramsPerPiece : null;
  return null;
}

/**
 * Convert a quantity into a target unit (possibly a different dimension).
 * Returns null when there is not enough information to convert.
 */
function convert(quantity, fromUnit, toUnit, ing = {}) {
  const from = unitInfo(fromUnit);
  const to = unitInfo(toUnit);
  if (!from || !to) return null;
  if (from.dim === to.dim) return (Number(quantity) * from.f) / to.f;
  const grams = toGrams(quantity, fromUnit, ing);
  if (grams == null) return null;
  if (to.dim === 'mass') return grams / to.f;
  if (to.dim === 'volume') return grams / (ing.densityGPerMl || 1) / to.f;
  if (to.dim === 'count') return ing.gramsPerPiece ? grams / ing.gramsPerPiece / to.f : null;
  return null;
}

/** Pick a human-friendly unit for display, e.g. 1500 g -> 1.5 kg */
function prettify(quantity, unit) {
  const b = toBase(quantity, unit);
  if (!b) return { quantity, unit };
  if (b.dim === 'mass' && b.value >= 1000) return { quantity: +(b.value / 1000).toFixed(2), unit: 'kg' };
  if (b.dim === 'volume' && b.value >= 1000) return { quantity: +(b.value / 1000).toFixed(2), unit: 'l' };
  return { quantity: +Number(quantity).toFixed(2), unit };
}

module.exports = { UNITS, SUPPORTED_UNITS, BASE, unitInfo, toBase, toGrams, convert, prettify };
