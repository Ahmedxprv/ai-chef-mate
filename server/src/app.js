const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const routes = require('./routes');
const sanitize = require('./middleware/sanitize');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');
const { UPLOAD_DIR } = require('./services/storageService');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: (origin, cb) => (!origin || env.corsOrigins.includes(origin) ? cb(null, true) : cb(null, false)),
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(sanitize);
if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

// Locally stored uploads (development fallback when Cloudinary is not configured)
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', index: false, dotfiles: 'deny' }));

app.use('/api', apiLimiter, routes);

// Serve the built client in production if present
if (env.isProd) {
  const dist = path.resolve(__dirname, '../../client/dist');
  app.use(express.static(dist));
  app.get(/^\/(?!api|uploads).*/, (req, res, next) => res.sendFile(path.join(dist, 'index.html'), (err) => err && next()));
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
