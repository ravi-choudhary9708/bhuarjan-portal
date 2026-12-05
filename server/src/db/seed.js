const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

if (require.main === module && typeof process.loadEnvFile === 'function') {
  for (const envCandidate of [
    path.resolve(__dirname, '../../../.env'),
    path.resolve(__dirname, '../../.env'),
  ]) {
    if (fs.existsSync(envCandidate)) {
      try {
        process.loadEnvFile(envCandidate);
      } catch {
        // ignore
      }
    }
  }
}

const { db, UPLOADS_DIR, initializeSchema } = require('./database');

function escapePdfText(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function createSamplePdf(filePath, title, lines) {
  const safeTitle = escapePdfText(title);
  const contentLines = [
    'BT',
    '/F1 14 Tf',
    '50 760 Td',
    `(${safeTitle}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    '(Government of Bihar - Revenue & Land Reforms Department | Directorate of Land Acquisition) Tj',
    '0 -16 Td',
    '(Ref: Letter No. 14/DLA/Margdarshan-06/2023-918/Ra. dated 01-06-2026 | Check-Slip 6) Tj',
    '0 -16 Td',
    '(-----------------------------------------------------------------------------------------) Tj',
  ];

  for (const line of lines) {
    contentLines.push('0 -18 Td');
    contentLines.push(`(${escapePdfText(line)}) Tj`);
  }
  contentLines.push('ET');

  const streamContent = contentLines.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    const off = String(offsets[i]).padStart(10, '0');
    pdf += `${off} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  fs.writeFileSync(filePath, pdf, 'utf8');
}

function daysAgo(days) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

const CHECKSLIP_DOC_TYPES = {
  A: '16.A Land Possession Certificate (Original)',
  B: '16.B Sale Deed / Registered Deed / Khatiyaan',
  C: '16.C Latest Land Revenue Receipt',
  D: '16.D Shapath Patr',
  E: '16.E Notice issued for Payment',
  F: '16.F Bond Paper / Bandh Patr',
  G: '16.G Bank Account Passbook',
  H: '16.H PAN Card',
  I: '16.I Aadhaar Card',
  J: '16.J Vanshavali / Genealogy (Original)',
  K: '16.K Co-sharers Consent Letter (Original)',
};

function writeClaimSamplePdf(claim, key) {
  const docType = CHECKSLIP_DOC_TYPES[key];
  const fileName = `${claim.application_no}-16-${key.toLowerCase()}.pdf`;
  const filePath = `/uploads/${fileName}`;
  const absPath = path.join(UPLOADS_DIR, fileName);

  if (!fs.existsSync(absPath)) {
    createSamplePdf(absPath, `${docType} — ${claim.application_no}`, [
      `L.A. Number / Award: ${claim.la_number} (${claim.award_no})`,
      `Project: ${claim.project_name} (${claim.applicable_act})`,
      `Raiyat: ${claim.beneficiary_name} (S/o or W/o ${claim.father_or_husband_name})`,
      `Address: Vill ${claim.village}, PO ${claim.post_office}, PS ${claim.police_station}`,
      `Block/Circle: ${claim.block_circle}, Sub-Div: ${claim.sub_division}, Dist: ${claim.district}, Bihar - ${claim.pincode}`,
      `Land Parcel: Mauza ${claim.mauza}, Plot/Khesra ${claim.plot_number}, Rakwa ${claim.acquired_rakwa} Dec`,
      `Sanctioned Compensation: INR ${claim.sanctioned_amount.toLocaleString('en-IN')}`,
      key === 'I'
        ? 'Identity Document: Secured Aadhaar PDF Attachment (Raw number masked for privacy)'
        : `Document Slot: ${docType} (Sample PDF)`,
    ]);
  }

  return { docType, fileName, filePath };
}

function buildSeedClaims(beneficiaryUserId) {
  return [
      {
        application_no: 'BHU-MDB-2026-0001',
        award_no: 'AWD-NH527B-104',
        la_number: 'LA-NH527B-2026-104',
        project_name: 'NH-527B Highway Expansion',
        applicable_act: 'NH Act, 1956',
        district: 'Madhubani',
        anchal: 'Pandaul',
        block_circle: 'Pandaul',
        sub_division: 'Sadar Madhubani',
        village: 'Sagarpur',
        post_office: 'Sagarpur',
        police_station: 'Pandaul',
        state: 'Bihar',
        pincode: '847234',
        mauza: 'Sagarpur',
        thana_no: '118',
        khata_no: '142',
        khesra_no: '814',
        plot_number: '814',
        acquired_area_decimal: 14.5,
        acquired_rakwa: 14.5,
        sanctioned_amount: 645000,
        beneficiary_id: beneficiaryUserId,
        beneficiary_name: 'Ramesh Kumar Mandal',
        father_or_husband_name: 'Late Bindeshwar Mandal',
        mobile: '9876543210',
        aadhaar_last4: '',
        bank_name: 'State Bank of India',
        account_no: '30918475612',
        ifsc_code: 'SBIN0001234',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Disbursed',
        officer_remark: 'Check-Slip 6 verified against Award register. DBT transfer initiated via PFMS.',
        disbursement_ref_no: 'UTR261118SBI94821',
        disbursement_date: '2026-11-18',
        disbursement_amount: 645000,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(28),
        updated_at: daysAgo(4),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0002',
        award_no: 'AWD-RAIL-208',
        la_number: 'LA-RAIL-2026-208',
        project_name: 'Darbhanga-Madhubani Rail Doubling',
        applicable_act: 'Railways (Special) Act, 2008',
        district: 'Madhubani',
        anchal: 'Pandaul',
        block_circle: 'Pandaul',
        sub_division: 'Sadar Madhubani',
        village: 'Sakri Bazar',
        post_office: 'Sakri',
        police_station: 'Sakri',
        state: 'Bihar',
        pincode: '847239',
        mauza: 'Sakri',
        thana_no: '124',
        khata_no: '76',
        khesra_no: '509',
        plot_number: '509',
        acquired_area_decimal: 8.25,
        acquired_rakwa: 8.25,
        sanctioned_amount: 396000,
        beneficiary_id: beneficiaryUserId,
        beneficiary_name: 'Ramesh Kumar Mandal',
        father_or_husband_name: 'Late Bindeshwar Mandal',
        mobile: '9876543210',
        aadhaar_last4: '',
        bank_name: 'Uttar Bihar Gramin Bank',
        account_no: '100452189044',
        ifsc_code: 'CBIN0R10001',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Objection Raised',
        officer_remark: 'Uploaded 16.A LPC PDF scan is blurred and missing Circle Officer seal. Please upload clear LPC and latest 2025-26 Lagaan Rasid (16.C).',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(21),
        updated_at: daysAgo(6),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0003',
        award_no: 'AWD-KOSI-039',
        la_number: 'LA-KOSI-2026-039',
        project_name: 'Kosi-Mechi Irrigation Canal',
        applicable_act: 'RFCTLARR Act, 2013',
        district: 'Madhubani',
        anchal: 'Rahika',
        block_circle: 'Rahika',
        sub_division: 'Sadar Madhubani',
        village: 'Saurath',
        post_office: 'Saurath',
        police_station: 'Rahika',
        state: 'Bihar',
        pincode: '847213',
        mauza: 'Saurath',
        thana_no: '52',
        khata_no: '311',
        khesra_no: '1204',
        plot_number: '1204',
        acquired_area_decimal: 11.0,
        acquired_rakwa: 11.0,
        sanctioned_amount: 462000,
        beneficiary_id: beneficiaryUserId,
        beneficiary_name: 'Ramesh Kumar Mandal',
        father_or_husband_name: 'Late Bindeshwar Mandal',
        mobile: '9876543210',
        aadhaar_last4: '',
        bank_name: 'State Bank of India',
        account_no: '30918475612',
        ifsc_code: 'SBIN0001234',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 1,
        status: 'Under Review',
        officer_remark: 'Check-Slip 6 verification in progress with Rahika Anchal Register-II.',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(15),
        updated_at: daysAgo(3),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I', 'J'],
      },
      {
        application_no: 'BHU-MDB-2026-0004',
        award_no: 'AWD-NH527B-077',
        la_number: 'LA-NH527B-2026-077',
        project_name: 'NH-527B Highway Expansion',
        applicable_act: 'NH Act, 1956',
        district: 'Madhubani',
        anchal: 'Pandaul',
        block_circle: 'Pandaul',
        sub_division: 'Sadar Madhubani',
        village: 'Pandaul',
        post_office: 'Pandaul',
        police_station: 'Pandaul',
        state: 'Bihar',
        pincode: '847234',
        mauza: 'Pandaul Khas',
        thana_no: '121',
        khata_no: '94',
        khesra_no: '412',
        plot_number: '412',
        acquired_area_decimal: 6.5,
        acquired_rakwa: 6.5,
        sanctioned_amount: 292500,
        beneficiary_id: beneficiaryUserId,
        beneficiary_name: 'Ramesh Kumar Mandal',
        father_or_husband_name: 'Late Bindeshwar Mandal',
        mobile: '9876543210',
        aadhaar_last4: '',
        bank_name: 'State Bank of India',
        account_no: '30918475612',
        ifsc_code: 'SBIN0001234',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Disbursed',
        officer_remark: 'Full compensation credited via NEFT/PFMS.',
        disbursement_ref_no: 'UTR261029SBI61042',
        disbursement_date: '2026-10-29',
        disbursement_amount: 292500,
        beneficiary_confirmed: 'Received',
        created_at: daysAgo(45),
        updated_at: daysAgo(25),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0005',
        award_no: 'AWD-NH527B-119',
        la_number: 'LA-NH527B-2026-119',
        project_name: 'NH-527B Highway Expansion',
        applicable_act: 'NH Act, 1956',
        district: 'Madhubani',
        anchal: 'Rahika',
        block_circle: 'Rahika',
        sub_division: 'Sadar Madhubani',
        village: 'Rahika',
        post_office: 'Rahika',
        police_station: 'Rahika',
        state: 'Bihar',
        pincode: '847211',
        mauza: 'Rahika',
        thana_no: '45',
        khata_no: '218',
        khesra_no: '971',
        plot_number: '971',
        acquired_area_decimal: 19.0,
        acquired_rakwa: 19.0,
        sanctioned_amount: 855000,
        beneficiary_id: null,
        beneficiary_name: 'Sita Devi',
        father_or_husband_name: 'W/o Late Ramcharitra Jha',
        mobile: '9934120876',
        aadhaar_last4: '',
        bank_name: 'Punjab National Bank',
        account_no: '4421000100983211',
        ifsc_code: 'PUNB0442100',
        payment_mode: 'DBT',
        is_joint_jamabandi: 1,
        is_ancestral_claim: 1,
        status: 'Verified & Approved',
        officer_remark: 'Original Vanshavali (16.J), Co-sharers consent (16.K), and LPC verified. Queued for PFMS batch release.',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(19),
        updated_at: daysAgo(2),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'],
      },
      {
        application_no: 'BHU-MDB-2026-0006',
        award_no: 'AWD-KOSI-044',
        la_number: 'LA-KOSI-2026-044',
        project_name: 'Kosi-Mechi Irrigation Canal',
        applicable_act: 'RFCTLARR Act, 2013',
        district: 'Madhubani',
        anchal: 'Jhanjharpur',
        block_circle: 'Jhanjharpur',
        sub_division: 'Jhanjharpur',
        village: 'Kanhauli',
        post_office: 'Jhanjharpur',
        police_station: 'Jhanjharpur',
        state: 'Bihar',
        pincode: '847404',
        mauza: 'Kanhauli',
        thana_no: '209',
        khata_no: '53',
        khesra_no: '633',
        plot_number: '633',
        acquired_area_decimal: 22.0,
        acquired_rakwa: 22.0,
        sanctioned_amount: 924000,
        beneficiary_id: null,
        beneficiary_name: 'Maheshwar Jha',
        father_or_husband_name: 'Late Suryakant Jha',
        mobile: '9431082245',
        aadhaar_last4: '',
        bank_name: 'Central Bank of India',
        account_no: '3318940221',
        ifsc_code: 'CBIN0281452',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Disbursed',
        officer_remark: 'Disbursed via RTGS against Award AWD-KOSI-044.',
        disbursement_ref_no: 'UTR261110CBI77291',
        disbursement_date: '2026-11-10',
        disbursement_amount: 924000,
        beneficiary_confirmed: 'Not Received',
        created_at: daysAgo(39),
        updated_at: daysAgo(1),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0007',
        award_no: 'AWD-RAIL-215',
        la_number: 'LA-RAIL-2026-215',
        project_name: 'Darbhanga-Madhubani Rail Doubling',
        applicable_act: 'Railways (Special) Act, 2008',
        district: 'Madhubani',
        anchal: 'Rahika',
        block_circle: 'Rahika',
        sub_division: 'Sadar Madhubani',
        village: 'Satlakha',
        post_office: 'Satlakha',
        police_station: 'Rahika',
        state: 'Bihar',
        pincode: '847212',
        mauza: 'Satlakha',
        thana_no: '49',
        khata_no: '188',
        khesra_no: '1108',
        plot_number: '1108',
        acquired_area_decimal: 9.75,
        acquired_rakwa: 9.75,
        sanctioned_amount: 468000,
        beneficiary_id: null,
        beneficiary_name: 'Md. Shamim Ansari',
        father_or_husband_name: 'Md. Suleman Ansari',
        mobile: '9708451123',
        aadhaar_last4: '',
        bank_name: 'Bank of Baroda',
        account_no: '29180100014587',
        ifsc_code: 'BARB0RAHIKA',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Disbursed',
        officer_remark: 'Check-Slip 6 verified & settled via DBT.',
        disbursement_ref_no: 'UTR261104BOB31890',
        disbursement_date: '2026-11-04',
        disbursement_amount: 468000,
        beneficiary_confirmed: 'Received',
        created_at: daysAgo(35),
        updated_at: daysAgo(14),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0008',
        award_no: 'AWD-KOSI-051',
        la_number: 'LA-KOSI-2026-051',
        project_name: 'Kosi-Mechi Irrigation Canal',
        applicable_act: 'RFCTLARR Act, 2013',
        district: 'Madhubani',
        anchal: 'Benipatti',
        block_circle: 'Benipatti',
        sub_division: 'Benipatti',
        village: 'Basaith',
        post_office: 'Basaith Chanpura',
        police_station: 'Benipatti',
        state: 'Bihar',
        pincode: '847102',
        mauza: 'Basaith',
        thana_no: '91',
        khata_no: '119',
        khesra_no: '442',
        plot_number: '442',
        acquired_area_decimal: 16.0,
        acquired_rakwa: 16.0,
        sanctioned_amount: 672000,
        beneficiary_id: null,
        beneficiary_name: 'Birendra Prasad Yadav',
        father_or_husband_name: 'Ramdev Yadav',
        mobile: '9835290184',
        aadhaar_last4: '',
        bank_name: 'State Bank of India',
        account_no: '38291044712',
        ifsc_code: 'SBIN0004512',
        payment_mode: 'Cheque',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Verified & Approved',
        officer_remark: 'Senior citizen opted for Account Payee Cheque at DLAO counter. Cheque preparation approved.',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(24),
        updated_at: daysAgo(3),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0009',
        award_no: 'AWD-NH527B-132',
        la_number: 'LA-NH527B-2026-132',
        project_name: 'NH-527B Highway Expansion',
        applicable_act: 'NH Act, 1956',
        district: 'Madhubani',
        anchal: 'Benipatti',
        block_circle: 'Benipatti',
        sub_division: 'Benipatti',
        village: 'Benipatti',
        post_office: 'Benipatti',
        police_station: 'Benipatti',
        state: 'Bihar',
        pincode: '847223',
        mauza: 'Benipatti',
        thana_no: '88',
        khata_no: '64',
        khesra_no: '295',
        plot_number: '295',
        acquired_area_decimal: 12.5,
        acquired_rakwa: 12.5,
        sanctioned_amount: 562500,
        beneficiary_id: null,
        beneficiary_name: 'Phoolkumari Devi',
        father_or_husband_name: 'W/o Shivshankar Sah',
        mobile: '9122478810',
        aadhaar_last4: '',
        bank_name: 'Canara Bank',
        account_no: '110049281745',
        ifsc_code: 'CNRB0003142',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Objection Raised',
        officer_remark: 'Name on 16.G Bank Passbook ("Phul Kumari") does not match Khatiyaan ("Phoolkumari Devi") and IFSC code appears outdated post-Syndicate merger.',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(32),
        updated_at: daysAgo(12),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0010',
        award_no: 'AWD-RAIL-229',
        la_number: 'LA-RAIL-2026-229',
        project_name: 'Darbhanga-Madhubani Rail Doubling',
        applicable_act: 'Railways (Special) Act, 2008',
        district: 'Madhubani',
        anchal: 'Jhanjharpur',
        block_circle: 'Jhanjharpur',
        sub_division: 'Jhanjharpur',
        village: 'Jhanjharpur',
        post_office: 'Jhanjharpur RS',
        police_station: 'Jhanjharpur',
        state: 'Bihar',
        pincode: '847403',
        mauza: 'Jhanjharpur',
        thana_no: '204',
        khata_no: '275',
        khesra_no: '1503',
        plot_number: '1503',
        acquired_area_decimal: 7.5,
        acquired_rakwa: 7.5,
        sanctioned_amount: 360000,
        beneficiary_id: null,
        beneficiary_name: 'Harinarayan Mishra',
        father_or_husband_name: 'Devendra Mishra',
        mobile: '9955814302',
        aadhaar_last4: '',
        bank_name: 'Punjab National Bank',
        account_no: '1984000105543210',
        ifsc_code: 'PUNB0198400',
        payment_mode: 'DBT',
        is_joint_jamabandi: 1,
        is_ancestral_claim: 0,
        status: 'Under Review',
        officer_remark: 'Under joint-jamabandi share verification by Revenue Karmachari (awaiting 16.K review).',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(27),
        updated_at: daysAgo(18),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0011',
        award_no: 'AWD-KOSI-063',
        la_number: 'LA-KOSI-2026-063',
        project_name: 'Kosi-Mechi Irrigation Canal',
        applicable_act: 'RFCTLARR Act, 2013',
        district: 'Madhubani',
        anchal: 'Jhanjharpur',
        block_circle: 'Jhanjharpur',
        sub_division: 'Jhanjharpur',
        village: 'Araria Sangram',
        post_office: 'Araria Sangram',
        police_station: 'Jhanjharpur',
        state: 'Bihar',
        pincode: '847404',
        mauza: 'Araria Sangram',
        thana_no: '212',
        khata_no: '108',
        khesra_no: '782',
        plot_number: '782',
        acquired_area_decimal: 15.2,
        acquired_rakwa: 15.2,
        sanctioned_amount: 638400,
        beneficiary_id: null,
        beneficiary_name: 'Kamleshwar Mahto',
        father_or_husband_name: 'Rameshwar Mahto',
        mobile: '9430519972',
        aadhaar_last4: '',
        bank_name: 'Uttar Bihar Gramin Bank',
        account_no: '100894321765',
        ifsc_code: 'CBIN0R10001',
        payment_mode: 'DBT',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Submitted',
        officer_remark: '',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(5),
        updated_at: daysAgo(5),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
      {
        application_no: 'BHU-MDB-2026-0012',
        award_no: 'AWD-RAIL-241',
        la_number: 'LA-RAIL-2026-241',
        project_name: 'Darbhanga-Madhubani Rail Doubling',
        applicable_act: 'Railways (Special) Act, 2008',
        district: 'Madhubani',
        anchal: 'Benipatti',
        block_circle: 'Benipatti',
        sub_division: 'Benipatti',
        village: 'Shahpur',
        post_office: 'Shahpur',
        police_station: 'Benipatti',
        state: 'Bihar',
        pincode: '847223',
        mauza: 'Shahpur',
        thana_no: '85',
        khata_no: '154',
        khesra_no: '619',
        plot_number: '619',
        acquired_area_decimal: 10.4,
        acquired_rakwa: 10.4,
        sanctioned_amount: 499200,
        beneficiary_id: null,
        beneficiary_name: 'Sunita Chaudhary',
        father_or_husband_name: 'W/o Ashok Chaudhary',
        mobile: '9801476253',
        aadhaar_last4: '',
        bank_name: 'State Bank of India',
        account_no: '20419874321',
        ifsc_code: 'SBIN0004512',
        payment_mode: 'Cheque',
        is_joint_jamabandi: 0,
        is_ancestral_claim: 0,
        status: 'Submitted',
        officer_remark: '',
        disbursement_ref_no: '',
        disbursement_date: '',
        disbursement_amount: 0,
        beneficiary_confirmed: 'Pending',
        created_at: daysAgo(2),
        updated_at: daysAgo(2),
        docKeys: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I'],
      },
  ];
}

function ensureSeedPdfFiles() {
  for (const claim of buildSeedClaims(null)) {
    for (const key of claim.docKeys) {
      writeClaimSamplePdf(claim, key);
    }
  }
}

function ensureSeedPdfForFileName(fileName) {
  const match = String(fileName || '').match(/^(BHU-MDB-2026-\d+)-16-([a-k])\.pdf$/i);
  if (!match) return false;
  const appNo = match[1].toUpperCase();
  const key = match[2].toUpperCase();
  const claim = buildSeedClaims(null).find((c) => c.application_no === appNo);
  if (!claim || !claim.docKeys.includes(key)) return false;
  writeClaimSamplePdf(claim, key);
  return true;
}

async function seedDatabase({ force = false } = {}) {
  await initializeSchema();

  const existingUsersRow = await db.queryOne('SELECT CAST(COUNT(*) AS INT) AS count FROM users');
  const existingClaimsRow = await db.queryOne('SELECT CAST(COUNT(*) AS INT) AS count FROM claims');
  const existingUsers = Number(existingUsersRow?.count || 0);
  const existingClaims = Number(existingClaimsRow?.count || 0);

  if (!force && existingUsers > 0 && existingClaims > 0) {
    ensureSeedPdfFiles();
    return { skipped: true, users: existingUsers, claims: existingClaims };
  }

  return db.transaction(async (tx) => {
    if (force) {
      if (tx.dialect === 'mssql') {
        await tx.execute('DELETE FROM audit_logs');
        await tx.execute('DELETE FROM documents');
        await tx.execute('DELETE FROM claims');
        await tx.execute('DELETE FROM users');
        await tx.execute("DBCC CHECKIDENT ('dbo.audit_logs', RESEED, 0)");
        await tx.execute("DBCC CHECKIDENT ('dbo.documents', RESEED, 0)");
        await tx.execute("DBCC CHECKIDENT ('dbo.claims', RESEED, 0)");
        await tx.execute("DBCC CHECKIDENT ('dbo.users', RESEED, 0)");
      } else if (tx.dialect === 'postgres') {
        await tx.execute('TRUNCATE TABLE audit_logs, documents, claims, users RESTART IDENTITY CASCADE');
      } else {
        await tx.execute('DELETE FROM audit_logs');
        await tx.execute('DELETE FROM documents');
        await tx.execute('DELETE FROM claims');
        await tx.execute('DELETE FROM users');
        await tx.execute("DELETE FROM sqlite_sequence WHERE name IN ('users', 'claims', 'documents', 'audit_logs')");
      }
      for (const entry of fs.readdirSync(UPLOADS_DIR)) {
        if (entry.endsWith('.pdf')) {
          fs.unlinkSync(path.join(UPLOADS_DIR, entry));
        }
      }
    }

    const passwordHash = bcrypt.hashSync('demo123', 10);

    const demoUsers = [
      {
        name: 'Ramesh Kumar Mandal',
        email_or_phone: '9876543210',
        password: passwordHash,
        role: 'beneficiary',
        designation: 'Raiyat / Landowner',
        anchal: 'Pandaul',
      },
      {
        name: 'Alok Ranjan Verma',
        email_or_phone: 'officer@bhuarjan.bihar.gov.in',
        password: passwordHash,
        role: 'officer',
        designation: 'DLAO Verification Officer',
        anchal: 'Madhubani HQ',
      },
      {
        name: 'Dr. Vandana Kumari, IAS',
        email_or_phone: 'dm@bhuarjan.bihar.gov.in',
        password: passwordHash,
        role: 'dm',
        designation: 'District Magistrate (DM)',
        anchal: 'Madhubani District',
      },
    ];

    const userIds = {};
    for (const user of demoUsers) {
      const inserted = await tx.queryOne(
        `INSERT INTO users (name, email_or_phone, password, role, designation, anchal)
         ${tx.outputInsertedId()}
         VALUES ($1, $2, $3, $4, $5, $6)
         ${tx.returningId()}`,
        [user.name, user.email_or_phone, user.password, user.role, user.designation, user.anchal]
      );
      userIds[user.role] = Number(inserted.id);
    }

    const seedClaims = buildSeedClaims(userIds.beneficiary);

    const claimCols = [
      'application_no', 'award_no', 'la_number', 'project_name', 'applicable_act', 'district',
      'anchal', 'block_circle', 'sub_division', 'village', 'post_office', 'police_station', 'state', 'pincode',
      'mauza', 'thana_no', 'khata_no', 'khesra_no', 'plot_number', 'acquired_area_decimal', 'acquired_rakwa',
      'sanctioned_amount', 'beneficiary_id', 'beneficiary_name', 'father_or_husband_name', 'mobile', 'aadhaar_last4',
      'bank_name', 'account_no', 'ifsc_code', 'payment_mode', 'is_joint_jamabandi', 'is_ancestral_claim',
      'status', 'officer_remark', 'disbursement_ref_no', 'disbursement_date', 'disbursement_amount',
      'beneficiary_confirmed', 'created_at', 'updated_at',
    ];
    const claimPlaceholders = claimCols.map((_, idx) => `$${idx + 1}`).join(', ');
    const insertClaimSql = `
      INSERT INTO claims (${claimCols.join(', ')})
      ${tx.outputInsertedId()}
      VALUES (${claimPlaceholders})
      ${tx.returningId()}
    `;

    const insertDocSql = `
      INSERT INTO documents (claim_id, doc_type, file_name, file_path, verified_status, officer_remark)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;

    const insertAuditSql = `
      INSERT INTO audit_logs (claim_id, actor_name, actor_role, action, remarks, timestamp)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;

    for (const claim of seedClaims) {
      const { docKeys, ...claimRow } = claim;
      const claimValues = claimCols.map((col) => claimRow[col]);
      const insertedClaim = await tx.queryOne(insertClaimSql, claimValues);
      const claimId = Number(insertedClaim.id);

      for (const key of docKeys) {
        const { docType, fileName, filePath } = writeClaimSamplePdf(claim, key);

        let verifiedStatus = 'Pending';
        let docRemark = '';
        if (claim.status === 'Verified & Approved' || claim.status === 'Disbursed') {
          verifiedStatus = 'Verified';
          docRemark = 'Verified against DLAO Check-Slip 6 register.';
        } else if (claim.status === 'Objection Raised') {
          if (claim.application_no === 'BHU-MDB-2026-0002' && key === 'A') {
            verifiedStatus = 'Objection';
            docRemark = 'CO seal blurred; clear original LPC PDF required.';
          } else if (claim.application_no === 'BHU-MDB-2026-0009' && key === 'G') {
            verifiedStatus = 'Objection';
            docRemark = 'Passbook name spelling & IFSC mismatch.';
          } else if (['B', 'D', 'E', 'F', 'I'].includes(key)) {
            verifiedStatus = 'Verified';
            docRemark = 'Matched.';
          }
        }

        await tx.execute(insertDocSql, [
          claimId,
          docType,
          fileName,
          filePath,
          verifiedStatus,
          docRemark,
        ]);
      }

      await tx.execute(insertAuditSql, [
        claimId,
        claim.beneficiary_name,
        'beneficiary',
        'Claim Submitted',
        `Submitted claim under ${claim.applicable_act} for Mauza ${claim.mauza}, L.A. No. ${claim.la_number}, Plot ${claim.plot_number} (${claim.acquired_rakwa} decimals) with ${docKeys.length} PDF documents.`,
        claim.created_at,
      ]);

      if (claim.status !== 'Submitted') {
        await tx.execute(insertAuditSql, [
          claimId,
          'Alok Ranjan Verma',
          'officer',
          'Review Started',
          `Picked up claim for Check-Slip 6 verification against L.A. No. ${claim.la_number}.`,
          claim.updated_at,
        ]);
      }

      if (claim.status === 'Objection Raised') {
        await tx.execute(insertAuditSql, [
          claimId,
          'Alok Ranjan Verma',
          'officer',
          'Objection Raised',
          claim.officer_remark,
          claim.updated_at,
        ]);
      }

      if (claim.status === 'Verified & Approved' || claim.status === 'Disbursed') {
        await tx.execute(insertAuditSql, [
          claimId,
          'Alok Ranjan Verma',
          'officer',
          'Verified & Approved',
          'Check-Slip 6 (Letter No. 918/Ra.) checklist verified against Award record.',
          claim.updated_at,
        ]);
      }

      if (claim.status === 'Disbursed') {
        await tx.execute(insertAuditSql, [
          claimId,
          'Alok Ranjan Verma',
          'officer',
          'Payment Disbursed',
          `${claim.payment_mode} Ref: ${claim.disbursement_ref_no} | Amount: INR ${claim.disbursement_amount.toLocaleString('en-IN')} on ${claim.disbursement_date}.`,
          claim.updated_at,
        ]);
      }

      if (claim.beneficiary_confirmed === 'Received') {
        await tx.execute(insertAuditSql, [
          claimId,
          claim.beneficiary_name,
          'beneficiary',
          'Receipt Confirmed',
          `Beneficiary confirmed receipt of INR ${claim.disbursement_amount.toLocaleString('en-IN')} (${claim.disbursement_ref_no}).`,
          claim.updated_at,
        ]);
      } else if (claim.beneficiary_confirmed === 'Not Received') {
        await tx.execute(insertAuditSql, [
          claimId,
          claim.beneficiary_name,
          'beneficiary',
          'Non-Receipt Escalated',
          `ALERT: Beneficiary reported funds NOT RECEIVED for Ref ${claim.disbursement_ref_no}. Auto-escalated to District Magistrate.`,
          claim.updated_at,
        ]);
      }
    }

    return { skipped: false, users: demoUsers.length, claims: seedClaims.length };
  });
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  seedDatabase({ force })
    .then(async (result) => {
      console.log('Bhuarjan Portal seed result:', result);
      await db.close();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await db.close().catch(() => {});
      process.exit(1);
    });
}

module.exports = { seedDatabase, ensureSeedPdfForFileName };
