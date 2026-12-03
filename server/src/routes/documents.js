const fs = require('fs');
const path = require('path');
const express = require('express');
const { db, UPLOADS_DIR } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { uploadBeneficiaryPdf, uploadVoucher } = require('../middleware/upload');
const { canAccessClaim, nowTimestamp, recordAuditLog } = require('../utils/claimHelpers');

const router = express.Router();

router.use(authenticate);

function selectUploadMiddleware(req, res, next) {
  const isOfficerVoucher = req.user && req.user.role === 'officer';
  const uploader = isOfficerVoucher
    ? uploadVoucher.single('file')
    : uploadBeneficiaryPdf.single('file');
  return uploader(req, res, next);
}

// Upload a supporting document for a claim
router.post('/claims/:id/documents', selectUploadMiddleware, (req, res) => {
  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(req.params.id);
  if (!claim) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(404).json({ error: 'Claim not found.' });
  }
  if (!canAccessClaim(req.user, claim)) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(403).json({ error: 'You cannot upload documents for this claim.' });
  }
  if (!req.file) {
    return res.status(400).json({
      error:
        req.user.role === 'officer'
          ? 'Please attach a PDF, JPG, or PNG file.'
          : 'Please attach a PDF file (.pdf). / कृपया एक PDF फ़ाइल संलग्न करें।',
    });
  }

  const docType = String(req.body.doc_type || 'Supporting Document').trim();
  const relPath = `/uploads/${req.file.filename}`;

  const doc = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO documents (claim_id, doc_type, file_name, file_path, verified_status, officer_remark)
         VALUES (?, ?, ?, ?, 'Pending', '')`
      )
      .run(claim.id, docType, req.file.originalname, relPath);

    db.prepare('UPDATE claims SET updated_at = ? WHERE id = ?').run(nowTimestamp(), claim.id);

    recordAuditLog({
      claimId: claim.id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: 'Document Uploaded',
      remarks: `Uploaded ${docType}: ${req.file.originalname}`,
    });

    return db.prepare('SELECT * FROM documents WHERE id = ?').get(info.lastInsertRowid);
  })();

  return res.status(201).json({ document: doc });
});

// Securely view/download a document for authorized claim owner, Officer, or DM
router.get('/documents/:id/view', (req, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found.' });
  }

  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(doc.claim_id);
  if (!canAccessClaim(req.user, claim)) {
    return res.status(403).json({ error: 'Access denied to this document.' });
  }

  const fileName = path.basename(doc.file_path);
  const absPath = path.resolve(UPLOADS_DIR, fileName);
  if (!absPath.startsWith(UPLOADS_DIR) || !fs.existsSync(absPath)) {
    return res.status(404).json({ error: 'Stored file missing on disk.' });
  }

  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
  });

  return res.sendFile(absPath, {
    cacheControl: false,
    lastModified: false,
    etag: false,
  });
});

// Officer marks individual document as Verified or Objection with optional per-document remark (Check-Slip 6 अभ्युक्ति)
router.patch('/documents/:id/verify', requireRole('officer'), (req, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found.' });
  }

  const { verified_status: status, officer_remark: rawRemark } = req.body || {};
  if (!['Pending', 'Verified', 'Objection'].includes(status)) {
    return res.status(400).json({ error: 'Invalid verification status.' });
  }

  const nextRemark =
    rawRemark !== undefined ? String(rawRemark).trim() : doc.officer_remark || '';

  db.transaction(() => {
    db.prepare('UPDATE documents SET verified_status = ?, officer_remark = ? WHERE id = ?').run(
      status,
      nextRemark,
      doc.id
    );
    recordAuditLog({
      claimId: doc.claim_id,
      actorName: req.user.name,
      actorRole: req.user.role,
      action: `Document ${status}`,
      remarks: `${doc.doc_type} (${doc.file_name}) marked as ${status}${nextRemark ? ` — ${nextRemark}` : '.'}`,
    });
  })();

  const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(doc.id);
  return res.json({ document: updated });
});

module.exports = router;
