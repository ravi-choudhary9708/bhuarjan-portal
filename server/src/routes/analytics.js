const express = require('express');
const { db } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// DM & Officer analytics summary
router.get('/dm', requireRole('dm', 'officer'), (_req, res) => {
  const summary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_claims,
         COALESCE(SUM(sanctioned_amount), 0) AS total_sanctioned,
         COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS total_disbursed,
         COALESCE(SUM(sanctioned_amount), 0) - COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS pending_disbursement_amount,
         ROUND(
           CASE
             WHEN COALESCE(SUM(sanctioned_amount), 0) > 0
             THEN (COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) * 100.0 / SUM(sanctioned_amount))
             ELSE 0
           END,
           1
         ) AS disbursed_pct,
         COALESCE(SUM(CASE WHEN status = 'Disbursed' AND beneficiary_confirmed = 'Received' THEN disbursement_amount ELSE 0 END), 0) AS total_confirmed_received,
         SUM(CASE WHEN status = 'Submitted' THEN 1 ELSE 0 END) AS submitted_count,
         SUM(CASE WHEN status = 'Under Review' THEN 1 ELSE 0 END) AS under_review_count,
         SUM(CASE WHEN status = 'Objection Raised' THEN 1 ELSE 0 END) AS objection_count,
         SUM(CASE WHEN status = 'Verified & Approved' THEN 1 ELSE 0 END) AS approved_count,
         SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END) AS disbursed_count,
         SUM(CASE WHEN status != 'Disbursed' THEN 1 ELSE 0 END) AS unpaid_count,
         SUM(CASE WHEN status = 'Disbursed' AND beneficiary_confirmed = 'Pending' THEN 1 ELSE 0 END) AS pending_confirmation_count,
         SUM(CASE WHEN beneficiary_confirmed = 'Not Received' THEN 1 ELSE 0 END) AS escalation_count,
         SUM(CASE WHEN status != 'Disbursed' AND (julianday('now') - julianday(updated_at)) >= 10 THEN 1 ELSE 0 END) AS stalled_count,
         SUM(CASE WHEN status != 'Disbursed' AND (julianday('now') - julianday(created_at)) > 30 THEN 1 ELSE 0 END) AS delayed_30d_count,
         SUM(CASE WHEN beneficiary_confirmed = 'Not Received' OR (status != 'Disbursed' AND (julianday('now') - julianday(created_at)) > 30) THEN 1 ELSE 0 END) AS escalations_or_delayed_count,
         (SELECT COUNT(DISTINCT a.claim_id) FROM audit_logs a WHERE a.actor_role = 'dm') AS dm_flagged_count
       FROM claims`
    )
    .get();

  const byProject = db
    .prepare(
      `SELECT
         project_name,
         COUNT(*) AS total_claims,
         COALESCE(SUM(sanctioned_amount), 0) AS sanctioned_amount,
         COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS disbursed_amount,
         SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END) AS disbursed_claims,
         SUM(CASE WHEN status = 'Objection Raised' THEN 1 ELSE 0 END) AS objection_claims
       FROM claims
       GROUP BY project_name
       ORDER BY sanctioned_amount DESC`
    )
    .all();

  const byAnchal = db
    .prepare(
      `SELECT
         anchal,
         COUNT(*) AS total_claims,
         COALESCE(SUM(sanctioned_amount), 0) AS sanctioned_amount,
         COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS disbursed_amount,
         SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END) AS disbursed_claims,
         SUM(CASE WHEN beneficiary_confirmed = 'Not Received' THEN 1 ELSE 0 END) AS escalations
       FROM claims
       GROUP BY anchal
       ORDER BY total_claims DESC, anchal ASC`
    )
    .all();

  const byStatus = db
    .prepare(
      `SELECT status, COUNT(*) AS count, COALESCE(SUM(sanctioned_amount), 0) AS amount
       FROM claims
       GROUP BY status`
    )
    .all();

  const escalations = db
    .prepare(
      `SELECT *, CAST(julianday('now') - julianday(updated_at) AS INTEGER) AS days_since_update
       FROM claims
       WHERE beneficiary_confirmed = 'Not Received'
       ORDER BY updated_at DESC`
    )
    .all();

  const stalledClaims = db
    .prepare(
      `SELECT *, CAST(julianday('now') - julianday(updated_at) AS INTEGER) AS days_stalled
       FROM claims
       WHERE status != 'Disbursed' AND (julianday('now') - julianday(updated_at)) >= 10
       ORDER BY days_stalled DESC`
    )
    .all();

  res.json({
    summary,
    byProject,
    byAnchal,
    byStatus,
    escalations,
    stalledClaims,
  });
});

module.exports = router;
