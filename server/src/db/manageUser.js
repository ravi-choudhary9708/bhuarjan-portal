const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

for (const envCandidate of [
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../.env'),
]) {
  if (fs.existsSync(envCandidate) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envCandidate);
    } catch {
      // ignore unreadable local env file
    }
  }
}

const { db, initializeSchema } = require('./database');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
      args[key] = val;
      if (val !== 'true') i += 1;
    }
  }
  return args;
}

async function main() {
  await initializeSchema();
  const args = parseArgs(process.argv.slice(2));
  const { name, identifier, password, role, designation, anchal } = args;

  const allowedRoles = ['beneficiary', 'officer', 'dm'];
  if (!identifier || !password || !role || !allowedRoles.includes(role)) {
    console.error(
      'Usage: node src/db/manageUser.js --identifier <phone-or-email> --password <pwd> --role <beneficiary|officer|dm> [--name "..."] [--designation "..."] [--anchal "..."]'
    );
    process.exitCode = 1;
    return;
  }

  if (String(password).length < 8) {
    console.error('Error: password must be at least 8 characters long.');
    process.exitCode = 1;
    return;
  }

  const cleanIdentifier = String(identifier).trim();
  const passwordHash = bcrypt.hashSync(String(password), 10);
  const existing = await db.queryOne(
    'SELECT id, name, designation, anchal FROM users WHERE LOWER(email_or_phone) = LOWER($1)',
    [cleanIdentifier]
  );

  const defaultDesignation =
    role === 'dm'
      ? 'District Magistrate (DM)'
      : role === 'officer'
        ? 'DLAO Verification Officer'
        : 'Raiyat / Landowner';

  if (existing) {
    await db.execute(
      `UPDATE users
       SET name = $1, password = $2, role = $3, designation = $4, anchal = $5
       WHERE id = $6`,
      [
        name ? String(name).trim() : existing.name,
        passwordHash,
        role,
        designation ? String(designation).trim() : existing.designation || defaultDesignation,
        anchal ? String(anchal).trim() : existing.anchal || 'Madhubani',
        existing.id,
      ]
    );
    console.log(`Updated user #${existing.id} (${cleanIdentifier}) with role "${role}".`);
  } else {
    if (!name) {
      console.error('Error: --name is required when creating a new user.');
      process.exitCode = 1;
      return;
    }
    const inserted = await db.queryOne(
      `INSERT INTO users (name, email_or_phone, password, role, designation, anchal)
       ${db.outputInsertedId()}
       VALUES ($1, $2, $3, $4, $5, $6)
       ${db.returningId()}`,
      [
        String(name).trim(),
        cleanIdentifier,
        passwordHash,
        role,
        designation ? String(designation).trim() : defaultDesignation,
        anchal ? String(anchal).trim() : 'Madhubani',
      ]
    );
    console.log(`Created user #${inserted.id} (${cleanIdentifier}) with role "${role}".`);
  }
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('Failed to manage user:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await db.close().catch(() => {});
    });
}
