const fs = require('fs');
const path = require('path');

function loadOptionalEnvFile(filePath) {
  if (!fs.existsSync(filePath) || typeof process.loadEnvFile !== 'function') return;
  try {
    process.loadEnvFile(filePath);
  } catch {
    // ignore malformed or unreadable local env file
  }
}

loadOptionalEnvFile(path.resolve(__dirname, '../../.env'));
loadOptionalEnvFile(path.resolve(__dirname, '../.env'));

const { db } = require('./db/database');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';
const app = createApp();

const server = app.listen(PORT, HOST, () => {
  console.log(`Bhuarjan Portal API listening on http://${HOST}:${PORT}`);
});

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down Bhuarjan Portal gracefully...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors during shutdown
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
