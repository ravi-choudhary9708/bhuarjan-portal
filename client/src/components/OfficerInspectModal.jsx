import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  Download,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  Clock,
  ShieldAlert,
  UploadCloud,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR, getStoredToken } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { ConfirmationBadge, StatusBadge } from './StatusBadge';
import { ClaimLandAcquiredCard, ClaimPersonalBankCard } from './ClaimStructuredSections';
import CheckSlip6Table from './CheckSlip6Table';

const MAX_VOUCHER_BYTES = 5 * 1024 * 1024;
const ALLOWED_VOUCHER_EXT = /\.(pdf|jpe?g|png)$/i;

export default function OfficerInspectModal({ claimId, onClose, onUpdated, onToast }) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Copy feedback state
  const [copiedField, setCopiedField] = useState('');

  // Inline document blob preview state
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [preview, setPreview] = useState(null); // { url, mime, fileName, docType }
  const activeBlobUrlRef = useRef('');

  // 3-point Verification Checklist
  const [checks, setChecks] = useState({
    land: false,
    identity: false,
    bank: false,
  });

  // Inline Objection Panel
  const [showObjectionPanel, setShowObjectionPanel] = useState(false);
  const presetReasons = t('offObjReasons');
  const [presetReason, setPresetReason] = useState(
    Array.isArray(presetReasons) ? presetReasons[0] : 'Unclear Passbook / Cancelled Cheque'
  );
  const [customRemark, setCustomRemark] = useState('');

  // Disbursement Form
  const [paymentMode, setPaymentMode] = useState('DBT');
  const [refNo, setRefNo] = useState('');
  const [disbAmount, setDisbAmount] = useState('');
  const [disbDate, setDisbDate] = useState(new Date().toISOString().slice(0, 10));
  const [voucherFile, setVoucherFile] = useState(null);

  function revokePreviewUrl() {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = '';
    }
  }

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, []);

  async function loadDetail(autoPreviewFirst = false) {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/claims/${claimId}`);
      setData(res);
      setPaymentMode(res.claim.payment_mode || 'DBT');
      setDisbAmount(String(res.claim.sanctioned_amount || ''));
      if (autoPreviewFirst && res.documents?.length > 0) {
        setSelectedDocId(res.documents[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setChecks({ land: false, identity: false, bank: false });
    setShowObjectionPanel(false);
    setCustomRemark('');
    setRefNo('');
    setVoucherFile(null);
    setPreview(null);
    revokePreviewUrl();
    if (claimId) {
      loadDetail(true);
    }
  }, [claimId]);

  // Fetch JWT-protected document as Blob whenever selectedDocId changes
  useEffect(() => {
    if (!selectedDocId || !data?.documents) return;
    const doc = data.documents.find((d) => d.id === selectedDocId);
    if (!doc) return;

    const controller = new AbortController();
    let cancelled = false;

    async function fetchDocBlob() {
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const res = await fetch(`/api/documents/${doc.id}/view`, {
          headers: {
            Authorization: `Bearer ${getStoredToken()}`,
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Failed to load document (${res.status})`);
        }
        const blob = await res.blob();
        if (cancelled) return;
        revokePreviewUrl();
        const objectUrl = URL.createObjectURL(blob);
        activeBlobUrlRef.current = objectUrl;
        setPreview({
          url: objectUrl,
          mime: blob.type || (doc.file_name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
          fileName: doc.file_name,
          docType: doc.doc_type,
        });
      } catch (err) {
        if (!cancelled && err.name !== 'AbortError') {
          setPreviewError(err.message);
          setPreview(null);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }

    fetchDocBlob();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedDocId, data?.documents?.length]);

  async function handleCopy(fieldKey, value) {
    try {
      await navigator.clipboard.writeText(String(value || ''));
    } catch {
      const ta = document.createElement('textarea');
      ta.value = String(value || '');
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedField(fieldKey);
    setTimeout(() => {
      setCopiedField((prev) => (prev === fieldKey ? '' : prev));
    }, 1800);
  }

  async function handleVerifyDoc(docId, verifiedStatus, officerRemark) {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/documents/${docId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({
          verified_status: verifiedStatus,
          officer_remark: officerRemark,
        }),
      });
      await loadDetail(false);
      onUpdated?.();
      onToast?.(`Document updated (${verifiedStatus}).`);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStartReview() {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'start_review' }),
      });
      await loadDetail(false);
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRaiseObjection(e) {
    e.preventDefault();
    const trimmed = customRemark.trim();
    if (!trimmed) {
      setError('Please provide a detailed officer remark.');
      return;
    }
    const combinedRemark = `${presetReason}: ${trimmed}`;
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'raise_objection',
          officer_remark: combinedRemark,
        }),
      });
      setShowObjectionPanel(false);
      setCustomRemark('');
      await loadDetail(false);
      onUpdated?.();
      onToast?.(`Objection sent to raiyat for ${data?.claim?.application_no}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleApprove() {
    if (!allChecked) return;
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'approve',
          officer_remark:
            'Land records, beneficiary identity, and bank/IFSC details verified via 3-point DLAO checklist.',
        }),
      });
      await loadDetail(false);
      onUpdated?.();
      onToast?.(`Claim ${data?.claim?.application_no} verified & approved for disbursement.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  function handleVoucherSelect(file) {
    if (!file) return;
    if (!ALLOWED_VOUCHER_EXT.test(file.name)) {
      setError(t('wizFileTypeErr'));
      return;
    }
    if (file.size > MAX_VOUCHER_BYTES) {
      setError(t('wizFileSizeErr'));
      return;
    }
    setError('');
    setVoucherFile(file);
  }

  async function handleDisburse(e) {
    e.preventDefault();
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/disburse`, {
        method: 'PATCH',
        body: JSON.stringify({
          payment_mode: paymentMode,
          disbursement_ref_no: refNo.trim(),
          disbursement_date: disbDate,
          disbursement_amount: Number(disbAmount),
        }),
      });

      if (voucherFile) {
        const fd = new FormData();
        fd.append('doc_type', 'Payment Voucher');
        fd.append('file', voucherFile);
        await apiRequest(`/claims/${claimId}/documents`, {
          method: 'POST',
          body: fd,
        });
      }

      setVoucherFile(null);
      setRefNo('');
      await loadDetail(false);
      onUpdated?.();
      onToast?.(t('offDisbSuccessToast'));
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  const claim = data?.claim;
  const documents = data?.documents || [];
  const auditLogs = data?.audit_logs || [];
  const allChecked = checks.land && checks.identity && checks.bank;
  const canReview = claim && (claim.status === 'Submitted' || claim.status === 'Under Review');
  const dmNotes = auditLogs.filter((l) => l.actor_role === 'dm');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 font-mono">
                {claim ? claim.application_no : 'Loading...'}
              </h3>
              {claim && <StatusBadge status={claim.status} />}
              {claim?.status === 'Disbursed' && (
                <ConfirmationBadge status={claim.beneficiary_confirmed} />
              )}
              {dmNotes.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-[#D97706] border border-amber-200">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{t('offDmPriorityBadge')}</span>
                </span>
              )}
            </div>
            {claim && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {claim.project_name} &bull; Award {claim.award_no} &bull; {claim.anchal} / {claim.mauza}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            aria-label="Close inspection workspace"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Error */}
        {error && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626] flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Split-Screen Content */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Loading claim dossier &amp; documents...
          </div>
        ) : claim ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC]">
            {/* LEFT PANEL — Structured Claim Dossier */}
            <div className="lg:col-span-5 overflow-y-auto p-4 sm:p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-[#E2E8F0]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {t('offDossierTitle')}
              </h4>

              {/* Escalation / DM Directive Alert */}
              {(claim.beneficiary_confirmed === 'Not Received' || dmNotes.length > 0) && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-1.5">
                  {claim.beneficiary_confirmed === 'Not Received' && (
                    <p className="text-xs font-bold text-[#DC2626] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      <span>{t('offEscalatedBadge')}</span>
                    </p>
                  )}
                  {dmNotes.map((n) => (
                    <p key={n.id} className="text-xs text-slate-800">
                      <strong>DM Directive:</strong> {n.remarks}
                    </p>
                  ))}
                </div>
              )}

              {/* Beneficiary Personal, Address & Bank Details (1-14) with 1-Click Copy */}
              <ClaimPersonalBankCard
                claim={claim}
                copiedField={copiedField}
                onCopy={handleCopy}
              />

              {/* Details of Land Acquired (15.A-D) */}
              <ClaimLandAcquiredCard claim={claim} />

              {/* Complete Vertical Audit History */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {t('offAuditHistoryTitle')} ({auditLogs.length})
                </h5>
                <div className="space-y-3">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="flex gap-3 text-xs">
                      <div className="mt-0.5">
                        <Clock className="w-3.5 h-3.5 text-[#1E3A8A]" />
                      </div>
                      <div className="flex-1 pb-2.5 border-b border-slate-100 last:border-b-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{log.action}</span>
                          <span className="text-slate-400">{formatDate(log.timestamp)}</span>
                        </div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{log.remarks}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {log.actor_name} ({log.actor_role})
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* RIGHT PANEL — Inline Document Inspection Viewer & Checklist */}
            <div className="lg:col-span-7 flex flex-col min-h-0 p-4 sm:p-5 gap-4 overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t('offDocViewerTitle')} ({documents.length})
                </h4>
                {preview?.url && (
                  <div className="flex items-center gap-2">
                    <a
                      href={preview.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1E3A8A]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('offOpenNewTab')}</span>
                    </a>
                    <a
                      href={preview.url}
                      download={preview.fileName}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('offDownloadDoc')}</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Official Check-Slip 6 (Letter No. 918/रा०) Verification Table */}
              <CheckSlip6Table
                claim={claim}
                documents={documents}
                selectedDocId={selectedDocId}
                onSelectDoc={setSelectedDocId}
                readOnly={false}
                onVerifyDoc={handleVerifyDoc}
                busy={actionBusy}
              />

              {/* Inline Blob Preview Frame */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex-1 min-h-[260px] flex flex-col">
                {previewLoading ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                    {t('offPreviewLoading')}
                  </div>
                ) : previewError ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#DC2626]">
                    {previewError}
                  </div>
                ) : preview?.url ? (
                  preview.mime.startsWith('image/') ? (
                    <div className="flex-1 flex items-center justify-center overflow-auto bg-slate-50 rounded-lg p-2">
                      <img
                        src={preview.url}
                        alt={preview.fileName}
                        className="max-h-full max-w-full object-contain rounded"
                      />
                    </div>
                  ) : (
                    <iframe
                      src={preview.url}
                      title={preview.fileName}
                      className="w-full flex-1 min-h-[240px] rounded-lg border border-[#E2E8F0] bg-white"
                    />
                  )
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                    {t('offSelectDocHint')}
                  </div>
                )}
              </div>

              {/* 3-Point Verification Checklist (for pending/objection review) */}
              {canReview && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2.5 shrink-0">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    {t('offChecklistTitle')}
                  </h5>
                  <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checks.land}
                      onChange={(e) => setChecks({ ...checks, land: e.target.checked })}
                      className="w-4 h-4 accent-[#1E3A8A] rounded"
                    />
                    <span>{t('offCheck1')}</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checks.identity}
                      onChange={(e) => setChecks({ ...checks, identity: e.target.checked })}
                      className="w-4 h-4 accent-[#1E3A8A] rounded"
                    />
                    <span>{t('offCheck2')}</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checks.bank}
                      onChange={(e) => setChecks({ ...checks, bank: e.target.checked })}
                      className="w-4 h-4 accent-[#1E3A8A] rounded"
                    />
                    <span>{t('offCheck3')}</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* STATE-AWARE BOTTOM ACTION BAR */}
        {claim && !loading && (
          <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-white shrink-0 space-y-3">
            {canReview && (
              <>
                {showObjectionPanel && (
                  <form
                    onSubmit={handleRaiseObjection}
                    className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-[#D97706]">
                        {t('offObjPanelTitle')}
                      </h5>
                      <select
                        value={presetReason}
                        onChange={(e) => setPresetReason(e.target.value)}
                        className="px-3 py-1.5 text-xs border border-amber-300 rounded-lg bg-white text-slate-800"
                      >
                        {(Array.isArray(presetReasons) ? presetReasons : []).map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={customRemark}
                      onChange={(e) => setCustomRemark(e.target.value)}
                      placeholder={t('offObjRemarkPlaceholder')}
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowObjectionPanel(false)}
                        className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-slate-700"
                      >
                        {t('offObjCancelBtn')}
                      </button>
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="px-4 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {t('offObjConfirmBtn')}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">
                    {!allChecked ? t('offChecklistHint') : 'Checklist verified — ready for approval.'}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {claim.status === 'Submitted' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleStartReview}
                        className="px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-[#D97706] text-xs font-semibold hover:bg-amber-100"
                      >
                        {t('offActionStartReview')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setShowObjectionPanel((prev) => !prev)}
                      className="px-4 py-2 rounded-lg border border-red-200 bg-red-50 text-[#DC2626] text-xs font-semibold hover:bg-red-100"
                    >
                      {t('offActionRaiseObj')}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy || !allChecked}
                      onClick={handleApprove}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t('offActionApprove')}</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {claim.status === 'Objection Raised' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
                <span>
                  <strong>Objection Raised:</strong> {claim.officer_remark}
                </span>
                <span className="font-semibold shrink-0 text-[#D97706]">
                  Awaiting Raiyat Resubmission
                </span>
              </div>
            )}

            {claim.status === 'Verified & Approved' && (
              <form onSubmit={handleDisburse} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
                    <Banknote className="w-4 h-4" />
                    <span>{t('offDisbTitle')}</span>
                  </h5>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('offDisbModeLabel')}
                    </label>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
                    >
                      <option value="DBT">DBT / RTGS</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('offDisbRefLabel')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={refNo}
                      onChange={(e) => setRefNo(e.target.value.toUpperCase())}
                      placeholder={t('offDisbRefPlaceholder')}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('offDisbAmountLabel')} *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={claim.sanctioned_amount}
                      value={disbAmount}
                      onChange={(e) => setDisbAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('offDisbDateLabel')} *
                    </label>
                    <input
                      type="date"
                      required
                      value={disbDate}
                      onChange={(e) => setDisbDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('offDisbVoucherLabel')}
                    </label>
                    <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 text-xs text-slate-700 cursor-pointer truncate">
                      <UploadCloud className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                      <span className="truncate">
                        {voucherFile ? voucherFile.name : 'Attach Voucher'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        className="hidden"
                        onChange={(e) => handleVoucherSelect(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>{t('offDisbSubmitBtn')}</span>
                  </button>
                </div>
              </form>
            )}

            {claim.status === 'Disbursed' && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#059669]">
                    {t('offPaidSummaryTitle')}
                  </p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs sm:text-sm text-slate-800">
                    <span>
                      Mode: <strong>{claim.payment_mode}</strong>
                    </span>
                    <span>
                      Ref: <strong className="font-mono">{claim.disbursement_ref_no}</strong>
                    </span>
                    <span>
                      Date: <strong>{claim.disbursement_date}</strong>
                    </span>
                    <span>
                      Amount: <strong>{formatINR(claim.disbursement_amount)}</strong>
                    </span>
                  </div>
                </div>
                <ConfirmationBadge status={claim.beneficiary_confirmed} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
