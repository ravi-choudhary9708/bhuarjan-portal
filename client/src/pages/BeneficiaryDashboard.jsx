import React, { useEffect, useState } from 'react';
import {
  FilePlus2,
  AlertTriangle,
  Banknote,
  Eye,
  Clock,
  Wrench,
  CheckCircle2,
  ShieldAlert,
  Printer,
  BadgeCheck,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR, maskAccount } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { useToast } from '../components/Toast';
import { ConfirmationBadge, StatusBadge } from '../components/StatusBadge';
import { CardListSkeleton } from '../components/Skeletons';
import ClaimWizard from '../components/ClaimWizard';
import ObjectionFixModal from '../components/ObjectionFixModal';
import PrintableCertificateModal from '../components/PrintableCertificateModal';

const LIFECYCLE_STEPS = [
  { status: 'Submitted', labelKey: 'step1Short' },
  { status: 'Under Review', labelKey: 'step2Short' },
  { status: 'Verified & Approved', labelKey: 'step3Short' },
  { status: 'Disbursed', labelKey: 'step4Short' },
];

function getStepIndex(status) {
  if (status === 'Objection Raised') return 1;
  const idx = LIFECYCLE_STEPS.findIndex((s) => s.status === status);
  return idx >= 0 ? idx : 0;
}

export default function BeneficiaryDashboard({
  user,
  activeTab,
  onTabChange,
  onSelectClaim,
  initialProject = null,
  onClearInitialProject,
}) {
  const { t, tStatus } = useLanguage();
  const toast = useToast();

  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fixClaimId, setFixClaimId] = useState(null);
  const [certClaimId, setCertClaimId] = useState(null);

  // Payment confirmation / discrepancy reporting state
  const [confirmBusyId, setConfirmBusyId] = useState(null);
  const [discrepancyClaimId, setDiscrepancyClaimId] = useState(null);
  const discrepancyPresets = t('discrepancyReasons');
  const [discrepancyReason, setDiscrepancyReason] = useState(
    Array.isArray(discrepancyPresets) ? discrepancyPresets[0] : 'Amount not credited to bank account'
  );
  const [discrepancyRemark, setDiscrepancyRemark] = useState('');

  async function loadClaims() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/claims');
      setClaims(res.claims || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadClaims();
  }, []);

  async function handleConfirmReceived(claimId) {
    setConfirmBusyId(claimId);
    try {
      await apiRequest(`/claims/${claimId}/confirm-receipt`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Received' }),
      });
      toast.success(t('confirmToastSuccess'));
      await loadClaims();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConfirmBusyId(null);
    }
  }

  async function handleReportDiscrepancy(e, claimId) {
    e.preventDefault();
    const cleanedRemark = discrepancyRemark.trim();
    if (!cleanedRemark) return;
    setConfirmBusyId(claimId);
    try {
      await apiRequest(`/claims/${claimId}/confirm-receipt`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'Not Received',
          remarks: `${discrepancyReason}: ${cleanedRemark}`,
        }),
      });
      setDiscrepancyClaimId(null);
      setDiscrepancyRemark('');
      toast.info(t('discrepancyToastSuccess'));
      await loadClaims();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConfirmBusyId(null);
    }
  }

  if (activeTab === 'submit') {
    return (
      <ClaimWizard
        user={user}
        initialProject={initialProject}
        onCancel={() => {
          onClearInitialProject?.();
          onTabChange('claims');
        }}
        onComplete={() => {
          onClearInitialProject?.();
          toast.success(t('recSuccessTitle'));
          loadClaims();
          onTabChange('claims');
        }}
      />
    );
  }

  const totalSanctioned = claims.reduce((sum, c) => sum + Number(c.sanctioned_amount || 0), 0);
  const totalDisbursed = claims
    .filter((c) => c.status === 'Disbursed')
    .reduce((sum, c) => sum + Number(c.disbursement_amount || 0), 0);
  const actionRequiredCount = claims.filter(
    (c) =>
      c.status === 'Objection Raised' ||
      (c.status === 'Disbursed' && c.beneficiary_confirmed === 'Pending')
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            {t('benListHeading')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user.name} &bull; {user.anchal}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onTabChange('submit')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold shadow-sm transition-colors"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>{t('benSubmitNewBtn')}</span>
        </button>
      </div>

      {/* Beneficiary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
            {t('benKpiTotalTitle')}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{claims.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {t('benKpiTotalSub')}:{' '}
            <strong className="text-slate-800">{formatINR(totalSanctioned)}</strong>
          </p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
            {t('benKpiDisbursedTitle')}
          </p>
          <p className="text-2xl font-bold text-[#059669] mt-1">{formatINR(totalDisbursed)}</p>
          <p className="text-xs text-slate-500 mt-1">{t('benKpiDisbursedSub')}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
            {t('benKpiActionTitle')}
          </p>
          <p
            className={`text-2xl font-bold mt-1 ${
              actionRequiredCount > 0 ? 'text-[#D97706]' : 'text-slate-900'
            }`}
          >
            {actionRequiredCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t('benKpiActionSub')}</p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#DC2626]">
          {error}
        </div>
      )}

      {/* Claims Cards */}
      {loading ? (
        <CardListSkeleton count={3} />
      ) : claims.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">{t('benEmptyState')}</p>
          <button
            type="button"
            onClick={() => onTabChange('submit')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-sm font-semibold"
          >
            {t('benEmptyCta')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => {
            const stepIdx = getStepIndex(claim.status);
            const isDisbursed = claim.status === 'Disbursed';
            const showDiscrepancyForm = discrepancyClaimId === claim.id;

            return (
              <div
                key={claim.id}
                className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 shadow-sm space-y-5"
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base sm:text-lg font-bold text-slate-900 font-mono">
                        {claim.application_no}
                      </span>
                      <StatusBadge status={claim.status} />
                      {isDisbursed && (
                        <ConfirmationBadge status={claim.beneficiary_confirmed} />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-800 mt-1.5">
                      {claim.project_name} &bull;{' '}
                      <span className="font-mono text-slate-600">{claim.award_no}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {claim.anchal} / {claim.mauza} (Thana {claim.thana_no}) &bull; Khata{' '}
                      {claim.khata_no}, Khesra {claim.khesra_no} &bull;{' '}
                      {claim.acquired_area_decimal} {t('benDecimalUnit')}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-start sm:items-end justify-between gap-1">
                    <span className="text-xl font-bold text-[#1E3A8A]">
                      {formatINR(claim.sanctioned_amount)}
                    </span>
                    <span className="text-xs text-slate-500">
                      {claim.payment_mode} • A/C {maskAccount(claim.account_no)}
                    </span>
                  </div>
                </div>

                {/* 4-Step Horizontal Progress Stepper */}
                <div className="pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {LIFECYCLE_STEPS.map((stepObj, idx) => {
                      const active = idx <= stepIdx;
                      const isObj = claim.status === 'Objection Raised' && idx === 1;
                      return (
                        <div key={stepObj.status} className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                                isObj
                                  ? 'bg-[#D97706] text-white'
                                  : active
                                    ? 'bg-[#059669] text-white'
                                    : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              {isObj ? '!' : idx + 1}
                            </span>
                            <span
                              className={`text-xs font-semibold truncate ${
                                isObj
                                  ? 'text-[#D97706]'
                                  : active
                                    ? 'text-slate-900'
                                    : 'text-slate-400'
                              }`}
                            >
                              {idx + 1}. {isObj ? tStatus('Objection Raised') : t(stepObj.labelKey)}
                            </span>
                          </div>
                          <div
                            className={`h-1.5 rounded-full ${
                              isObj
                                ? 'bg-[#D97706]'
                                : active
                                  ? 'bg-[#059669]'
                                  : 'bg-slate-200'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Soft-Amber Alert Box for Objections */}
                {claim.status === 'Objection Raised' && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-sm text-amber-950">
                      <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#D97706]">
                          {t('benObjectionAlertTitle')}
                        </p>
                        <p className="text-sm text-amber-950 mt-0.5 leading-relaxed">
                          {claim.officer_remark}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFixClaimId(claim.id)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D97706] hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold shrink-0 transition-colors"
                    >
                      <Wrench className="w-4 h-4" />
                      <span>{t('benFixReuploadBtn')}</span>
                    </button>
                  </div>
                )}

                {/* Disbursed Payment Proof Box + Confirmation / Discrepancy Loop */}
                {isDisbursed && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] flex items-center gap-1.5">
                        <Banknote className="w-4 h-4 text-[#059669]" />
                        <span>{t('payProofTitle')}</span>
                      </h3>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm bg-white border border-[#E2E8F0] rounded-lg p-3">
                      <div>
                        <span className="text-xs text-slate-500 block">{t('payProofMode')}</span>
                        <strong className="text-slate-900">{claim.payment_mode}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">{t('payProofRef')}</span>
                        <strong className="font-mono text-slate-900 break-all">
                          {claim.disbursement_ref_no}
                        </strong>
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

                    {/* Pending Confirmation Action Callout */}
                    {claim.beneficiary_confirmed === 'Pending' && (
                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs sm:text-sm font-semibold text-amber-950">
                            {t('confirmQuestion')}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={confirmBusyId === claim.id}
                              onClick={() => handleConfirmReceived(claim.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>{t('confirmYesBtn')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={confirmBusyId === claim.id}
                              onClick={() => {
                                setDiscrepancyClaimId(
                                  showDiscrepancyForm ? null : claim.id
                                );
                                setDiscrepancyRemark('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              <ShieldAlert className="w-4 h-4" />
                              <span>{t('confirmNoBtn')}</span>
                            </button>
                          </div>
                        </div>

                        {showDiscrepancyForm && (
                          <form
                            onSubmit={(e) => handleReportDiscrepancy(e, claim.id)}
                            className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3"
                          >
                            <p className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
                              {t('discrepancyPanelTitle')}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  {t('discrepancyReasonLabel')}
                                </label>
                                <select
                                  value={discrepancyReason}
                                  onChange={(e) => setDiscrepancyReason(e.target.value)}
                                  className="w-full px-3 py-2 text-xs sm:text-sm border border-red-200 rounded-lg bg-white"
                                >
                                  {(Array.isArray(discrepancyPresets) ? discrepancyPresets : []).map(
                                    (opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    )
                                  )}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  {t('discrepancyRemarkLabel')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={discrepancyRemark}
                                  onChange={(e) => setDiscrepancyRemark(e.target.value)}
                                  placeholder={t('discrepancyRemarkPlaceholder')}
                                  className="w-full px-3 py-2 text-xs sm:text-sm border border-red-200 rounded-lg bg-white"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setDiscrepancyClaimId(null)}
                                className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-slate-700"
                              >
                                {t('offObjCancelBtn')}
                              </button>
                              <button
                                type="submit"
                                disabled={confirmBusyId === claim.id || !discrepancyRemark.trim()}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>{t('discrepancySubmitBtn')}</span>
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}

                    {/* Confirmed Received Banner */}
                    {claim.beneficiary_confirmed === 'Received' && (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-start gap-2 text-[#059669]">
                          <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">{t('receiptConfirmedTitle')}</p>
                            {claim.receipt_remark && (
                              <p className="text-emerald-900 mt-0.5">{claim.receipt_remark}</p>
                            )}
                          </div>
                        </div>
                        <span className="text-emerald-800 font-medium shrink-0">
                          {formatDate(claim.receipt_timestamp || claim.updated_at)}
                        </span>
                      </div>
                    )}

                    {/* Escalated to District Magistrate Banner */}
                    {claim.beneficiary_confirmed === 'Not Received' && (
                      <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-start gap-2 text-[#DC2626]">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">{t('escalatedBannerTitle')}</p>
                            {claim.receipt_remark && (
                              <p className="text-red-900 mt-0.5">{claim.receipt_remark}</p>
                            )}
                          </div>
                        </div>
                        <span className="text-red-800 font-medium shrink-0">
                          {formatDate(claim.receipt_timestamp || claim.updated_at)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Footer Row */}
                <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {t('benUpdatedLabel')} {formatDate(claim.updated_at)} &bull; {claim.doc_count}{' '}
                      {t('benDocsAttached')}
                    </span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCertClaimId(claim.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#1E3A8A]" />
                      <span>{t('printCertBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectClaim(claim.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#1E3A8A] hover:bg-indigo-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t('viewDetailsBtn')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Objection Fix & Re-upload Drawer */}
      {fixClaimId && (
        <ObjectionFixModal
          claimId={fixClaimId}
          onClose={() => setFixClaimId(null)}
          onResubmitted={() => {
            toast.success(t('fixSubmitBtn'));
            loadClaims();
          }}
        />
      )}

      {/* On-Demand Printable Certificate Modal */}
      {certClaimId && (
        <PrintableCertificateModal
          claimId={certClaimId}
          onClose={() => setCertClaimId(null)}
        />
      )}
    </div>
  );
}
