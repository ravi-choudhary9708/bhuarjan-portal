import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RotateCcw,
  Eye,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest, formatDate, formatINR } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import { useToast } from '../components/Toast';
import { ConfirmationBadge, StatusBadge } from '../components/StatusBadge';
import { TableSkeletonRows } from '../components/Skeletons';
import OfficerInspectModal from '../components/OfficerInspectModal';

const BASE_ANCHALS = ['Pandaul', 'Rahika', 'Benipatti', 'Jhanjharpur'];

const BASE_PROJECTS = [
  'NH-527B Highway Expansion',
  'Kosi-Mechi Irrigation Canal',
  'Darbhanga-Madhubani Rail Doubling',
];

export default function OfficerDashboard({ activeTab, refreshKey }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [allClaims, setAllClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusPill, setStatusPill] = useState('All');
  const [anchalFilter, setAnchalFilter] = useState('All');
  const [projectFilter, setProjectFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [inspectClaimId, setInspectClaimId] = useState(null);

  useEffect(() => {
    if (activeTab === 'disbursement') {
      setStatusPill('Verified & Approved');
    } else if (activeTab === 'queue') {
      setStatusPill('All');
    }
  }, [activeTab]);

  async function loadClaims() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/claims');
      setAllClaims(res.claims || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadClaims();
  }, [refreshKey]);

  const pillCounts = useMemo(() => {
    const pendingReview = allClaims.filter(
      (c) => c.status === 'Submitted' || c.status === 'Under Review'
    ).length;
    const objectionRaised = allClaims.filter((c) => c.status === 'Objection Raised').length;
    const readyForPayment = allClaims.filter((c) => c.status === 'Verified & Approved').length;
    const disbursed = allClaims.filter((c) => c.status === 'Disbursed').length;
    return {
      All: allClaims.length,
      'Pending Review': pendingReview,
      'Objection Raised': objectionRaised,
      'Verified & Approved': readyForPayment,
      Disbursed: disbursed,
    };
  }, [allClaims]);

  const pills = [
    { id: 'All', label: t('offPillAll'), count: pillCounts.All, activeCls: 'bg-[#1E3A8A] text-white border-[#1E3A8A]' },
    {
      id: 'Pending Review',
      label: t('offPillPending'),
      count: pillCounts['Pending Review'],
      activeCls: 'bg-[#D97706] text-white border-[#D97706]',
    },
    {
      id: 'Objection Raised',
      label: t('offPillObjection'),
      count: pillCounts['Objection Raised'],
      activeCls: 'bg-[#DC2626] text-white border-[#DC2626]',
    },
    {
      id: 'Verified & Approved',
      label: t('offPillReady'),
      count: pillCounts['Verified & Approved'],
      activeCls: 'bg-[#1E3A8A] text-white border-[#1E3A8A]',
    },
    {
      id: 'Disbursed',
      label: t('offPillDisbursed'),
      count: pillCounts.Disbursed,
      activeCls: 'bg-[#059669] text-white border-[#059669]',
    },
  ];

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
      if (statusPill === 'Pending Review') {
        if (c.status !== 'Submitted' && c.status !== 'Under Review') return false;
      } else if (statusPill !== 'All' && c.status !== statusPill) {
        return false;
      }

      if (anchalFilter !== 'All' && c.anchal !== anchalFilter) return false;
      if (projectFilter !== 'All' && c.project_name !== projectFilter) return false;

      if (q) {
        const haystack = [
          c.application_no,
          c.award_no,
          c.la_number,
          c.beneficiary_name,
          c.khata_no,
          c.khesra_no,
          c.plot_number,
          c.mauza,
          c.disbursement_ref_no,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allClaims, statusPill, anchalFilter, projectFilter, search]);

  const hasActiveFilters =
    statusPill !== 'All' || anchalFilter !== 'All' || projectFilter !== 'All' || search.trim() !== '';

  function handleResetFilters() {
    setStatusPill('All');
    setAnchalFilter('All');
    setProjectFilter('All');
    setSearch('');
  }

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900">{t('offTitle')}</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('offSubtitle')}</p>
      </div>

      {/* Clickable Summary Filter Pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        {pills.map((pill) => {
          const isActive = statusPill === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusPill(pill.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-all ${
                isActive
                  ? `${pill.activeCls} shadow-sm`
                  : 'bg-white text-slate-700 border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Real-Time Filter Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('offSearchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={anchalFilter}
              onChange={(e) => setAnchalFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            >
              {anchalOptions.map((a) => (
                <option key={a} value={a}>
                  {a === 'All' ? t('offAllAnchals') : a}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
            >
              {projectOptions.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? t('offAllProjects') : p}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('offResetFilters')}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#DC2626]">
          {error}
        </div>
      )}

      {/* Clean Applications Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">{t('offColApp')}</th>
                <th className="py-3 px-4">{t('offColRaiyat')}</th>
                <th className="py-3 px-4">{t('offColProject')}</th>
                <th className="py-3 px-4">{t('offColLand')}</th>
                <th className="py-3 px-4">{t('offColAmount')}</th>
                <th className="py-3 px-4">{t('offColSubmitted')}</th>
                <th className="py-3 px-4">{t('offColStatus')}</th>
                <th className="py-3 px-4 text-right">{t('offColAction')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {loading ? (
                <TableSkeletonRows rows={5} cols={8} />
              ) : filteredClaims.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center space-y-2">
                    <p className="text-sm text-slate-600">{t('offEmptyQueue')}</p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#1E3A8A] hover:bg-indigo-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('offResetFilters')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredClaims.map((c) => {
                  const isAging =
                    (c.status === 'Submitted' || c.status === 'Under Review') &&
                    Number(c.days_pending || 0) > 15;
                  const isEscalated = c.beneficiary_confirmed === 'Not Received';
                  const hasDmNote = Number(c.dm_note_count || 0) > 0;

                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isEscalated ? 'bg-red-50/20' : hasDmNote ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-slate-900 font-mono">{c.application_no}</p>
                        <p className="text-xs text-slate-500 font-mono">{c.award_no}</p>
                        {(isEscalated || hasDmNote) && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {isEscalated && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-[#DC2626] border border-red-200">
                                <ShieldAlert className="w-3 h-3" />
                                <span>{t('offEscalatedBadge')}</span>
                              </span>
                            )}
                            {hasDmNote && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#D97706] border border-amber-200">
                                <ShieldAlert className="w-3 h-3" />
                                <span>{t('offDmPriorityBadge')}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="font-medium text-slate-900">{c.beneficiary_name}</p>
                        <p className="text-xs text-slate-500">
                          {c.mauza} &bull; {c.anchal}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="text-slate-800 font-medium max-w-[200px]">{c.project_name}</p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="font-medium text-slate-900">
                          {c.khata_no} / {c.khesra_no}
                        </p>
                        <p className="text-xs text-slate-500">{c.acquired_area_decimal} Dec</p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-[#1E3A8A]">
                          {formatINR(c.sanctioned_amount)}
                        </p>
                        <p className="text-xs text-slate-500">{c.payment_mode}</p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <p className="text-xs font-medium text-slate-700">
                          {formatDate(c.created_at)}
                        </p>
                        {isAging && (
                          <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-[#D97706] border border-amber-200">
                            <Clock className="w-3 h-3" />
                            <span>
                              {c.days_pending}
                              {t('offAgingSuffix')}
                            </span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={c.status} />
                          {c.status === 'Disbursed' && (
                            <ConfirmationBadge status={c.beneficiary_confirmed} />
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setInspectClaimId(c.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('offInspectBtn')}</span>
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

      {/* Split-Screen Officer Verification & Disbursement Workspace */}
      {inspectClaimId && (
        <OfficerInspectModal
          claimId={inspectClaimId}
          onClose={() => setInspectClaimId(null)}
          onUpdated={() => loadClaims()}
          onToast={(msg) => toast.success(msg)}
        />
      )}
    </div>
  );
}
