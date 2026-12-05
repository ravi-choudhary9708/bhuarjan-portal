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

    const safeUser = {
      id: user.id,
      name: user.name,
      email_or_phone: user.email_or_phone,
      role: user.role,
      designation: user.designation,
      anchal: user.anchal,
    };

    const token = signToken(safeUser);
    return res.json({ token, user: safeUser });
  })
);

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
