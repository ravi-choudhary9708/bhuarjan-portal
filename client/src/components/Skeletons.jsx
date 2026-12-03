import React from 'react';

export function StatStripSkeleton({ count = 4 }) {
  const colsClass =
    count === 3 ? 'lg:grid-cols-3' : count === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4';
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 ${colsClass} gap-4`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-sm animate-pulse space-y-3"
        >
          <div className="h-3 w-28 bg-slate-200 rounded" />
          <div className="h-7 w-24 bg-slate-200 rounded" />
          <div className="h-2.5 w-32 bg-slate-100 rounded" />
        </div>
      ))}
    </div>
  );
}

export function CardListSkeleton({ count = 3 }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-sm animate-pulse space-y-4"
        >
          <div className="flex justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-5 w-44 bg-slate-200 rounded" />
              <div className="h-3.5 w-64 bg-slate-100 rounded" />
            </div>
            <div className="h-6 w-28 bg-slate-200 rounded" />
          </div>
          <div className="grid grid-cols-4 gap-3 pt-2">
            {Array.from({ length: 4 }).map((__, sIdx) => (
              <div key={sIdx} className="h-2 bg-slate-200 rounded-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeletonRows({ rows = 5, cols = 7 }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} className="animate-pulse">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={cIdx} className="py-4 px-4">
              <div className="h-3.5 bg-slate-200 rounded w-4/5" />
              <div className="h-2.5 bg-slate-100 rounded w-3/5 mt-1.5" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function DmDashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
            <div className="h-3 w-28 bg-slate-200 rounded" />
            <div className="h-7 w-24 bg-slate-200 rounded" />
            <div className="h-2.5 w-20 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 h-72 bg-white border border-[#E2E8F0] rounded-xl p-5" />
        <div className="lg:col-span-4 h-72 bg-white border border-[#E2E8F0] rounded-xl p-5" />
        <div className="lg:col-span-3 h-72 bg-white border border-[#E2E8F0] rounded-xl p-5" />
      </div>
    </div>
  );
}
