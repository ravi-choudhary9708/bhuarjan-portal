const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { db, initializeSchema } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { ensureLandParcelsLoaded } = require('./db/landRecords');
const { createRateLimiter } = require('./middleware/rateLimit');
const { getAllowedCorsOrigins, isDemoModeEnabled } = require('./utils/config');
const authRoutes = require('./routes/auth');
const claimRoutes = require('./routes/claims');
const documentRoutes = require('./routes/documents');
const analyticsRoutes = require('./routes/analytics');
const publicRoutes = require('./routes/public');
const landRecordRoutes = require('./routes/landRecords');

async function createApp() {
  if (isDemoModeEnabled()) {
    const seedInfo = await seedDatabase({ force: false });
    if (!seedInfo.skipped) {
      console.log(`Seeded Bhuarjan Portal database: ${seedInfo.users} users, ${seedInfo.claims} claims.`);
    }
  } else {
    await initializeSchema();
  }

  const landInfo = await ensureLandParcelsLoaded({ force: false });
  if (!landInfo.skipped) {
    console.log(`Imported ${landInfo.count} land parcels from public Excel sheets.`);
  }

  const app = express();
  app.disable('x-powered-by');
  app.set(
    'trust proxy',
    process.env.TRUST_PROXY !== undefined
      ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY
      : 1
  );

  // Normalize IIS ARR SSL header so req.protocol / req.secure work behind Windows IIS HTTPS
  app.use((req, res, next) => {
    if (req.headers['x-arr-ssl'] && !req.headers['x-forwarded-proto']) {
      req.headers['x-forwarded-proto'] = 'https';
    }
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (req.secure) {
      res.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    next();
  });

  const configuredOrigins = getAllowedCorsOrigins();
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin) {
        return callback(null, { origin: false });
      }
      const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
      const sameOrigin = host
        ? origin === `https://${host}` || origin === `http://${host}`
        : false;
      if (sameOrigin || configuredOrigins.includes(origin)) {
        return callback(null, { origin: true, credentials: true });
      }
      const corsErr = new Error('Origin not allowed by CORS policy.');
      corsErr.statusCode = 403;
      return callback(corsErr);
    })
  );

  app.use(express.json({ limit: '2mb' }));

  const apiLimiter = createRateLimiter({
    keyPrefix: 'api',
    windowMs: 60 * 1000,
    max: 300,
    message: 'Too many API requests. Please slow down and retry.',
  });
  const loginLimiter = createRateLimiter({
    keyPrefix: 'login',
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many login attempts. Please wait 15 minutes and try again.',
  });
  const trackLimiter = createRateLimiter({
    keyPrefix: 'track',
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many tracking lookups. Please wait a minute and retry.',
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const row = await db.queryOne('SELECT 1 AS ok');
      if (!row || Number(row.ok) !== 1) {
        return res.status(503).json({ status: 'degraded', service: 'Bhuarjan Portal API' });
      }
      return res.json({
        status: 'ok',
        service: 'Bhuarjan Portal API',
        database: db.dialect,
        demoMode: isDemoModeEnabled(),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Health check failed:', err);
      return res.status(503).json({ status: 'error', service: 'Bhuarjan Portal API' });
    }
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth/register', loginLimiter);
  app.use('/api/public/track', trackLimiter);

  app.use('/api/public', publicRoutes);
  app.use('/api/land-records', landRecordRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/claims', claimRoutes);
  app.use('/api', documentRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // Explicit 404 for unknown /api routes so SPA fallback never masks API errors
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built React frontend in production if client/dist exists
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const clientIndexPath = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexPath)) {
    app.use(express.static(clientDistDir));
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(clientIndexPath);
    });
  }

  // Centralized error handler (avoid leaking internal stack/SQL errors in 500s)
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res
          .status(400)
          .json({ error: 'File size exceeds 5 MB limit. Please compress and retry.' });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    if (err && err.statusCode >= 400 && err.statusCode < 500) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Unhandled server error:', err);
    return res.status(500).json({ error: 'Unexpected internal server error.' });
  });

  return app;
}

module.exports = { createApp };
