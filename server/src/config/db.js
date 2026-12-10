const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

/** Hide credentials (mongodb://user:pass@host) when logging a connection string. */
const safeUri = (uri) => String(uri).replace(/\/\/([^@/]+)@/, '//***@');

let listenersAttached = false;
let closing = false; // true while we disconnect on purpose
function attachListeners() {
  if (listenersAttached || env.isTest) return;
  listenersAttached = true;
  const c = mongoose.connection;
  c.on('disconnected', () => !closing && console.warn('[db] disconnected from MongoDB - retrying automatically...'));
  c.on('reconnected', () => console.log('[db] reconnected to MongoDB'));
  c.on('error', (err) => console.error('[db] connection error:', err.message));
}

/**
 * Connect to MongoDB. Defaults to the local server (mongodb://127.0.0.1:27017/ai-chef-mate)
 * unless MONGO_URI is set in server/.env.
 */
async function connectDB(uri = env.mongoUri) {
  attachListeners();
  closing = false;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 });
  } catch (err) {
    const local = /127\.0\.0\.1|localhost/.test(uri);
    const hint = local
      ? 'Is the local MongoDB server running? On Windows: open services.msc and start "MongoDB Server", or run `net start MongoDB` in an admin terminal. On macOS/Linux: `brew services start mongodb-community` / `sudo systemctl start mongod`.'
      : 'Check MONGO_URI in server/.env (credentials, network access / IP allow-list).';
    err.message = `Could not connect to MongoDB at ${safeUri(uri)}. ${hint}\n  Cause: ${err.message}`;
    throw err;
  }
  if (!env.isTest) console.log(`[db] connected to ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);
  return mongoose.connection;
}

async function disconnectDB() {
  closing = true;
  await mongoose.disconnect() // `closing` stays true; connectDB() resets it
}

/** Connection state for the health endpoint. */
const dbState = () => ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown';

module.exports = { connectDB, disconnectDB, dbState, safeUri };
