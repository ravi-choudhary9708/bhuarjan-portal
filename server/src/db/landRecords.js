const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { loadOptionalEnvFiles } = require('../utils/config');

if (require.main === module) {
  loadOptionalEnvFiles([
    path.resolve(__dirname, '../../../.env'),
    path.resolve(__dirname, '../../.env'),
  ]);
}

const { db, initializeSchema } = require('./database');

const PUBLIC_DIR = path.resolve(__dirname, '../../../public');

const PROJECT_SHORTNAMES = new Map([
  ['Lohna_Bangama_Unicode.xlsx::Lohna', 'Lohna Industrial Center (लोहना औद्योगिक केंद्र)'],
  ['Lohna_Bangama_Unicode.xlsx::Bangama', 'Bangama Industrial Center (बनगामा औद्योगिक केंद्र)'],
  ['Mithila_Hat_Unicode.xlsx::Sheet1', 'Mithila Haat Expansion (मिथिला हाट विस्तारीकरण)'],
  ['Ring_Road_Madhubani_Unicode.xlsx::Sheet1', 'Madhubani Ring Road (मधुबनी रिंग रोड)'],
  ['ROB_Report_Unicode.xlsx::ROB Report Unicode', 'Jaynagar ROB Approach Road (जयनगर आरओबी)'],
]);

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function readZipEntries(filePath) {
  const buf = fs.readFileSync(filePath);
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Invalid XLSX/ZIP file (missing EOCD): ${filePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let offset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  for (let i = 0; i < totalEntries; i += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);

    entries.set(name, { method, compressedSize, localHeaderOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }

  return {
    getText(entryName) {
      const meta = entries.get(entryName);
      if (!meta) return null;
      const lh = meta.localHeaderOffset;
      if (buf.readUInt32LE(lh) !== 0x04034b50) return null;
      const fnLen = buf.readUInt16LE(lh + 26);
      const exLen = buf.readUInt16LE(lh + 28);
      const dataStart = lh + 30 + fnLen + exLen;
      const raw = buf.subarray(dataStart, dataStart + meta.compressedSize);
      const inflated = meta.method === 0 ? raw : zlib.inflateRawSync(raw);
      return inflated.toString('utf8');
    },
  };
}

function colRefToIndex(ref) {
  const letters = String(ref || '').replace(/\d+$/, '');
  let n = 0;
  for (let i = 0; i < letters.length; i += 1) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const strings = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    let text = '';
    tRegex.lastIndex = 0;
    let tMatch;
    while ((tMatch = tRegex.exec(siMatch[1])) !== null) {
      text += decodeXmlEntities(tMatch[1]);
    }
    strings.push(text);
  }
  return strings;
}

function parseAttrs(attrString) {
  const attrs = {};
  const attrRegex = /([A-Za-z0-9_.:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = attrRegex.exec(attrString)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2]);
  }
  return attrs;
}

function parseWorksheetRows(xml, sharedStrings) {
  if (!xml) return [];
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

  let rowMatch;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const cells = new Map();
    cellRegex.lastIndex = 0;
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      const attrs = parseAttrs(cellMatch[1]);
      const inner = cellMatch[2] || '';
      if (!inner) continue;
      const idx = colRefToIndex(attrs.r);
      const cellType = attrs.t || '';
      let val = '';

      if (cellType === 'inlineStr') {
        tRegex.lastIndex = 0;
        let tm;
        while ((tm = tRegex.exec(inner)) !== null) {
          val += decodeXmlEntities(tm[1]);
        }
      } else {
        const vMatch = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        if (vMatch) {
          val = cellType === 's' ? sharedStrings[Number(vMatch[1])] ?? '' : decodeXmlEntities(vMatch[1]);
        }
      }

      if (val !== '') {
        cells.set(idx, String(val));
      }
    }

    if (cells.size > 0) {
      const maxCol = Math.max(...cells.keys());
      const rowArr = [];
      for (let i = 0; i <= maxCol; i += 1) {
        rowArr.push(cells.get(i) || '');
      }
      rows.push(rowArr);
    }
  }

  return rows;
}

function cleanProjectTitle(rawTitle) {
  return String(rawTitle || '')
    .replace(/^\s*परियोजना\s*का\s*नाम\s*[-ः:—]*\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKhata(raw) {
  return String(raw || '')
    .replace(/^`+|`+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKhesra(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((part) => part.trim().replace(/,+$/, '').trim())
    .filter(Boolean)
    .join(', ');
}

function parseXlsxFile(filePath) {
  const sourceFile = path.basename(filePath);
  const zip = readZipEntries(filePath);
  const sharedStrings = parseSharedStrings(zip.getText('xl/sharedStrings.xml'));
  const workbookXml = zip.getText('xl/workbook.xml') || '';
  const relsXml = zip.getText('xl/_rels/workbook.xml.rels') || '';

  const relMap = new Map();
  const relRegex = /<Relationship\b([^>]*)\/?>/g;
  let relMatch;
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const attrs = parseAttrs(relMatch[1]);
    if (attrs.Id && attrs.Target) {
      let target = attrs.Target.replace(/^\/+/, '');
      if (!target.startsWith('xl/')) target = `xl/${target}`;
      relMap.set(attrs.Id, target);
    }
  }

  const records = [];
  const sheetRegex = /<sheet\b([^>]*)\/?>/g;
  let sheetMatch;
  while ((sheetMatch = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = parseAttrs(sheetMatch[1]);
    const sheetName = attrs.name || '';
    const rid = attrs['r:id'];
    const target = relMap.get(rid);
    if (!target) continue;

    const rows = parseWorksheetRows(zip.getText(target), sharedStrings);
    if (rows.length < 3) continue;

    const projectName =
      PROJECT_SHORTNAMES.get(`${sourceFile}::${sheetName}`) ||
      cleanProjectTitle(rows[0]?.[0] || '');
    const headerRow = rows[1].map((cell) => String(cell || '').trim());
    const hasSerialCol = Boolean(headerRow[0] && /क्र/u.test(headerRow[0]));
    const colOffset = hasSerialCol ? 1 : 0;

    for (let r = 2; r < rows.length; r += 1) {
      const row = rows[r];
      const anchal = String(row[colOffset] || '').replace(/\s+/g, ' ').trim();
      const mauza = String(row[colOffset + 1] || '').replace(/\s+/g, ' ').trim();
      const khataNo = normalizeKhata(row[colOffset + 2] || '');
      const khesraNo = normalizeKhesra(row[colOffset + 3] || '');

      if (!anchal || !mauza || !khataNo || !khesraNo) continue;

      records.push({
        anchal,
        mauza,
        khata_no: khataNo,
        khesra_no: khesraNo,
        project_name: projectName,
        source_file: sourceFile,
      });
    }
  }

  return records;
}

function parseAllPublicLandParcels(publicDir = PUBLIC_DIR) {
  if (!fs.existsSync(publicDir)) return [];
  const files = fs
    .readdirSync(publicDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx'))
    .sort();

  const allRecords = [];
  for (const fileName of files) {
    const fullPath = path.join(publicDir, fileName);
    allRecords.push(...parseXlsxFile(fullPath));
  }
  return allRecords;
}

async function ensureLandParcelsLoaded({ force = false, publicDir = PUBLIC_DIR } = {}) {
  await initializeSchema();

  const countRow = await db.queryOne('SELECT CAST(COUNT(*) AS INT) AS count FROM land_parcels');
  const existingCount = Number(countRow?.count || 0);
  if (!force && existingCount > 0) {
    return { skipped: true, count: existingCount };
  }

  const records = parseAllPublicLandParcels(publicDir);
  if (records.length === 0) {
    return { skipped: true, count: existingCount };
  }

  return db.transaction(async (tx) => {
    if (force) {
      if (tx.dialect === 'mssql') {
        await tx.execute('DELETE FROM land_parcels');
        await tx.execute("DBCC CHECKIDENT ('dbo.land_parcels', RESEED, 0)");
      } else if (tx.dialect === 'postgres') {
        await tx.execute('TRUNCATE TABLE land_parcels RESTART IDENTITY');
      } else {
        await tx.execute('DELETE FROM land_parcels');
        await tx.execute("DELETE FROM sqlite_sequence WHERE name = 'land_parcels'");
      }
    }

    const CHUNK_SIZE = 150;
    for (let i = 0; i < records.length; i += CHUNK_SIZE) {
      const chunk = records.slice(i, i + CHUNK_SIZE);
      const params = [];
      const tuples = chunk.map((rec, idx) => {
        const base = idx * 6;
        params.push(
          rec.anchal,
          rec.mauza,
          rec.khata_no,
          rec.khesra_no,
          rec.project_name,
          rec.source_file
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
      });
      await tx.execute(
        `INSERT INTO land_parcels (anchal, mauza, khata_no, khesra_no, project_name, source_file) VALUES ${tuples.join(', ')}`,
        params
      );
    }

    return { skipped: false, count: records.length };
  });
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  ensureLandParcelsLoaded({ force })
    .then(async (result) => {
      console.log(`Land parcels import result (${db.dialect}):`, result);
      await db.close();
    })
    .catch(async (err) => {
      console.error('Land parcels import failed:', err);
      await db.close().catch(() => {});
      process.exit(1);
    });
}

module.exports = {
  parseAllPublicLandParcels,
  ensureLandParcelsLoaded,
};
