import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  FileText,
  ExternalLink,
  Download,
  Clock,
  Printer,
  Banknote,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR, getStoredToken } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { ConfirmationBadge, StatusBadge } from './StatusBadge';
import { ClaimLandAcquiredCard, ClaimPersonalBankCard } from './ClaimStructuredSections';
import PrintableCertificateModal from './PrintableCertificateModal';

export default function ClaimDetailModal({ claimId, user, onClose }) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCertModal, setShowCertModal] = useState(false);

  // Secure JWT Blob inline document preview
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [preview, setPreview] = useState(null);
  const activeBlobUrlRef = useRef('');

  function revokePreviewUrl() {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = '';
    }
  }

  useEffect(() => {
    return () => revokePreviewUrl();
  }, []);

  useEffect(() => {
    if (!claimId) return;
    setLoading(true);
    setError('');
    setPreview(null);
    revokePreviewUrl();
    apiRequest(`/claims/${claimId}`)
      .then((res) => {
        setData(res);
        if (res.documents?.length > 0) {
          setSelectedDocId(res.documents[0].id);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [claimId]);

  useEffect(() => {
    if (!selectedDocId || !data?.documents) return;
    const doc = data.documents.find((d) => d.id === selectedDocId);
    if (!doc) return;

    const controller = new AbortController();
    let cancelled = false;

    async function fetchBlob() {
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

    fetchBlob();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedDocId, data?.documents?.length]);

  const claim = data?.claim;
  const documents = data?.documents || [];
  const auditLogs = [...(data?.audit_logs || [])].reverse(); // chronological oldest -> latest

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-5">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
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
                {claim.project_name} &bull; {t('fieldAwardNo')}: {claim.award_no}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {claim && (
              <button
                type="button"
                onClick={() => setShowCertModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-indigo-50 text-xs font-semibold text-[#1E3A8A]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('printCertBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label={t('closeBtn')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#F8FAFC]">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="h-44 bg-white border border-[#E2E8F0] rounded-xl" />
                <div className="h-44 bg-white border border-[#E2E8F0] rounded-xl" />
              </div>
              <div className="h-64 bg-white border border-[#E2E8F0] rounded-xl" />
            </div>
          ) : claim ? (
            <>
              {/* Land & Bank Summary Grid (1-15.D) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ClaimPersonalBankCard
                  claim={claim}
                  maskBank={user?.role === 'beneficiary'}
                />
                <ClaimLandAcquiredCard claim={claim} />
              </div>

              {/* Payment Proof / Officer Remark */}
              {claim.status === 'Disbursed' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
                      <Banknote className="w-4 h-4" />
                      <span>{t('payProofTitle')}</span>
                    </h4>
                    <ConfirmationBadge status={claim.beneficiary_confirmed} />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm pt-1">
                    <div>
                      <span className="text-xs text-slate-500 block">{t('payProofMode')}</span>
                      <strong className="text-slate-900">{claim.payment_mode}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">{t('payProofRef')}</span>
                      <strong className="font-mono text-slate-900">{claim.disbursement_ref_no}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">{t('payProofDate')}</span>
                      <strong className="text-slate-900">{claim.disbursement_date}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">{t('payProofAmount')}</span>
                      <strong className="text-[#059669]">{formatINR(claim.disbursement_amount)}</strong>
                    </div>
                  </div>
                </div>
              )}

              {claim.officer_remark && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    claim.status === 'Objection Raised'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-white border-[#E2E8F0] text-slate-800'
                  }`}
                >
                  <span className="font-semibold">{t('fieldDlaoNote')}: </span>
                  <span>{claim.officer_remark}</span>
                </div>
              )}

              {/* Documents + Inline JWT Blob Viewer */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {t('detailModalDocsTitle')} ({documents.length})
                  </h4>
                  {preview?.url && (
                    <div className="flex items-center gap-2">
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
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] max-h-72 overflow-y-auto">
                    {documents.map((doc) => {
                      const isSelected = selectedDocId === doc.id;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setSelectedDocId(doc.id)}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                            isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText
                              className={`w-4 h-4 shrink-0 ${
                                isSelected ? 'text-[#1E3A8A]' : 'text-slate-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {doc.doc_type}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">{doc.file_name}</p>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                              doc.verified_status === 'Verified'
                                ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                                : doc.verified_status === 'Objection'
                                  ? 'bg-red-50 text-[#DC2626] border-red-200'
                                  : 'bg-amber-50 text-[#D97706] border-amber-200'
                            }`}
                          >
                            {doc.verified_status}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-7 border border-[#E2E8F0] rounded-xl p-2.5 flex flex-col min-h-[260px] bg-[#F8FAFC]">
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
                        <div className="flex-1 flex items-center justify-center overflow-auto bg-white rounded-lg p-2">
                          <img
                            src={preview.url}
                            alt={preview.fileName}
                            className="max-h-64 max-w-full object-contain rounded"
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
                        {t('detailModalSelectDoc')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Chronological Audit Log Timeline */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t('detailModalTimelineTitle')} ({auditLogs.length})
                </h4>
                <div className="space-y-3">
                  {auditLogs.map((log) => {
                    const isAlert =
                      log.action === 'Non-Receipt Escalated' || log.actor_role === 'dm';
                    return (
                      <div key={log.id} className="flex gap-3 text-sm">
                        <div className="mt-1">
                          {isAlert ? (
                            <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#1E3A8A]" />
                          )}
                        </div>
                        <div className="flex-1 pb-2.5 border-b border-slate-100 last:border-b-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{log.action}</span>
                            <span className="text-xs text-slate-500">{formatDate(log.timestamp)}</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5">{log.remarks}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {log.actor_name} ({log.actor_role})
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {showCertModal && claim && (
        <PrintableCertificateModal
          claimId={claim.id}
          onClose={() => setShowCertModal(false)}
        />
      )}
    </div>
  );
}
