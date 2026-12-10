const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const env = require('../config/env');

/**
 * Image storage adapter: Cloudinary when configured, otherwise the local `server/uploads`
 * folder (development fallback, served at /uploads).
 */
const isCloudinaryConfigured = () => Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);
const UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

async function uploadImage(buffer, mimetype, subfolder = 'misc') {
  if (isCloudinaryConfigured()) {
    const { v2: cloudinary } = require('cloudinary');
    cloudinary.config({ cloud_name: env.cloudinary.cloudName, api_key: env.cloudinary.apiKey, api_secret: env.cloudinary.apiSecret, secure: true });
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream({ folder: `${env.cloudinary.folder}/${subfolder}`, resource_type: 'image', transformation: [{ width: 1600, crop: 'limit', quality: 'auto' }] }, (err, res) => (err ? reject(err) : resolve(res)))
        .end(buffer);
    });
    return { url: result.secure_url, provider: 'cloudinary' };
  }
  await fs.mkdir(path.join(UPLOAD_DIR, subfolder), { recursive: true });
  const name = `${crypto.randomUUID()}.${EXT[mimetype] || 'bin'}`;
  await fs.writeFile(path.join(UPLOAD_DIR, subfolder, name), buffer);
  return { url: `/uploads/${subfolder}/${name}`, provider: 'local' };
}

module.exports = { uploadImage, isCloudinaryConfigured, UPLOAD_DIR };
