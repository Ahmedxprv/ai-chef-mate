const env = require('./config/env');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { startScheduler } = require('./services/expiryService');

(async () => {
  try {
    await connectDB();
    const server = app.listen(env.port, () => console.log(`[server] AI Chef Mate API running on http://localhost:${env.port}/api`));
    startScheduler();

    // Close the HTTP server and the MongoDB connection cleanly on Ctrl+C / container stop.
    const shutdown = async (signal) => {
      console.log(`[server] ${signal} received - shutting down`);
      server.close();
      await disconnectDB().catch(() => {});
      process.exit(0);
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('[server] failed to start:', err.message);
    process.exit(1);
  }
})();
