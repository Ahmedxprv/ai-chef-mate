const { ok } = require('../utils/response');
const vision = require('../services/ai/visionService');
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
