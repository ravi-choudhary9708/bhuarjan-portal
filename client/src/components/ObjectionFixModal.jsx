import React, { useEffect, useState } from 'react';
import {
  X,
  AlertTriangle,
  UploadCloud,
  FileText,
  ExternalLink,
  Send,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, fetchProtectedBlob } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { DOC_SLOTS_16 } from '../utils/checkSlip6';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PINCODE_REGEX = /^\d{6}$/;

export default function ObjectionFixModal({ claimId, onClose, onResubmitted }) {
  const { lang, t } = useLanguage();
  const [claim, setClaim] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [openingDocId, setOpeningDocId] = useState(null);
  const [error, setError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  const [docType, setDocType] = useState(DOC_SLOTS_16[0].docType);
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);

  // Personal / Address / Bank / Land editable fields (1-15.D)
  const [fields, setFields] = useState({
    beneficiary_name: '',
    father_or_husband_name: '',
    village: '',
    post_office: '',
    police_station: '',
    block_circle: '',
    sub_division: '',
    district: '',
    state: 'Bihar',
    pincode: '',
    mobile: '',
    bank_name: '',
    account_no: '',
    confirm_account_no: '',
    ifsc_code: '',
    payment_mode: 'DBT',
    mauza: '',
    la_number: '',
    plot_number: '',
    acquired_rakwa: '',
  });
  const [resolutionNote, setResolutionNote] = useState('');

  async function loadClaim() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/claims/${claimId}`);
      const c = res.claim;
      setClaim(c);
      setDocuments(res.documents || []);
      setFields({
        beneficiary_name: c.beneficiary_name || '',
        father_or_husband_name: c.father_or_husband_name || '',
        village: c.village || '',
        post_office: c.post_office || '',
        police_station: c.police_station || '',
        block_circle: c.block_circle || c.anchal || '',
        sub_division: c.sub_division || '',
        district: c.district || 'Madhubani',
        state: c.state || 'Bihar',
        pincode: c.pincode || '',
        mobile: c.mobile || '',
        bank_name: c.bank_name || '',
        account_no: c.account_no || '',
        confirm_account_no: c.account_no || '',
        ifsc_code: c.ifsc_code || '',
        payment_mode: c.payment_mode || 'DBT',
        mauza: c.mauza || '',
        la_number: c.la_number || c.award_no || '',
        plot_number: c.plot_number || c.khesra_no || '',
        acquired_rakwa: String(c.acquired_rakwa || c.acquired_area_decimal || ''),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (claimId) loadClaim();
  }, [claimId]);

  function validateAndSetFile(file) {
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
    setSelectedFile(file);
  }

  async function handleUploadReplacement(e) {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    setError('');
    setUploadSuccess('');
    try {
      const fd = new FormData();
      fd.append('doc_type', docType);
      fd.append('file', selectedFile);
      await apiRequest(`/claims/${claimId}/documents`, {
        method: 'POST',
        body: fd,
      });
      setUploadSuccess(`${docType} uploaded (${selectedFile.name}).`);
      setSelectedFile(null);
      await loadClaim();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResubmit(e) {
    e.preventDefault();
    if (fields.pincode.trim() && !PINCODE_REGEX.test(fields.pincode.trim())) {
      setError(t('wizPincodeErr'));
      return;
    }
    if (fields.account_no.trim() !== fields.confirm_account_no.trim()) {
      setError(t('wizAccountMismatchErr'));
      return;
    }
    if (!IFSC_REGEX.test(fields.ifsc_code.trim().toUpperCase())) {
      setError(t('wizIfscErr'));
      return;
    }

    setBusy(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/resubmit`, {
        method: 'PATCH',
        body: JSON.stringify({
          beneficiary_name: fields.beneficiary_name.trim(),
          father_or_husband_name: fields.father_or_husband_name.trim(),
          village: fields.village.trim(),
          post_office: fields.post_office.trim(),
          police_station: fields.police_station.trim(),
          block_circle: fields.block_circle.trim(),
          anchal: fields.block_circle.trim(),
          sub_division: fields.sub_division.trim(),
          district: fields.district.trim(),
          state: fields.state.trim(),
          pincode: fields.pincode.trim(),
          mobile: fields.mobile.trim(),
          bank_name: fields.bank_name.trim(),
          account_no: fields.account_no.trim(),
          ifsc_code: fields.ifsc_code.trim().toUpperCase(),
          payment_mode: fields.payment_mode,
          mauza: fields.mauza.trim(),
          la_number: fields.la_number.trim(),
          award_no: fields.la_number.trim(),
          plot_number: fields.plot_number.trim(),
          khesra_no: fields.plot_number.trim(),
          acquired_rakwa: Number(fields.acquired_rakwa),
          acquired_area_decimal: Number(fields.acquired_rakwa),
          resolution_note: resolutionNote.trim(),
        }),
      });
      onResubmitted?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleViewProtectedDoc(doc) {
    setOpeningDocId(doc.id);
    setError('');
    try {
      const blob = await fetchProtectedBlob(doc.id);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.file_name || 'document.pdf';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpeningDocId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
      <div className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-[#E2E8F0] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">{t('fixModalTitle')}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {claim ? `${claim.application_no} • ${claim.project_name}` : t('fixModalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t('closeBtn')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#F8FAFC]">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#DC2626]">
              {error}
            </div>
          )}

          {uploadSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-[#059669] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{uploadSuccess}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500 animate-pulse">
              Loading objection details...
            </div>
          ) : claim ? (
            <>
              {/* Soft Amber Officer Objection Banner */}
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D97706]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{t('benObjectionAlertTitle')}</span>
                </div>
                <p className="text-sm text-amber-950 font-medium leading-relaxed">
                  {claim.officer_remark}
                </p>
              </div>

              {/* Current Attached Documents */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('fixCurrentDocs')} ({documents.length})
                </h4>
                <div className="divide-y divide-[#E2E8F0]">
                  {documents.map((doc) => (
                    <div key={doc.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{doc.doc_type}</p>
                          <p className="text-xs text-slate-500 truncate">{doc.file_name}</p>
                          {doc.officer_remark && (
                            <p className="text-[11px] text-[#DC2626] truncate">
                              {doc.officer_remark}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                            doc.verified_status === 'Verified'
                              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                              : doc.verified_status === 'Objection'
                                ? 'bg-red-50 text-[#DC2626] border-red-200'
                                : 'bg-amber-50 text-[#D97706] border-amber-200'
                          }`}
                        >
                          {doc.verified_status}
                        </span>
                        <button
                          type="button"
                          disabled={openingDocId === doc.id}
                          onClick={() => handleViewProtectedDoc(doc)}
                          className="p-1.5 rounded border border-[#E2E8F0] text-[#1E3A8A] hover:bg-indigo-50 disabled:opacity-50"
                          title="View"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* PDF-Only Replacement Document Upload (16.A-K) */}
              <form
                onSubmit={handleUploadReplacement}
                className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3"
              >
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {t('fixUploadDocTitle')}
                </h4>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  {DOC_SLOTS_16.map((slot) => (
                    <option key={slot.code} value={slot.docType}>
                      {slot.code} — {lang === 'hi' ? slot.hiTitle : slot.enTitle}
                    </option>
                  ))}
                </select>

                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) validateAndSetFile(f);
                  }}
                  className={`block p-4 rounded-xl border border-dashed text-center cursor-pointer transition-colors ${
                    dragging
                      ? 'border-[#1E3A8A] bg-indigo-50/50'
                      : 'border-slate-300 bg-[#F8FAFC] hover:border-[#1E3A8A]'
                  }`}
                >
                  <UploadCloud className="w-5 h-5 text-[#1E3A8A] mx-auto mb-1" />
                  <p className="text-xs font-medium text-slate-700">
                    {selectedFile
                      ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                      : t('wizDropPdfHint')}
                  </p>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) validateAndSetFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy || !selectedFile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-50"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{t('fixUploadBtn')}</span>
                </button>
              </form>

              {/* Resubmit Corrected Particulars (1-15.D) */}
              <form
                onSubmit={handleResubmit}
                className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-4"
              >
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {t('fixAddressSectionTitle')}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq1Name')}
                    </label>
                    <input
                      type="text"
                      value={fields.beneficiary_name}
                      onChange={(e) => setFields({ ...fields, beneficiary_name: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq2Father')}
                    </label>
                    <input
                      type="text"
                      value={fields.father_or_husband_name}
                      onChange={(e) =>
                        setFields({ ...fields, father_or_husband_name: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq3Village')}
                    </label>
                    <input
                      type="text"
                      value={fields.village}
                      onChange={(e) => setFields({ ...fields, village: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq4PostOffice')}
                    </label>
                    <input
                      type="text"
                      value={fields.post_office}
                      onChange={(e) => setFields({ ...fields, post_office: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq5PoliceStation')}
                    </label>
                    <input
                      type="text"
                      value={fields.police_station}
                      onChange={(e) => setFields({ ...fields, police_station: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq6BlockCircle')}
                    </label>
                    <input
                      type="text"
                      value={fields.block_circle}
                      onChange={(e) => setFields({ ...fields, block_circle: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq7SubDivision')}
                    </label>
                    <input
                      type="text"
                      value={fields.sub_division}
                      onChange={(e) => setFields({ ...fields, sub_division: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq10Pincode')}
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={fields.pincode}
                      onChange={(e) =>
                        setFields({ ...fields, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq15A')}
                    </label>
                    <input
                      type="text"
                      value={fields.mauza}
                      onChange={(e) => setFields({ ...fields, mauza: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq15B')}
                    </label>
                    <input
                      type="text"
                      value={fields.la_number}
                      onChange={(e) => setFields({ ...fields, la_number: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq15C')}
                    </label>
                    <input
                      type="text"
                      value={fields.plot_number}
                      onChange={(e) => setFields({ ...fields, plot_number: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq15D')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={fields.acquired_rakwa}
                      onChange={(e) => setFields({ ...fields, acquired_rakwa: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq12BankName')}
                    </label>
                    <input
                      type="text"
                      value={fields.bank_name}
                      onChange={(e) => setFields({ ...fields, bank_name: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq14Ifsc')}
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      value={fields.ifsc_code}
                      onChange={(e) =>
                        setFields({ ...fields, ifsc_code: e.target.value.toUpperCase() })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq13AccountNo')}
                    </label>
                    <input
                      type="text"
                      value={fields.account_no}
                      onChange={(e) => setFields({ ...fields, account_no: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('seq13ConfirmAccount')}
                    </label>
                    <input
                      type="text"
                      value={fields.confirm_account_no}
                      onChange={(e) =>
                        setFields({ ...fields, confirm_account_no: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('fixNoteLabel')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder={t('fixNotePlaceholder')}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {t('wizBackBtn')}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{busy ? t('fixSubmitting') : t('fixSubmitBtn')}</span>
                  </button>
                </div>
              </form>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
