const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_PATH = process.env.BHUARJAN_DB_PATH
  ? path.resolve(process.env.BHUARJAN_DB_PATH)
  : path.join(DATA_DIR, 'bhuarjan.db');
const UPLOADS_DIR = process.env.BHUARJAN_UPLOADS_DIR
  ? path.resolve(process.env.BHUARJAN_UPLOADS_DIR)
  : path.resolve(__dirname, '../../../uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function resolveSslOption(connectionString) {
  const flag = String(process.env.DATABASE_SSL || '').trim().toLowerCase();
  if (flag === 'true' || flag === '1') {
    return { rejectUnauthorized: false };
  }
  if (flag === 'false' || flag === '0') {
    return false;
  }
  if (/sslmode=(require|verify-ca|verify-full)/i.test(connectionString)) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

function createPgBackend(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString,
    ssl: resolveSslOption(connectionString),
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err);
  });

  function wrapRunner(executor) {
    return {
      dialect: 'postgres',
      daysSinceExpr(col) {
        return `(EXTRACT(EPOCH FROM (NOW() - (${col}::timestamp AT TIME ZONE 'UTC'))) / 86400.0)`;
      },
      daysBetweenExpr(startCol, endCol) {
        return `(EXTRACT(EPOCH FROM ((${endCol}::timestamp AT TIME ZONE 'UTC') - (${startCol}::timestamp AT TIME ZONE 'UTC'))) / 86400.0)`;
      },
      async query(sql, params = []) {
        const res = await executor.query(sql, params);
        return res.rows;
      },
      async queryOne(sql, params = []) {
        const res = await executor.query(sql, params);
        return res.rows[0] || null;
      },
      async execute(sql, params = []) {
        const res = await executor.query(sql, params);
        return { rowCount: res.rowCount || 0, rows: res.rows || [] };
      },
    };
  }

  const base = wrapRunner(pool);

  return {
    ...base,
    async execDDL(sql) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      const tx = wrapRunner(client);
      try {
        await client.query('BEGIN');
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error after primary failure
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

function translatePgParamsToSqlite(sql, params = []) {
  const orderedParams = [];
  const translated = sql.replace(/\$(\d+)/g, (_match, idxStr) => {
    const idx = Number(idxStr) - 1;
    orderedParams.push(params[idx]);
    return '?';
  });
  return { sql: translated, params: orderedParams };
}

function openRawSqlite(dbPath) {
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(dbPath);
  } catch {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(dbPath);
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
    };
  }
}

function createSqliteBackend(dbPath) {
  const raw = openRawSqlite(dbPath);
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  raw.pragma('busy_timeout = 5000');

  let txDepth = 0;

  function runQuery(sql, params = []) {
    const prepared = translatePgParamsToSqlite(sql, params);
    const stmt = raw.prepare(prepared.sql);
    return { stmt, params: prepared.params };
  }

  const runner = {
    dialect: 'sqlite',
    daysSinceExpr(col) {
      return `(julianday('now') - julianday(${col}))`;
    },
    daysBetweenExpr(startCol, endCol) {
      return `(julianday(${endCol}) - julianday(${startCol}))`;
    },
    async query(sql, params = []) {
      const { stmt, params: bound } = runQuery(sql, params);
      return stmt.all(...bound);
    },
    async queryOne(sql, params = []) {
      const { stmt, params: bound } = runQuery(sql, params);
      return stmt.get(...bound) || null;
    },
    async execute(sql, params = []) {
      const { stmt, params: bound } = runQuery(sql, params);
      if (/\bRETURNING\b/i.test(sql)) {
        const rows = stmt.all(...bound);
        return { rowCount: rows.length, rows };
      }
      const info = stmt.run(...bound);
      return { rowCount: Number(info.changes || 0), rows: [] };
    },
  };

  return {
    ...runner,
    raw,
    async execDDL(sql) {
      raw.exec(sql);
    },
    async transaction(fn) {
      const isOuter = txDepth === 0;
      const savepoint = `sp_${txDepth}`;
      txDepth += 1;
      raw.exec(isOuter ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
      try {
        const result = await fn(runner);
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
    },
    async close() {
      raw.close();
    },
  };
}

function createDatabase() {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    return createPgBackend(databaseUrl);
  }
  if (process.env.NODE_ENV === 'production' && !process.env.BHUARJAN_DB_PATH) {
    throw new Error(
      'Production startup aborted: set DATABASE_URL (e.g. postgresql://user:pass@host:5432/bhuarjan) in environment variables.'
    );
  }
  return createSqliteBackend(DB_PATH);
}

const db = createDatabase();
let schemaPromise = null;

async function ensureSqliteColumn(tableName, columnName, columnDef) {
  const cols = await db.query(`PRAGMA table_info(${tableName})`);
  const exists = cols.some((c) => c.name === columnName);
  if (!exists) {
    await db.execDDL(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

async function initializePostgresSchema() {
  await db.execDDL(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email_or_phone TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('beneficiary', 'officer', 'dm')),
      designation TEXT NOT NULL,
      anchal TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS claims (
      id SERIAL PRIMARY KEY,
      application_no TEXT NOT NULL UNIQUE,
      award_no TEXT NOT NULL,
      project_name TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT 'Madhubani',
      anchal TEXT NOT NULL,
      mauza TEXT NOT NULL,
      thana_no TEXT NOT NULL DEFAULT 'N/A',
      khata_no TEXT NOT NULL DEFAULT '—',
      khesra_no TEXT NOT NULL,
      acquired_area_decimal DOUBLE PRECISION NOT NULL,
      sanctioned_amount DOUBLE PRECISION NOT NULL,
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
      disbursement_amount DOUBLE PRECISION DEFAULT 0,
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
      acquired_rakwa DOUBLE PRECISION DEFAULT 0,
      applicable_act TEXT NOT NULL DEFAULT 'RFCTLARR Act, 2013',
      is_joint_jamabandi INTEGER NOT NULL DEFAULT 0,
      is_ancestral_claim INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS documents (
      id SERIAL PRIMARY KEY,
      claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      verified_status TEXT NOT NULL DEFAULT 'Pending' CHECK(verified_status IN ('Pending', 'Verified', 'Objection')),
      officer_remark TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      timestamp TEXT NOT NULL DEFAULT to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE INDEX IF NOT EXISTS idx_claims_beneficiary_id ON claims(beneficiary_id);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
    CREATE INDEX IF NOT EXISTS idx_claims_anchal ON claims(anchal);
    CREATE INDEX IF NOT EXISTS idx_claims_project ON claims(project_name);
    CREATE INDEX IF NOT EXISTS idx_documents_claim_id ON documents(claim_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_claim_id ON audit_logs(claim_id);
  `);

  await db.execDDL(`
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS village TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS post_office TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS police_station TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS block_circle TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS sub_division TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS state TEXT NOT NULL DEFAULT 'Bihar';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS pincode TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS la_number TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS plot_number TEXT DEFAULT '';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS acquired_rakwa DOUBLE PRECISION DEFAULT 0;
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS applicable_act TEXT NOT NULL DEFAULT 'RFCTLARR Act, 2013';
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS is_joint_jamabandi INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE claims ADD COLUMN IF NOT EXISTS is_ancestral_claim INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE documents ADD COLUMN IF NOT EXISTS officer_remark TEXT DEFAULT '';
  `);
}

async function initializeSqliteSchema() {
  await db.execDDL(`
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

  await ensureSqliteColumn('claims', 'village', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'post_office', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'police_station', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'block_circle', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'sub_division', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'state', "TEXT NOT NULL DEFAULT 'Bihar'");
  await ensureSqliteColumn('claims', 'pincode', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'la_number', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'plot_number', "TEXT DEFAULT ''");
  await ensureSqliteColumn('claims', 'acquired_rakwa', 'REAL DEFAULT 0');
  await ensureSqliteColumn('claims', 'applicable_act', "TEXT NOT NULL DEFAULT 'RFCTLARR Act, 2013'");
  await ensureSqliteColumn('claims', 'is_joint_jamabandi', 'INTEGER NOT NULL DEFAULT 0');
  await ensureSqliteColumn('claims', 'is_ancestral_claim', 'INTEGER NOT NULL DEFAULT 0');
  await ensureSqliteColumn('documents', 'officer_remark', "TEXT DEFAULT ''");
}

async function initializeSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      if (db.dialect === 'postgres') {
        await initializePostgresSchema();
      } else {
        await initializeSqliteSchema();
      }

      await db.execute(`
        UPDATE claims
        SET block_circle = COALESCE(NULLIF(block_circle, ''), anchal),
            la_number = COALESCE(NULLIF(la_number, ''), award_no),
            plot_number = COALESCE(NULLIF(plot_number, ''), khesra_no),
            acquired_rakwa = CASE WHEN acquired_rakwa IS NULL OR acquired_rakwa = 0 THEN acquired_area_decimal ELSE acquired_rakwa END
        WHERE block_circle = '' OR la_number = '' OR plot_number = '' OR acquired_rakwa = 0
      `);
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

module.exports = {
  db,
  DB_PATH,
  UPLOADS_DIR,
  initializeSchema,
  translatePgParamsToSqlite,
};
