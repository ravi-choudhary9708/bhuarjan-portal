const fs = require('fs');
const path = require('path');
const express = require('express');
const { db, UPLOADS_DIR } = require('../db/database');
const { ensureSeedPdfForFileName } = require('../db/seed');
const { authenticate, requireRole } = require('../middleware/auth');
const { uploadBeneficiaryPdf, uploadVoucher, hasValidMagicBytes } = require('../middleware/upload');
const {
  asyncHandler,
  canAccessClaim,
  nowTimestamp,
  parsePositiveId,
  recordAuditLog,
} = require('../utils/claimHelpers');

const router = express.Router();

function unlinkIfInsideUploads(relOrAbsPath) {
  if (!relOrAbsPath) return;
  const normalized = String(relOrAbsPath).replace(/\\/g, '/');
  const resolved = path.isAbsolute(relOrAbsPath)
    ? path.resolve(relOrAbsPath)
    : path.resolve(UPLOADS_DIR, path.basename(normalized));
  if (resolved.startsWith(UPLOADS_DIR) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

function selectUploadMiddleware(req, res, next) {
  const isOfficerVoucher = req.user && req.user.role === 'officer';
  const uploader = isOfficerVoucher
    ? uploadVoucher.single('file')
    : uploadBeneficiaryPdf.single('file');
  return uploader(req, res, next);
}

// Upload a supporting document for a claim
router.post(
  '/claims/:id/documents',
  authenticate,
  selectUploadMiddleware,
  asyncHandler(async (req, res) => {
    const claimId = parsePositiveId(req.params.id);
    const claim = claimId
      ? await db.queryOne('SELECT * FROM claims WHERE id = $1', [claimId])
      : null;

    if (!claim) {
      unlinkIfInsideUploads(req.file?.path);
      return res.status(404).json({ error: 'Claim not found.' });
    }
    if (!canAccessClaim(req.user, claim)) {
      unlinkIfInsideUploads(req.file?.path);
      return res.status(403).json({ error: 'You cannot upload documents for this claim.' });
    }
    if (req.user.role === 'beneficiary' && !['Submitted', 'Objection Raised'].includes(claim.status)) {
      unlinkIfInsideUploads(req.file?.path);
      return res.status(400).json({
        error: 'Documents can only be uploaded while a claim is Submitted or Objection Raised.',
      });
    }
    if (!req.file) {
      return res.status(400).json({
        error:
          req.user.role === 'officer'
            ? 'Please attach a PDF, JPG, or PNG file.'
            : 'Please attach a PDF file (.pdf). / कृपया एक PDF फ़ाइल संलग्न करें।',
      });
    }

    const uploadMode = req.user.role === 'officer' ? 'voucher' : 'pdf';
    if (!hasValidMagicBytes(req.file.path, uploadMode)) {
      unlinkIfInsideUploads(req.file.path);
      return res.status(400).json({
        error:
          uploadMode === 'voucher'
            ? 'Uploaded file content does not match a valid PDF, JPG, or PNG signature.'
            : 'Uploaded file is not a valid PDF document (%PDF- signature required).',
      });
    }

    const docType = String(req.body.doc_type || 'Supporting Document').trim();
    const slotMatch = docType.match(/^(16\.[A-K])\b/i);
    const slotPrefix = slotMatch ? slotMatch[1].toUpperCase() : '';
    const relPath = `/uploads/${req.file.filename}`;

    const { doc, replacedPaths } = await db.transaction(async (tx) => {
      const staleDocs = slotPrefix
        ? await tx.query(
            'SELECT id, file_path, file_name FROM documents WHERE claim_id = $1 AND UPPER(doc_type) LIKE $2',
            [claim.id, `${slotPrefix}%`]
          )
        : [];

      if (staleDocs.length > 0) {
        for (const stale of staleDocs) {
          await tx.execute('DELETE FROM documents WHERE id = $1', [stale.id]);
        }
      }

      const insertedDoc = await tx.queryOne(
        `INSERT INTO documents (claim_id, doc_type, file_name, file_path, verified_status, officer_remark)
         ${tx.outputInserted()}
         VALUES ($1, $2, $3, $4, 'Pending', '')
         ${tx.returningAll()}`,
        [claim.id, docType, req.file.originalname, relPath]
      );

      await tx.execute('UPDATE claims SET updated_at = $1 WHERE id = $2', [
        nowTimestamp(),
        claim.id,
      ]);

      await recordAuditLog({
        claimId: claim.id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: staleDocs.length > 0 ? 'Document Replaced' : 'Document Uploaded',
        remarks:
          staleDocs.length > 0
            ? `Replaced ${docType} with ${req.file.originalname}`
            : `Uploaded ${docType}: ${req.file.originalname}`,
        client: tx,
      });

      return {
        doc: insertedDoc,
        replacedPaths: staleDocs.map((s) => s.file_path),
      };
    });

    for (const oldPath of replacedPaths) {
      unlinkIfInsideUploads(oldPath);
    }

    return res.status(201).json({ document: doc });
  })
);

// Securely view/download a document for authorized claim owner, Officer, or DM
router.get(
  '/documents/:id/view',
  authenticate,
  asyncHandler(async (req, res) => {
    const docId = parsePositiveId(req.params.id);
    const doc = docId ? await db.queryOne('SELECT * FROM documents WHERE id = $1', [docId]) : null;
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const claim = await db.queryOne('SELECT * FROM claims WHERE id = $1', [doc.claim_id]);
    if (!canAccessClaim(req.user, claim)) {
      return res.status(403).json({ error: 'Access denied to this document.' });
    }

    const fileName = path.basename(String(doc.file_path || '').replace(/\\/g, '/'));
    const absPath = path.resolve(UPLOADS_DIR, fileName);
    if (!absPath.startsWith(UPLOADS_DIR)) {
      return res.status(404).json({ error: 'Stored file missing on disk.' });
    }
    if (!fs.existsSync(absPath)) {
      ensureSeedPdfForFileName(fileName);
    }
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ error: 'Stored file missing on disk.' });
    }

    const safeDispositionName = String(doc.file_name || 'document.pdf')
      .replace(/["\\\r\n]/g, '_')
      .slice(0, 120);

    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename="${safeDispositionName}"`,
    });

    return res.sendFile(absPath, {
      cacheControl: false,
      lastModified: false,
      etag: false,
    });
  })
);

// Officer marks individual document as Verified or Objection with optional per-document remark (Check-Slip 6 अभ्युक्ति)
router.patch(
  '/documents/:id/verify',
  authenticate,
  requireRole('officer'),
  asyncHandler(async (req, res) => {
    const docId = parsePositiveId(req.params.id);
    const doc = docId ? await db.queryOne('SELECT * FROM documents WHERE id = $1', [docId]) : null;
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const { verified_status: status, officer_remark: rawRemark } = req.body || {};
    if (!['Pending', 'Verified', 'Objection'].includes(status)) {
      return res.status(400).json({ error: 'Invalid verification status.' });
    }

    const nextRemark =
      rawRemark !== undefined ? String(rawRemark).trim() : doc.officer_remark || '';

    const updated = await db.transaction(async (tx) => {
      const row = await tx.queryOne(
        `UPDATE documents
         SET verified_status = $1, officer_remark = $2
         ${tx.outputInserted()}
         WHERE id = $3
         ${tx.returningAll()}`,
        [status, nextRemark, doc.id]
      );
      await recordAuditLog({
        claimId: doc.claim_id,
        actorName: req.user.name,
        actorRole: req.user.role,
        action: `Document ${status}`,
        remarks: `${doc.doc_type} (${doc.file_name}) marked as ${status}${nextRemark ? ` — ${nextRemark}` : '.'}`,
        client: tx,
      });
      return row;
    });

    return res.json({ document: updated });
  })
);

module.exports = router;
