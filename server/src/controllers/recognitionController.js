const { ok } = require('../utils/response');
const vision = require('../services/ai/visionService');
const receiptService = require('../services/ai/receiptService');
const UserPreference = require('../models/UserPreference');
const { uploadImage } = require('../services/storageService');

exports.status = async (req, res) => ok(res, vision.status());

/**
 * POST /api/recognition (multipart, field "image").
 * Returns detections for the user to review - nothing is saved to inventory here.
 */
exports.recognize = async (req, res) => {
  const result = await vision.recognize(req.file.buffer, req.file.mimetype);
  let imageUrl = null;
  if (String(req.query.keepImage) === 'true') {
    try { imageUrl = (await uploadImage(req.file.buffer, req.file.mimetype, 'recognition')).url; } catch { imageUrl = null; }
  }
  const message = !result.isFoodImage
    ? 'This photo does not appear to contain food ingredients.'
    : result.detections.length ? `Found ${result.detections.length} ingredient${result.detections.length > 1 ? 's' : ''}` : 'No ingredients could be identified. Try a clearer, well-lit photo or add them manually.';
  ok(res, { ...result, imageUrl }, { message });
};

/**
 * POST /api/recognition/receipt (multipart, field "image").
 * Reads a grocery receipt and returns the lines with the printed prices for review.
 * Nothing is saved here - the client saves the reviewed items through POST /inventory/bulk.
 */
exports.receipt = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const result = await receiptService.read(req.file.buffer, req.file.mimetype, prefs);
  const food = result.items.filter((i) => i.isFood).length;
  const message = !result.isReceipt
    ? 'This photo does not look like a shop receipt. Try a flat, well-lit photo of the whole receipt.'
    : result.items.length ? `Read ${result.items.length} line${result.items.length > 1 ? 's' : ''} (${food} food item${food === 1 ? '' : 's'}) - check them before saving` : 'No items could be read. Try a sharper photo.';
  ok(res, { ...result, appCurrency: prefs.currency }, { message });
};
