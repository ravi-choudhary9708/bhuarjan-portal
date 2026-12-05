const express = require('express');
const { db } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../utils/claimHelpers');

const router = express.Router();

router.use(authenticate);

// DM & Officer analytics summary
router.get(
  '/dm',
  requireRole('dm', 'officer'),
  asyncHandler(async (_req, res) => {
    const daysSinceUpdated = db.daysSinceExpr('updated_at');
    const daysSinceCreated = db.daysSinceExpr('created_at');

    const rawSummary = await db.queryOne(
      `SELECT
         CAST(COUNT(*) AS INTEGER) AS total_claims,
         CAST(COALESCE(SUM(sanctioned_amount), 0) AS DOUBLE PRECISION) AS total_sanctioned,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS DOUBLE PRECISION) AS total_disbursed,
         CAST(COALESCE(SUM(sanctioned_amount), 0) - COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS DOUBLE PRECISION) AS pending_disbursement_amount,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' AND beneficiary_confirmed = 'Received' THEN disbursement_amount ELSE 0 END), 0) AS DOUBLE PRECISION) AS total_confirmed_received,
         CAST(COALESCE(SUM(CASE WHEN status = 'Submitted' THEN 1 ELSE 0 END), 0) AS INTEGER) AS submitted_count,
         CAST(COALESCE(SUM(CASE WHEN status = 'Under Review' THEN 1 ELSE 0 END), 0) AS INTEGER) AS under_review_count,
         CAST(COALESCE(SUM(CASE WHEN status = 'Objection Raised' THEN 1 ELSE 0 END), 0) AS INTEGER) AS objection_count,
         CAST(COALESCE(SUM(CASE WHEN status = 'Verified & Approved' THEN 1 ELSE 0 END), 0) AS INTEGER) AS approved_count,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS disbursed_count,
         CAST(COALESCE(SUM(CASE WHEN status != 'Disbursed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS unpaid_count,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' AND beneficiary_confirmed = 'Pending' THEN 1 ELSE 0 END), 0) AS INTEGER) AS pending_confirmation_count,
         CAST(COALESCE(SUM(CASE WHEN beneficiary_confirmed = 'Not Received' THEN 1 ELSE 0 END), 0) AS INTEGER) AS escalation_count,
         CAST(COALESCE(SUM(CASE WHEN status != 'Disbursed' AND (${daysSinceUpdated}) >= 10 THEN 1 ELSE 0 END), 0) AS INTEGER) AS stalled_count,
         CAST(COALESCE(SUM(CASE WHEN status != 'Disbursed' AND (${daysSinceCreated}) > 30 THEN 1 ELSE 0 END), 0) AS INTEGER) AS delayed_30d_count,
         CAST(COALESCE(SUM(CASE WHEN beneficiary_confirmed = 'Not Received' OR (status != 'Disbursed' AND (${daysSinceCreated}) > 30) THEN 1 ELSE 0 END), 0) AS INTEGER) AS escalations_or_delayed_count,
         (SELECT CAST(COUNT(DISTINCT a.claim_id) AS INTEGER) FROM audit_logs a WHERE a.actor_role = 'dm') AS dm_flagged_count
       FROM claims`
    );

    const totalSanctioned = Number(rawSummary?.total_sanctioned || 0);
    const totalDisbursed = Number(rawSummary?.total_disbursed || 0);
    const disbursedPct =
      totalSanctioned > 0 ? Math.round(((totalDisbursed * 100) / totalSanctioned) * 10) / 10 : 0;

    const summary = {
      ...rawSummary,
      disbursed_pct: disbursedPct,
    };

    const byProject = await db.query(
      `SELECT
         project_name,
         CAST(COUNT(*) AS INTEGER) AS total_claims,
         CAST(COALESCE(SUM(sanctioned_amount), 0) AS DOUBLE PRECISION) AS sanctioned_amount,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS DOUBLE PRECISION) AS disbursed_amount,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS disbursed_claims,
         CAST(COALESCE(SUM(CASE WHEN status = 'Objection Raised' THEN 1 ELSE 0 END), 0) AS INTEGER) AS objection_claims
       FROM claims
       GROUP BY project_name
       ORDER BY sanctioned_amount DESC`
    );

    const byAnchal = await db.query(
      `SELECT
         anchal,
         CAST(COUNT(*) AS INTEGER) AS total_claims,
         CAST(COALESCE(SUM(sanctioned_amount), 0) AS DOUBLE PRECISION) AS sanctioned_amount,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN disbursement_amount ELSE 0 END), 0) AS DOUBLE PRECISION) AS disbursed_amount,
         CAST(COALESCE(SUM(CASE WHEN status = 'Disbursed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS disbursed_claims,
         CAST(COALESCE(SUM(CASE WHEN beneficiary_confirmed = 'Not Received' THEN 1 ELSE 0 END), 0) AS INTEGER) AS escalations
       FROM claims
       GROUP BY anchal
       ORDER BY total_claims DESC, anchal ASC`
    );

    const byStatus = await db.query(
      `SELECT
         status,
         CAST(COUNT(*) AS INTEGER) AS count,
         CAST(COALESCE(SUM(sanctioned_amount), 0) AS DOUBLE PRECISION) AS amount
       FROM claims
       GROUP BY status`
    );

    const escalations = await db.query(
      `SELECT *, CAST(${daysSinceUpdated} AS INTEGER) AS days_since_update
       FROM claims
       WHERE beneficiary_confirmed = 'Not Received'
       ORDER BY updated_at DESC`
    );

    const stalledClaims = await db.query(
      `SELECT *, CAST(${daysSinceUpdated} AS INTEGER) AS days_stalled
       FROM claims
       WHERE status != 'Disbursed' AND (${daysSinceUpdated}) >= 10
       ORDER BY days_stalled DESC`
    );

    res.json({
      summary,
      byProject,
      byAnchal,
      byStatus,
      escalations,
      stalledClaims,
    });
  })
);

module.exports = router;
