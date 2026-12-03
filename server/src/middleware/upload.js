const path = require('path');
const multer = require('multer');
const { UPLOADS_DIR } = require('../db/database');

const VOUCHER_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);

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
    return cb(
      new Error(
        'Only PDF format (.pdf) is permitted for claim documents (max 5 MB). / दावा दस्तावेज़ केवल PDF प्रारूप (.pdf) में ही मान्य हैं (अधिकतम 5 MB)।'
      )
    );
  }
  return cb(null, true);
}

function voucherFileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!VOUCHER_EXTENSIONS.has(ext)) {
    return cb(new Error('Only PDF, JPG, and PNG files are permitted for payment vouchers.'));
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
};
