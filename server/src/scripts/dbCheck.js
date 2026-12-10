/**
 * npm run db:check - verifies the MongoDB connection and prints collection counts.
 */
const mongoose = require('mongoose');
const env = require('../config/env');
const { connectDB, disconnectDB, safeUri } = require('../config/db');

(async () => {
  console.log(`[db:check] connecting to ${safeUri(env.mongoUri)} ...`);
  try {
    await connectDB();
    const admin = mongoose.connection.db.admin();
    const { version } = await admin.serverInfo();
    console.log(`[db:check] OK - MongoDB ${version}, database "${mongoose.connection.name}"`);
    const cols = await mongoose.connection.db.listCollections().toArray();
    if (!cols.length) console.log('[db:check] database is empty - run `npm run seed` (or `npm run seed:demo`).');
    for (const c of cols.sort((a, b) => a.name.localeCompare(b.name))) {
      const n = await mongoose.connection.db.collection(c.name).estimatedDocumentCount();
      console.log(`  ${c.name.padEnd(22)} ${n}`);
    }
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error(`[db:check] FAILED\n  ${err.message}`);
    process.exit(1);
  }
})();
