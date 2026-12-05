import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  ArrowRight,
  FileText,
  CheckCircle2,
  IndianRupee,
  Clock,
  ShieldCheck,
  Lock,
  AlertTriangle,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR } from '../utils/api';
import { formatCompactINR, useLanguage } from '../utils/i18n';
import BrandLogo from '../components/BrandLogo';
import ProjectCarousel from '../components/ProjectCarousel';
import { ConfirmationBadge, StatusBadge } from '../components/StatusBadge';
import { StatStripSkeleton } from '../components/Skeletons';

const MILESTONES = [
  'Submitted',
  'Under Review',
  'Verified & Approved',
  'Disbursed',
];

function milestoneIndex(status) {
  if (status === 'Objection Raised') return 1;
  const idx = MILESTONES.indexOf(status);
  return idx >= 0 ? idx : 0;
}

export default function LandingPage({ onGoLogin, onGoRegister, onApplyProject }) {
  const { lang, t, tStatus } = useLanguage();
  const [stats, setStats] = useState(null);
  const [samples, setSamples] = useState([]);
  const [statsLoading, setStatsLoading] = useState(true);
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackResult, setTrackResult] = useState(null);

  const searchInputRef = useRef(null);

  useEffect(() => {
    apiRequest('/public/stats')
      .then((res) => {
        setStats(res.stats || null);
        setSamples(res.samples || []);
      })
      .catch(() => {})
      .finally(() => setStatsLoading(false));

    apiRequest('/land-records/projects')
      .then((res) => {
        setProjects(res.projects || []);
      })
      .catch(() => {})
      .finally(() => setProjectsLoading(false));
  }, []);

  async function runTrack(searchText) {
    const cleaned = String(searchText ?? query).trim();
    if (!cleaned) return;
    setQuery(cleaned);
    setTracking(true);
    setTrackError('');
    try {
      const res = await apiRequest(`/public/track?query=${encodeURIComponent(cleaned)}`);
      setTrackResult(res);
    } catch (err) {
      setTrackResult(null);
      setTrackError(err.message);
    } finally {
      setTracking(false);
    }
  }

  function handleTrackSubmit(e) {
    e.preventDefault();
    runTrack(query);
  }

  const statCards = [
    {
      label: t('statTotalClaims'),
      value: statsLoading ? '—' : String(stats?.total_claims ?? 0),
      icon: FileText,
      tone: 'text-[#1E3A8A]',
      iconBg: 'bg-indigo-50',
    },
    {
      label: t('statClaimsDisbursed'),
      value: statsLoading ? '—' : String(stats?.disbursed_claims ?? 0),
      icon: CheckCircle2,
      tone: 'text-[#059669]',
      iconBg: 'bg-emerald-50',
    },
    {
      label: t('statAmountDisbursed'),
      value: statsLoading ? '—' : formatCompactINR(stats?.total_amount_disbursed || 0, lang),
      icon: IndianRupee,
      tone: 'text-[#1E3A8A]',
      iconBg: 'bg-indigo-50',
    },
    {
      label: t('statAvgVerification'),
      value: statsLoading
        ? '—'
        : `${stats?.avg_verification_days ?? 0} ${t('daysUnit')}`,
      icon: Clock,
      tone: 'text-[#D97706]',
      iconBg: 'bg-amber-50',
    },
  ];

  const trackedClaim = trackResult?.claim;
  const trackedTimeline = trackResult?.timeline || [];

  return (
    <div className="space-y-8">
      {/* Minimal Hero Section */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-10 shadow-sm">
        <div className="max-w-3xl space-y-4">
          <div className="flex items-start gap-4">
            <BrandLogo className="w-14 h-14 sm:w-16 sm:h-16 mt-0.5" />
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-[#1E3A8A] text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('heroBadge')}</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight">
                {t('heroTitle')}
              </h1>
            </div>
          </div>

          <div className="space-y-1.5 text-sm sm:text-base text-slate-600 leading-relaxed">
            <p>{t('heroLine1')}</p>
            <p>{t('heroLine2')}</p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoLogin}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>{t('heroLoginCta')}</span>
            </button>
            {onGoRegister && (
              <button
                type="button"
                onClick={onGoRegister}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white border border-[#1E3A8A]/30 hover:bg-blue-50 text-[#1E3A8A] text-sm font-semibold transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t('heroRegisterCta')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => searchInputRef.current?.focus()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
            >
              <Search className="w-4 h-4 text-[#1E3A8A]" />
              <span>{t('heroTrackCta')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* E-Commerce Style Notified Projects Slider */}
      <ProjectCarousel
        projects={projects}
        loading={projectsLoading}
        onApplyProject={onApplyProject}
      />

      {/* Live Public Summary Strip */}
      {statsLoading ? (
        <StatStripSkeleton count={4} />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className={`text-2xl font-bold mt-1.5 ${card.tone}`}>{card.value}</p>
                </div>
                <div className={`w-10 h-10 rounded-lg ${card.iconBg} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-5 h-5 ${card.tone}`} />
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Public Claim Tracker */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="max-w-2xl">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t('trackerTitle')}</h2>
          <p className="text-sm text-slate-600 mt-1">{t('trackerSubtitle')}</p>
        </div>

        <form onSubmit={handleTrackSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('trackerPlaceholder')}
              className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-[#E2E8F0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
            />
          </div>
          <button
            type="submit"
            disabled={tracking || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60 shrink-0"
          >
            <span>{tracking ? t('trackerSearching') : t('trackerButton')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Quick Sample Chips + Privacy Notice */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 font-medium">{t('trackerQuickExamples')}</span>
            {samples.map((s) => (
              <button
                key={s.application_no}
                type="button"
                onClick={() => runTrack(s.application_no)}
                className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#1E3A8A] text-[#1E3A8A] font-mono font-medium transition-colors"
              >
                {s.application_no}
              </button>
            ))}
            <button
              type="button"
              onClick={() => runTrack('AWD-KOSI-044')}
              className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#1E3A8A] text-[#1E3A8A] font-mono font-medium transition-colors"
            >
              AWD-KOSI-044
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Lock className="w-3.5 h-3.5 text-[#059669] shrink-0" />
            <span>{t('trackerPrivacyNote')}</span>
          </span>
        </div>

        {/* Error */}
        {trackError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{trackError}</span>
          </div>
        )}

        {/* Privacy-Safe Track Result */}
        {trackedClaim && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:p-6 space-y-6">
            {/* Header Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold text-slate-900 font-mono">
                    {trackedClaim.application_no}
                  </span>
                  <StatusBadge status={trackedClaim.status} />
                  {trackedClaim.status === 'Disbursed' && (
                    <ConfirmationBadge status={trackedClaim.beneficiary_confirmed} />
                  )}
                </div>
                <p className="text-sm text-slate-600 mt-1">
                  {trackedClaim.project_name} ({trackedClaim.applicable_act || 'RFCTLARR Act, 2013'}) &bull; {t('seq15B')}:{' '}
                  <span className="font-mono font-medium text-slate-800">
                    {trackedClaim.la_number || trackedClaim.award_no}
                  </span>
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-500">{t('fieldSanctioned')}</p>
                <p className="text-xl font-bold text-[#1E3A8A]">
                  {formatINR(trackedClaim.sanctioned_amount)}
                </p>
              </div>
            </div>

            {/* Progress Stepper */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {MILESTONES.map((step, idx) => {
                const activeIdx = milestoneIndex(trackedClaim.status);
                const isDone = idx <= activeIdx;
                const isObj = trackedClaim.status === 'Objection Raised' && idx === 1;
                return (
                  <div key={step} className="bg-white border border-[#E2E8F0] rounded-lg p-3 space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full ${
                        isObj ? 'bg-[#DC2626]' : isDone ? 'bg-[#059669]' : 'bg-slate-200'
                      }`}
                    />
                    <p
                      className={`text-xs font-semibold ${
                        isObj ? 'text-[#DC2626]' : isDone ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {isObj ? tStatus('Objection Raised') : tStatus(step)}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Privacy-Safe Detail Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-white border border-[#E2E8F0] rounded-xl p-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldRaiyat')}</span>
                <span className="font-semibold text-slate-900">{trackedClaim.beneficiary_masked}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldLocation')}</span>
                <span className="font-medium text-slate-900">
                  {trackedClaim.anchal} / {trackedClaim.mauza}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldLand')}</span>
                <span className="font-medium text-slate-900">
                  Plot {trackedClaim.plot_number || trackedClaim.khesra_no} ({trackedClaim.acquired_rakwa || trackedClaim.acquired_area_decimal} Dec)
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldBankMasked')}</span>
                <span className="font-medium text-slate-900">
                  {trackedClaim.bank_name} ({trackedClaim.account_masked})
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldAadhaarMasked')}</span>
                <span className="font-mono text-slate-800">{trackedClaim.aadhaar_masked}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">{t('fieldPayoutRef')}</span>
                <span className="font-mono text-slate-800">
                  {trackedClaim.payment_mode}
                  {trackedClaim.disbursement_ref_masked
                    ? ` • ${trackedClaim.disbursement_ref_masked}`
                    : ''}
                </span>
              </div>
            </div>

            {trackedClaim.officer_remark_summary && (
              <div
                className={`p-3.5 rounded-lg border text-xs sm:text-sm ${
                  trackedClaim.status === 'Objection Raised'
                    ? 'bg-red-50 border-red-200 text-[#DC2626]'
                    : 'bg-white border-[#E2E8F0] text-slate-700'
                }`}
              >
                <span className="font-semibold">{t('fieldDlaoNote')}: </span>
                <span>{trackedClaim.officer_remark_summary}</span>
              </div>
            )}

            {/* Privacy-Safe Timeline */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {t('trackerTimelineTitle')}
              </h3>
              <div className="space-y-3">
                {trackedTimeline.map((item) => (
                  <div key={item.id} className="flex gap-3 text-sm">
                    <div className="mt-1 w-2 h-2 rounded-full bg-[#1E3A8A] shrink-0" />
                    <div className="flex-1 pb-2 border-b border-slate-100 last:border-b-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{item.action}</span>
                        <span className="text-xs text-slate-500">{formatDate(item.timestamp)}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{item.summary}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
