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

function makeDialectHelpers(dialect) {
  return {
    dialect,
    daysSinceExpr(col) {
      if (dialect === 'mssql') {
        return `(DATEDIFF(SECOND, TRY_CONVERT(DATETIME2, ${col}), SYSUTCDATETIME()) / 86400.0)`;
      }
      if (dialect === 'postgres') {
        return `(EXTRACT(EPOCH FROM (NOW() - (${col}::timestamp AT TIME ZONE 'UTC'))) / 86400.0)`;
      }
      return `(julianday('now') - julianday(${col}))`;
    },
    daysBetweenExpr(startCol, endCol) {
      if (dialect === 'mssql') {
        return `(DATEDIFF(SECOND, TRY_CONVERT(DATETIME2, ${startCol}), TRY_CONVERT(DATETIME2, ${endCol})) / 86400.0)`;
      }
      if (dialect === 'postgres') {
        return `(EXTRACT(EPOCH FROM ((${endCol}::timestamp AT TIME ZONE 'UTC') - (${startCol}::timestamp AT TIME ZONE 'UTC'))) / 86400.0)`;
      }
      return `(julianday(${endCol}) - julianday(${startCol}))`;
    },
    limitOneTop() {
      return dialect === 'mssql' ? 'TOP 1' : '';
    },
    limitOneTail() {
      return dialect === 'mssql' ? '' : 'LIMIT 1';
    },
    substrExpr(col, start, len) {
      return dialect === 'mssql'
        ? `SUBSTRING(${col}, ${start}, ${len})`
        : `SUBSTR(${col}, ${start}, ${len})`;
    },
    outputInserted() {
      return dialect === 'mssql' ? 'OUTPUT INSERTED.*' : '';
    },
    returningAll() {
      return dialect === 'mssql' ? '' : 'RETURNING *';
    },
    outputInsertedId() {
      return dialect === 'mssql' ? 'OUTPUT INSERTED.id' : '';
    },
    returningId() {
      return dialect === 'mssql' ? '' : 'RETURNING id';
    },
  };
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

  const helpers = makeDialectHelpers('postgres');

  function wrapRunner(executor) {
    return {
      ...helpers,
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

function translatePgParamsToMssql(sql) {
  const referencedIndices = [];
  const seen = new Set();
  const translated = sql.replace(/\$(\d+)/g, (_match, idxStr) => {
    const idx = Number(idxStr);
    if (!seen.has(idx)) {
      seen.add(idx);
      referencedIndices.push(idx);
    }
    return `@p${idx}`;
  });
  return { sql: translated, referencedIndices };
}

function buildMssqlConfig(rawConn) {
  const conn = String(rawConn || '').trim();
  const sslFlag = String(process.env.MSSQL_ENCRYPT || process.env.DATABASE_SSL || '')
    .trim()
    .toLowerCase();
  const trustFlag = String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE || '')
    .trim()
    .toLowerCase();

  if (/^(mssql|sqlserver):\/\//i.test(conn)) {
    const normalized = conn.replace(/^(mssql|sqlserver):\/\//i, 'http://');
    const u = new URL(normalized);
    const dbName = u.pathname.replace(/^\//, '') || process.env.MSSQL_DATABASE || 'bhuarjan';
    const encryptParam = u.searchParams.get('encrypt');
    const trustParam = u.searchParams.get('trustServerCertificate');
    const isAzure = /\.database\.windows\.net$/i.test(u.hostname);

    const encrypt =
      sslFlag === 'true' || encryptParam === 'true'
        ? true
        : sslFlag === 'false' || encryptParam === 'false'
          ? false
          : isAzure;
    const trustServerCertificate =
      trustFlag === 'false' || trustParam === 'false' ? false : true;

    const config = {
      server: u.hostname,
      port: Number(u.port) || 1433,
      database: decodeURIComponent(dbName),
      user: decodeURIComponent(u.username || ''),
      password: decodeURIComponent(u.password || ''),
      pool: {
        max: Number(process.env.MSSQL_POOL_MAX) || 10,
        min: 0,
        idleTimeoutMillis: 30_000,
      },
      options: {
        encrypt,
        trustServerCertificate,
        enableArithAbort: true,
      },
    };

    const instanceParam = u.searchParams.get('instanceName');
    if (instanceParam) {
      config.options.instanceName = instanceParam;
      delete config.port;
    }
    return config;
  }

  if (conn && /server\s*=/i.test(conn)) {
    return conn;
  }

  return {
    server: process.env.MSSQL_HOST || '127.0.0.1',
    port: Number(process.env.MSSQL_PORT) || 1433,
    database: process.env.MSSQL_DATABASE || 'bhuarjan',
    user: process.env.MSSQL_USER || 'sa',
    password: process.env.MSSQL_PASSWORD || '',
    pool: {
      max: Number(process.env.MSSQL_POOL_MAX) || 10,
      min: 0,
      idleTimeoutMillis: 30_000,
    },
    options: {
      encrypt: sslFlag === 'true',
      trustServerCertificate: trustFlag !== 'false',
      enableArithAbort: true,
    },
  };
}

function createMssqlBackend(rawConn) {
  const mssql = require('mssql');
  const config = buildMssqlConfig(rawConn);
  const pool = new mssql.ConnectionPool(config);
  let connectPromise = null;

  pool.on('error', (err) => {
    console.error('Unexpected MSSQL pool error:', err);
  });

  async function ensureConnected() {
    if (pool.connected) return pool;
    if (!connectPromise) {
      connectPromise = pool.connect().catch((err) => {
        connectPromise = null;
        throw err;
      });
    }
    return connectPromise;
  }

  const helpers = makeDialectHelpers('mssql');

  function wrapRunner(makeRequest) {
    return {
      ...helpers,
      async query(sql, params = []) {
        await ensureConnected();
        const { sql: tSql, referencedIndices } = translatePgParamsToMssql(sql);
        const req = makeRequest();
        for (const idx of referencedIndices) {
          const val = params[idx - 1];
          req.input(`p${idx}`, val === undefined ? null : val);
        }
        const res = await req.query(tSql);
        return res.recordset || [];
      },
      async queryOne(sql, params = []) {
        const rows = await this.query(sql, params);
        return rows[0] || null;
      },
      async execute(sql, params = []) {
        await ensureConnected();
        const { sql: tSql, referencedIndices } = translatePgParamsToMssql(sql);
        const req = makeRequest();
        for (const idx of referencedIndices) {
          const val = params[idx - 1];
          req.input(`p${idx}`, val === undefined ? null : val);
        }
        const res = await req.query(tSql);
        const rows = res.recordset || [];
        const affected = Array.isArray(res.rowsAffected)
          ? res.rowsAffected.reduce((sum, n) => sum + Number(n || 0), 0)
          : 0;
        return { rowCount: affected, rows };
      },
    };
  }

  const base = wrapRunner(() => pool.request());

  return {
    ...base,
    async execDDL(sql) {
      await ensureConnected();
      await pool.request().batch(sql);
    },
    async transaction(fn) {
      await ensureConnected();
      const sqlTx = new mssql.Transaction(pool);
      await sqlTx.begin();
      let rolledBack = false;
      const txRunner = wrapRunner(() => new mssql.Request(sqlTx));
      try {
        const result = await fn(txRunner);
        await sqlTx.commit();
        return result;
      } catch (err) {
        if (!rolledBack) {
          rolledBack = true;
          try {
            await sqlTx.rollback();
          } catch {
            // ignore rollback error
          }
        }
        throw err;
      }
    },
    async close() {
      if (pool.connected || connectPromise) {
        await pool.close().catch(() => {});
        connectPromise = null;
      }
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
  const helpers = makeDialectHelpers('sqlite');

  function runQuery(sql, params = []) {
    const prepared = translatePgParamsToSqlite(sql, params);
    const stmt = raw.prepare(prepared.sql);
    return { stmt, params: prepared.params };
  }

  const runner = {
    ...helpers,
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
  const mssqlUrl = String(process.env.MSSQL_URL || '').trim();
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();

  if (
    mssqlUrl ||
    process.env.MSSQL_HOST ||
    /^(mssql|sqlserver):\/\//i.test(databaseUrl) ||
    /server\s*=/i.test(databaseUrl)
  ) {
    return createMssqlBackend(mssqlUrl || databaseUrl);
  }
  if (databaseUrl) {
    return createPgBackend(databaseUrl);
  }
  if (process.env.NODE_ENV === 'production' && !process.env.BHUARJAN_DB_PATH) {
    throw new Error(
      'Production startup aborted: set MSSQL_URL (or DATABASE_URL) in environment variables.'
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

async function initializeMssqlSchema() {
  await db.execDDL(`
    IF OBJECT_ID(N'dbo.users', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.users (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(255) NOT NULL,
        email_or_phone NVARCHAR(255) NOT NULL UNIQUE,
        password NVARCHAR(255) NOT NULL,
        role NVARCHAR(32) NOT NULL CHECK(role IN ('beneficiary', 'officer', 'dm')),
        designation NVARCHAR(255) NOT NULL,
        anchal NVARCHAR(150) NOT NULL
      );
    END;

    IF OBJECT_ID(N'dbo.claims', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.claims (
        id INT IDENTITY(1,1) PRIMARY KEY,
        application_no NVARCHAR(100) NOT NULL UNIQUE,
        award_no NVARCHAR(150) NOT NULL,
        project_name NVARCHAR(255) NOT NULL,
        district NVARCHAR(150) NOT NULL DEFAULT 'Madhubani',
        anchal NVARCHAR(150) NOT NULL,
        mauza NVARCHAR(255) NOT NULL,
        thana_no NVARCHAR(64) NOT NULL DEFAULT 'N/A',
        khata_no NVARCHAR(64) NOT NULL DEFAULT N'—',
        khesra_no NVARCHAR(128) NOT NULL,
        acquired_area_decimal FLOAT NOT NULL,
        sanctioned_amount FLOAT NOT NULL,
        beneficiary_id INT NULL REFERENCES dbo.users(id),
        beneficiary_name NVARCHAR(255) NOT NULL,
        father_or_husband_name NVARCHAR(255) NOT NULL,
        mobile NVARCHAR(32) NOT NULL,
        aadhaar_last4 NVARCHAR(16) NOT NULL DEFAULT '',
        bank_name NVARCHAR(255) NOT NULL,
        account_no NVARCHAR(128) NOT NULL,
        ifsc_code NVARCHAR(32) NOT NULL,
        payment_mode NVARCHAR(16) NOT NULL DEFAULT 'DBT' CHECK(payment_mode IN ('DBT', 'Cheque')),
        status NVARCHAR(64) NOT NULL DEFAULT 'Submitted' CHECK(status IN ('Submitted', 'Under Review', 'Objection Raised', 'Verified & Approved', 'Disbursed')),
        officer_remark NVARCHAR(MAX) DEFAULT '',
        disbursement_ref_no NVARCHAR(128) DEFAULT '',
        disbursement_date NVARCHAR(32) DEFAULT '',
        disbursement_amount FLOAT DEFAULT 0,
        beneficiary_confirmed NVARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK(beneficiary_confirmed IN ('Pending', 'Received', 'Not Received')),
        village NVARCHAR(255) DEFAULT '',
        post_office NVARCHAR(255) DEFAULT '',
        police_station NVARCHAR(255) DEFAULT '',
        block_circle NVARCHAR(150) DEFAULT '',
        sub_division NVARCHAR(150) DEFAULT '',
        state NVARCHAR(100) NOT NULL DEFAULT 'Bihar',
        pincode NVARCHAR(16) DEFAULT '',
        la_number NVARCHAR(150) DEFAULT '',
        plot_number NVARCHAR(128) DEFAULT '',
        acquired_rakwa FLOAT DEFAULT 0,
        applicable_act NVARCHAR(150) NOT NULL DEFAULT 'RFCTLARR Act, 2013',
        is_joint_jamabandi INT NOT NULL DEFAULT 0,
        is_ancestral_claim INT NOT NULL DEFAULT 0,
        created_at NVARCHAR(32) NOT NULL DEFAULT CONVERT(VARCHAR(19), SYSUTCDATETIME(), 120),
        updated_at NVARCHAR(32) NOT NULL DEFAULT CONVERT(VARCHAR(19), SYSUTCDATETIME(), 120)
      );
    END;

    IF OBJECT_ID(N'dbo.documents', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.documents (
        id INT IDENTITY(1,1) PRIMARY KEY,
        claim_id INT NOT NULL REFERENCES dbo.claims(id) ON DELETE CASCADE,
        doc_type NVARCHAR(255) NOT NULL,
        file_name NVARCHAR(512) NOT NULL,
        file_path NVARCHAR(1024) NOT NULL,
        verified_status NVARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK(verified_status IN ('Pending', 'Verified', 'Objection')),
        officer_remark NVARCHAR(MAX) DEFAULT ''
      );
    END;

    IF OBJECT_ID(N'dbo.audit_logs', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.audit_logs (
        id INT IDENTITY(1,1) PRIMARY KEY,
        claim_id INT NOT NULL REFERENCES dbo.claims(id) ON DELETE CASCADE,
        actor_name NVARCHAR(255) NOT NULL,
        actor_role NVARCHAR(64) NOT NULL,
        action NVARCHAR(255) NOT NULL,
        remarks NVARCHAR(MAX) DEFAULT '',
        timestamp NVARCHAR(32) NOT NULL DEFAULT CONVERT(VARCHAR(19), SYSUTCDATETIME(), 120)
      );
    END;

    IF OBJECT_ID(N'dbo.land_parcels', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.land_parcels (
        id INT IDENTITY(1,1) PRIMARY KEY,
        anchal NVARCHAR(255) NOT NULL,
        mauza NVARCHAR(255) NOT NULL,
        khata_no NVARCHAR(128) NOT NULL,
        khesra_no NVARCHAR(512) NOT NULL,
        project_name NVARCHAR(512) DEFAULT '',
        source_file NVARCHAR(255) DEFAULT ''
      );
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_claims_beneficiary_id' AND object_id = OBJECT_ID(N'dbo.claims'))
      CREATE INDEX idx_claims_beneficiary_id ON dbo.claims(beneficiary_id);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_claims_status' AND object_id = OBJECT_ID(N'dbo.claims'))
      CREATE INDEX idx_claims_status ON dbo.claims(status);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_claims_anchal' AND object_id = OBJECT_ID(N'dbo.claims'))
      CREATE INDEX idx_claims_anchal ON dbo.claims(anchal);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_claims_project' AND object_id = OBJECT_ID(N'dbo.claims'))
      CREATE INDEX idx_claims_project ON dbo.claims(project_name);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_documents_claim_id' AND object_id = OBJECT_ID(N'dbo.documents'))
      CREATE INDEX idx_documents_claim_id ON dbo.documents(claim_id);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_audit_logs_claim_id' AND object_id = OBJECT_ID(N'dbo.audit_logs'))
      CREATE INDEX idx_audit_logs_claim_id ON dbo.audit_logs(claim_id);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_land_parcels_anchal_mauza' AND object_id = OBJECT_ID(N'dbo.land_parcels'))
      CREATE INDEX idx_land_parcels_anchal_mauza ON dbo.land_parcels(anchal, mauza);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'idx_land_parcels_khata' AND object_id = OBJECT_ID(N'dbo.land_parcels'))
      CREATE INDEX idx_land_parcels_khata ON dbo.land_parcels(anchal, mauza, khata_no);
  `);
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

    CREATE TABLE IF NOT EXISTS land_parcels (
      id SERIAL PRIMARY KEY,
      anchal TEXT NOT NULL,
      mauza TEXT NOT NULL,
      khata_no TEXT NOT NULL,
      khesra_no TEXT NOT NULL,
      project_name TEXT DEFAULT '',
      source_file TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_claims_beneficiary_id ON claims(beneficiary_id);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
    CREATE INDEX IF NOT EXISTS idx_claims_anchal ON claims(anchal);
    CREATE INDEX IF NOT EXISTS idx_claims_project ON claims(project_name);
    CREATE INDEX IF NOT EXISTS idx_documents_claim_id ON documents(claim_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_claim_id ON audit_logs(claim_id);
    CREATE INDEX IF NOT EXISTS idx_land_parcels_anchal_mauza ON land_parcels(anchal, mauza);
    CREATE INDEX IF NOT EXISTS idx_land_parcels_khata ON land_parcels(anchal, mauza, khata_no);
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

    CREATE TABLE IF NOT EXISTS land_parcels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      anchal TEXT NOT NULL,
      mauza TEXT NOT NULL,
      khata_no TEXT NOT NULL,
      khesra_no TEXT NOT NULL,
      project_name TEXT DEFAULT '',
      source_file TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_claims_beneficiary_id ON claims(beneficiary_id);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
    CREATE INDEX IF NOT EXISTS idx_claims_anchal ON claims(anchal);
    CREATE INDEX IF NOT EXISTS idx_claims_project ON claims(project_name);
    CREATE INDEX IF NOT EXISTS idx_documents_claim_id ON documents(claim_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_claim_id ON audit_logs(claim_id);
    CREATE INDEX IF NOT EXISTS idx_land_parcels_anchal_mauza ON land_parcels(anchal, mauza);
    CREATE INDEX IF NOT EXISTS idx_land_parcels_khata ON land_parcels(anchal, mauza, khata_no);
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
      if (db.dialect === 'mssql') {
        await initializeMssqlSchema();
      } else if (db.dialect === 'postgres') {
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
  translatePgParamsToMssql,
  buildMssqlConfig,
};
