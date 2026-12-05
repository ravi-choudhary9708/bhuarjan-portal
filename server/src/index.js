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

const rawPort = process.env.PORT ? String(process.env.PORT).trim() : '';
const PORT = rawPort ? (/^\d+$/.test(rawPort) ? Number(rawPort) : rawPort) : 5000;
const HOST = process.env.HOST ? String(process.env.HOST).trim() : '';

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
  const onListening = () => {
    const addrLabel =
      typeof PORT === 'string'
        ? PORT
        : `http://${HOST || '0.0.0.0'}:${PORT}`;
    console.log(
      `Bhuarjan Portal API listening on ${addrLabel} (database: ${db.dialect})`
    );
  };

  server =
    HOST && typeof PORT !== 'string'
      ? app.listen(PORT, HOST, onListening)
      : app.listen(PORT, onListening);
}

start().catch(async (err) => {
  console.error('Failed to start Bhuarjan Portal API:', err);
  await db.close().catch(() => {});
  process.exit(1);
});
