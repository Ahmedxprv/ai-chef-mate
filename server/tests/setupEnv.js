process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/ai-chef-mate-test';
process.env.JWT_SECRET = 'test-secret-for-jest-only';
// Deterministic: no real AI credentials during tests (AI is mocked where needed)
process.env.ANTHROPIC_API_KEY = '';
process.env.ANTHROPIC_AUTH_TOKEN = '';
process.env.ANTHROPIC_PROFILE = '';
process.env.AI_USE_SDK_DEFAULT_CREDENTIALS = 'false';
process.env.GEMINI_API_KEY = '';
process.env.AI_PROVIDER = 'anthropic'; // tests inject a fake Claude client
process.env.VISION_PROVIDER = 'ai';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.SMTP_HOST = '';

// Jest-compatible globals on top of Node's built-in test runner (node --test).
// (Jest's VM sandbox breaks the MongoDB driver's BSON handshake, so we use node:test.)
const nodeTest = require('node:test');
const { expect } = require('expect');
Object.assign(global, {
  describe: nodeTest.describe,
  test: nodeTest.test,
  it: nodeTest.it,
  beforeAll: nodeTest.before,
  afterAll: nodeTest.after,
  beforeEach: nodeTest.beforeEach,
  afterEach: nodeTest.afterEach,
  expect,
});
