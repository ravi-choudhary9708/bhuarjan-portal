const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db/database');
const { signToken, authenticate } = require('../middleware/auth');
const { isDemoModeEnabled } = require('../utils/config');
const { asyncHandler } = require('../utils/claimHelpers');

const router = express.Router();

// Demo account metadata (disabled automatically in strict production unless ENABLE_DEMO_MODE=true)
router.get(
  '/demo-accounts',
  asyncHandler(async (_req, res) => {
    if (!isDemoModeEnabled()) {
      return res.json({ enabled: false, accounts: [] });
    }
    const accounts = await db.query(
      'SELECT id, name, email_or_phone, role, designation, anchal FROM users ORDER BY id ASC'
    );
    return res.json({ enabled: true, accounts });
  })
);

function buildSafeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email_or_phone: user.email_or_phone,
    role: user.role,
    designation: user.designation,
    anchal: user.anchal,
  };
}

function normalizeIdentifier(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed.toLowerCase() : '';
  }
  const digits = trimmed.replace(/[\s\-()]/g, '').replace(/^\+91/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

function isUniqueConstraintError(err) {
  const code = String(err?.code || '');
  return (
    code === '23505' ||
    code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    err?.number === 2627 ||
    err?.number === 2601
  );
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email_or_phone: rawIdentifier, password, anchal, role } = req.body || {};

    if (role !== undefined && role !== '' && String(role).trim().toLowerCase() !== 'beneficiary') {
      return res.status(403).json({
        error: 'Self-registration is available only for Beneficiary (Raiyat) accounts.',
      });
    }

    const cleanName = String(name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      return res.status(400).json({ error: 'Full name must be between 2 and 120 characters.' });
    }

    const cleanIdentifier = normalizeIdentifier(rawIdentifier);
    if (!cleanIdentifier) {
      return res.status(400).json({
        error: 'Enter a valid 10-digit mobile number or email address.',
      });
    }

    const rawPassword = String(password || '');
    if (rawPassword.length < 8 || rawPassword.length > 128) {
      return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    }

    const cleanAnchal = String(anchal || '').trim().slice(0, 80) || 'Pandaul';

    const existing = await db.queryOne(
      'SELECT id FROM users WHERE LOWER(email_or_phone) = LOWER($1)',
      [cleanIdentifier]
    );
    if (existing) {
      return res.status(409).json({
        error: 'An account with this mobile number or email is already registered.',
      });
    }

    const passwordHash = bcrypt.hashSync(rawPassword, 10);
    let inserted;
    try {
      inserted = await db.queryOne(
        `INSERT INTO users (name, email_or_phone, password, role, designation, anchal)
         ${db.outputInserted()}
         VALUES ($1, $2, $3, 'beneficiary', 'Raiyat / Landowner', $4)
         ${db.returningAll()}`,
        [cleanName, cleanIdentifier, passwordHash, cleanAnchal]
      );
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return res.status(409).json({
          error: 'An account with this mobile number or email is already registered.',
        });
      }
      throw err;
    }

    const safeUser = buildSafeUser(inserted);
    const token = signToken(safeUser);
    return res.status(201).json({ token, user: safeUser });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email_or_phone: identifier, password, expected_role: expectedRole } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/phone and password are required.' });
    }

    const user = await db.queryOne(
      'SELECT * FROM users WHERE LOWER(email_or_phone) = LOWER($1)',
      [String(identifier).trim()]
    );

    if (!user || !bcrypt.compareSync(String(password), user.password)) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your ID and password.' });
    }

    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({
        error: `This account is registered as "${user.designation}". Please switch to the matching role tab to sign in.`,
      });
    }

    const safeUser = buildSafeUser(user);

    const token = signToken(safeUser);
    return res.json({ token, user: safeUser });
  })
);

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
