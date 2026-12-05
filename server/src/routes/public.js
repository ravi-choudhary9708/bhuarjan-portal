const express = require('express');
const { db } = require('../db/database');
const { asyncHandler, maskAccountNo } = require('../utils/claimHelpers');

const router = express.Router();

function maskName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/);
  if (parts.length === 0) return 'Raiyat';
  return parts
    .map((part, idx) => {
      if (idx === parts.length - 1 && parts.length > 1) return part;
      if (part.length <= 2) return `${part[0] || ''}*`;
      return `${part.slice(0, 2)}${'*'.repeat(Math.min(4, part.length - 2))}`;
    })
    .join(' ');
}

function maskRefNo(refNo) {
  const s = String(refNo || '').trim();
  if (!s) return '';
  if (s.length <= 4) return s;
  return `${s.slice(0, 3)}${'•'.repeat(Math.max(4, s.length - 7))}${s.slice(-4)}`;
}

function sanitizePublicRemark(remark) {
  return String(remark || '')
    .replace(/\b\d{9,18}\b/g, '••••••••')
    .replace(/\bUTR[A-Z0-9]{6,}\b/gi, (m) => maskRefNo(m));
}

// Public aggregate statistics for the landing page summary strip
router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const diffDays = db.daysBetweenExpr('created_at', 'updated_at');
    const stats = await db.queryOne(
      `SELECT
         CAST(COUNT(*) AS INT) AS total_claims,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END), 0) AS INT) AS disbursed_claims,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS FLOAT) AS total_amount_disbursed,
         CAST(
           AVG(
             CASE
               WHEN status IN ('Verified & Approved', 'Disbursed')
               THEN CASE WHEN (${diffDays}) > 1.0 THEN (${diffDays}) ELSE 1.0 END
             END
           ) AS FLOAT
         ) AS avg_verification_days
       FROM claims`
    );

    const samples = await db.query(
      `SELECT application_no, award_no, status
       FROM claims
       WHERE id IN (1, 2, 6)
       ORDER BY id ASC`
    );

    const rawAvg = Number(stats?.avg_verification_days || 0);
    const avgVerificationDays = Math.round(rawAvg * 10) / 10;

    res.json({
      stats: {
        total_claims: Number(stats?.total_claims || 0),
        disbursed_claims: Number(stats?.disbursed_claims || 0),
        total_amount_disbursed: Number(stats?.total_amount_disbursed || 0),
        avg_verification_days: avgVerificationDays,
      },
      samples,
    });
  })
);

// Public privacy-safe claim lookup by Application No. or Award No.
router.get(
  '/track',
  asyncHandler(async (req, res) => {
    const rawQuery = String(req.query.query || '').trim();
    if (rawQuery.length < 3) {
      return res.status(400).json({
        error: 'Please enter a valid Application No. or Award No. (at least 3 characters).',
      });
    }

    const top1 = db.limitOneTop();
    const limit1 = db.limitOneTail();

    let claim = await db.queryOne(
      `SELECT ${top1} *
       FROM claims
       WHERE UPPER(application_no) = UPPER($1) OR UPPER(award_no) = UPPER($2) OR UPPER(la_number) = UPPER($3)
       ${limit1}`,
      [rawQuery, rawQuery, rawQuery]
    );

    // Fallback for shorthand queries like BHU-2026-001 -> match numeric suffix or partial code safely
    if (!claim) {
      const normalizedDigits = rawQuery.match(/\d{3,4}$/)?.[0];
      if (/^BHU-\d{4}-\d{1,4}$/i.test(rawQuery) && normalizedDigits) {
        const padded = normalizedDigits.padStart(4, '0');
        claim = await db.queryOne(
          `SELECT ${top1} * FROM claims WHERE application_no LIKE $1 ${limit1}`,
          [`%-${padded}`]
        );
      } else {
        const likeQ = `%${rawQuery}%`;
        claim = await db.queryOne(
          `SELECT ${top1} *
           FROM claims
           WHERE UPPER(application_no) LIKE UPPER($1) OR UPPER(award_no) LIKE UPPER($2) OR UPPER(la_number) LIKE UPPER($3)
           ORDER BY id ASC
           ${limit1}`,
          [likeQ, likeQ, likeQ]
        );
      }
    }

    if (!claim) {
      return res.status(404).json({
        error: `No claim found matching "${rawQuery}". Check your Application No. (e.g. BHU-MDB-2026-0001) or Award No.`,
      });
    }

    const auditLogs = await db.query(
      `SELECT id, action, actor_role, remarks, timestamp
       FROM audit_logs
       WHERE claim_id = $1
       ORDER BY timestamp ASC, id ASC`,
      [claim.id]
    );

    return res.json({
      claim: {
        application_no: claim.application_no,
        award_no: claim.award_no,
        la_number: claim.la_number || claim.award_no,
        project_name: claim.project_name,
        applicable_act: claim.applicable_act || 'RFCTLARR Act, 2013',
        district: claim.district,
        anchal: claim.anchal,
        block_circle: claim.block_circle || claim.anchal,
        mauza: claim.mauza,
        khata_no: claim.khata_no,
        khesra_no: claim.khesra_no,
        plot_number: claim.plot_number || claim.khesra_no,
        acquired_area_decimal: claim.acquired_area_decimal,
        acquired_rakwa: claim.acquired_rakwa || claim.acquired_area_decimal,
        sanctioned_amount: claim.sanctioned_amount,
        beneficiary_masked: maskName(claim.beneficiary_name),
        aadhaar_masked: 'Secured PDF (16.I)',
        bank_name: claim.bank_name,
        account_masked: maskAccountNo(claim.account_no),
        payment_mode: claim.payment_mode,
        status: claim.status,
        beneficiary_confirmed: claim.beneficiary_confirmed,
        disbursement_date: claim.disbursement_date || null,
        disbursement_ref_masked: maskRefNo(claim.disbursement_ref_no),
        officer_remark_summary: sanitizePublicRemark(claim.officer_remark),
        created_at: claim.created_at,
        updated_at: claim.updated_at,
      },
      timeline: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        actor_role: log.actor_role,
        summary: sanitizePublicRemark(log.remarks),
        timestamp: log.timestamp,
      })),
    });
  })
);

module.exports = router;
