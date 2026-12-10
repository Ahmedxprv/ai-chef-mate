const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Magic-number check so a renamed file cannot bypass the mimetype filter.
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
  return null;
}

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.vision.maxFileMb * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED.includes(file.mimetype)) return cb(new ApiError(415, 'Unsupported file type. Use JPG, PNG, WEBP or GIF.', 'UNSUPPORTED_FILE'));
    cb(null, true);
  },
});

function verifyImage(req, res, next) {
  if (!req.file) return next(ApiError.badRequest('No image file provided (field name: "image")'));
  const real = sniff(req.file.buffer);
  if (!real) return next(new ApiError(415, 'File content is not a valid image', 'UNSUPPORTED_FILE'));
  req.file.mimetype = real;
  next();
}

module.exports = { imageUpload, verifyImage, sniff, ALLOWED };
