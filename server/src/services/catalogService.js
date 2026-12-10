const Ingredient = require('../models/Ingredient');
const { normalizeName, singular } = require('../utils/text');

/**
 * In-memory index of the ingredient catalog for fast name -> ingredient matching.
 * The catalog is small (hundreds of rows) and changes rarely, so we cache it and
 * invalidate on writes.
 */
let cache = null;
let loadedAt = 0;
const TTL = 5 * 60 * 1000;

async function load(force = false) {
  if (!force && cache && Date.now() - loadedAt < TTL) return cache;
  const list = await Ingredient.find().lean();
  const byId = new Map();
  const byName = new Map();
  for (const ing of list) {
    byId.set(String(ing._id), ing);
    for (const n of [ing.name, ...(ing.aliases || [])]) {
      const key = normalizeName(n);
      byName.set(key, ing);
      byName.set(singular(key), byName.get(singular(key)) || ing);
    }
  }
  cache = { list, byId, byName };
  loadedAt = Date.now();
  return cache;
}

function invalidate() { cache = null; }

/** Synchronous match against a loaded catalog. Returns ingredient or null. */
function matchSync(catalog, rawName) {
  const name = normalizeName(rawName);
  if (!name) return null;
  if (catalog.byName.has(name)) return catalog.byName.get(name);
  const s = singular(name);
  if (catalog.byName.has(s)) return catalog.byName.get(s);
  // Drop common descriptors: "fresh", "chopped", "large", "organic" ...
  const stripped = name.replace(/\b(fresh|chopped|diced|sliced|large|small|medium|organic|ripe|raw|boneless|skinless|frozen|dried|minced|grated|whole)\b/g, '').replace(/\s+/g, ' ').trim();
  if (stripped && catalog.byName.has(stripped)) return catalog.byName.get(stripped);
  if (stripped && catalog.byName.has(singular(stripped))) return catalog.byName.get(singular(stripped));
  // Last resort: the longest catalog name contained in the input ("red bell pepper" -> "bell pepper")
  let best = null;
  for (const [key, ing] of catalog.byName) {
    if (key.length >= 3 && (` ${stripped || name} `).includes(` ${key} `) && (!best || key.length > best.key.length)) best = { key, ing };
  }
  return best ? best.ing : null;
}

async function match(rawName) {
  return matchSync(await load(), rawName);
}

module.exports = { load, invalidate, match, matchSync };
