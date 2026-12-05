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

let server = null;
let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down Bhuarjan Portal gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await db.close().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', () => {
  gracefulShutdown('SIGINT');
});
process.on('SIGTERM', () => {
  gracefulShutdown('SIGTERM');
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

async function start() {
  const app = await createApp();
  server = app.listen(PORT, HOST, () => {
    console.log(
      `Bhuarjan Portal API listening on http://${HOST}:${PORT} (database: ${db.dialect})`
    );
  });
}

start().catch(async (err) => {
  console.error('Failed to start Bhuarjan Portal API:', err);
  await db.close().catch(() => {});
  process.exit(1);
});
