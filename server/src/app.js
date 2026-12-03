const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { seedDatabase } = require('./db/seed');
const authRoutes = require('./routes/auth');
const claimRoutes = require('./routes/claims');
const documentRoutes = require('./routes/documents');
const analyticsRoutes = require('./routes/analytics');
const publicRoutes = require('./routes/public');

function createApp() {
  // Ensure schema and realistic Bihar seed data exist on first boot
  const seedInfo = seedDatabase({ force: false });
  if (!seedInfo.skipped) {
    console.log(`Seeded Bhuarjan Portal database: ${seedInfo.users} users, ${seedInfo.claims} claims.`);
  }

  const app = express();

  app.use(
    cors({
      origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Bhuarjan Portal API',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/claims', claimRoutes);
  app.use('/api', documentRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // Centralized error handler (including Multer file upload validation errors)
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File size exceeds 5 MB limit. Please compress and retry.' });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    if (err && err.message) {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Unexpected internal server error.' });
  });

  return app;
}

module.exports = { createApp };
