const fs = require('fs');
const path = require('path');

function openSqliteDatabase(dbPath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(dbPath);
  } catch {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(dbPath);
    let txDepth = 0;

    return {
      pragma(statement) {
        raw.exec(`PRAGMA ${statement}`);
      },
      exec(sql) {
        raw.exec(sql);
      },
      close() {
        raw.close();
      },
      prepare(sql) {
        const stmt = raw.prepare(sql);
        if (typeof stmt.setAllowBareNamedParameters === 'function') {
          stmt.setAllowBareNamedParameters(true);
        }
        return {
          get(...params) {
            const row = stmt.get(...params);
            return row ? { ...row } : undefined;
          },
          all(...params) {
            return stmt.all(...params).map((r) => ({ ...r }));
          },
          run(...params) {
            return stmt.run(...params);
          },
        };
      },
      transaction(fn) {
        return (...args) => {
          const isOuter = txDepth === 0;
          const savepoint = `sp_${txDepth}`;
          txDepth += 1;
          raw.exec(isOuter ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
          try {
            const result = fn(...args);
            raw.exec(isOuter ? 'COMMIT' : `RELEASE SAVEPOINT ${savepoint}`);
            return result;
          } catch (err) {
            raw.exec(
              isOuter
                ? 'ROLLBACK'
                : `ROLLBACK TO SAVEPOINT ${savepoint}; RELEASE SAVEPOINT ${savepoint}`
            );
            throw err;
          } finally {
            txDepth -= 1;
          }
        };
      },
    };
  }
}

const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_PATH = process.env.BHUARJAN_DB_PATH
  ? path.resolve(process.env.BHUARJAN_DB_PATH)
  : path.join(DATA_DIR, 'bhuarjan.db');
const DB_DIR = path.dirname(DB_PATH);
const UPLOADS_DIR = process.env.BHUARJAN_UPLOADS_DIR
  ? path.resolve(process.env.BHUARJAN_UPLOADS_DIR)
  : path.resolve(__dirname, '../../../uploads');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const db = openSqliteDatabase(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

function ensureColumn(tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = cols.some((c) => c.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

function initializeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email_or_phone TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('beneficiary', 'officer', 'dm')),
      designation TEXT NOT NULL,
      anchal TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_no TEXT NOT NULL UNIQUE,
      award_no TEXT NOT NULL,
      project_name TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT 'Madhubani',
      anchal TEXT NOT NULL,
      mauza TEXT NOT NULL,
      thana_no TEXT NOT NULL DEFAULT 'N/A',
      khata_no TEXT NOT NULL DEFAULT '—',
      khesra_no TEXT NOT NULL,
      acquired_area_decimal REAL NOT NULL,
      sanctioned_amount REAL NOT NULL,
      beneficiary_id INTEGER REFERENCES users(id),
      beneficiary_name TEXT NOT NULL,
      father_or_husband_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      aadhaar_last4 TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL,
      account_no TEXT NOT NULL,
      ifsc_code TEXT NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'DBT' CHECK(payment_mode IN ('DBT', 'Cheque')),
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK(status IN ('Submitted', 'Under Review', 'Objection Raised', 'Verified & Approved', 'Disbursed')),
      officer_remark TEXT DEFAULT '',
      disbursement_ref_no TEXT DEFAULT '',
      disbursement_date TEXT DEFAULT '',
      disbursement_amount REAL DEFAULT 0,
      beneficiary_confirmed TEXT NOT NULL DEFAULT 'Pending' CHECK(beneficiary_confirmed IN ('Pending', 'Received', 'Not Received')),
      village TEXT DEFAULT '',
      post_office TEXT DEFAULT '',
      police_station TEXT DEFAULT '',
      block_circle TEXT DEFAULT '',
      sub_division TEXT DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Bihar',
      pincode TEXT DEFAULT '',
      la_number TEXT DEFAULT '',
      plot_number TEXT DEFAULT '',
      acquired_rakwa REAL DEFAULT 0,
      applicable_act TEXT NOT NULL DEFAULT 'RFCTLARR Act, 2013',
      is_joint_jamabandi INTEGER NOT NULL DEFAULT 0,
      is_ancestral_claim INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      verified_status TEXT NOT NULL DEFAULT 'Pending' CHECK(verified_status IN ('Pending', 'Verified', 'Objection')),
      officer_remark TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      timestamp TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_claims_beneficiary_id ON claims(beneficiary_id);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
    CREATE INDEX IF NOT EXISTS idx_claims_anchal ON claims(anchal);
    CREATE INDEX IF NOT EXISTS idx_claims_project ON claims(project_name);
    CREATE INDEX IF NOT EXISTS idx_documents_claim_id ON documents(claim_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_claim_id ON audit_logs(claim_id);
  `);

  // Safe backwards-compatible migrations for existing SQLite DBs
  ensureColumn('claims', 'village', "TEXT DEFAULT ''");
  ensureColumn('claims', 'post_office', "TEXT DEFAULT ''");
  ensureColumn('claims', 'police_station', "TEXT DEFAULT ''");
  ensureColumn('claims', 'block_circle', "TEXT DEFAULT ''");
  ensureColumn('claims', 'sub_division', "TEXT DEFAULT ''");
  ensureColumn('claims', 'state', "TEXT NOT NULL DEFAULT 'Bihar'");
  ensureColumn('claims', 'pincode', "TEXT DEFAULT ''");
  ensureColumn('claims', 'la_number', "TEXT DEFAULT ''");
  ensureColumn('claims', 'plot_number', "TEXT DEFAULT ''");
  ensureColumn('claims', 'acquired_rakwa', 'REAL DEFAULT 0');
  ensureColumn('claims', 'applicable_act', "TEXT NOT NULL DEFAULT 'RFCTLARR Act, 2013'");
  ensureColumn('claims', 'is_joint_jamabandi', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('claims', 'is_ancestral_claim', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('documents', 'officer_remark', "TEXT DEFAULT ''");

  // Backfill synced columns on legacy rows if needed
  db.exec(`
    UPDATE claims
    SET block_circle = COALESCE(NULLIF(block_circle, ''), anchal),
        la_number = COALESCE(NULLIF(la_number, ''), award_no),
        plot_number = COALESCE(NULLIF(plot_number, ''), khesra_no),
        acquired_rakwa = CASE WHEN acquired_rakwa IS NULL OR acquired_rakwa = 0 THEN acquired_area_decimal ELSE acquired_rakwa END
    WHERE block_circle = '' OR la_number = '' OR plot_number = '' OR acquired_rakwa = 0;
  `);
}

initializeSchema();

module.exports = {
  db,
  DB_PATH,
  UPLOADS_DIR,
  initializeSchema,
};
