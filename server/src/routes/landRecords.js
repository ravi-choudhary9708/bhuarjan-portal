const express = require('express');
const { db } = require('../db/database');
const { asyncHandler } = require('../utils/claimHelpers');

const router = express.Router();

function naturalCompare(a, b) {
  return String(a || '').localeCompare(String(b || ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

// List distinct Blocks (Anchal) stored in land_parcels
router.get(
  '/blocks',
  asyncHandler(async (_req, res) => {
    const rows = await db.query(
      `SELECT anchal,
              CAST(COUNT(DISTINCT mauza) AS INT) AS mauza_count,
              CAST(COUNT(*) AS INT) AS parcel_count
       FROM land_parcels
       GROUP BY anchal`
    );

    const blocks = rows
      .map((r) => ({
        anchal: r.anchal,
        mauza_count: Number(r.mauza_count || 0),
        parcel_count: Number(r.parcel_count || 0),
      }))
      .sort((a, b) => naturalCompare(a.anchal, b.anchal));

    return res.json({ blocks });
  })
);

// List distinct Maujas for a selected Block (Anchal)
router.get(
  '/mauzas',
  asyncHandler(async (req, res) => {
    const block = String(req.query.block || '').trim();
    if (!block) {
      return res.json({ block: '', mauzas: [] });
    }

    const rows = await db.query(
      `SELECT mauza,
              MAX(project_name) AS project_name,
              CAST(COUNT(*) AS INT) AS parcel_count
       FROM land_parcels
       WHERE anchal = $1
       GROUP BY mauza`,
      [block]
    );

    const mauzas = rows
      .map((r) => ({
        mauza: r.mauza,
        project_name: r.project_name || '',
        parcel_count: Number(r.parcel_count || 0),
      }))
      .sort((a, b) => naturalCompare(a.mauza, b.mauza));

    return res.json({ block, mauzas });
  })
);

// List Khata & Khesra options for a selected Block + Mauja (with optional Khata refinement)
router.get(
  '/parcels',
  asyncHandler(async (req, res) => {
    const block = String(req.query.block || '').trim();
    const mauza = String(req.query.mauza || '').trim();
    const khata = String(req.query.khata || '').trim();

    if (!block || !mauza) {
      return res.json({
        block,
        mauza,
        khata,
        khatas: [],
        khesras: [],
        records: [],
      });
    }

    const allInMauza = await db.query(
      `SELECT id, khata_no, khesra_no, project_name, source_file
       FROM land_parcels
       WHERE anchal = $1 AND mauza = $2
       ORDER BY id ASC`,
      [block, mauza]
    );

    const khataSet = new Set();
    for (const row of allInMauza) {
      if (row.khata_no) khataSet.add(row.khata_no);
    }
    const khatas = Array.from(khataSet).sort(naturalCompare);

    const matchingRecords = khata
      ? allInMauza.filter((row) => row.khata_no === khata)
      : allInMauza;

    const khesraSet = new Set();
    for (const row of matchingRecords) {
      if (row.khesra_no) khesraSet.add(row.khesra_no);
    }
    const khesras = Array.from(khesraSet).sort(naturalCompare);

    return res.json({
      block,
      mauza,
      khata,
      khatas,
      khesras,
      records: matchingRecords,
    });
  })
);

module.exports = router;
