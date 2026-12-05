const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bhuarjan-test-'));
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
} else {
  delete process.env.DATABASE_URL;
  process.env.BHUARJAN_DB_PATH = path.join(tempRoot, 'bhuarjan.test.db');
}
process.env.BHUARJAN_UPLOADS_DIR = path.join(tempRoot, 'uploads');

const {
  db,
  translatePgParamsToSqlite,
  translatePgParamsToMssql,
  buildMssqlConfig,
} = require('../src/db/database');
const { seedDatabase } = require('../src/db/seed');
const { createApp } = require('../src/app');

let server;
let baseUrl;

async function jsonFetch(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
}

async function loginAs(identifier, expectedRole) {
  const res = await jsonFetch('/api/auth/login', {
    method: 'POST',
    body: {
      email_or_phone: identifier,
      password: 'demo123',
      expected_role: expectedRole,
    },
  });
  assert.equal(res.status, 200);
  assert.ok(res.data.token);
  return res.data.token;
}

describe('Bhuarjan Portal API', () => {
  before(async () => {
    if (process.env.TEST_DATABASE_URL) {
      await seedDatabase({ force: true });
    }
    const app = await createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await db.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('returns health status and privacy-masked public tracking', async () => {
    const health = await jsonFetch('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.database, db.dialect);

    const stats = await jsonFetch('/api/public/stats');
    assert.equal(stats.status, 200);
    assert.equal(stats.data.stats.total_claims, 12);

    const tracked = await jsonFetch('/api/public/track?query=BHU-MDB-2026-0001');
    assert.equal(tracked.status, 200);
    assert.equal(tracked.data.claim.application_no, 'BHU-MDB-2026-0001');
    assert.match(tracked.data.claim.account_masked, /^X+\d{4}$/);
    assert.equal(tracked.data.claim.aadhaar_masked, 'Secured PDF (16.I)');
    assert.notEqual(tracked.data.claim.beneficiary_masked, 'Ramesh Kumar Mandal');
  });

  it('enforces role checks and rejects query-string tokens', async () => {
    const badLogin = await jsonFetch('/api/auth/login', {
      method: 'POST',
      body: { email_or_phone: '9876543210', password: 'wrong' },
    });
    assert.equal(badLogin.status, 401);

    const roleMismatch = await jsonFetch('/api/auth/login', {
      method: 'POST',
      body: {
        email_or_phone: '9876543210',
        password: 'demo123',
        expected_role: 'officer',
      },
    });
    assert.equal(roleMismatch.status, 403);

    const benToken = await loginAs('9876543210', 'beneficiary');
    const queryTokenRes = await fetch(
      `${baseUrl}/api/auth/me?token=${encodeURIComponent(benToken)}`
    );
    assert.equal(queryTokenRes.status, 401);

    const badClaimId = await jsonFetch('/api/claims/not-an-id', { token: benToken });
    assert.equal(badClaimId.status, 404);
  });

  it('runs end-to-end claim creation, magic-byte check, replacement upload, review, disbursement, and DM escalation', async () => {
    const benToken = await loginAs('9876543210', 'beneficiary');
    const officerToken = await loginAs('officer@bhuarjan.bihar.gov.in', 'officer');
    const dmToken = await loginAs('dm@bhuarjan.bihar.gov.in', 'dm');

    // 1. Create a new claim with custom Anchal & Project
    const createRes = await jsonFetch('/api/claims', {
      method: 'POST',
      token: benToken,
      body: {
        beneficiary_name: 'Ramesh Kumar Mandal',
        father_or_husband_name: 'Late Bindeshwar Mandal',
        village: 'Sagarpur',
        post_office: 'Sagarpur',
        police_station: 'Pandaul',
        block_circle: 'Madhwapur',
        sub_division: 'Benipatti',
        district: 'Madhubani',
        state: 'Bihar',
        pincode: '847305',
        mobile: '9876543210',
        bank_name: 'State Bank of India',
        account_no: '30918475612',
        ifsc_code: 'SBIN0001234',
        payment_mode: 'DBT',
        project_name: 'Custom Bypass Corridor',
        applicable_act: 'RFCTLARR Act, 2013',
        mauza: 'Madhwapur',
        la_number: 'LA-CUST-2026-901',
        plot_number: '777',
        acquired_rakwa: 5.5,
        sanctioned_amount: 250000,
      },
    });
    assert.equal(createRes.status, 201);
    const claimId = createRes.data.claim.id;
    assert.equal(createRes.data.claim.application_no, 'BHU-MDB-2026-0013');

    // 2. Reject spoofed non-PDF content even with .pdf extension
    const fakePdfForm = new FormData();
    fakePdfForm.append('doc_type', '16.A Land Possession Certificate (Original)');
    fakePdfForm.append(
      'file',
      new Blob(['NOT A REAL PDF'], { type: 'application/pdf' }),
      'spoofed.pdf'
    );
    const fakeUpload = await jsonFetch(`/api/claims/${claimId}/documents`, {
      method: 'POST',
      token: benToken,
      body: fakePdfForm,
    });
    assert.equal(fakeUpload.status, 400);

    // 3. Upload valid PDF for 16.A
    const validPdfBytes = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n';
    const realForm1 = new FormData();
    realForm1.append('doc_type', '16.A Land Possession Certificate (Original)');
    realForm1.append(
      'file',
      new Blob([validPdfBytes], { type: 'application/pdf' }),
      'lpc-v1.pdf'
    );
    const upload1 = await jsonFetch(`/api/claims/${claimId}/documents`, {
      method: 'POST',
      token: benToken,
      body: realForm1,
    });
    assert.equal(upload1.status, 201);

    // 4. Officer starts review and raises objection
    const startReview = await jsonFetch(`/api/claims/${claimId}/review`, {
      method: 'PATCH',
      token: officerToken,
      body: { action: 'start_review' },
    });
    assert.equal(startReview.status, 200);
    assert.equal(startReview.data.claim.status, 'Under Review');

    const raiseObj = await jsonFetch(`/api/claims/${claimId}/review`, {
      method: 'PATCH',
      token: officerToken,
      body: { action: 'raise_objection', officer_remark: 'Please upload clearer 16.A LPC.' },
    });
    assert.equal(raiseObj.status, 200);
    assert.equal(raiseObj.data.claim.status, 'Objection Raised');

    // 5. Beneficiary uploads replacement 16.A PDF -> supersedes v1 (only 1 doc row for 16.A)
    const realForm2 = new FormData();
    realForm2.append('doc_type', '16.A Land Possession Certificate (Original)');
    realForm2.append(
      'file',
      new Blob([validPdfBytes], { type: 'application/pdf' }),
      'lpc-v2.pdf'
    );
    const upload2 = await jsonFetch(`/api/claims/${claimId}/documents`, {
      method: 'POST',
      token: benToken,
      body: realForm2,
    });
    assert.equal(upload2.status, 201);
    const replacedDocId = upload2.data.document.id;

    const resubmit = await jsonFetch(`/api/claims/${claimId}/resubmit`, {
      method: 'PATCH',
      token: benToken,
      body: { resolution_note: 'Uploaded clearer LPC v2' },
    });
    assert.equal(resubmit.status, 200);
    assert.equal(resubmit.data.claim.status, 'Submitted');

    const detailAfterReplace = await jsonFetch(`/api/claims/${claimId}`, { token: officerToken });
    assert.equal(detailAfterReplace.data.documents.length, 1);
    assert.equal(detailAfterReplace.data.documents[0].file_name, 'lpc-v2.pdf');

    // 6. Officer verifies document, approves claim, and beneficiary upload is now blocked
    const verifyDoc = await jsonFetch(`/api/documents/${replacedDocId}/verify`, {
      method: 'PATCH',
      token: officerToken,
      body: { verified_status: 'Verified', officer_remark: 'Clear CO seal.' },
    });
    assert.equal(verifyDoc.status, 200);

    const approve = await jsonFetch(`/api/claims/${claimId}/review`, {
      method: 'PATCH',
      token: officerToken,
      body: { action: 'approve' },
    });
    assert.equal(approve.status, 200);
    assert.equal(approve.data.claim.status, 'Verified & Approved');

    const blockedUpload = new FormData();
    blockedUpload.append('doc_type', '16.B Sale Deed / Registered Deed / Khatiyaan');
    blockedUpload.append(
      'file',
      new Blob([validPdfBytes], { type: 'application/pdf' }),
      'late.pdf'
    );
    const postApproveUpload = await jsonFetch(`/api/claims/${claimId}/documents`, {
      method: 'POST',
      token: benToken,
      body: blockedUpload,
    });
    assert.equal(postApproveUpload.status, 400);

    // 7. Officer logs disbursement; duplicate UTR is rejected
    const disburse = await jsonFetch(`/api/claims/${claimId}/disburse`, {
      method: 'PATCH',
      token: officerToken,
      body: {
        payment_mode: 'DBT',
        disbursement_ref_no: 'UTR261204TEST999',
        disbursement_date: '2026-12-04',
        disbursement_amount: 250000,
      },
    });
    assert.equal(disburse.status, 200);
    assert.equal(disburse.data.claim.status, 'Disbursed');

    // Attempt duplicate UTR on another approved claim (seeded claim #5 is Verified & Approved)
    const dupDisburse = await jsonFetch('/api/claims/5/disburse', {
      method: 'PATCH',
      token: officerToken,
      body: {
        payment_mode: 'DBT',
        disbursement_ref_no: 'utr261204test999',
        disbursement_date: '2026-12-04',
        disbursement_amount: 855000,
      },
    });
    assert.equal(dupDisburse.status, 409);

    // 8. Beneficiary escalates non-receipt; DM logs directive and checks analytics
    const escalate = await jsonFetch(`/api/claims/${claimId}/confirm-receipt`, {
      method: 'PATCH',
      token: benToken,
      body: { status: 'Not Received', remarks: 'No credit received in passbook' },
    });
    assert.equal(escalate.status, 200);
    assert.equal(escalate.data.claim.beneficiary_confirmed, 'Not Received');

    const dmNote = await jsonFetch(`/api/claims/${claimId}/dm-note`, {
      method: 'PATCH',
      token: dmToken,
      body: { remarks: 'Verify PFMS batch immediately.' },
    });
    assert.equal(dmNote.status, 200);
    assert.ok(dmNote.data.audit_logs.some((l) => l.actor_role === 'dm'));

    const dmAnalytics = await jsonFetch('/api/analytics/dm', { token: dmToken });
    assert.equal(dmAnalytics.status, 200);
    assert.equal(dmAnalytics.data.summary.total_claims, 13);
  });

  it('serves built frontend SPA for non-API routes when client/dist exists', async () => {
    const distIndex = path.resolve(__dirname, '../../client/dist/index.html');
    if (!fs.existsSync(distIndex)) return;
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Bhuarjan Portal/i);
  });

  it('sets security headers, returns JSON 404 for unknown /api routes, and handles malformed JSON safely', async () => {
    const unknownApi = await jsonFetch('/api/does-not-exist');
    assert.equal(unknownApi.status, 404);
    assert.equal(unknownApi.data.error, 'API endpoint not found.');
    assert.equal(unknownApi.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(unknownApi.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(unknownApi.headers.get('x-powered-by'), null);

    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonBody.error, 'Malformed JSON request body.');

    // Verify IIS ARR HTTPS proxy header allows same-origin CORS on https:// (using node:http so Host is sent)
    const iisProxyRes = await new Promise((resolve, reject) => {
      const target = new URL(baseUrl);
      const payload = JSON.stringify({ email_or_phone: '9876543210', password: 'demo123' });
      const req = http.request(
        {
          hostname: target.hostname,
          port: Number(target.port),
          path: '/api/auth/login',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            Host: 'portal.example.com',
            Origin: 'https://portal.example.com',
            'X-ARR-SSL': '2048|256|CN=portal.example.com',
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
        }
      );
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
    assert.equal(iisProxyRes.status, 200);
    assert.equal(iisProxyRes.headers['access-control-allow-origin'], 'https://portal.example.com');
  });

  it('hides demo accounts when ENABLE_DEMO_MODE=false and enforces rate limiting', async () => {
    const prevDemo = process.env.ENABLE_DEMO_MODE;
    process.env.ENABLE_DEMO_MODE = 'false';
    try {
      const demoRes = await jsonFetch('/api/auth/demo-accounts');
      assert.equal(demoRes.status, 200);
      assert.equal(demoRes.data.enabled, false);
      assert.deepEqual(demoRes.data.accounts, []);
    } finally {
      if (prevDemo === undefined) {
        delete process.env.ENABLE_DEMO_MODE;
      } else {
        process.env.ENABLE_DEMO_MODE = prevDemo;
      }
    }

    const { createRateLimiter } = require('../src/middleware/rateLimit');
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
    let lastStatus = 200;
    let lastBody = null;
    const makeRes = () => ({
      headers: {},
      set(obj, val) {
        if (typeof obj === 'string') this.headers[obj] = val;
        else Object.assign(this.headers, obj);
      },
      status(code) {
        lastStatus = code;
        return {
          json(payload) {
            lastBody = payload;
          },
        };
      },
    });

    const req = { ip: '127.0.0.99' };
    limiter(req, makeRes(), () => {});
    limiter(req, makeRes(), () => {});
    limiter(req, makeRes(), () => {});
    assert.equal(lastStatus, 429);
    assert.ok(lastBody.error);
  });

  it('translates positional Postgres parameters cleanly and selects pg backend when DATABASE_URL is configured', async () => {
    const translated = translatePgParamsToSqlite(
      'SELECT * FROM claims WHERE id = $1 AND (status = $2 OR anchal = $1)',
      [42, 'Submitted']
    );
    assert.equal(translated.sql, 'SELECT * FROM claims WHERE id = ? AND (status = ? OR anchal = ?)');
    assert.deepEqual(translated.params, [42, 'Submitted', 42]);

    // Verify pg Pool adapter wiring with a stubbed pg.Pool when DATABASE_URL is set
    const pgModule = require('pg');
    const OrigPool = pgModule.Pool;
    const queries = [];

    pgModule.Pool = class StubPool {
      on() {}
      async query(sql, params) {
        queries.push({ sql, params });
        return { rows: [{ ok: 1 }], rowCount: 1 };
      }
      async connect() {
        return {
          async query(sql, params) {
            queries.push({ sql, params });
            return { rows: [{ id: 7 }], rowCount: 1 };
          },
          release() {},
        };
      }
      async end() {}
    };

    const dbPath = require.resolve('../src/db/database');
    const prevCache = require.cache[dbPath];
    const prevUrl = process.env.DATABASE_URL;
    delete require.cache[dbPath];
    process.env.DATABASE_URL = 'postgresql://bhuarjan:secret@127.0.0.1:5432/bhuarjan?sslmode=require';

    try {
      const { db: pgDb, initializeSchema: initPgSchema } = require('../src/db/database');
      assert.equal(pgDb.dialect, 'postgres');
      assert.match(pgDb.daysSinceExpr('created_at'), /EXTRACT\(EPOCH FROM/);
      await initPgSchema();
      const txRes = await pgDb.transaction(async (tx) => {
        assert.equal(tx.dialect, 'postgres');
        return tx.queryOne('INSERT INTO users VALUES ($1) RETURNING id', ['test']);
      });
      assert.equal(txRes.id, 7);
      assert.ok(queries.some((q) => /CREATE TABLE IF NOT EXISTS users/i.test(q.sql) && /SERIAL PRIMARY KEY/i.test(q.sql)));
      assert.ok(queries.some((q) => q.sql === 'BEGIN'));
      assert.ok(queries.some((q) => q.sql === 'COMMIT'));
      await pgDb.close();
    } finally {
      pgModule.Pool = OrigPool;
      if (prevUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevUrl;
      if (prevCache) require.cache[dbPath] = prevCache;
      else delete require.cache[dbPath];
    }
  });

  it('translates parameters for MSSQL, parses connection strings, and wires mssql Pool/Transaction', async () => {
    const translated = translatePgParamsToMssql(
      'SELECT * FROM claims WHERE id = $1 AND (status = $2 OR anchal = $1)',
      [42, 'Submitted']
    );
    assert.equal(
      translated.sql,
      'SELECT * FROM claims WHERE id = @p1 AND (status = @p2 OR anchal = @p1)'
    );
    assert.deepEqual(translated.referencedIndices, [1, 2]);

    const localCfg = buildMssqlConfig('mssql://sa:Pass%23123@127.0.0.1:1433/bhuarjan');
    assert.equal(localCfg.server, '127.0.0.1');
    assert.equal(localCfg.port, 1433);
    assert.equal(localCfg.database, 'bhuarjan');
    assert.equal(localCfg.password, 'Pass#123');
    assert.equal(localCfg.options.encrypt, false);
    assert.equal(localCfg.options.trustServerCertificate, true);

    const azureCfg = buildMssqlConfig(
      'mssql://admin:Secret@myserver.database.windows.net:1433/bhuarjan'
    );
    assert.equal(azureCfg.options.encrypt, true);

    const mssql = require('mssql');
    const OrigPool = mssql.ConnectionPool;
    const OrigTx = mssql.Transaction;
    const OrigReq = mssql.Request;
    const calls = [];

    class StubRequest {
      constructor(ctx) {
        this.ctx = ctx;
        this.inputs = {};
      }
      input(name, val) {
        this.inputs[name] = val;
      }
      async batch(sql) {
        calls.push({ kind: 'batch', sql });
      }
      async query(sql) {
        calls.push({ kind: 'query', sql, inputs: this.inputs });
        return { recordset: [{ id: 9 }], rowsAffected: [1] };
      }
    }

    mssql.Request = StubRequest;
    mssql.Transaction = class StubTransaction {
      async begin() {
        calls.push({ kind: 'begin' });
      }
      async commit() {
        calls.push({ kind: 'commit' });
      }
      async rollback() {
        calls.push({ kind: 'rollback' });
      }
    };
    mssql.ConnectionPool = class StubPool {
      constructor() {
        this.connected = false;
      }
      on() {}
      async connect() {
        this.connected = true;
        return this;
      }
      request() {
        return new StubRequest(this);
      }
      async close() {
        this.connected = false;
      }
    };

    const dbPath = require.resolve('../src/db/database');
    const prevCache = require.cache[dbPath];
    const prevMssqlUrl = process.env.MSSQL_URL;
    delete require.cache[dbPath];
    process.env.MSSQL_URL = 'mssql://sa:Pass123@127.0.0.1:1433/bhuarjan';

    try {
      const { db: mssqlDb, initializeSchema: initMssqlSchema } = require('../src/db/database');
      assert.equal(mssqlDb.dialect, 'mssql');
      assert.equal(mssqlDb.limitOneTop(), 'TOP 1');
      assert.equal(mssqlDb.limitOneTail(), '');
      assert.equal(mssqlDb.outputInserted(), 'OUTPUT INSERTED.*');
      assert.match(mssqlDb.daysSinceExpr('created_at'), /DATEDIFF\(SECOND/);
      await initMssqlSchema();
      const row = await mssqlDb.transaction(async (tx) => {
        return tx.queryOne(
          `INSERT INTO users (name) ${tx.outputInsertedId()} VALUES ($1) ${tx.returningId()}`,
          ['Test Raiyat']
        );
      });
      assert.equal(row.id, 9);
      assert.ok(calls.some((c) => c.kind === 'batch' && /INT IDENTITY\(1,1\) PRIMARY KEY/i.test(c.sql)));
      assert.ok(calls.some((c) => c.kind === 'begin'));
      assert.ok(calls.some((c) => c.kind === 'commit'));
      await mssqlDb.close();
    } finally {
      mssql.ConnectionPool = OrigPool;
      mssql.Transaction = OrigTx;
      mssql.Request = OrigReq;
      if (prevMssqlUrl === undefined) delete process.env.MSSQL_URL;
      else process.env.MSSQL_URL = prevMssqlUrl;
      if (prevCache) require.cache[dbPath] = prevCache;
      else delete require.cache[dbPath];
    }
  });

  it('allows beneficiary self-registration, enforces validation and role restriction, and prevents duplicates', async () => {
    const roleBlocked = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Rogue Official',
        email_or_phone: 'rogue@example.com',
        password: 'StrongPassword123!',
        role: 'dm',
      },
    });
    assert.equal(roleBlocked.status, 403);

    const badPass = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Beneficiary',
        email_or_phone: '9876501234',
        password: 'short',
      },
    });
    assert.equal(badPass.status, 400);

    const badIdentifier = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Beneficiary',
        email_or_phone: '12345',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(badIdentifier.status, 400);

    const created = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Sita Devi',
        email_or_phone: '+91 98765-01234',
        anchal: 'Rahika',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.token);
    assert.equal(created.data.user.role, 'beneficiary');
    assert.equal(created.data.user.email_or_phone, '9876501234');
    assert.equal(created.data.user.anchal, 'Rahika');

    const meRes = await jsonFetch('/api/auth/me', { token: created.data.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email_or_phone, '9876501234');

    const dup = await jsonFetch('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Sita Devi Duplicate',
        email_or_phone: '9876501234',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(dup.status, 409);

    const loginRes = await jsonFetch('/api/auth/login', {
      method: 'POST',
      body: {
        email_or_phone: '9876501234',
        password: 'StrongPassword123!',
        expected_role: 'beneficiary',
      },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.name, 'Sita Devi');
  });

  it('imports Excel land parcels into DB and serves cascading Block -> Mauja -> Khata & Khesra dropdown data', async () => {
    const blocksRes = await jsonFetch('/api/land-records/blocks');
    assert.equal(blocksRes.status, 200);
    assert.equal(blocksRes.data.blocks.length, 5);
    const totalCount = blocksRes.data.blocks.reduce((sum, b) => sum + b.parcel_count, 0);
    assert.equal(totalCount, 2186);

    const blockNames = blocksRes.data.blocks.map((b) => b.anchal);
    assert.ok(blockNames.includes('झंझारपुर'));
    assert.ok(blockNames.includes('जयनगर'));
    assert.ok(blockNames.includes('लौकही'));

    const mauzaRes = await jsonFetch(
      `/api/land-records/mauzas?block=${encodeURIComponent('झंझारपुर')}`
    );
    assert.equal(mauzaRes.status, 200);
    assert.deepEqual(
      mauzaRes.data.mauzas.map((m) => m.mauza),
      ['लोहना', 'संग्राम']
    );
    assert.equal(
      mauzaRes.data.mauzas.find((m) => m.mauza === 'लोहना')?.project_name,
      'Lohna Industrial Center (लोहना औद्योगिक केंद्र)'
    );
    assert.equal(
      mauzaRes.data.mauzas.find((m) => m.mauza === 'संग्राम')?.project_name,
      'Mithila Haat Expansion (मिथिला हाट विस्तारीकरण)'
    );

    const parcelsRes = await jsonFetch(
      `/api/land-records/parcels?block=${encodeURIComponent('झंझारपुर')}&mauza=${encodeURIComponent('लोहना')}`
    );
    assert.equal(parcelsRes.status, 200);
    assert.ok(parcelsRes.data.khatas.includes('581'));
    assert.ok(parcelsRes.data.khesras.includes('2489 न0, 1114 पु0'));

    const filteredRes = await jsonFetch(
      `/api/land-records/parcels?block=${encodeURIComponent('झंझारपुर')}&mauza=${encodeURIComponent('लोहना')}&khata=581`
    );
    assert.equal(filteredRes.status, 200);
    assert.ok(filteredRes.data.khesras.includes('2489 न0, 1114 पु0'));
    assert.ok(filteredRes.data.records.every((r) => r.khata_no === '581'));

    const projectsRes = await jsonFetch('/api/land-records/projects');
    assert.equal(projectsRes.status, 200);
    assert.equal(projectsRes.data.projects.length, 5);
    assert.equal(
      projectsRes.data.projects.reduce((sum, p) => sum + p.parcel_count, 0),
      2186
    );
    const ringRoad = projectsRes.data.projects.find((p) =>
      p.project_name.includes('Madhubani Ring Road')
    );
    assert.ok(ringRoad);
    assert.deepEqual(ringRoad.blocks, ['पंडौल', 'रहिका']);
    assert.equal(ringRoad.parcel_count, 307);
  });
});
