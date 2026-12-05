const express = require('express');
const { db } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  asyncHandler,
  canAccessClaim,
  nowTimestamp,
  parsePositiveId,
  recordAuditLog,
} = require('../utils/claimHelpers');

const router = express.Router();

router.use(authenticate);

// List claims (role-scoped + filterable)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status, anchal, project_name: projectName, search, escalated_only: escalatedOnly } =
      req.query;

    const conditions = [];
    const params = [];
    const addParam = (val) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (req.user.role === 'beneficiary') {
      const pId = addParam(req.user.id);
      const pPhone = addParam(req.user.email_or_phone);
      conditions.push(`(c.beneficiary_id = ${pId} OR c.mobile = ${pPhone})`);
    }

    if (status && status !== 'All') {
      conditions.push(`c.status = ${addParam(status)}`);
    }
    if (anchal && anchal !== 'All') {
      conditions.push(`c.anchal = ${addParam(anchal)}`);
    }
    if (projectName && projectName !== 'All') {
      conditions.push(`c.project_name = ${addParam(projectName)}`);
    }
    if (escalatedOnly === 'true') {
      conditions.push("c.beneficiary_confirmed = 'Not Received'");
    }
    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      const p = addParam(q);
      conditions.push(
        `(UPPER(c.application_no) LIKE UPPER(${p}) OR UPPER(c.award_no) LIKE UPPER(${p}) OR UPPER(c.la_number) LIKE UPPER(${p}) OR UPPER(c.beneficiary_name) LIKE UPPER(${p}) OR UPPER(c.khata_no) LIKE UPPER(${p}) OR UPPER(c.khesra_no) LIKE UPPER(${p}) OR UPPER(c.plot_number) LIKE UPPER(${p}) OR UPPER(c.mauza) LIKE UPPER(${p}) OR UPPER(c.village) LIKE UPPER(${p}) OR UPPER(c.disbursement_ref_no) LIKE UPPER(${p}))`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const daysPendingExpr = db.daysSinceExpr('c.created_at');
    const daysSinceUpdateExpr = db.daysSinceExpr('c.updated_at');
    const top1 = db.limitOneTop();
    const limit1 = db.limitOneTail();

    const rows = await db.query(
      `SELECT
         c.*,
         (SELECT CAST(COUNT(*) AS INT) FROM documents d WHERE d.claim_id = c.id) AS doc_count,
         (SELECT CAST(COUNT(*) AS INT) FROM documents d WHERE d.claim_id = c.id AND d.verified_status = 'Objection') AS doc_objections,
         (SELECT CAST(COUNT(*) AS INT) FROM audit_logs a WHERE a.claim_id = c.id AND a.actor_role = 'dm') AS dm_note_count,
         (SELECT ${top1} a.remarks FROM audit_logs a WHERE a.claim_id = c.id AND a.actor_role = 'dm' ORDER BY a.timestamp DESC, a.id DESC ${limit1}) AS latest_dm_note,
         (SELECT ${top1} a.actor_name FROM audit_logs a WHERE a.claim_id = c.id AND a.actor_role = 'officer' ORDER BY a.timestamp DESC, a.id DESC ${limit1}) AS handled_by,
         (SELECT ${top1} a.remarks FROM audit_logs a WHERE a.claim_id = c.id AND a.action IN ('Receipt Confirmed', 'Non-Receipt Escalated') ORDER BY a.timestamp DESC, a.id DESC ${limit1}) AS receipt_remark,
         (SELECT ${top1} a.timestamp FROM audit_logs a WHERE a.claim_id = c.id AND a.action IN ('Receipt Confirmed', 'Non-Receipt Escalated') ORDER BY a.timestamp DESC, a.id DESC ${limit1}) AS receipt_timestamp,
         CAST(${daysPendingExpr} AS INT) AS days_pending,
         CAST(${daysSinceUpdateExpr} AS INT) AS days_since_update
       FROM claims c
       ${whereClause}
       ORDER BY
         CASE
           WHEN c.beneficiary_confirmed = 'Not Received' THEN 0
           WHEN EXISTS (SELECT 1 FROM audit_logs a WHERE a.claim_id = c.id AND a.actor_role = 'dm') THEN 1
           ELSE 2
         END ASC,
         c.updated_at DESC,
         c.id DESC`,
      params
    );

    res.json({ claims: rows });
  })
);

// Get single claim detail with documents and audit trail
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) {
      return res.status(404).json({ error: 'Claim not found.' });
    }
    if (!canAccessClaim(req.user, claim)) {
      return res.status(403).json({ error: 'You do not have permission to view this claim.' });
    }

    const documents = await db.query(
      'SELECT * FROM documents WHERE claim_id = $1 ORDER BY id ASC',
      [claim.id]
    );

    const auditLogs = await db.query(
      'SELECT * FROM audit_logs WHERE claim_id = $1 ORDER BY timestamp DESC, id DESC',
      [claim.id]
    );

    return res.json({ claim, documents, audit_logs: auditLogs });
  })
);

// Create new compensation claim (Beneficiary)
router.post(
  '/',
  requireRole('beneficiary'),
  asyncHandler(async (req, res) => {
    const {
      award_no,
      la_number,
      project_name,
      applicable_act = 'RFCTLARR Act, 2013',
      district = 'Madhubani',
      anchal,
      block_circle,
      sub_division = '',
      village = '',
      post_office = '',
      police_station = '',
      state = 'Bihar',
      pincode = '',
      mauza,
      thana_no = 'N/A',
      khata_no = '—',
      khesra_no,
      plot_number,
      acquired_area_decimal,
      acquired_rakwa,
      sanctioned_amount,
      beneficiary_name,
      father_or_husband_name,
      mobile,
      aadhaar_last4 = '',
      bank_name,
      account_no,
      ifsc_code,
      payment_mode = 'DBT',
      is_joint_jamabandi = 0,
      is_ancestral_claim = 0,
    } = req.body || {};

    const resolvedAnchal = String(anchal || block_circle || '').trim();
    const resolvedBlockCircle = String(block_circle || anchal || '').trim();
    const resolvedLaNumber = String(la_number || award_no || '').trim();
    const resolvedAwardNo = String(award_no || la_number || '').trim();
    const resolvedPlotNumber = String(plot_number || khesra_no || '').trim();
    const rawArea =
      acquired_rakwa !== undefined && acquired_rakwa !== '' ? acquired_rakwa : acquired_area_decimal;

    const requiredFields = [
      ['la_number', resolvedLaNumber],
      ['project_name', project_name],
      ['block_circle', resolvedAnchal],
      ['mauza', mauza],
      ['plot_number', resolvedPlotNumber],
      ['acquired_rakwa', rawArea],
      ['sanctioned_amount', sanctioned_amount],
      ['beneficiary_name', beneficiary_name],
      ['father_or_husband_name', father_or_husband_name],
      ['mobile', mobile],
      ['bank_name', bank_name],
      ['account_no', account_no],
      ['ifsc_code', ifsc_code],
    ];

    const missing = requiredFields.filter(
      ([, val]) => val === undefined || val === null || String(val).trim() === ''
    );
    if (missing.length > 0) {
      return res.status(400).json({
        error: `Missing required fields: ${missing.map(([k]) => k).join(', ')}`,
      });
    }

    const area = Number(rawArea);
    const amount = Number(sanctioned_amount);
    if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(amount) || amount <= 0) {
      return res
        .status(400)
        .json({ error: 'Acquired Rakwa and sanctioned amount must be positive numbers.' });
    }

    const cleanPincode = String(pincode || '').trim();
    if (cleanPincode && !/^\d{6}$/.test(cleanPincode)) {
      return res.status(400).json({ error: 'PINCODE must be exactly 6 numeric digits.' });
    }

    const cleanAadhaar4 = String(aadhaar_last4 || '').trim();
    if (cleanAadhaar4 && !/^\d{4}$/.test(cleanAadhaar4)) {
      return res
        .status(400)
        .json({ error: 'Aadhaar last 4 digits must be 4 numeric digits if provided.' });
    }

    const validMode = payment_mode === 'Cheque' ? 'Cheque' : 'DBT';
    const jointFlag = is_joint_jamabandi ? 1 : 0;
    const ancestralFlag = is_ancestral_claim ? 1 : 0;
    const now = nowTimestamp();

    const created = await db.transaction(async (tx) => {
      if (tx.dialect === 'mssql') {
        await tx.execute(
          "EXEC sp_getapplock @Resource = 'bhuarjan_claim_seq', @LockMode = 'Exclusive', @LockOwner = 'Transaction'"
        );
      } else if (tx.dialect === 'postgres') {
        await tx.execute('SELECT pg_advisory_xact_lock(20260601)');
      }

      const maxIdRow = await tx.queryOne('SELECT CAST(COALESCE(MAX(id), 0) AS INT) AS max_id FROM claims');
      const maxSuffixRow = await tx.queryOne(
        `SELECT CAST(COALESCE(MAX(CAST(${tx.substrExpr('application_no', 14, 10)} AS INT)), 0) AS INT) AS max_seq FROM claims WHERE application_no LIKE 'BHU-MDB-2026-%'`
      );
      let nextNum =
        Math.max(Number(maxIdRow?.max_id || 0), Number(maxSuffixRow?.max_seq || 0)) + 1;
      let applicationNo = `BHU-MDB-2026-${String(nextNum).padStart(4, '0')}`;
      while (
        await tx.queryOne('SELECT 1 AS found FROM claims WHERE application_no = $1', [applicationNo])
      ) {
        nextNum += 1;
        applicationNo = `BHU-MDB-2026-${String(nextNum).padStart(4, '0')}`;
      }

      const values = [
        applicationNo,
        resolvedAwardNo,
        resolvedLaNumber,
        String(project_name).trim(),
        String(applicable_act || 'RFCTLARR Act, 2013').trim(),
        String(district || 'Madhubani').trim(),
        resolvedAnchal,
        resolvedBlockCircle,
        String(sub_division || '').trim(),
        String(village || '').trim(),
        String(post_office || '').trim(),
        String(police_station || '').trim(),
        String(state || 'Bihar').trim(),
        cleanPincode,
        String(mauza).trim(),
        String(thana_no || 'N/A').trim(),
        String(khata_no || '—').trim(),
        resolvedPlotNumber,
        resolvedPlotNumber,
        area,
        area,
        amount,
        req.user.id,
        String(beneficiary_name).trim(),
        String(father_or_husband_name).trim(),
        String(mobile).trim(),
        cleanAadhaar4,
        String(bank_name).trim(),
        String(account_no).trim(),
        String(ifsc_code).trim().toUpperCase(),
        validMode,
        jointFlag,
        ancestralFlag,
        now,
        now,
      ];
      const placeholders = values.map((_, idx) => `$${idx + 1}`).join(', ');

      const insertedClaim = await tx.queryOne(
        `INSERT INTO claims (
          application_no, award_no, la_number, project_name, applicable_act, district,
          anchal, block_circle, sub_division, village, post_office, police_station, state, pincode,
          mauza, thana_no, khata_no, khesra_no, plot_number, acquired_area_decimal, acquired_rakwa,
          sanctioned_amount, beneficiary_id, beneficiary_name, father_or_husband_name, mobile, aadhaar_last4,
          bank_name, account_no, ifsc_code, payment_mode, is_joint_jamabandi, is_ancestral_claim,
          status, created_at, updated_at
        ) ${tx.outputInserted()}
        VALUES (${placeholders.replace(/\$34, \$35$/, "'Submitted', $34, $35")})
        ${tx.returningAll()}`,
        values
      );

      const auditLog = await recordAuditLog({
        claimId: insertedClaim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'Claim Submitted',
        remarks: `Application ${applicationNo} submitted under ${applicable_act} for Mauza ${mauza}, L.A. No. ${resolvedLaNumber}, Plot ${resolvedPlotNumber} (${area} decimals).`,
        client: tx,
      });

      return {
        claim: insertedClaim,
        audit_log: auditLog,
      };
    });

    return res.status(201).json(created);
  })
);

// Beneficiary resolves objection and resubmits claim
router.patch(
  '/:id/resubmit',
  requireRole('beneficiary'),
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });
    if (!canAccessClaim(req.user, claim)) return res.status(403).json({ error: 'Access denied.' });
    if (claim.status !== 'Objection Raised') {
      return res
        .status(400)
        .json({ error: 'Only claims with Objection Raised status can be resubmitted.' });
    }

    const body = req.body || {};
    const nextAnchal = String(body.block_circle || body.anchal || claim.anchal).trim();
    const nextLaNumber = String(
      body.la_number || body.award_no || claim.la_number || claim.award_no
    ).trim();
    const nextAwardNo = String(body.award_no || body.la_number || claim.award_no).trim();
    const nextPlot = String(
      body.plot_number || body.khesra_no || claim.plot_number || claim.khesra_no
    ).trim();
    const rawArea =
      body.acquired_rakwa !== undefined && body.acquired_rakwa !== ''
        ? Number(body.acquired_rakwa)
        : body.acquired_area_decimal !== undefined && body.acquired_area_decimal !== ''
          ? Number(body.acquired_area_decimal)
          : Number(claim.acquired_area_decimal);

    if (!Number.isFinite(rawArea) || rawArea <= 0) {
      return res.status(400).json({ error: 'Acquired Rakwa must be a positive number.' });
    }

    const nextPincode =
      body.pincode !== undefined ? String(body.pincode).trim() : claim.pincode || '';
    if (nextPincode && !/^\d{6}$/.test(nextPincode)) {
      return res.status(400).json({ error: 'PINCODE must be exactly 6 numeric digits.' });
    }

    const now = nowTimestamp();

    const updated = await db.transaction(async (tx) => {
      const row = await tx.queryOne(
        `UPDATE claims
         SET beneficiary_name = $1,
             father_or_husband_name = $2,
             village = $3,
             post_office = $4,
             police_station = $5,
             anchal = $6,
             block_circle = $7,
             sub_division = $8,
             district = $9,
             state = $10,
             pincode = $11,
             mobile = $12,
             bank_name = $13,
             account_no = $14,
             ifsc_code = $15,
             payment_mode = $16,
             mauza = $17,
             la_number = $18,
             award_no = $19,
             plot_number = $20,
             khesra_no = $21,
             acquired_rakwa = $22,
             acquired_area_decimal = $23,
             applicable_act = $24,
             is_joint_jamabandi = $25,
             is_ancestral_claim = $26,
             status = 'Submitted',
             updated_at = $27
         ${tx.outputInserted()}
         WHERE id = $28
         ${tx.returningAll()}`,
        [
          body.beneficiary_name ? String(body.beneficiary_name).trim() : claim.beneficiary_name,
          body.father_or_husband_name
            ? String(body.father_or_husband_name).trim()
            : claim.father_or_husband_name,
          body.village !== undefined ? String(body.village).trim() : claim.village || '',
          body.post_office !== undefined ? String(body.post_office).trim() : claim.post_office || '',
          body.police_station !== undefined
            ? String(body.police_station).trim()
            : claim.police_station || '',
          nextAnchal,
          nextAnchal,
          body.sub_division !== undefined
            ? String(body.sub_division).trim()
            : claim.sub_division || '',
          body.district ? String(body.district).trim() : claim.district,
          body.state ? String(body.state).trim() : claim.state || 'Bihar',
          nextPincode,
          body.mobile ? String(body.mobile).trim() : claim.mobile,
          body.bank_name ? String(body.bank_name).trim() : claim.bank_name,
          body.account_no ? String(body.account_no).trim() : claim.account_no,
          body.ifsc_code ? String(body.ifsc_code).trim().toUpperCase() : claim.ifsc_code,
          body.payment_mode === 'Cheque'
            ? 'Cheque'
            : body.payment_mode === 'DBT'
              ? 'DBT'
              : claim.payment_mode,
          body.mauza ? String(body.mauza).trim() : claim.mauza,
          nextLaNumber,
          nextAwardNo,
          nextPlot,
          nextPlot,
          rawArea,
          rawArea,
          body.applicable_act
            ? String(body.applicable_act).trim()
            : claim.applicable_act || 'RFCTLARR Act, 2013',
          body.is_joint_jamabandi !== undefined
            ? body.is_joint_jamabandi
              ? 1
              : 0
            : claim.is_joint_jamabandi || 0,
          body.is_ancestral_claim !== undefined
            ? body.is_ancestral_claim
              ? 1
              : 0
            : claim.is_ancestral_claim || 0,
          now,
          claim.id,
        ]
      );

      await recordAuditLog({
        claimId: claim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'Objection Resubmitted',
        remarks: body.resolution_note
          ? String(body.resolution_note).trim()
          : 'Beneficiary updated particulars/PDF documents and resubmitted.',
        client: tx,
      });

      return row;
    });

    return res.json({ claim: updated });
  })
);

// DLAO Officer reviews, raises objection, or approves claim
router.patch(
  '/:id/review',
  requireRole('officer'),
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });

    const { action, officer_remark: remark = '' } = req.body || {};
    const trimmedRemark = String(remark).trim();
    const now = nowTimestamp();

    const transitions = {
      start_review: {
        nextStatus: 'Under Review',
        auditAction: 'Review Started',
        requireRemark: false,
        defaultRemark: 'Claim picked up for DLAO Award & land record verification.',
      },
      raise_objection: {
        nextStatus: 'Objection Raised',
        auditAction: 'Objection Raised',
        requireRemark: true,
        defaultRemark: '',
      },
      approve: {
        nextStatus: 'Verified & Approved',
        auditAction: 'Verified & Approved',
        requireRemark: false,
        defaultRemark:
          'All land records, LPC, and bank particulars verified against Award register.',
      },
    };

    const rule = transitions[action];
    if (!rule) {
      return res
        .status(400)
        .json({ error: 'Invalid review action. Use start_review, raise_objection, or approve.' });
    }
    if (claim.status === 'Disbursed') {
      return res.status(400).json({ error: 'Disbursed claims cannot be moved back to review.' });
    }
    if (rule.requireRemark && !trimmedRemark) {
      return res
        .status(400)
        .json({ error: 'Please specify a clear objection reason for the beneficiary.' });
    }

    const updated = await db.transaction(async (tx) => {
      const row = await tx.queryOne(
        `UPDATE claims
         SET status = $1,
             officer_remark = $2,
             updated_at = $3
         ${tx.outputInserted()}
         WHERE id = $4
         ${tx.returningAll()}`,
        [rule.nextStatus, trimmedRemark || rule.defaultRemark, now, claim.id]
      );

      await recordAuditLog({
        claimId: claim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: rule.auditAction,
        remarks: trimmedRemark || rule.defaultRemark,
        client: tx,
      });

      return row;
    });

    return res.json({ claim: updated });
  })
);

// DLAO Officer logs disbursement (UTR/RTGS or Cheque)
router.patch(
  '/:id/disburse',
  requireRole('officer'),
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });
    if (claim.status !== 'Verified & Approved') {
      return res
        .status(400)
        .json({ error: 'Claim must be Verified & Approved before disbursement can be logged.' });
    }

    const {
      payment_mode = claim.payment_mode,
      disbursement_ref_no: refNo,
      disbursement_date: disbDate,
      disbursement_amount: disbAmount,
      officer_remark: remark = '',
    } = req.body || {};

    if (!refNo || !String(refNo).trim()) {
      return res.status(400).json({ error: 'UTR / RTGS or Cheque reference number is required.' });
    }

    const cleanRef = String(refNo).trim().toUpperCase();
    const duplicateRef = await db.queryOne(
      'SELECT application_no FROM claims WHERE UPPER(disbursement_ref_no) = $1 AND id != $2',
      [cleanRef, claim.id]
    );

    if (duplicateRef) {
      return res.status(409).json({
        error: `Reference number ${cleanRef} is already recorded under application ${duplicateRef.application_no}.`,
      });
    }

    const amount = Number(disbAmount ?? claim.sanctioned_amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > claim.sanctioned_amount) {
      return res.status(400).json({
        error: `Disbursement amount must be between INR 1 and sanctioned amount (INR ${claim.sanctioned_amount}).`,
      });
    }

    const mode = payment_mode === 'Cheque' ? 'Cheque' : 'DBT';
    const dateStr = disbDate ? String(disbDate).trim() : new Date().toISOString().slice(0, 10);
    const now = nowTimestamp();
    const finalRemark =
      String(remark).trim() || `${mode} disbursement logged with reference ${cleanRef}.`;

    const updated = await db.transaction(async (tx) => {
      const row = await tx.queryOne(
        `UPDATE claims
         SET payment_mode = $1,
             status = 'Disbursed',
             disbursement_ref_no = $2,
             disbursement_date = $3,
             disbursement_amount = $4,
             beneficiary_confirmed = 'Pending',
             officer_remark = $5,
             updated_at = $6
         ${tx.outputInserted()}
         WHERE id = $7
         ${tx.returningAll()}`,
        [mode, cleanRef, dateStr, amount, finalRemark, now, claim.id]
      );

      await recordAuditLog({
        claimId: claim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: 'Payment Disbursed',
        remarks: `${mode} Ref: ${cleanRef} | Amount: INR ${amount.toLocaleString('en-IN')} on ${dateStr}.`,
        client: tx,
      });

      return row;
    });

    return res.json({ claim: updated });
  })
);

// Beneficiary confirms receipt or triggers automatic DM escalation
router.patch(
  '/:id/confirm-receipt',
  requireRole('beneficiary'),
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });
    if (!canAccessClaim(req.user, claim)) return res.status(403).json({ error: 'Access denied.' });
    if (claim.status !== 'Disbursed') {
      return res
        .status(400)
        .json({ error: 'Receipt confirmation is available only after disbursement.' });
    }

    const { confirmation: rawConfirmation, status: rawStatus, remarks = '' } = req.body || {};
    const confirmation = rawConfirmation || rawStatus;
    if (confirmation !== 'Received' && confirmation !== 'Not Received') {
      return res.status(400).json({ error: "Confirmation must be 'Received' or 'Not Received'." });
    }

    const now = nowTimestamp();
    const trimmedRemark = String(remarks).trim();

    const updated = await db.transaction(async (tx) => {
      const row = await tx.queryOne(
        `UPDATE claims
         SET beneficiary_confirmed = $1,
             updated_at = $2
         ${tx.outputInserted()}
         WHERE id = $3
         ${tx.returningAll()}`,
        [confirmation, now, claim.id]
      );

      await recordAuditLog({
        claimId: claim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: confirmation === 'Received' ? 'Receipt Confirmed' : 'Non-Receipt Escalated',
        remarks:
          confirmation === 'Received'
            ? trimmedRemark ||
              `Beneficiary confirmed receipt of INR ${Number(claim.disbursement_amount).toLocaleString('en-IN')} (${claim.disbursement_ref_no}).`
            : `ALERT: Beneficiary reported funds NOT RECEIVED for Ref ${claim.disbursement_ref_no}. ${trimmedRemark || 'Auto-escalated to District Magistrate.'}`,
        client: tx,
      });

      return row;
    });

    return res.json({ claim: updated });
  })
);

// DM logs inquiry/resolution note on an escalated or audited claim
router.patch(
  '/:id/dm-note',
  requireRole('dm'),
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) return res.status(404).json({ error: 'Claim not found.' });

    const { remarks } = req.body || {};
    if (!remarks || !String(remarks).trim()) {
      return res.status(400).json({ error: 'Audit/escalation remark cannot be empty.' });
    }

    await recordAuditLog({
      claimId: claim.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'DM Audit / Escalation Directive',
      remarks: String(remarks).trim(),
    });

    const auditLogs = await db.query(
      'SELECT * FROM audit_logs WHERE claim_id = $1 ORDER BY timestamp DESC, id DESC',
      [claim.id]
    );

    return res.json({ audit_logs: auditLogs });
  })
);

module.exports = router;
