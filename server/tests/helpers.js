const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDB } = require('../src/config/db');
const { seedCatalog } = require('../src/scripts/seed');
const catalogService = require('../src/services/catalogService');

let seeded = false;

async function setup() {
  if (mongoose.connection.readyState !== 1) await connectDB(process.env.MONGO_URI);
  if (!seeded) {
    const log = console.log; const warn = console.warn;
    console.log = () => {}; console.warn = () => {};
    await seedCatalog();
    console.log = log; console.warn = warn;
    seeded = true;
  }
  catalogService.invalidate();
}

/** Remove all user-owned data (keeps the shared catalog). */
async function clearUserData() {
  const keep = new Set(['ingredients', 'recipes']);
  for (const [name, coll] of Object.entries(mongoose.connection.collections)) {
    if (!keep.has(name)) await coll.deleteMany({});
  }
  await mongoose.connection.collection('recipes').deleteMany({ createdBy: { $ne: null } });
  await mongoose.connection.collection('recipes').updateMany({}, { $set: { ratingAvg: 0, ratingCount: 0 } });
}

async function teardown() {
  await clearUserData();
  await mongoose.disconnect();
}

let n = 0;
/** Register a fresh user and return { token, user, api } where api(method, url) is pre-authenticated. */
async function createUser(overrides = {}) {
  n += 1;
  const body = { name: 'Test User', email: `user${Date.now()}${n}@test.dev`, password: 'Passw0rd!', ...overrides };
  const res = await request(app).post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const token = res.body.data.token;
  const api = (method, url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);
  return { token, user: res.body.data.user, api, password: body.password, email: body.email };
}

const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString();

/** Fake Anthropic client returning a fixed JSON/text payload. */
function fakeClient(payloadOrFn) {
  return {
    beta: {
      messages: {
        create: async (params) => {
          const p = typeof payloadOrFn === 'function' ? await payloadOrFn(params) : payloadOrFn;
          if (p instanceof Error) throw p;
          return { stop_reason: 'end_turn', content: [{ type: 'text', text: typeof p === 'string' ? p : JSON.stringify(p) }] };
        },
      },
    },
  };
}

module.exports = { app, request, setup, teardown, clearUserData, createUser, inDays, fakeClient };
