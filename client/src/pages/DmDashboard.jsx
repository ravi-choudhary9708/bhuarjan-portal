import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  ShieldAlert,
  Clock,
  CheckCircle2,
  IndianRupee,
  Eye,
  Users,
  Download,
  Search,
  Flag,
  ArrowDownRight,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR } from '../utils/api';
import { formatCompactINR, useLanguage } from '../utils/i18n';
import { useToast } from '../components/Toast';
import { StatusBadge } from '../components/StatusBadge';
import { DmDashboardSkeleton } from '../components/Skeletons';
import DmDossierModal from '../components/DmDossierModal';

const BASE_ANCHALS = ['Pandaul', 'Rahika', 'Benipatti', 'Jhanjharpur'];

const BASE_PROJECTS = [
  'NH-527B Highway Expansion',
  'Kosi-Mechi Irrigation Canal',
  'Darbhanga-Madhubani Rail Doubling',
];

const PIPELINE_COLORS = {
  Submitted: '#64748B',
  'Under Review': '#D97706',
  'Objection Raised': '#DC2626',
  'Verified & Approved': '#1E3A8A',
  Disbursed: '#059669',
};

const PIPELINE_ORDER = [
  'Submitted',
  'Under Review',
  'Objection Raised',
  'Verified & Approved',
  'Disbursed',
];

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function DmDashboard({ activeTab, refreshKey, onRefresh }) {
  const { lang, t, tStatus } = useLanguage();
  const toast = useToast();
  const [analytics, setAnalytics] = useState(null);
  const [allClaims, setAllClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Audit Table Filter State
  const [auditPill, setAuditPill] = useState('all');
  const [anchalFilter, setAnchalFilter] = useState('All');
  const [projectFilter, setProjectFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [dossierClaimId, setDossierClaimId] = useState(null);

  const auditSectionRef = useRef(null);

  useEffect(() => {
    if (activeTab === 'escalations') {
      setAuditPill('escalations');
    } else if (activeTab === 'overview') {
      setAuditPill('all');
    }
  }, [activeTab]);

  async function loadDmData() {
    setLoading(true);
    setError('');
    try {
      const [dmData, claimsRes] = await Promise.all([
        apiRequest('/analytics/dm'),
        apiRequest('/claims'),
      ]);
      setAnalytics(dmData);
      setAllClaims(claimsRes.claims || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDmData();
  }, [refreshKey]);

  function isEscalationOrDelayed(c) {
    return (
      c.beneficiary_confirmed === 'Not Received' ||
      (c.status !== 'Disbursed' && Number(c.days_pending || 0) > 30)
    );
  }

  const pillCounts = useMemo(() => {
    return {
      all: allClaims.length,
      disbursed: allClaims.filter((c) => c.status === 'Disbursed').length,
      escalations: allClaims.filter(isEscalationOrDelayed).length,
      dm_flagged: allClaims.filter((c) => Number(c.dm_note_count || 0) > 0).length,
    };
  }, [allClaims]);

  const anchalOptions = useMemo(() => {
    const set = new Set(BASE_ANCHALS);
    for (const c of allClaims) {
      if (c.anchal) set.add(c.anchal);
    }
    return ['All', ...Array.from(set)];
  }, [allClaims]);

  const projectOptions = useMemo(() => {
    const set = new Set(BASE_PROJECTS);
    for (const c of allClaims) {
      if (c.project_name) set.add(c.project_name);
    }
    return ['All', ...Array.from(set)];
  }, [allClaims]);

  const filteredClaims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allClaims.filter((c) => {
      if (auditPill === 'disbursed' && c.status !== 'Disbursed') return false;
      if (auditPill === 'escalations' && !isEscalationOrDelayed(c)) return false;
      if (auditPill === 'dm_flagged' && Number(c.dm_note_count || 0) <= 0) return false;

      if (anchalFilter !== 'All' && c.anchal !== anchalFilter) return false;
      if (projectFilter !== 'All' && c.project_name !== projectFilter) return false;

      if (q) {
        const haystack = [
          c.application_no,
          c.award_no,
          c.beneficiary_name,
          c.disbursement_ref_no,
          c.anchal,
          c.mauza,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allClaims, auditPill, anchalFilter, projectFilter, search]);

  function getReceiptStatusMeta(c) {
    if (c.status !== 'Disbursed') {
      return {
        label: t('dmReceiptNotDisbursed'),
        cls: 'bg-slate-100 text-slate-600 border-slate-200',
      };
    }
    if (c.beneficiary_confirmed === 'Received') {
      return {
        label: t('dmReceiptConfirmed'),
        cls: 'bg-emerald-50 text-[#059669] border-emerald-200',
      };
    }
    if (c.beneficiary_confirmed === 'Not Received') {
      return {
        label: t('dmReceiptDiscrepancy'),
        cls: 'bg-red-50 text-[#DC2626] border-red-200',
      };
    }
    return {
      label: t('dmReceiptPending'),
      cls: 'bg-amber-50 text-[#D97706] border-amber-200',
    };
  }

  function handleExportCsv() {
    const headers = [
      'Application No',
      'Award No',
      'Project',
      'District',
      'Anchal',
      'Mauza',
      'Khata No',
      'Khesra No',
      'Acquired Area (Dec)',
      'Beneficiary Name',
      'Sanctioned Amount (INR)',
      'Status',
      'Payment Mode',
      'Disbursed Amount (INR)',
      'UTR / Cheque Ref',
      'Disbursement Date',
      'Handled By Officer',
      'Beneficiary Receipt Status',
      'DM Priority Notes Count',
    ];

    const rows = filteredClaims.map((c) => [
      c.application_no,
      c.award_no,
      c.project_name,
      c.district,
      c.anchal,
      c.mauza,
      c.khata_no,
      c.khesra_no,
      c.acquired_area_decimal,
      c.beneficiary_name,
      c.sanctioned_amount,
      c.status,
      c.payment_mode,
      c.disbursement_amount || 0,
      c.disbursement_ref_no || '',
      c.disbursement_date || '',
      c.handled_by || '—',
      getReceiptStatusMeta(c).label,
      c.dm_note_count || 0,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(','))
        .join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bhuarjan-district-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredClaims.length} records to CSV.`);
  }

  function jumpToEscalations() {
    setAuditPill('escalations');
    auditSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (loading) {
    return <DmDashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-[#DC2626]">
        {error}
      </div>
    );
  }

  const s = analytics?.summary || {};
  const anchalChartData = (analytics?.byAnchal || []).map((a) => ({
    anchal: a.anchal,
    sanctioned: Number(a.sanctioned_amount || 0),
    disbursed: Number(a.disbursed_amount || 0),
  }));

  const statusMap = new Map((analytics?.byStatus || []).map((item) => [item.status, item.count]));
  const pipelineData = PIPELINE_ORDER.map((status) => ({
    status,
    name: tStatus(status),
    value: Number(statusMap.get(status) || 0),
    color: PIPELINE_COLORS[status],
  })).filter((d) => d.value > 0);

  const alertCount = Number(s.escalations_or_delayed_count || 0);

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900">{t('dmTitle')}</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('dmSubtitle')}</p>
      </div>

      {/* High-Priority Escalation Banner */}
      {alertCount > 0 && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 text-[#DC2626]">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
            <div className="text-sm">
              <span className="font-bold">{t('dmAlertTitle')}: </span>
              <span className="text-red-900">
                <strong>{alertCount}</strong> {t('dmAlertBodyPrefix')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={jumpToEscalations}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold shrink-0 transition-colors"
          >
            <span>{t('dmJumpEscalationsBtn')}</span>
            <ArrowDownRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5 Minimal Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div
          className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm"
          title={formatINR(s.total_sanctioned)}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('dmKpiSanctioned')}</span>
            <IndianRupee className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#1E3A8A] mt-1.5">
            {formatCompactINR(s.total_sanctioned, lang)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            {formatINR(s.total_sanctioned)}
          </p>
        </div>

        <div
          className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm"
          title={formatINR(s.total_disbursed)}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('dmKpiDisbursed')}</span>
            <CheckCircle2 className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5 flex-wrap">
            <p className="text-xl sm:text-2xl font-bold text-[#059669]">
              {formatCompactINR(s.total_disbursed, lang)}
            </p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#059669] border border-emerald-200">
              {s.disbursed_pct ?? 0}
              {t('dmKpiDisbursedPctSuffix')}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            {formatINR(s.total_disbursed)}
          </p>
        </div>

        <div
          className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm"
          title={formatINR(s.pending_disbursement_amount)}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('dmKpiPendingAmt')}</span>
            <Clock className="w-4 h-4 text-[#D97706]" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#D97706] mt-1.5">
            {formatCompactINR(s.pending_disbursement_amount, lang)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            {formatINR(s.pending_disbursement_amount)}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('dmKpiPaidPending')}</span>
            <Users className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
            <span className="text-[#059669]">
              {s.disbursed_count || 0} {t('dmKpiPaidWord')}
            </span>{' '}
            <span className="text-slate-400 font-normal">/</span>{' '}
            <span className="text-[#D97706]">
              {s.unpaid_count || 0} {t('dmKpiPendingWord')}
            </span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {s.total_claims || 0} total raiyat claims
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('dmKpiEscalations')}</span>
            <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#DC2626] mt-1.5">
            {alertCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{t('dmKpiEscalationsSub')}</p>
        </div>
      </div>

      {/* Executive Data Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bar Chart: Anchal-wise Sanctioned vs Disbursed (₹) */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">{t('dmChartAnchalTitle')}</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">{t('dmChartAnchalSub')}</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={anchalChartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="anchal" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `₹${(Number(v) / 100000).toFixed(0)}L`}
                />
                <Tooltip
                  formatter={(value) => formatINR(value)}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="sanctioned"
                  name={t('dmLegendSanctioned')}
                  fill="#1E3A8A"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="disbursed"
                  name={t('dmLegendDisbursed')}
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Project-wise Completion Progress Card */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{t('dmChartProjectTitle')}</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">{t('dmChartProjectSub')}</p>
          </div>

          <div className="space-y-4 my-auto">
            {(analytics?.byProject || []).map((proj) => {
              const total = Number(proj.total_claims || 0);
              const paid = Number(proj.disbursed_claims || 0);
              const pct = total > 0 ? Math.round((paid / total) * 100) : 0;
              return (
                <div key={proj.project_name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">
                      {proj.project_name}
                    </span>
                    <span className="font-bold text-[#1E3A8A] shrink-0">{pct}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#059669] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {paid} / {total} {t('dmKpiPaidWord')}
                    </span>
                    <span className="font-mono">
                      {formatCompactINR(proj.disbursed_amount, lang)} /{' '}
                      {formatCompactINR(proj.sanctioned_amount, lang)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Donut Chart: Claim Pipeline Breakdown */}
        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">{t('dmChartPipelineTitle')}</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-2">{t('dmChartPipelineSub')}</p>

          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pipelineData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={68}
                  paddingAngle={3}
                >
                  {pipelineData.map((entry) => (
                    <Cell key={entry.status} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]">
            {pipelineData.map((item) => (
              <div key={item.status} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-700 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="font-bold text-slate-900">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* "Verify Rightful Delivery" Audit Registry */}
      <div
        ref={auditSectionRef}
        className="bg-white border border-[#E2E8F0] rounded-xl shadow-sm overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              {t('dmAuditTableTitle')} ({filteredClaims.length})
            </h2>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1E3A8A] shrink-0 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{t('dmExportCsvBtn')}</span>
            </button>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: t('dmPillAll'), count: pillCounts.all, active: 'bg-[#1E3A8A] text-white border-[#1E3A8A]' },
              {
                id: 'disbursed',
                label: t('dmPillDisbursedAudit'),
                count: pillCounts.disbursed,
                active: 'bg-[#059669] text-white border-[#059669]',
              },
              {
                id: 'escalations',
                label: t('dmPillEscalations'),
                count: pillCounts.escalations,
                active: 'bg-[#DC2626] text-white border-[#DC2626]',
              },
              {
                id: 'dm_flagged',
                label: t('dmPillFlagged'),
                count: pillCounts.dm_flagged,
                active: 'bg-[#D97706] text-white border-[#D97706]',
              },
            ].map((pill) => {
              const isActive = auditPill === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setAuditPill(pill.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    isActive
                      ? pill.active
                      : 'bg-[#F8FAFC] text-slate-700 border-[#E2E8F0] hover:bg-slate-100'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search + Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('dmSearchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
              />
            </div>
            <select
              value={anchalFilter}
              onChange={(e) => setAnchalFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            >
              {anchalOptions.map((a) => (
                <option key={a} value={a}>
                  {a === 'All' ? t('offAllAnchals') : a}
                </option>
              ))}
            </select>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            >
              {projectOptions.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? t('offAllProjects') : p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">{t('dmColApp')}</th>
                <th className="py-3 px-4">{t('dmColBeneficiary')}</th>
                <th className="py-3 px-4">{t('dmColAmount')}</th>
                <th className="py-3 px-4">{t('dmColPayout')}</th>
                <th className="py-3 px-4">{t('dmColHandledBy')}</th>
                <th className="py-3 px-4">{t('dmColReceiptStatus')}</th>
                <th className="py-3 px-4 text-right">{t('dmColAction')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {filteredClaims.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    {t('offEmptyQueue')}
                  </td>
                </tr>
              ) : (
                filteredClaims.map((c) => {
                  const receiptMeta = getReceiptStatusMeta(c);
                  const isEscalated = c.beneficiary_confirmed === 'Not Received';
                  const isDelayed = c.status !== 'Disbursed' && Number(c.days_pending || 0) > 30;
                  const hasDmPriority = Number(c.dm_note_count || 0) > 0;

                  return (
                    <tr
                      key={c.id}
                      onClick={() => setDossierClaimId(c.id)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-slate-900 font-mono">{c.application_no}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <StatusBadge status={c.status} />
                          {hasDmPriority && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#D97706] border border-amber-200">
                              <Flag className="w-3 h-3" />
                              <span>{t('dmPriorityPill')}</span>
                            </span>
                          )}
                          {isEscalated && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-[#DC2626] border border-red-200">
                              <ShieldAlert className="w-3 h-3" />
                              <span>{t('dmEscalatedPill')}</span>
                            </span>
                          )}
                          {isDelayed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-[#DC2626] border border-red-200">
                              <Clock className="w-3 h-3" />
                              <span>{t('dmDelayedPill')}</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="font-medium text-slate-900">{c.beneficiary_name}</p>
                        <p className="text-xs text-slate-500">
                          {c.anchal} &bull; {c.mauza}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{c.project_name}</p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-[#1E3A8A]">
                          {formatINR(c.sanctioned_amount)}
                        </p>
                        {c.status === 'Disbursed' && (
                          <p className="text-xs text-[#059669] font-medium">
                            Paid: {formatINR(c.disbursement_amount)}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        {c.status === 'Disbursed' ? (
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{c.payment_mode}</p>
                            <p className="text-xs font-mono text-slate-600">{c.disbursement_ref_no}</p>
                            <p className="text-[11px] text-slate-400">{c.disbursement_date}</p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">{t('dmPendingDisbursement')}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <span className="text-xs font-medium text-slate-800">
                          {c.handled_by || '—'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${receiptMeta.cls}`}
                        >
                          {receiptMeta.label}
                        </span>
                      </td>

                      <td
                        className="py-3.5 px-4 text-right align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setDossierClaimId(c.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-indigo-50 text-xs font-semibold text-[#1E3A8A]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('dmInspectDossierBtn')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Read-Only Executive Dossier Modal */}
      {dossierClaimId && (
        <DmDossierModal
          claimId={dossierClaimId}
          onClose={() => setDossierClaimId(null)}
          onUpdated={() => {
            loadDmData();
            onRefresh?.();
          }}
          onToast={(msg) => toast.success(msg)}
        />
      )}
    </div>
  );
}
