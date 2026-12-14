/**
 * Grocery receipt -> kitchen inventory + spending.
 *
 * The vision model reads a photo of a shop receipt and returns each purchased line with the
 * price PRINTED on the receipt. Items are matched to the ingredient catalogue so the UI can
 * offer categories, storage places and suggested expiry dates. Nothing is saved here: the user
 * reviews the list and saves it through POST /inventory/bulk (with `cost` = the receipt price),
 * which records the spending as a real (non-estimated) expense.
 *
 * Prices are never invented: a line whose price could not be read is returned with cost null.
 */
const { z } = require('zod');
const llm = require('./llmClient');
const ApiError = require('../../utils/ApiError');
const catalogService = require('../catalogService');
const { DEFAULT_QTY } = require('./visionService');
const { addDays, startOfDay } = require('../../utils/dates');
const { normalizeName, round } = require('../../utils/text');
const { SUPPORTED_UNITS } = require('../../utils/units');

const cut = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v);
function clampOutput(d) {
  if (!d || typeof d !== 'object') return d;
  return {
    ...d,
    store: cut(d.store ?? '', 80),
    currency: d.currency == null ? null : cut(String(d.currency), 10),
    notes: cut(d.notes ?? '', 300),
    items: Array.isArray(d.items) ? d.items.slice(0, 60).map((i) => ({ ...i, name: cut(i?.name, 60), original_text: cut(i?.original_text ?? '', 80) })) : d.items,
  };
}

const receiptZ = z.preprocess(clampOutput, z.object({
  is_receipt: z.boolean(),
  store: z.string().max(80),
  date: z.string().max(20).nullable(),
  currency: z.string().max(10).nullable(),
  items: z.array(z.object({
    name: z.string().min(1).max(60),
    original_text: z.string().max(80),
    is_food: z.boolean(),
    quantity: z.number().min(0).max(100000).nullable(),
    unit: z.string().max(10).nullable(),
    line_total: z.number().min(0).max(1000000).nullable(),
  })).max(60),
  total: z.number().min(0).max(10000000).nullable(),
  notes: z.string().max(300),
}));

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['is_receipt', 'store', 'date', 'currency', 'items', 'total', 'notes'],
  properties: {
    is_receipt: { type: 'boolean', description: 'true only if the photo shows a shop receipt / bill' },
    store: { type: 'string', description: 'Shop name as printed; empty if not visible' },
    date: { type: ['string', 'null'], description: 'Purchase date as YYYY-MM-DD, or null if not readable' },
    currency: { type: ['string', 'null'], description: 'ISO code if you can tell (PKR, USD, EUR, GBP, INR...), else the symbol printed, else null' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'original_text', 'is_food', 'quantity', 'unit', 'line_total'],
        properties: {
          name: { type: 'string', description: 'Plain singular English grocery name, lowercase, no brand or size, e.g. "milk", "basmati rice", "chicken breast"' },
          original_text: { type: 'string', description: 'The line exactly as printed on the receipt' },
          is_food: { type: 'boolean', description: 'false for non-food items (soap, bags, tissues, batteries...)' },
          quantity: { type: ['number', 'null'], description: 'Amount bought, from the line (e.g. 2 for "2 x", 1.5 for "1.5 kg"); null if not shown' },
          unit: { type: ['string', 'null'], enum: [...SUPPORTED_UNITS, null], description: 'Unit of quantity; "pc" for counted items; null if unknown' },
          line_total: { type: ['number', 'null'], description: 'Price paid for this line as printed (after line discount); null if not readable. Never guess.' },
        },
      },
    },
    total: { type: ['number', 'null'], description: 'Grand total printed on the receipt; null if not readable' },
    notes: { type: 'string', description: 'One short sentence about readability problems; empty if none' },
  },
};

const SYSTEM = `You read grocery shop receipts for a kitchen inventory and budgeting app.
Extract every purchased line. Translate abbreviated or local product names into plain English grocery names (e.g. "DOODH 1L" -> milk, "ANDAY" -> egg, "CHKN BRST" -> chicken breast).
Quantity is the TOTAL amount bought: when a line shows a pack size, multiply it by the count - "MILK 1L" x2 -> quantity 2, unit l; "RICE 5KG" x1 -> 5 kg; "DAHI 500G" -> 500 g; "EGGS (DOZEN)" -> 12 pc. Use "pc" only for countable items without a size.
Copy prices exactly as printed. If a price or quantity cannot be read, use null - never estimate or invent a number.
Skip lines that are not products (subtotal, tax, discount totals, payment, change, loyalty points).
Mark non-food products with is_food = false. If the image is not a receipt, set is_receipt to false and return no items.`;

/** Map what the model reported to an ISO code where it is unambiguous. */
function normaliseCurrency(c) {
  if (!c) return null;
  const s = String(c).trim().toUpperCase();
  if (/^(RS\.?|PKR|₨|RUPEES?)$/.test(s)) return 'PKR';
  if (s === '$' || s === 'USD' || s === 'US$') return 'USD';
  if (s === '€' || s === 'EUR') return 'EUR';
  if (s === '£' || s === 'GBP') return 'GBP';
  if (s === '₹' || s === 'INR') return 'INR';
  if (/^[A-Z]{3}$/.test(s)) return s;
  return null;
}

/** Receipt date if plausible (not in the future, not older than a year), else null. */
function parseDate(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  if (d > addDays(new Date(), 1) || d < addDays(new Date(), -366)) return null;
  return d;
}

async function read(buffer, mimetype, prefs) {
  if (!llm.isConfigured()) throw ApiError.unavailable('Receipt scanning needs an AI provider. Ask the administrator to set GEMINI_API_KEY or ANTHROPIC_API_KEY. You can still add items manually.', 'AI_NOT_CONFIGURED');

  const raw = await llm.generateJSON({
    system: SYSTEM,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mimetype, data: buffer.toString('base64') } },
      { type: 'text', text: 'Read this grocery receipt.' },
    ],
    jsonSchema,
    zodSchema: receiptZ,
    effort: 'low',
    maxTokens: 8000,
  });

  if (!raw.is_receipt) return { isReceipt: false, store: '', date: null, currency: null, items: [], total: null, itemsTotal: 0, warnings: [], notes: raw.notes };

  const catalog = await catalogService.load();
  const purchaseDate = parseDate(raw.date);
  const base = purchaseDate || startOfDay();
  const items = raw.items.map((d) => {
    const ing = d.is_food ? catalogService.matchSync(catalog, d.name) : null;
    const modelUnit = d.unit && SUPPORTED_UNITS.includes(d.unit) ? d.unit : null;
    const hasQty = d.quantity != null && d.quantity > 0;
    let unit;
    let quantity;
    if (hasQty && modelUnit) { unit = modelUnit; quantity = d.quantity; } else if (hasQty) { unit = ing?.defaultUnit || 'pc'; quantity = d.quantity; } else { unit = ing?.defaultUnit || 'pc'; quantity = DEFAULT_QTY[unit] ?? 1; }
    return {
      name: ing ? ing.name : normalizeName(d.name),
      detectedAs: d.original_text || d.name,
      isFood: d.is_food,
      matched: Boolean(ing),
      ingredient: ing?._id || null,
      category: ing?.category || 'other',
      quantity: round(quantity, 2),
      quantityEstimated: !hasQty,
      unit,
      cost: d.line_total == null ? null : round(d.line_total, 2),
      storageLocation: ing?.defaultStorage || 'pantry',
      suggestedExpiry: ing?.shelfLifeDays ? addDays(base, ing.shelfLifeDays) : null,
    };
  }).filter((i) => i.name);

  const itemsTotal = round(items.reduce((a, i) => a + (i.cost || 0), 0), 2);
  const currency = normaliseCurrency(raw.currency);
  const warnings = [];
  const unreadable = items.filter((i) => i.cost == null).length;
  if (unreadable) warnings.push({ severity: 'info', message: `${unreadable} price${unreadable > 1 ? 's' : ''} could not be read - enter ${unreadable > 1 ? 'them' : 'it'} yourself or leave blank (blank prices are not added to spending).` });
  if (raw.total != null && raw.total > 0 && Math.abs(raw.total - itemsTotal) / raw.total > 0.05) {
    warnings.push({ severity: 'warning', message: `The lines add up to ${itemsTotal} but the receipt total is ${raw.total}. Some lines, discounts or taxes may be missing or misread - please check.` });
  }
  if (currency && prefs?.currency && currency !== prefs.currency.toUpperCase()) {
    warnings.push({ severity: 'warning', message: `This receipt looks like it is in ${currency}, but your app currency is ${prefs.currency}. Prices are saved as printed - convert them if needed.` });
  }
  if (raw.date && !purchaseDate) warnings.push({ severity: 'info', message: 'The receipt date could not be used, so today is used as the purchase date.' });

  return {
    isReceipt: true,
    store: raw.store,
    date: purchaseDate,
    currency,
    items,
    total: raw.total,
    itemsTotal,
    warnings,
    notes: raw.notes,
  };
}

module.exports = { read, normaliseCurrency };
