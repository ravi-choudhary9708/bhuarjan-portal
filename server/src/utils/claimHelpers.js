const { db } = require('../db/database');

function canAccessClaim(user, claim) {
  if (!user || !claim) return false;
  if (user.role === 'officer' || user.role === 'dm') return true;
  if (user.role === 'beneficiary') {
    return claim.beneficiary_id === user.id || claim.mobile === user.email_or_phone;
  }
  return false;
}

function nowTimestamp() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

async function recordAuditLog({
  claimId,
  actorName,
  actorRole,
  action,
  remarks = '',
  client = db,
}) {
  return client.queryOne(
    `INSERT INTO audit_logs (claim_id, actor_name, actor_role, action, remarks, timestamp)
     ${client.outputInserted()}
     VALUES ($1, $2, $3, $4, $5, $6)
     ${client.returningAll()}`,
    [claimId, actorName, actorRole, action, remarks, nowTimestamp()]
  );
}

function maskAccountNo(accountNo) {
  const str = String(accountNo || '');
  if (str.length <= 4) return str;
  return `${'X'.repeat(str.length - 4)}${str.slice(-4)}`;
}

function parsePositiveId(rawId) {
  if (!/^\d+$/.test(String(rawId || ''))) return null;
  const num = Number(rawId);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = {
  canAccessClaim,
  nowTimestamp,
  recordAuditLog,
  maskAccountNo,
  parsePositiveId,
  asyncHandler,
};
