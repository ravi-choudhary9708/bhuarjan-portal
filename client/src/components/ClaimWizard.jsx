import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Database,
  FileCheck2,
  FileText,
  Info,
  Lock,
  MapPin,
  Printer,
  ShieldCheck,
  Trash2,
  UploadCloud,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR, maskAccount } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { APPLICABLE_ACTS, DOC_SLOTS_16, isSlotRequired } from '../utils/checkSlip6';
import BrandLogo from './BrandLogo';

const SEEDED_PROJECTS = [
  'Lohna Industrial Center (लोहना औद्योगिक केंद्र)',
  'Bangama Industrial Center (बनगामा औद्योगिक केंद्र)',
  'Mithila Haat Expansion (मिथिला हाट विस्तारीकरण)',
  'Madhubani Ring Road (मधुबनी रिंग रोड)',
  'Jaynagar ROB Approach Road (जयनगर आरओबी)',
  'NH-527B Highway Expansion',
  'Kosi-Mechi Irrigation Canal',
  'Darbhanga-Madhubani Rail Doubling',
];

function projectFieldsFromName(projectName) {
  const clean = String(projectName || '').trim();
  if (!clean) return {};
  if (SEEDED_PROJECTS.includes(clean)) {
    return { project_select: clean, custom_project: '' };
  }
  return { project_select: '__CUSTOM__', custom_project: clean };
}

const ANCHAL_OPTIONS = ['Pandaul', 'Rahika', 'Benipatti', 'Jhanjharpur'];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PINCODE_REGEX = /^\d{6}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ClaimWizard({ user, initialProject = null, onCancel, onComplete }) {
  const { lang, t } = useLanguage();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');

  const initialBlock = ANCHAL_OPTIONS.includes(user?.anchal) ? user.anchal : ANCHAL_OPTIONS[0];
  const initProjectFields = projectFieldsFromName(initialProject?.project_name);

  const [form, setForm] = useState({
    // Step 1: 1 to 14
    beneficiary_name: user?.name || '',
    father_or_husband_name: '',
    village: '',
    post_office: '',
    police_station: '',
    block_select: initialBlock,
    custom_block: '',
    sub_division: 'Sadar Madhubani',
    district: 'Madhubani',
    state: 'Bihar',
    pincode: '',
    mobile: INDIAN_MOBILE_REGEX.test(user?.email_or_phone || '') ? user.email_or_phone : '',
    bank_name: '',
    account_no: '',
    confirm_account_no: '',
    ifsc_code: '',
    payment_mode: 'DBT',

    // Step 3: 15.A to 15.D + metadata (Step 1 sets land_block, mauza, khata_no, plot_number)
    land_block: initialProject?.blocks?.length === 1 ? initialProject.blocks[0] : '',
    project_select: initProjectFields.project_select || SEEDED_PROJECTS[0],
    custom_project: initProjectFields.custom_project || '',
    applicable_act: APPLICABLE_ACTS[0],
    sanctioned_amount: '',
    mauza: initialProject?.mauzas?.length === 1 ? initialProject.mauzas[0] : '',
    khata_no: '',
    la_number: '',
    plot_number: '',
    acquired_rakwa: '',
    is_ancestral_claim: false,
    is_joint_jamabandi: false,
  });

  // DB-backed cascading Land Parcel lookup state (Block -> Mauja -> Khata & Khesra)
  const [landMode, setLandMode] = useState('register');
  const [landBlocks, setLandBlocks] = useState([]);
  const [landMauzas, setLandMauzas] = useState([]);
  const [landKhatas, setLandKhatas] = useState([]);
  const [landKhesras, setLandKhesras] = useState([]);
  const [landRecords, setLandRecords] = useState([]);
  const [selectedLandBlock, setSelectedLandBlock] = useState('');
  const [selectedLandMauza, setSelectedLandMauza] = useState('');
  const [selectedLandKhata, setSelectedLandKhata] = useState('');
  const [selectedLandKhesra, setSelectedLandKhesra] = useState('');
  const [matchedProjectName, setMatchedProjectName] = useState(initialProject?.project_name || '');
  const [landLoading, setLandLoading] = useState(false);

  const [filesByCode, setFilesByCode] = useState({});
  const [dragCode, setDragCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0, activeLabel: '' });
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    let active = true;
    setLandLoading(true);
    apiRequest('/land-records/blocks')
      .then(async (res) => {
        if (!active) return;
        const blocks = res.blocks || [];
        setLandBlocks(blocks);
        if (blocks.length === 0) {
          setLandMode('manual');
          return;
        }
        const preBlock = initialProject?.blocks?.length === 1 ? initialProject.blocks[0] : '';
        if (preBlock && blocks.some((b) => b.anchal === preBlock)) {
          setSelectedLandBlock(preBlock);
          const mauzaRes = await apiRequest(`/land-records/mauzas?block=${encodeURIComponent(preBlock)}`);
          if (!active) return;
          const mauzas = mauzaRes.mauzas || [];
          setLandMauzas(mauzas);
          const preMauza = initialProject?.mauzas?.length === 1 ? initialProject.mauzas[0] : '';
          if (preMauza && mauzas.some((m) => m.mauza === preMauza)) {
            setSelectedLandMauza(preMauza);
            const parcelRes = await apiRequest(
              `/land-records/parcels?block=${encodeURIComponent(preBlock)}&mauza=${encodeURIComponent(preMauza)}`
            );
            if (!active) return;
            setLandKhatas(parcelRes.khatas || []);
            setLandKhesras(parcelRes.khesras || []);
            setLandRecords(parcelRes.records || []);
          }
        }
      })
      .catch(() => {
        if (active) setLandMode('manual');
      })
      .finally(() => {
        if (active) setLandLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialProject]);

  async function handleLandBlockChange(blockVal) {
    setSelectedLandBlock(blockVal);
    setSelectedLandMauza('');
    setSelectedLandKhata('');
    setSelectedLandKhesra('');
    setLandMauzas([]);
    setLandKhatas([]);
    setLandKhesras([]);
    setLandRecords([]);
    setMatchedProjectName('');

    setForm((prev) => ({
      ...prev,
      land_block: blockVal,
      mauza: '',
      khata_no: '',
      plot_number: '',
    }));

    if (!blockVal) return;
    setLandLoading(true);
    try {
      const res = await apiRequest(`/land-records/mauzas?block=${encodeURIComponent(blockVal)}`);
      setLandMauzas(res.mauzas || []);
    } catch {
      setLandMauzas([]);
    } finally {
      setLandLoading(false);
    }
  }

  async function handleLandMauzaChange(mauzaVal) {
    setSelectedLandMauza(mauzaVal);
    setSelectedLandKhata('');
    setSelectedLandKhesra('');
    setLandKhatas([]);
    setLandKhesras([]);
    setLandRecords([]);

    const mauzaMeta = landMauzas.find((m) => m.mauza === mauzaVal);
    const notifProject = mauzaMeta?.project_name || '';
    setMatchedProjectName(notifProject);

    setForm((prev) => ({
      ...prev,
      mauza: mauzaVal,
      khata_no: '',
      plot_number: '',
      ...projectFieldsFromName(notifProject),
    }));

    if (!selectedLandBlock || !mauzaVal) return;
    setLandLoading(true);
    try {
      const res = await apiRequest(
        `/land-records/parcels?block=${encodeURIComponent(selectedLandBlock)}&mauza=${encodeURIComponent(mauzaVal)}`
      );
      setLandKhatas(res.khatas || []);
      setLandKhesras(res.khesras || []);
      setLandRecords(res.records || []);
    } catch {
      setLandKhatas([]);
      setLandKhesras([]);
      setLandRecords([]);
    } finally {
      setLandLoading(false);
    }
  }

  async function handleLandKhataChange(khataVal) {
    setSelectedLandKhata(khataVal);
    setSelectedLandKhesra('');
    setForm((prev) => ({
      ...prev,
      khata_no: khataVal,
      plot_number: '',
    }));

    if (!selectedLandBlock || !selectedLandMauza) return;
    setLandLoading(true);
    try {
      const url = `/land-records/parcels?block=${encodeURIComponent(selectedLandBlock)}&mauza=${encodeURIComponent(selectedLandMauza)}${
        khataVal ? `&khata=${encodeURIComponent(khataVal)}` : ''
      }`;
      const res = await apiRequest(url);
      const nextKhesras = res.khesras || [];
      const nextRecords = res.records || [];
      setLandKhesras(nextKhesras);
      setLandRecords(nextRecords);
      if (khataVal && nextKhesras.length === 1) {
        const onlyKhesra = nextKhesras[0];
        setSelectedLandKhesra(onlyKhesra);
        setForm((prev) => ({ ...prev, plot_number: onlyKhesra }));
      }
    } catch {
      // keep existing state on error
    } finally {
      setLandLoading(false);
    }
  }

  function handleLandKhesraChange(khesraVal) {
    setSelectedLandKhesra(khesraVal);
    const matching = landRecords.filter((r) => r.khesra_no === khesraVal);
    const autoKhata = !selectedLandKhata && matching.length > 0 ? matching[0].khata_no : null;
    const recProject = matching.length > 0 ? matching[0].project_name : '';

    if (autoKhata) {
      setSelectedLandKhata(autoKhata);
    }
    if (recProject) {
      setMatchedProjectName(recProject);
    }

    setForm((prev) => ({
      ...prev,
      plot_number: khesraVal,
      khata_no: autoKhata || prev.khata_no,
      ...projectFieldsFromName(recProject),
    }));
  }

  const resolvedLandBlock =
    landMode === 'register' && landBlocks.length > 0
      ? selectedLandBlock.trim()
      : form.land_block.trim();
  const resolvedBlockCircle =
    form.block_select === '__CUSTOM__' ? form.custom_block.trim() : form.block_select;
  const resolvedProjectName =
    form.project_select === '__CUSTOM__' ? form.custom_project.trim() : form.project_select;

  function validateStep1() {
    if (!resolvedLandBlock || !form.mauza.trim() || !form.plot_number.trim()) {
      setError(t('wizLandStepRequiredErr'));
      return false;
    }
    setError('');
    return true;
  }

  function validateStep2() {
    if (
      !form.beneficiary_name.trim() ||
      !form.father_or_husband_name.trim() ||
      !form.village.trim() ||
      !form.post_office.trim() ||
      !form.police_station.trim() ||
      !resolvedBlockCircle ||
      !form.sub_division.trim() ||
      !form.district.trim() ||
      !form.state.trim() ||
      !form.bank_name.trim() ||
      !form.account_no.trim() ||
      !form.confirm_account_no.trim()
    ) {
      setError(t('wizStep2RequiredErr'));
      return false;
    }
    if (!PINCODE_REGEX.test(form.pincode.trim())) {
      setError(t('wizPincodeErr'));
      return false;
    }
    if (!INDIAN_MOBILE_REGEX.test(form.mobile.trim())) {
      setError(t('wizIndianMobileErr'));
      return false;
    }
    if (form.account_no.trim() !== form.confirm_account_no.trim()) {
      setError(t('wizAccountMismatchErr'));
      return false;
    }
    if (!IFSC_REGEX.test(form.ifsc_code.trim().toUpperCase())) {
      setError(t('wizIfscErr'));
      return false;
    }
    setError('');
    return true;
  }

  function validateStep3() {
    if (
      !resolvedProjectName ||
      !form.applicable_act ||
      !form.mauza.trim() ||
      !form.la_number.trim() ||
      !form.plot_number.trim() ||
      Number(form.acquired_rakwa) <= 0 ||
      Number(form.sanctioned_amount) <= 0
    ) {
      setError(t('wizStep1RequiredErr'));
      return false;
    }
    setError('');
    return true;
  }

  function handleSelectPdf(slotCode, file) {
    if (!file) return;
    const isPdfExt = /\.pdf$/i.test(file.name);
    const isPdfMime = !file.type || file.type === 'application/pdf';
    if (!isPdfExt || !isPdfMime) {
      setError(t('wizPdfOnlyErr'));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(t('wizFileSizeErr'));
      return;
    }
    setError('');
    setFilesByCode((prev) => ({ ...prev, [slotCode]: file }));
  }

  function handleNext() {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    } else if (step === 3 && validateStep3()) {
      setStep(4);
    }
  }

  async function handleSubmitAll(e) {
    e.preventDefault();
    const missingRequired = DOC_SLOTS_16.filter(
      (slot) => isSlotRequired(slot, form) && !filesByCode[slot.code]
    );
    if (missingRequired.length > 0) {
      setError(
        `${t('wizAll16DocsErr')} (${missingRequired.map((s) => s.code).join(', ')})`
      );
      return;
    }

    const uploads = DOC_SLOTS_16.filter((slot) => Boolean(filesByCode[slot.code])).map((slot) => ({
      slot,
      file: filesByCode[slot.code],
    }));

    setSubmitting(true);
    setError('');
    setUploadProgress({ done: 0, total: uploads.length, activeLabel: '' });

    try {
      const payload = {
        beneficiary_name: form.beneficiary_name.trim(),
        father_or_husband_name: form.father_or_husband_name.trim(),
        village: form.village.trim(),
        post_office: form.post_office.trim(),
        police_station: form.police_station.trim(),
        block_circle: resolvedBlockCircle,
        anchal: resolvedLandBlock || resolvedBlockCircle,
        sub_division: form.sub_division.trim(),
        district: form.district.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        mobile: form.mobile.trim(),
        bank_name: form.bank_name.trim(),
        account_no: form.account_no.trim(),
        ifsc_code: form.ifsc_code.trim().toUpperCase(),
        payment_mode: form.payment_mode,
        project_name: resolvedProjectName,
        applicable_act: form.applicable_act,
        sanctioned_amount: Number(form.sanctioned_amount),
        mauza: form.mauza.trim(),
        khata_no: form.khata_no.trim() || '—',
        la_number: form.la_number.trim(),
        award_no: form.la_number.trim(),
        plot_number: form.plot_number.trim(),
        khesra_no: form.plot_number.trim(),
        acquired_rakwa: Number(form.acquired_rakwa),
        acquired_area_decimal: Number(form.acquired_rakwa),
        is_ancestral_claim: form.is_ancestral_claim ? 1 : 0,
        is_joint_jamabandi: form.is_joint_jamabandi ? 1 : 0,
      };

      const createdRes = await apiRequest('/claims', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const createdClaim = createdRes.claim;
      const uploadedDocs = [];

      for (let i = 0; i < uploads.length; i += 1) {
        const { slot, file } = uploads[i];
        setUploadProgress({
          done: i,
          total: uploads.length,
          activeLabel: `${slot.code} (${i + 1}/${uploads.length})`,
        });

        const fd = new FormData();
        fd.append('doc_type', slot.docType);
        fd.append('file', file);

        const docRes = await apiRequest(`/claims/${createdClaim.id}/documents`, {
          method: 'POST',
          body: fd,
        });
        uploadedDocs.push({
          ...docRes.document,
          code: slot.code,
          sizeBytes: file.size,
        });

        setUploadProgress({
          done: i + 1,
          total: uploads.length,
          activeLabel: '',
        });
      }

      setReceipt({
        claim: createdClaim,
        auditLog: createdRes.audit_log || null,
        documents: uploadedDocs,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  // Printable Acknowledgement Receipt Screen (Items 1-15.D + 16.A-K Checklist)
  if (receipt) {
    const { claim, auditLog, documents } = receipt;
    const docsByCode = new Map(documents.map((d) => [d.code, d]));

    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-sm print-receipt space-y-6">
          {/* Official Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
            <div className="flex items-start gap-3">
              <BrandLogo className="w-12 h-12 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                  {t('certHeaderGovt')}
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                  {t('recSuccessTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{t('recSuccessSub')}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
              <span>DLAO • {claim.district}, {claim.state}</span>
            </div>
          </div>

          {/* Generated Application ID + Audit Confirmation */}
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                {t('recGeneratedAppNo')}
              </p>
              <p className="text-2xl font-bold font-mono text-[#1E3A8A] mt-0.5">
                {claim.application_no}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#059669] text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {t('recAuditLogged')}
                  {auditLog?.id ? ` #${auditLog.id}` : ''}
                </span>
              </span>
              <p className="text-xs text-slate-500 mt-1">{formatDate(claim.created_at)}</p>
            </div>
          </div>

          {/* Items 1-14 + 15.A-D Structured Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] mb-2">
                {t('wizStep1BiharTitle')}
              </h3>
              <p><span className="text-slate-500">1. Name: </span><strong>{claim.beneficiary_name}</strong></p>
              <p><span className="text-slate-500">2. Father Name: </span><strong>{claim.father_or_husband_name}</strong></p>
              <p><span className="text-slate-500">3. Village / 4. PO / 5. PS: </span><strong>{claim.village} / {claim.post_office} / {claim.police_station}</strong></p>
              <p><span className="text-slate-500">6. Block / 7. Sub-Div: </span><strong>{claim.block_circle || claim.anchal} / {claim.sub_division}</strong></p>
              <p><span className="text-slate-500">8. Dist / 9. State / 10. PIN: </span><strong>{claim.district}, {claim.state} — {claim.pincode}</strong></p>
              <p><span className="text-slate-500">11. Mobile: </span><strong className="font-mono">{claim.mobile}</strong></p>
              <p><span className="text-slate-500">12–14. Bank: </span><strong>{claim.bank_name} ({maskAccount(claim.account_no)}, {claim.ifsc_code}) • {claim.payment_mode}</strong></p>
            </div>

            <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] mb-2">
                {t('wizStep2BiharTitle')}
              </h3>
              <p><span className="text-slate-500">{t('fieldProject')}: </span><strong>{claim.project_name}</strong></p>
              <p><span className="text-slate-500">{t('seq15ApplicableAct')}: </span><strong>{claim.applicable_act}</strong></p>
              <p><span className="text-slate-500">15.A Mauza: </span><strong>{claim.mauza}</strong></p>
              <p><span className="text-slate-500">15.B L.A. Number: </span><strong className="font-mono">{claim.la_number || claim.award_no}</strong></p>
              <p><span className="text-slate-500">15.C Plot Number: </span><strong className="font-mono">{claim.plot_number || claim.khesra_no}</strong></p>
              <p><span className="text-slate-500">15.D Acquired Rakwa: </span><strong>{claim.acquired_rakwa || claim.acquired_area_decimal} {t('benDecimalUnit')}</strong></p>
              <p><span className="text-slate-500">{t('fieldSanctioned')}: </span><strong className="text-[#1E3A8A]">{formatINR(claim.sanctioned_amount)}</strong></p>
            </div>
          </div>

          {/* 16.A-K PDF Submission Checklist */}
          <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              16.A–K PDF Submission Checklist ({documents.length} PDFs Uploaded)
            </h3>
            <div className="divide-y divide-[#E2E8F0] text-xs">
              {DOC_SLOTS_16.map((slot) => {
                const uploaded = docsByCode.get(slot.code);
                return (
                  <div key={slot.code} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="font-medium text-slate-800">
                      <strong>{slot.code}</strong> {lang === 'hi' ? slot.hiTitle : slot.enTitle}
                    </span>
                    {uploaded ? (
                      <span className="text-[#059669] font-semibold font-mono shrink-0">
                        ✓ {uploaded.file_name} ({formatBytes(uploaded.sizeBytes)})
                      </span>
                    ) : (
                      <span className="text-slate-400 shrink-0">— Not attached (Optional)</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold"
            >
              <Printer className="w-4 h-4 text-[#1E3A8A]" />
              <span>{t('recPrintBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold"
            >
              <span>{t('recDoneBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stepsMeta = [
    { num: 1, title: t('wizStep0LandTitle') },
    { num: 2, title: t('wizStep1BiharTitle') },
    { num: 3, title: t('wizStep2BiharTitle') },
    { num: 4, title: t('wizStep3BiharTitle') },
  ];

  const accountMismatch =
    form.confirm_account_no.length > 0 && form.account_no !== form.confirm_account_no;
  const ifscInvalid =
    form.ifsc_code.length > 0 && !IFSC_REGEX.test(form.ifsc_code.trim().toUpperCase());
  const pincodeInvalid = form.pincode.length > 0 && !PINCODE_REGEX.test(form.pincode.trim());
  const mobileInvalid = form.mobile.length > 0 && !INDIAN_MOBILE_REGEX.test(form.mobile.trim());

  return (
    <div className="max-w-4xl mx-auto bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-8 shadow-sm space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t('wizTitle')}</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('wizSubtitle')}</p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t('wizBackBtn')}</span>
        </button>
      </div>

      {/* 4-Step Progress Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {stepsMeta.map((s) => {
          const isActive = step === s.num;
          const isCompleted = step > s.num;
          return (
            <div key={s.num} className="space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                    isCompleted
                      ? 'bg-[#059669] text-white'
                      : isActive
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isCompleted ? '✓' : s.num}
                </span>
                <span
                  className={`text-xs font-semibold truncate ${
                    isActive ? 'text-[#1E3A8A]' : isCompleted ? 'text-[#059669]' : 'text-slate-500'
                  }`}
                >
                  {s.title}
                </span>
              </div>
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  isCompleted ? 'bg-[#059669]' : isActive ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
              />
            </div>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmitAll} className="space-y-6">
        {/* STEP 1 — Dedicated Land Parcel Selection (Block -> Mauja -> Khata & Khesra from DB) */}
        {step === 1 && (
          <div className="p-4 sm:p-5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#1E3A8A] flex items-center gap-1.5">
                <Database className="w-4 h-4 shrink-0" />
                <span>{t('landLookupTitle')}</span>
              </h3>

              {landBlocks.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setLandMode((prev) => (prev === 'register' ? 'manual' : 'register'))
                  }
                  className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-blue-200 text-[#1E3A8A] hover:bg-blue-100/60 transition-colors"
                >
                  {landMode === 'register' ? t('landManualToggle') : t('landDropdownToggle')}
                </button>
              )}
            </div>

            {landMode === 'register' && landBlocks.length > 0 ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('landSelectBlockLabel')} *
                    </label>
                    <select
                      value={selectedLandBlock}
                      onChange={(e) => handleLandBlockChange(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                    >
                      <option value="">{t('landSelectBlockPlaceholder')}</option>
                      {landBlocks.map((b) => (
                        <option key={b.anchal} value={b.anchal}>
                          {b.anchal} ({b.parcel_count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('landSelectMauzaLabel')} *
                    </label>
                    <select
                      value={selectedLandMauza}
                      disabled={!selectedLandBlock || landLoading}
                      onChange={(e) => handleLandMauzaChange(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">{t('landSelectMauzaPlaceholder')}</option>
                      {landMauzas.map((m) => (
                        <option key={m.mauza} value={m.mauza}>
                          {m.mauza} ({m.parcel_count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('landSelectKhataLabel')}
                    </label>
                    <select
                      value={selectedLandKhata}
                      disabled={!selectedLandMauza || landLoading}
                      onChange={(e) => handleLandKhataChange(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">{t('landSelectKhataAll')}</option>
                      {landKhatas.map((khata) => (
                        <option key={khata} value={khata}>
                          {khata}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('landSelectKhesraLabel')} *
                    </label>
                    <select
                      value={selectedLandKhesra}
                      disabled={!selectedLandMauza || landLoading}
                      onChange={(e) => handleLandKhesraChange(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">{t('landSelectKhesraPlaceholder')}</option>
                      {landKhesras.map((khesra) => (
                        <option key={khesra} value={khesra}>
                          {khesra}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {landLoading && (
                  <p className="text-xs text-[#1E3A8A] font-medium">{t('landLoadingOptions')}</p>
                )}

                {matchedProjectName && (
                  <div className="p-2.5 rounded-lg bg-white border border-blue-200 text-xs text-slate-700 flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[#1E3A8A]">{t('landMatchedProject')}: </span>
                      <span>{matchedProjectName}</span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('landSelectBlockLabel')} *
                  </label>
                  <input
                    type="text"
                    value={form.land_block}
                    onChange={(e) => setForm({ ...form, land_block: e.target.value })}
                    placeholder="e.g. Pandaul"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('seq15A')} *
                  </label>
                  <input
                    type="text"
                    value={form.mauza}
                    onChange={(e) => setForm({ ...form, mauza: e.target.value })}
                    placeholder="e.g. Sagarpur"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('landSelectKhataLabel')}
                  </label>
                  <input
                    type="text"
                    value={form.khata_no}
                    onChange={(e) => setForm({ ...form, khata_no: e.target.value })}
                    placeholder="e.g. 142"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('seq15C')} *
                  </label>
                  <input
                    type="text"
                    value={form.plot_number}
                    onChange={(e) => setForm({ ...form, plot_number: e.target.value })}
                    placeholder="e.g. 814"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2 — Personal, Address & Bank Details (Items 1 to 14 in exact sequence) */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq1Name')} *
                </label>
                <input
                  type="text"
                  value={form.beneficiary_name}
                  onChange={(e) => setForm({ ...form, beneficiary_name: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq2Father')} *
                </label>
                <input
                  type="text"
                  value={form.father_or_husband_name}
                  onChange={(e) => setForm({ ...form, father_or_husband_name: e.target.value })}
                  placeholder="e.g. Late Bindeshwar Mandal"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq3Village')} *
                </label>
                <input
                  type="text"
                  value={form.village}
                  onChange={(e) => setForm({ ...form, village: e.target.value })}
                  placeholder="e.g. Sagarpur"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq4PostOffice')} *
                </label>
                <input
                  type="text"
                  value={form.post_office}
                  onChange={(e) => setForm({ ...form, post_office: e.target.value })}
                  placeholder="e.g. Sagarpur"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq5PoliceStation')} *
                </label>
                <input
                  type="text"
                  value={form.police_station}
                  onChange={(e) => setForm({ ...form, police_station: e.target.value })}
                  placeholder="e.g. Pandaul"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq6BlockCircle')} *
                </label>
                <select
                  value={form.block_select}
                  onChange={(e) => setForm({ ...form, block_select: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  {ANCHAL_OPTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Other Anchal / Circle</option>
                </select>
                {form.block_select === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={form.custom_block}
                    onChange={(e) => setForm({ ...form, custom_block: e.target.value })}
                    placeholder="Enter Anchal / Block"
                    className="mt-2 w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq7SubDivision')} *
                </label>
                <input
                  type="text"
                  value={form.sub_division}
                  onChange={(e) => setForm({ ...form, sub_division: e.target.value })}
                  placeholder="e.g. Sadar Madhubani"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq8District')} *
                </label>
                <input
                  type="text"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq9State')} *
                </label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq10Pincode')} *
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={form.pincode}
                  onChange={(e) =>
                    setForm({ ...form, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                  }
                  placeholder="847234"
                  className={`w-full px-3 py-2.5 text-sm border rounded-lg font-mono ${
                    pincodeInvalid ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
                  }`}
                />
                {pincodeInvalid && (
                  <p className="text-[11px] text-[#DC2626] mt-1">{t('wizPincodeErr')}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq11Mobile')} *
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={form.mobile}
                  onChange={(e) =>
                    setForm({ ...form, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })
                  }
                  placeholder="9876543210"
                  className={`w-full px-3 py-2.5 text-sm border rounded-lg font-mono ${
                    mobileInvalid ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
                  }`}
                />
                {mobileInvalid && (
                  <p className="text-[11px] text-[#DC2626] mt-1">{t('wizIndianMobileErr')}</p>
                )}
              </div>
            </div>

            {/* Subtle Bank Details Section Divider */}
            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-[#E2E8F0]" />
              </div>
              <div className="relative flex justify-start">
                <span className="pr-3 bg-white text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
                  {t('seqBankDivider')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq12BankName')} *
                </label>
                <input
                  type="text"
                  value={form.bank_name}
                  onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                  placeholder="e.g. State Bank of India"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq14Ifsc')} *
                </label>
                <input
                  type="text"
                  maxLength={11}
                  value={form.ifsc_code}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      ifsc_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    })
                  }
                  placeholder="SBIN0001234"
                  className={`w-full px-3 py-2.5 text-sm border rounded-lg font-mono uppercase ${
                    ifscInvalid ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
                  }`}
                />
                <p className={`text-[11px] mt-1 ${ifscInvalid ? 'text-[#DC2626]' : 'text-slate-500'}`}>
                  {ifscInvalid ? t('wizIfscErr') : t('wizIfscHint')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq13AccountNo')} *
                </label>
                <input
                  type="text"
                  value={form.account_no}
                  onChange={(e) => setForm({ ...form, account_no: e.target.value.trim() })}
                  placeholder="Bank Account Number"
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq13ConfirmAccount')} *
                </label>
                <input
                  type="text"
                  value={form.confirm_account_no}
                  onChange={(e) => setForm({ ...form, confirm_account_no: e.target.value.trim() })}
                  placeholder="Re-enter Bank Account Number"
                  className={`w-full px-3 py-2.5 text-sm border rounded-lg font-mono ${
                    accountMismatch ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
                  }`}
                />
                {accountMismatch && (
                  <p className="text-[11px] text-[#DC2626] mt-1">{t('wizAccountMismatchErr')}</p>
                )}
              </div>
            </div>

            {/* Compact Preferred Payment Mode */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <span className="text-xs font-semibold text-slate-700">
                {t('wizPaymentModeLabel')}
              </span>
              <div className="flex items-center gap-4">
                {[
                  { value: 'DBT', label: t('wizModeDbt') },
                  { value: 'Cheque', label: t('wizModeCheque') },
                ].map((opt) => (
                  <label key={opt.value} className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="payment_mode"
                      value={opt.value}
                      checked={form.payment_mode === opt.value}
                      onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}
                      className="accent-[#1E3A8A]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3 — Project, L.A. Number & Compensation Details (Item 15) */}
        {step === 3 && (
          <div className="space-y-5">
            {/* Selected Land Parcel Summary from Step 1 */}
            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <p className="font-bold uppercase tracking-wider text-[#1E3A8A]">
                  {t('landSelectedSummaryTitle')}
                </p>
                <p className="text-slate-700">
                  <span className="font-semibold">{t('landSelectBlockLabel')}:</span> {resolvedLandBlock} &bull;{' '}
                  <span className="font-semibold">{t('seq15A')}:</span> {form.mauza} &bull;{' '}
                  <span className="font-semibold">{t('landSelectKhataLabel')}:</span>{' '}
                  <span className="font-mono">{form.khata_no || '—'}</span> &bull;{' '}
                  <span className="font-semibold">{t('seq15C')}:</span>{' '}
                  <span className="font-mono">{form.plot_number}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-blue-200 text-[#1E3A8A] hover:bg-blue-100/60 transition-colors"
              >
                {t('landChangeParcelBtn')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('fieldProject')} *
                </label>
                <select
                  value={form.project_select}
                  onChange={(e) => setForm({ ...form, project_select: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  {SEEDED_PROJECTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="__CUSTOM__">{t('wizCustomProjectOption')}</option>
                </select>
                {form.project_select === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={form.custom_project}
                    onChange={(e) => setForm({ ...form, custom_project: e.target.value })}
                    placeholder={t('wizCustomProjectLabel')}
                    className="mt-2 w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('seq15ApplicableAct')} *
                </label>
                <select
                  value={form.applicable_act}
                  onChange={(e) => setForm({ ...form, applicable_act: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  {APPLICABLE_ACTS.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
                {t('seq15SectionTitle')}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('seq15B')} *
                  </label>
                  <input
                    type="text"
                    value={form.la_number}
                    onChange={(e) => setForm({ ...form, la_number: e.target.value })}
                    placeholder="e.g. LA-NH527B-2026-145"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('seq15D')} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={form.acquired_rakwa}
                    onChange={(e) => setForm({ ...form, acquired_rakwa: e.target.value })}
                    placeholder="e.g. 12.5"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('wizSanctionedLabel')} *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.sanctioned_amount}
                    onChange={(e) => setForm({ ...form, sanctioned_amount: e.target.value })}
                    placeholder="e.g. 485000"
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* Conditional Document Checkboxes (drives 16.J & 16.K) */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] bg-white space-y-2.5">
              <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_ancestral_claim}
                  onChange={(e) =>
                    setForm({ ...form, is_ancestral_claim: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#1E3A8A] rounded"
                />
                <span className="font-medium">{t('chkAncestralClaim')}</span>
              </label>

              <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_joint_jamabandi}
                  onChange={(e) =>
                    setForm({ ...form, is_joint_jamabandi: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#1E3A8A] rounded"
                />
                <span className="font-medium">{t('chkJointJamabandi')}</span>
              </label>
            </div>
          </div>
        )}

        {/* STEP 4 — Documents Required — Strictly PDF Format (Item 16: A to K in exact order) */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-2.5 text-xs sm:text-sm text-[#1E3A8A]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{t('wizPdfOnlyNote')}</span>
            </div>

            <div className="space-y-3">
              {DOC_SLOTS_16.map((slot) => {
                const selectedFile = filesByCode[slot.code];
                const isDragging = dragCode === slot.code;
                const required = isSlotRequired(slot, form);
                const isConditional =
                  slot.requirement === 'conditional_ancestral' ||
                  slot.requirement === 'conditional_joint';

                const badgeText = required
                  ? isConditional
                    ? t('wizConditionalReqTag')
                    : t('wizRequiredTag')
                  : slot.requirement === 'optional'
                    ? t('wizRecommendedTag')
                    : t('wizOptionalTag');

                return (
                  <div
                    key={slot.code}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragCode(slot.code);
                    }}
                    onDragLeave={() => setDragCode('')}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragCode('');
                      const dropped = e.dataTransfer.files?.[0];
                      if (dropped) handleSelectPdf(slot.code, dropped);
                    }}
                    className={`rounded-xl border p-4 transition-colors ${
                      isDragging
                        ? 'border-[#1E3A8A] bg-indigo-50/50'
                        : selectedFile
                          ? 'border-emerald-200 bg-emerald-50/30'
                          : 'border-dashed border-slate-300 bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[#1E3A8A] text-white text-xs font-mono font-bold">
                            {slot.code}
                          </span>
                          <span className="text-sm font-semibold text-slate-900">
                            {lang === 'hi' ? slot.hiTitle : slot.enTitle}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              required
                                ? 'bg-indigo-50 text-[#1E3A8A] border border-indigo-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {badgeText}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {lang === 'hi' ? slot.enTitle : slot.hiTitle}
                        </p>
                        {slot.privacyNoteEn && (
                          <p className="text-[11px] text-[#059669] flex items-center gap-1">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{lang === 'hi' ? slot.privacyNoteHi : slot.privacyNoteEn}</span>
                          </p>
                        )}
                        {selectedFile ? (
                          <p className="text-xs text-[#059669] font-medium flex items-center gap-1.5 pt-0.5">
                            <FileCheck2 className="w-4 h-4 shrink-0" />
                            <span className="truncate">{selectedFile.name}</span>
                            <span className="text-slate-500 font-normal shrink-0">
                              ({formatBytes(selectedFile.size)})
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 pt-0.5">{t('wizDropPdfHint')}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1E3A8A] cursor-pointer">
                          <UploadCloud className="w-4 h-4" />
                          <span>{selectedFile ? t('wizChangeFile') : 'Upload PDF'}</span>
                          <input
                            type="file"
                            accept=".pdf,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleSelectPdf(slot.code, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {selectedFile && (
                          <button
                            type="button"
                            onClick={() =>
                              setFilesByCode((prev) => {
                                const next = { ...prev };
                                delete next[slot.code];
                                return next;
                              })
                            }
                            className="p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-red-50 text-slate-500 hover:text-[#DC2626]"
                            title={t('wizRemoveFile')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {submitting && uploadProgress.total > 0 && (
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#1E3A8A]">
                  <span>
                    {t('wizUploadingProgress')}:{' '}
                    {uploadProgress.activeLabel ||
                      `${uploadProgress.done}/${uploadProgress.total}`}
                  </span>
                  <span>
                    {Math.round((uploadProgress.done / uploadProgress.total) * 100)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full bg-[#1E3A8A] transition-all"
                    style={{
                      width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Controls */}
        <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setError('');
                setStep((s) => s - 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#E2E8F0] text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('wizPrevBtn')}</span>
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold"
            >
              <span>{t('wizNextBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? t('wizSubmitting') : t('wizSubmitBtn')}</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
