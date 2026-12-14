/**
 * Ingredient recognition adapter.
 *
 * VISION_PROVIDER: "ai" (default - uses the AI_PROVIDER model: Claude or Gemini) | "none".
 * A provider-specific detector returns raw detections; this module then matches them to the
 * ingredient catalog so the UI can offer categories, units and suggested expiry dates.
 *
 * To plug in a different model (e.g. a self-hosted YOLO/CLIP service), add a detector with the
 * same signature: (buffer, mimetype) => [{ name, confidence, quantity?, unit? }].
 */
const { z } = require('zod');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const llm = require('./llmClient');
const catalogService = require('../catalogService');
const { addDays } = require('../../utils/dates');
const { normalizeName, round } = require('../../utils/text');
const { SUPPORTED_UNITS } = require('../../utils/units');

const detectionSchema = z.object({
  is_food_image: z.boolean(),
  ingredients: z.array(z.object({
    name: z.string().min(1).max(60),
    confidence: z.number().min(0).max(1),
    estimated_quantity: z.number().min(0).max(100000).nullable(),
    unit: z.string().max(10).nullable(),
  })).max(30),
  notes: z.string().max(300),
});

const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['is_food_image', 'ingredients', 'notes'],
  properties: {
    is_food_image: { type: 'boolean' },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'confidence', 'estimated_quantity', 'unit'],
        properties: {
          name: { type: 'string', description: 'Common singular grocery name, lowercase, e.g. "tomato", "bell pepper", "milk"' },
          confidence: { type: 'number', description: 'Your confidence 0-1 that this ingredient is present' },
          estimated_quantity: { type: ['number', 'null'] },
          unit: { type: ['string', 'null'], enum: [...SUPPORTED_UNITS, null] },
        },
      },
    },
    notes: { type: 'string', description: 'One short sentence about image quality or uncertainty; empty if none' },
  },
};

const SYSTEM = `You identify raw food ingredients and groceries in photos for a kitchen inventory app.
List each distinct ingredient visible (not dishes, utensils or packaging brand names). Use common singular grocery names.
Estimate visible quantity only when reasonably countable or measurable; otherwise use null.
If the image does not show food, set is_food_image to false and return an empty list. Do not guess items you cannot see.`;

const DEFAULT_QTY = { g: 250, ml: 500, kg: 1, l: 1, pc: 1, bunch: 1, pack: 1, can: 1, dozen: 1, clove: 4, slice: 4 };

async function detectWithLLM(buffer, mimetype) {
  const result = await llm.generateJSON({
    system: SYSTEM,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mimetype, data: buffer.toString('base64') } },
      { type: 'text', text: 'Identify the ingredients in this photo.' },
    ],
    jsonSchema,
    zodSchema: detectionSchema,
    effort: 'low',
    maxTokens: 4000,
  });
  return result;
}

function status() {
  const disabled = env.vision.provider === 'none';
  // Backwards compatible: VISION_PROVIDER=anthropic|gemini behave like "ai".
  const provider = disabled ? 'none' : env.ai.provider;
  const configured = !disabled && llm.isConfigured();
  return { provider, configured, confidenceNote: 'Confidence values are estimated by the vision model and are not calibrated probabilities.' };
}

async function recognize(buffer, mimetype) {
  const { provider, configured } = status();
  if (!configured) {
    throw ApiError.unavailable('Image recognition is not configured on this server. You can still add ingredients manually.', 'VISION_NOT_CONFIGURED');
  }
  const raw = await detectWithLLM(buffer, mimetype);

  const catalog = await catalogService.load();
  const seen = new Set();
  const detections = [];
  for (const d of raw.ingredients) {
    const ing = catalogService.matchSync(catalog, d.name);
    const name = ing ? ing.name : normalizeName(d.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    // Quantity/unit: trust the model only when it gave both; a bare count means pieces; otherwise
    // fall back to a sensible starter amount in the catalogue unit (the user edits it before saving).
    const modelUnit = d.unit && SUPPORTED_UNITS.includes(d.unit) ? d.unit : null;
    const hasQty = d.estimated_quantity != null && d.estimated_quantity > 0;
    let unit;
    let quantity;
    if (hasQty && modelUnit) { unit = modelUnit; quantity = d.estimated_quantity; }
    else if (hasQty) { unit = 'pc'; quantity = d.estimated_quantity; }
    else { unit = ing?.defaultUnit || 'pc'; quantity = DEFAULT_QTY[unit] ?? 1; }
    detections.push({
      name,
      detectedAs: d.name,
      confidence: round(d.confidence, 2),
      matched: Boolean(ing),
      ingredient: ing?._id || null,
      category: ing?.category || 'other',
      quantity: round(quantity, 2),
      quantityEstimated: !hasQty,
      unit,
      storageLocation: ing?.defaultStorage || 'pantry',
      suggestedExpiry: ing?.shelfLifeDays ? addDays(new Date(), ing.shelfLifeDays) : null,
    });
  }
  detections.sort((a, b) => b.confidence - a.confidence);
  return { provider, isFoodImage: raw.is_food_image, detections, notes: raw.notes };
}

module.exports = { recognize, status, detectionSchema, DEFAULT_QTY };
