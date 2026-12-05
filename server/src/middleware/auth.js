const jwt = require('jsonwebtoken');
const { db } = require('../db/database');
const { isProduction } = require('../utils/config');

const DEV_FALLBACK_SECRET = 'bhuarjan-bihar-civic-tech-secret-2026';

function resolveJwtSecret() {
  const envSecret = String(process.env.JWT_SECRET || '').trim();
  if (isProduction()) {
    if (envSecret.length < 16 || envSecret === DEV_FALLBACK_SECRET) {
      throw new Error(
        'Production startup aborted: set a strong JWT_SECRET environment variable (at least 16 characters).'
      );
    }
    return envSecret;
  }
  return envSecret || DEV_FALLBACK_SECRET;
}

const JWT_SECRET = resolveJwtSecret();

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

async function authenticate(req, res, next) {
  // Prevent shared office/kiosk browsers or proxies from caching authenticated responses
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
  });

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }

  try {
    const user = await db.queryOne(
      'SELECT id, name, email_or_phone, role, designation, anchal FROM users WHERE id = $1',
      [decoded.id]
    );

    if (!user) {
      return res.status(401).json({ error: 'User session is no longer valid.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied for your account role.' });
    }
    return next();
  };
}

module.exports = {
  JWT_SECRET,
  signToken,
  authenticate,
  requireRole,
};
