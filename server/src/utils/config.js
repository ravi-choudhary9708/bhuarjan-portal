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
  isProduction,
  isDemoModeEnabled,
  getAllowedCorsOrigins,
};
