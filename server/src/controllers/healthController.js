const mongoose = require('mongoose');
const { ok } = require('../utils/response');
const llm = require('../services/ai/llmClient');
const vision = require('../services/ai/visionService');
const { isCloudinaryConfigured } = require('../services/storageService');
const { isEmailConfigured } = require('../services/emailService');

/** Public health / capability endpoint - exposes no secrets, only what is configured. */
exports.health = async (req, res) => ok(res, {
  status: 'ok',
  time: new Date().toISOString(),
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  capabilities: {
    ai: llm.status(),
    vision: vision.status(),
    imageStorage: isCloudinaryConfigured() ? 'cloudinary' : 'local',
    email: isEmailConfigured() ? 'smtp' : 'dev-console',
  },
});
