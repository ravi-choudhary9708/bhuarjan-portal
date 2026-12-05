const bcrypt = require('bcryptjs');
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

function main() {
  initializeSchema();
  const args = parseArgs(process.argv.slice(2));
  const { name, identifier, password, role, designation, anchal } = args;

  const allowedRoles = ['beneficiary', 'officer', 'dm'];
  if (!identifier || !password || !role || !allowedRoles.includes(role)) {
    console.error(
      'Usage: node src/db/manageUser.js --identifier <phone-or-email> --password <pwd> --role <beneficiary|officer|dm> [--name "..."] [--designation "..."] [--anchal "..."]'
    );
    process.exit(1);
  }

  if (String(password).length < 8) {
    console.error('Error: password must be at least 8 characters long.');
    process.exit(1);
  }

  const cleanIdentifier = String(identifier).trim();
  const passwordHash = bcrypt.hashSync(String(password), 10);
  const existing = db
    .prepare('SELECT id, name, designation, anchal FROM users WHERE LOWER(email_or_phone) = LOWER(?)')
    .get(cleanIdentifier);

  const defaultDesignation =
    role === 'dm'
      ? 'District Magistrate (DM)'
      : role === 'officer'
        ? 'DLAO Verification Officer'
        : 'Raiyat / Landowner';

  if (existing) {
    db.prepare(
      `UPDATE users
       SET name = ?, password = ?, role = ?, designation = ?, anchal = ?
       WHERE id = ?`
    ).run(
      name ? String(name).trim() : existing.name,
      passwordHash,
      role,
      designation ? String(designation).trim() : existing.designation || defaultDesignation,
      anchal ? String(anchal).trim() : existing.anchal || 'Madhubani',
      existing.id
    );
    console.log(`Updated user #${existing.id} (${cleanIdentifier}) with role "${role}".`);
  } else {
    if (!name) {
      console.error('Error: --name is required when creating a new user.');
      process.exit(1);
    }
    const info = db
      .prepare(
        `INSERT INTO users (name, email_or_phone, password, role, designation, anchal)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        cleanIdentifier,
        passwordHash,
        role,
        designation ? String(designation).trim() : defaultDesignation,
        anchal ? String(anchal).trim() : 'Madhubani'
      );
    console.log(`Created user #${info.lastInsertRowid} (${cleanIdentifier}) with role "${role}".`);
  }
}

if (require.main === module) {
  main();
}
