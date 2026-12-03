import React from 'react';
import { Copy, Check } from 'lucide-react';
import { formatINR, maskAccount } from '../utils/api';
import { useLanguage } from '../utils/i18n';

export function ClaimPersonalBankCard({
  claim,
  maskBank = false,
  copiedField = '',
  onCopy,
}) {
  const { t } = useLanguage();
  const displayAccount = maskBank ? maskAccount(claim.account_no) : claim.account_no;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
      <h5 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
        {t('wizStep1BiharTitle')}
      </h5>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:text-sm">
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq1Name')}</span>
          <span className="font-semibold text-slate-900">{claim.beneficiary_name}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq2Father')}</span>
          <span className="font-medium text-slate-900">{claim.father_or_husband_name}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq3Village')}</span>
          <span className="font-medium text-slate-900">{claim.village || claim.mauza}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq4PostOffice')}</span>
          <span className="font-medium text-slate-900">{claim.post_office || '—'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq5PoliceStation')}</span>
          <span className="font-medium text-slate-900">{claim.police_station || '—'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq6BlockCircle')}</span>
          <span className="font-medium text-slate-900">{claim.block_circle || claim.anchal}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq7SubDivision')}</span>
          <span className="font-medium text-slate-900">{claim.sub_division || '—'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq8District')}</span>
          <span className="font-medium text-slate-900">{claim.district}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq9State')}</span>
          <span className="font-medium text-slate-900">{claim.state || 'Bihar'}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq10Pincode')}</span>
          <span className="font-mono font-medium text-slate-900">{claim.pincode || '—'}</span>
        </div>
        <div className="col-span-2">
          <span className="text-[11px] text-slate-500 block">{t('seq11Mobile')}</span>
          <span className="font-mono font-medium text-slate-900">{claim.mobile}</span>
        </div>
      </div>

      <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {t('seqBankDivider')} ({claim.payment_mode})
        </p>

        <div className="text-xs sm:text-sm">
          <span className="text-[11px] text-slate-500 block">{t('seq12BankName')}</span>
          <span className="font-semibold text-slate-900">{claim.bank_name}</span>
        </div>

        <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block">{t('seq13AccountNo')}</span>
            <span className="font-mono font-semibold text-slate-900 text-xs sm:text-sm">
              {displayAccount}
            </span>
          </div>
          {onCopy && (
            <button
              type="button"
              onClick={() => onCopy('account_no', claim.account_no)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1E3A8A] shrink-0"
            >
              {copiedField === 'account_no' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#059669]" />
                  <span className="text-[#059669]">{t('offCopiedBtn')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('offCopyBtn')}</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block">{t('seq14Ifsc')}</span>
            <span className="font-mono font-semibold text-slate-900 text-xs sm:text-sm">
              {claim.ifsc_code}
            </span>
          </div>
          {onCopy && (
            <button
              type="button"
              onClick={() => handleCopyClick(onCopy, claim.ifsc_code)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1E3A8A] shrink-0"
            >
              {copiedField === 'ifsc_code' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#059669]" />
                  <span className="text-[#059669]">{t('offCopiedBtn')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('offCopyBtn')}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function handleCopyClick(onCopy, value) {
  onCopy('ifsc_code', value);
}

export function ClaimLandAcquiredCard({ claim }) {
  const { t } = useLanguage();
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
      <h5 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
        {t('wizStep2BiharTitle')}
      </h5>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:text-sm">
        <div className="col-span-2">
          <span className="text-[11px] text-slate-500 block">{t('fieldProject')}</span>
          <span className="font-semibold text-slate-900">{claim.project_name}</span>
        </div>
        <div className="col-span-2">
          <span className="text-[11px] text-slate-500 block">{t('seq15ApplicableAct')}</span>
          <span className="font-medium text-slate-900">
            {claim.applicable_act || 'RFCTLARR Act, 2013'}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq15A')}</span>
          <span className="font-medium text-slate-900">{claim.mauza}</span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq15B')}</span>
          <span className="font-mono font-semibold text-slate-900">
            {claim.la_number || claim.award_no}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq15C')}</span>
          <span className="font-mono font-medium text-slate-900">
            {claim.plot_number || claim.khesra_no}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">{t('seq15D')}</span>
          <span className="font-medium text-slate-900">
            {claim.acquired_rakwa || claim.acquired_area_decimal} {t('benDecimalUnit')}
          </span>
        </div>
        <div className="col-span-2 pt-2 border-t border-[#E2E8F0] flex items-center justify-between">
          <span className="text-xs text-slate-500">{t('fieldSanctioned')}</span>
          <span className="text-lg font-bold text-[#1E3A8A]">
            {formatINR(claim.sanctioned_amount)}
          </span>
        </div>
      </div>

      {(Number(claim.is_ancestral_claim) === 1 || Number(claim.is_joint_jamabandi) === 1) && (
        <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap gap-1.5">
          {Number(claim.is_ancestral_claim) === 1 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-[#1E3A8A] border border-indigo-200">
              {t('chkAncestralClaim')}
            </span>
          )}
          {Number(claim.is_joint_jamabandi) === 1 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-[#D97706] border border-amber-200">
              {t('chkJointJamabandi')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
