export const APPLICABLE_ACTS = [
  'RFCTLARR Act, 2013',
  'NH Act, 1956',
  'Railways (Special) Act, 2008',
];

export const DOC_SLOTS_16 = [
  {
    code: '16.A',
    docType: '16.A Land Possession Certificate (Original)',
    enTitle: 'Land Possession Certificate (Original)',
    hiTitle: 'अंचल अधिकारी द्वारा निर्गत भूमि दखल कब्जा प्रमाण पत्र (मूल)',
    requirement: 'required',
  },
  {
    code: '16.B',
    docType: '16.B Sale Deed / Registered Deed / Khatiyaan',
    enTitle: 'Sale Deed / Registered Deed / Khatiyaan',
    hiTitle: 'खतियान / केवाला की स्वअभिप्रमाणित प्रति',
    requirement: 'required',
  },
  {
    code: '16.C',
    docType: '16.C Latest Land Revenue Receipt',
    enTitle: 'Latest Land Revenue Receipt',
    hiTitle: 'अद्यतन लगान रसीद (स्वअभिप्रमाणित)',
    requirement: 'required',
  },
  {
    code: '16.D',
    docType: '16.D Shapath Patr',
    enTitle: 'Shapath Patr',
    hiTitle: 'शपथ पत्र',
    requirement: 'required',
  },
  {
    code: '16.E',
    docType: '16.E Notice issued for Payment',
    enTitle: 'Notice issued for Payment',
    hiTitle: 'नोटिस की प्रति (मूल में)',
    requirement: 'required',
  },
  {
    code: '16.F',
    docType: '16.F Bond Paper / Bandh Patr',
    enTitle: 'Bond Paper / Bandh Patr',
    hiTitle: 'हितबद्ध रैयत का बंधपत्र',
    requirement: 'required',
  },
  {
    code: '16.G',
    docType: '16.G Bank Account Passbook',
    enTitle: 'Bank Account Passbook',
    hiTitle: 'बैंक खाता विवरणी',
    requirement: 'required',
  },
  {
    code: '16.H',
    docType: '16.H PAN Card',
    enTitle: 'PAN Card (if applicable)',
    hiTitle: 'पैन कार्ड (यदि आवश्यक हो)',
    requirement: 'optional',
  },
  {
    code: '16.I',
    docType: '16.I Aadhaar Card',
    enTitle: 'Aadhaar Card (Self-attested Copy)',
    hiTitle: 'आधार कार्ड की स्वअभिप्रमाणित छायाप्रति',
    requirement: 'required',
    privacyNoteEn: 'Stored only as a secured PDF; raw Aadhaar numbers are never stored or displayed.',
    privacyNoteHi: 'केवल सुरक्षित PDF के रूप में संग्रहीत; आधार संख्या न तो संग्रहीत होती है और न ही प्रदर्शित।',
  },
  {
    code: '16.J',
    docType: '16.J Vanshavali / Genealogy (Original)',
    enTitle: 'Vanshavali / Genealogy in Original',
    hiTitle: 'वंशावली (यदि आवश्यक हो) मूल प्रति में',
    requirement: 'conditional_ancestral',
  },
  {
    code: '16.K',
    docType: '16.K Co-sharers Consent Letter (Original)',
    enTitle: "Co-sharers' Consent Letter in Original (Joint Jamabandi)",
    hiTitle: 'सह हिस्सेदारों का सहमति पत्र (यदि आवश्यक हो) मूल प्रति में',
    requirement: 'conditional_joint',
  },
];

export const CHECK_SLIP_6_ROWS = [
  {
    sr: '(i)',
    isOnlineApp: true,
    codes: [],
    enName: 'Online Compensation Application Form',
    hiName: 'आवेदन पत्र (ऑनलाइन समर्पित)',
  },
  {
    sr: '(ii)',
    codes: ['16.A', '16.B'],
    enName: 'Land Ownership & Possession Proof (16.A LPC & 16.B Khatiyaan / Sale Deed)',
    hiName: 'भूमि दखल-कब्जा प्रमाण पत्र (16.A) एवं खतियान / केवाला (16.B)',
  },
  {
    sr: '(iii)',
    codes: ['16.C'],
    enName: 'Latest Land Revenue / Rent Receipt — Self-attested (16.C)',
    hiName: 'अद्यतन लगान रसीद — स्वअभिप्रमाणित (16.C)',
  },
  {
    sr: '(iv)',
    codes: ['16.D', '16.F'],
    enName: 'Affidavit & Indemnity Bond (16.D Shapath Patr & 16.F Bandh Patr)',
    hiName: 'शपथ पत्र (16.D) एवं हितबद्ध रैयत का बंधपत्र (16.F)',
  },
  {
    sr: '(v)',
    codes: ['16.E'],
    enName: 'Payment Notice Copy in Original (16.E)',
    hiName: 'भुगतान हेतु निर्गत नोटिस की मूल प्रति (16.E)',
  },
  {
    sr: '(vi)',
    codes: ['16.G', '16.H'],
    enName: 'Bank Account Passbook (16.G) & PAN Card (16.H)',
    hiName: 'बैंक खाता विवरणी / पासबुक (16.G) एवं पैन कार्ड (16.H)',
  },
  {
    sr: '(vii)',
    codes: ['16.I'],
    enName: 'Aadhaar Card Self-attested Copy (16.I)',
    hiName: 'आधार कार्ड की स्वअभिप्रमाणित छायाप्रति (16.I)',
  },
  {
    sr: '(viii)',
    codes: ['16.J'],
    conditionalKey: 'is_ancestral_claim',
    enName: 'Vanshavali / Genealogy in Original, if Ancestral/Heir Claim (16.J)',
    hiName: 'वंशावली मूल प्रति में — यदि पैतृक/वारिस दावा हो (16.J)',
  },
  {
    sr: '(ix)',
    codes: ['16.K'],
    conditionalKey: 'is_joint_jamabandi',
    enName: "Co-sharers' Consent Letter in Original, if Joint Jamabandi (16.K)",
    hiName: 'सह-हिस्सेदारों का सहमति पत्र मूल प्रति में — यदि संयुक्त जमाबंदी हो (16.K)',
  },
];

const LEGACY_CODE_MAP = {
  lpc: '16.A',
  'land ownership proof': '16.B',
  'jamabandi & lagaan rasid': '16.C',
  'lpc / land rent receipt': '16.C',
  'bank passbook': '16.G',
  'bank passbook / cancelled cheque': '16.G',
  'aadhaar kyc': '16.I',
  'identity proof': '16.I',
  'vanshavali / genealogy certificate': '16.J',
  'vanshavali / co-sharer noc': '16.J',
};

export function getDocSlotCode(docType) {
  const raw = String(docType || '').trim();
  const match = raw.match(/^(16\.[A-K])\b/i);
  if (match) return match[1].toUpperCase();
  const mapped = LEGACY_CODE_MAP[raw.toLowerCase()];
  return mapped || '';
}

export function findDocumentsForCodes(documents, codes = []) {
  if (!Array.isArray(documents) || codes.length === 0) return [];
  const wanted = new Set(codes.map((c) => c.toUpperCase()));
  return documents.filter((doc) => wanted.has(getDocSlotCode(doc.doc_type)));
}

export function isSlotRequired(slot, claimOrForm) {
  if (slot.requirement === 'required') return true;
  if (slot.requirement === 'conditional_ancestral') {
    return Boolean(Number(claimOrForm?.is_ancestral_claim));
  }
  if (slot.requirement === 'conditional_joint') {
    return Boolean(Number(claimOrForm?.is_joint_jamabandi));
  }
  return false;
}
