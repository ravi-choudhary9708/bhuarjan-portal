const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { UPLOADS_DIR } = require('../db/database');

const VOUCHER_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function startsWithBytes(buffer, bytesRead, signature) {
  if (bytesRead < signature.length) return false;
  return signature.every((byte, idx) => buffer[idx] === byte);
}

function hasValidMagicBytes(filePath, mode = 'pdf') {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    if (startsWithBytes(header, bytesRead, PDF_SIGNATURE)) {
      return true;
    }
    if (mode === 'voucher') {
      return (
        startsWithBytes(header, bytesRead, PNG_SIGNATURE) ||
        startsWithBytes(header, bytesRead, JPEG_SIGNATURE)
      );
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const baseName = path
      .basename(file.originalname, ext)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'document';
    const claimPart = req.params.id ? `claim-${req.params.id}` : 'doc';
    cb(null, `${claimPart}-${Date.now()}-${baseName}${ext}`);
  },
});

function pdfOnlyFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  if (ext !== '.pdf' || (mime && mime !== 'application/pdf' && mime !== 'application/octet-stream')) {
    const err = new Error(
      'Only PDF format (.pdf) is permitted for claim documents (max 5 MB). / दावा दस्तावेज़ केवल PDF प्रारूप (.pdf) में ही मान्य हैं (अधिकतम 5 MB)।'
    );
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
}

function voucherFileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!VOUCHER_EXTENSIONS.has(ext)) {
    const err = new Error('Only PDF, JPG, and PNG files are permitted for payment vouchers.');
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
}

const uploadBeneficiaryPdf = multer({
  storage,
  fileFilter: pdfOnlyFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

const uploadVoucher = multer({
  storage,
  fileFilter: voucherFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

module.exports = {
  upload: uploadVoucher,
  uploadBeneficiaryPdf,
  uploadVoucher,
  hasValidMagicBytes,
};
