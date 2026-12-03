import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  Download,
  Clock,
  ShieldAlert,
  Banknote,
  Flag,
  Send,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR, getStoredToken } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { ConfirmationBadge, StatusBadge } from './StatusBadge';
import { ClaimLandAcquiredCard, ClaimPersonalBankCard } from './ClaimStructuredSections';
import CheckSlip6Table from './CheckSlip6Table';

export default function DmDossierModal({ claimId, onClose, onUpdated, onToast }) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');

  // Secure JWT Blob inline document preview state
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [preview, setPreview] = useState(null);
  const activeBlobUrlRef = useRef('');

  // DM Direction / Priority Flag state
  const presetDirectives = t('dmDirectivePresets');
  const [directiveText, setDirectiveText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);

  function revokePreviewUrl() {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = '';
    }
  }

  useEffect(() => {
    return () => revokePreviewUrl();
  }, []);

  async function loadDetail(selectFirstDoc = false) {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/claims/${claimId}`);
      setData(res);
      if (selectFirstDoc && res.documents?.length > 0) {
        setSelectedDocId(res.documents[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setActiveTab('overview');
    setDirectiveText('');
    setPreview(null);
    revokePreviewUrl();
    if (claimId) {
      loadDetail(true);
    }
  }, [claimId]);

  useEffect(() => {
    if (!selectedDocId || !data?.documents) return;
    const doc = data.documents.find((d) => d.id === selectedDocId);
    if (!doc) return;

    const controller = new AbortController();
    let cancelled = false;

    async function loadBlob() {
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
        const url = URL.createObjectURL(blob);
        activeBlobUrlRef.current = url;
        setPreview({
          url,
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

    loadBlob();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedDocId, data?.documents?.length]);

  async function handleIssueDirective(e) {
    e.preventDefault();
    const cleaned = directiveText.trim();
    if (!cleaned) return;
    setSubmittingNote(true);
    setError('');
    try {
      await apiRequest(`/claims/${claimId}/dm-note`, {
        method: 'PATCH',
        body: JSON.stringify({ remarks: cleaned }),
      });
      setDirectiveText('');
      await loadDetail(false);
      onUpdated?.();
      onToast?.(t('dmDirectiveToast'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingNote(false);
    }
  }

  const claim = data?.claim;
  const documents = data?.documents || [];
  const auditLogs = data?.audit_logs || [];
  const nonReceiptLog = auditLogs.find((l) => l.action === 'Non-Receipt Escalated');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-[#1E3A8A] border border-indigo-200">
                {t('dmDossierTitle')}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 font-mono">
                {claim ? claim.application_no : 'Loading...'}
              </h3>
              {claim && <StatusBadge status={claim.status} />}
              {claim?.status === 'Disbursed' && (
                <ConfirmationBadge status={claim.beneficiary_confirmed} />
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
            aria-label="Close dossier"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap gap-2 shrink-0">
          {[
            { id: 'overview', label: t('dmDossierTabOverview') },
            { id: 'docs', label: `${t('dmDossierTabDocs')} (${documents.length})` },
            { id: 'timeline', label: `${t('dmDossierTabTimeline')} (${auditLogs.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#1E3A8A] text-white'
                  : 'bg-white text-slate-700 border border-[#E2E8F0] hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#DC2626] shrink-0">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-[#F8FAFC]">
          {loading ? (
            <div className="py-14 text-center text-sm text-slate-500">
              Loading executive dossier...
            </div>
          ) : claim ? (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-5">
                  {claim.beneficiary_confirmed === 'Not Received' && (
                    <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                      <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <p className="font-bold text-[#DC2626]">
                          Non-Receipt Discrepancy Reported by Beneficiary
                        </p>
                        <p className="text-red-900 mt-0.5">
                          {nonReceiptLog?.remarks ||
                            `Beneficiary reported payment ${claim.disbursement_ref_no} was not credited.`}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <ClaimPersonalBankCard claim={claim} />
                    <div className="space-y-4">
                      <ClaimLandAcquiredCard claim={claim} />
                      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
                          <Banknote className="w-4 h-4" />
                          <span>{t('payProofTitle')}</span>
                        </h4>
                        {claim.status === 'Disbursed' ? (
                          <div className="space-y-1.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500">{t('payProofRef')}</span>
                              <span className="font-mono font-bold text-slate-900">
                                {claim.disbursement_ref_no} ({claim.payment_mode})
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-600">
                              <span>{claim.disbursement_date}</span>
                              <strong className="text-[#059669]">
                                {formatINR(claim.disbursement_amount)}
                              </strong>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            {t('dmPendingDisbursement')}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {claim.officer_remark && (
                    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 text-sm text-slate-700">
                      <span className="font-semibold text-slate-900">Latest Officer Remark: </span>
                      <span>{claim.officer_remark}</span>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'docs' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-[380px]">
                  <div className="lg:col-span-6 overflow-y-auto">
                    <CheckSlip6Table
                      claim={claim}
                      documents={documents}
                      selectedDocId={selectedDocId}
                      onSelectDoc={setSelectedDocId}
                      readOnly={true}
                    />
                  </div>

                  <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-col min-h-[360px]">
                    {preview?.url && (
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E2E8F0]">
                        <span className="text-xs font-semibold text-slate-700 truncate">
                          {preview.docType} — {preview.fileName}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={preview.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E8F0] text-xs font-semibold text-[#1E3A8A] hover:bg-indigo-50"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{t('offOpenNewTab')}</span>
                          </a>
                          <a
                            href={preview.url}
                            download={preview.fileName}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{t('offDownloadDoc')}</span>
                          </a>
                        </div>
                      </div>
                    )}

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
                          className="w-full flex-1 min-h-[300px] rounded-lg border border-[#E2E8F0]"
                        />
                      )
                    ) : (
                      <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                        {t('offSelectDocHint')}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'timeline' && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="flex gap-3 text-sm">
                      <div className="mt-1">
                        <Clock
                          className={`w-4 h-4 ${
                            log.actor_role === 'dm' ? 'text-[#DC2626]' : 'text-[#1E3A8A]'
                          }`}
                        />
                      </div>
                      <div className="flex-1 pb-3 border-b border-slate-100 last:border-b-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{log.action}</span>
                          <span className="text-xs text-slate-400">{formatDate(log.timestamp)}</span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 mt-0.5">{log.remarks}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {log.actor_name} ({log.actor_role})
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Prominent "Issue DM Direction / Priority Flag" Footer Action Box */}
        {claim && !loading && (
          <form
            onSubmit={handleIssueDirective}
            className="px-5 py-4 border-t border-[#E2E8F0] bg-white shrink-0 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-[#DC2626]" />
                <span>{t('dmDirectiveTitle')}</span>
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                {(Array.isArray(presetDirectives) ? presetDirectives : []).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDirectiveText(preset)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#1E3A8A] text-slate-700 hover:text-[#1E3A8A] transition-colors"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                required
                value={directiveText}
                onChange={(e) => setDirectiveText(e.target.value)}
                placeholder={t('dmDirectiveCustomPlaceholder')}
                className="flex-1 px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
              />
              <button
                type="submit"
                disabled={submittingNote || !directiveText.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-semibold disabled:opacity-50 shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submittingNote ? t('dmDirectiveSubmitting') : t('dmDirectiveSubmitBtn')}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
