import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDate, formatINR, maskAccount } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { DOC_SLOTS_16, findDocumentsForCodes } from '../utils/checkSlip6';
import BrandLogo from './BrandLogo';
import { ConfirmationBadge, StatusBadge } from './StatusBadge';

export default function PrintableCertificateModal({ claimId, onClose }) {
  const { lang, t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    document.body.classList.add('printing-certificate-modal');
    return () => {
      document.body.classList.remove('printing-certificate-modal');
    };
  }, []);

  useEffect(() => {
    if (!claimId) return;
    setLoading(true);
    setError('');
    apiRequest(`/claims/${claimId}`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [claimId]);

  const claim = data?.claim;
  const documents = data?.documents || [];
  const isDisbursed = claim?.status === 'Disbursed';

  const modalContent = (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-3 sm:p-6 certificate-print-backdrop">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden certificate-print-sheet">
        {/* Top Modal Controls (hidden on print) */}
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-3 bg-[#F8FAFC] no-print print:hidden">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
            {isDisbursed ? t('certDisbTitle') : t('certAckTitle')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!claim}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('certPrintSaveBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 hover:text-slate-900"
              aria-label={t('closeBtn')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 bg-white certificate-print-scroll">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500 animate-pulse">
              Preparing printable certificate...
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626]">
              {error}
            </div>
          ) : claim ? (
            <div className="border-2 border-slate-300 rounded-xl p-5 sm:p-7 space-y-6">
              {/* Official Bihar Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-2 border-[#1E3A8A]/20">
                <div className="flex items-center gap-3">
                  <BrandLogo className="w-14 h-14" />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                      {t('certHeaderGovt')}
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                      {isDisbursed ? t('certDisbTitle') : t('certAckTitle')}
                    </h2>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[11px] text-slate-500 uppercase tracking-wider">
                    {t('fieldAppNo')}
                  </p>
                  <p className="text-lg font-bold font-mono text-[#1E3A8A]">
                    {claim.application_no}
                  </p>
                </div>
              </div>

              {/* Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={claim.status} />
                  {isDisbursed && <ConfirmationBadge status={claim.beneficiary_confirmed} />}
                </div>
                <span className="text-xs text-slate-500">
                  {t('offColSubmitted')}: <strong>{formatDate(claim.created_at)}</strong>
                </span>
              </div>

              {/* Land & Beneficiary Details (1-15.D) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div className="border border-[#E2E8F0] rounded-lg p-4 space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] mb-2">
                    {t('wizStep1BiharTitle')}
                  </h3>
                  <p><span className="text-slate-500">1. Name: </span><strong>{claim.beneficiary_name}</strong></p>
                  <p><span className="text-slate-500">2. Father Name: </span><strong>{claim.father_or_husband_name}</strong></p>
                  <p><span className="text-slate-500">3. Village / 4. PO / 5. PS: </span><strong>{claim.village || claim.mauza} / {claim.post_office || '—'} / {claim.police_station || '—'}</strong></p>
                  <p><span className="text-slate-500">6. Block / 7. Sub-Div: </span><strong>{claim.block_circle || claim.anchal} / {claim.sub_division || '—'}</strong></p>
                  <p><span className="text-slate-500">8. Dist / 9. State / 10. PIN: </span><strong>{claim.district}, {claim.state || 'Bihar'} — {claim.pincode || '—'}</strong></p>
                  <p><span className="text-slate-500">11. Mobile: </span><strong className="font-mono">{claim.mobile}</strong></p>
                  <p><span className="text-slate-500">12–14. Bank: </span><strong>{claim.bank_name} ({maskAccount(claim.account_no)}, {claim.ifsc_code}) • {claim.payment_mode}</strong></p>
                </div>

                <div className="border border-[#E2E8F0] rounded-lg p-4 space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] mb-2">
                    {t('wizStep2BiharTitle')}
                  </h3>
                  <p><span className="text-slate-500">{t('fieldProject')}: </span><strong>{claim.project_name}</strong></p>
                  <p><span className="text-slate-500">{t('seq15ApplicableAct')}: </span><strong>{claim.applicable_act || 'RFCTLARR Act, 2013'}</strong></p>
                  <p><span className="text-slate-500">15.A Mauza: </span><strong>{claim.mauza}</strong></p>
                  <p><span className="text-slate-500">15.B L.A. Number: </span><strong className="font-mono">{claim.la_number || claim.award_no}</strong></p>
                  <p><span className="text-slate-500">15.C Plot Number: </span><strong className="font-mono">{claim.plot_number || claim.khesra_no}</strong></p>
                  <p><span className="text-slate-500">15.D Acquired Rakwa: </span><strong>{claim.acquired_rakwa || claim.acquired_area_decimal} {t('benDecimalUnit')}</strong></p>
                  <p><span className="text-slate-500">{t('fieldSanctioned')}: </span><strong className="text-[#1E3A8A]">{formatINR(claim.sanctioned_amount)}</strong></p>
                </div>
              </div>

              {/* Disbursement Certificate Box vs Submitted Docs Checklist */}
              {isDisbursed ? (
                <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t('payProofTitle')}</span>
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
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
                  <div className="pt-2 border-t border-emerald-200/70 flex items-center justify-between text-xs">
                    <span className="text-slate-600">{t('certVerificationStatus')}:</span>
                    <ConfirmationBadge status={claim.beneficiary_confirmed} />
                  </div>
                </div>
              ) : (
                <div className="border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-[#1E3A8A]" />
                    <span>
                      {t('certChecklistHeading')} — 16.A–K ({documents.length} PDFs)
                    </span>
                  </h3>
                  <div className="divide-y divide-[#E2E8F0] text-xs">
                    {DOC_SLOTS_16.map((slot) => {
                      const matched = findDocumentsForCodes(documents, [slot.code]);
                      const doc = matched[0];
                      return (
                        <div key={slot.code} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">
                            <strong>{slot.code}</strong> {lang === 'hi' ? slot.hiTitle : slot.enTitle}
                          </span>
                          <span
                            className={`text-xs font-semibold shrink-0 ${
                              doc ? 'text-[#059669]' : 'text-slate-400'
                            }`}
                          >
                            {doc ? `${doc.verified_status} (PDF)` : '—'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Footer Stamp */}
              <div className="pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#1E3A8A]" />
                  <span>{t('certDisclaimerNote')}</span>
                </span>
                <span className="font-mono">
                  {claim.application_no} &bull; {formatDate(new Date().toISOString())}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
