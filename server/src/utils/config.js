const fs = require('fs');

function loadOptionalEnvFiles(filePaths = []) {
  if (typeof process.loadEnvFile !== 'function') return;
  const preserved = { ...process.env };
  for (const filePath of filePaths) {
    if (!fs.existsSync(filePath)) continue;
    try {
      process.loadEnvFile(filePath);
    } catch {
      // ignore malformed or unreadable local env file
    }
  }
  Object.assign(process.env, preserved);
  if (preserved.BHUARJAN_DB_PATH && !preserved.DATABASE_URL && !preserved.MSSQL_URL) {
    delete process.env.DATABASE_URL;
    delete process.env.MSSQL_URL;
  }
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function isDemoModeEnabled() {
  if (process.env.ENABLE_DEMO_MODE !== undefined && process.env.ENABLE_DEMO_MODE !== '') {
    return String(process.env.ENABLE_DEMO_MODE).trim().toLowerCase() === 'true';
  }
  return !isProduction();
}

function getAllowedCorsOrigins() {
  const extraOrigins = String(process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (isProduction()) {
    return extraOrigins;
  }

  return ['http://localhost:5173', 'http://127.0.0.1:5173', ...extraOrigins];
}

module.exports = {
  loadOptionalEnvFiles,
  isProduction,
  isDemoModeEnabled,
  getAllowedCorsOrigins,
};
