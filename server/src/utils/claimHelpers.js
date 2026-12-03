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

function recordAuditLog({ claimId, actorName, actorRole, action, remarks = '' }) {
  return db
    .prepare(
      `INSERT INTO audit_logs (claim_id, actor_name, actor_role, action, remarks, timestamp)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(claimId, actorName, actorRole, action, remarks, nowTimestamp());
}

function maskAccountNo(accountNo) {
  const str = String(accountNo || '');
  if (str.length <= 4) return str;
  return `${'X'.repeat(str.length - 4)}${str.slice(-4)}`;
}

module.exports = {
  canAccessClaim,
  nowTimestamp,
  recordAuditLog,
  maskAccountNo,
};
