import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Factory,
  Landmark,
  Layers,
  MapPin,
  Route,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';

const SLIDE_THEMES = [
  {
    gradient: 'from-[#0F172A] via-[#1E3A8A] to-[#1D4ED8]',
    badgeBg: 'bg-blue-400/20 text-blue-100 border-blue-300/30',
    accentDot: 'bg-blue-300',
    icon: Factory,
  },
  {
    gradient: 'from-[#064E3B] via-[#047857] to-[#0D9488]',
    badgeBg: 'bg-emerald-300/20 text-emerald-50 border-emerald-200/30',
    accentDot: 'bg-emerald-200',
    icon: Landmark,
  },
  {
    gradient: 'from-[#4C1D95] via-[#5B21B6] to-[#4338CA]',
    badgeBg: 'bg-violet-300/20 text-violet-100 border-violet-200/30',
    accentDot: 'bg-violet-200',
    icon: Route,
  },
  {
    gradient: 'from-[#7C2D12] via-[#B45309] to-[#D97706]',
    badgeBg: 'bg-amber-200/20 text-amber-50 border-amber-200/30',
    accentDot: 'bg-amber-200',
    icon: Sparkles,
  },
  {
    gradient: 'from-[#1E293B] via-[#334155] to-[#0F766E]',
    badgeBg: 'bg-teal-300/20 text-teal-100 border-teal-200/30',
    accentDot: 'bg-teal-200',
    icon: Building2,
  },
];

function splitProjectTitle(rawName = '') {
  const match = String(rawName).match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (match) {
    return { primary: match[1].trim(), secondary: match[2].trim() };
  }
  return { primary: String(rawName).trim(), secondary: '' };
}

export default function ProjectCarousel({ projects = [], loading = false, onApplyProject }) {
  const { t } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = projects.length;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, count]);

  useEffect(() => {
    if (count <= 1 || paused) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (loading) {
    return (
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm animate-pulse">
        <div className="h-4 w-44 rounded bg-slate-200 mb-3" />
        <div className="h-7 w-80 rounded bg-slate-200 mb-4" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-100" />
          ))}
        </div>
      </section>
    );
  }

  if (count === 0) return null;

  function goPrev() {
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }

  function goNext() {
    setActiveIndex((prev) => (prev + 1) % count);
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('sliderSectionLabel')}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className="space-y-3"
    >
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#1E3A8A]" />
          <span>{t('sliderSectionLabel')}</span>
        </h2>
        <span className="text-xs font-semibold font-mono text-slate-500">
          {activeIndex + 1} / {count}
        </span>
      </div>

      <div className="relative rounded-2xl overflow-hidden shadow-md border border-slate-200/80">
        {/* Horizontal Sliding Track */}
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {projects.map((project, idx) => {
            const theme = SLIDE_THEMES[idx % SLIDE_THEMES.length];
            const Icon = theme.icon;
            const { primary, secondary } = splitProjectTitle(project.project_name);

            return (
              <div
                key={project.project_name}
                className={`w-full shrink-0 bg-gradient-to-r ${theme.gradient} text-white px-6 py-7 sm:px-14 sm:py-8 relative overflow-hidden`}
              >
                {/* Decorative E-Commerce Banner Glows */}
                <div className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute right-24 -bottom-16 w-48 h-48 rounded-full bg-white/5 blur-xl" />

                <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="space-y-3 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border ${theme.badgeBg}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${theme.accentDot}`} />
                        <span>{t('sliderBadge')}</span>
                      </span>
                      {secondary && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/10 text-white/90 border border-white/15">
                          {secondary}
                        </span>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="hidden sm:flex w-11 h-11 rounded-xl bg-white/15 border border-white/20 items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug text-white">
                          {primary}
                        </h3>
                        <p className="text-xs sm:text-sm text-white/80 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0 text-white/75" />
                          <span>
                            {t('sliderBlocksLabel')}: <strong>{project.blocks.join(', ')}</strong>
                          </span>
                          <span>&bull;</span>
                          <span>
                            {t('sliderMauzasLabel')}: <strong>{project.mauzas.join(', ')}</strong>
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Stat Pills */}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <div className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 backdrop-blur-sm">
                        <span className="text-[10px] uppercase tracking-wider text-white/75 block">
                          {t('sliderPlotsLabel')}
                        </span>
                        <span className="text-sm font-bold font-mono text-white">
                          {Number(project.parcel_count || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 backdrop-blur-sm">
                        <span className="text-[10px] uppercase tracking-wider text-white/75 block">
                          {t('sliderKhatasLabel')}
                        </span>
                        <span className="text-sm font-bold font-mono text-white">
                          {Number(project.khata_count || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 backdrop-blur-sm">
                        <span className="text-[10px] uppercase tracking-wider text-white/75 block">
                          {t('sliderMauzasLabel')}
                        </span>
                        <span className="text-sm font-bold font-mono text-white">
                          {project.mauzas.length}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* CTA Button */}
                  {onApplyProject && (
                    <div className="shrink-0 flex items-center">
                      <button
                        type="button"
                        onClick={() => onApplyProject(project)}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-slate-900 hover:bg-blue-50 text-sm font-bold shadow-md transition-all hover:scale-[1.02] active:scale-[0.99]"
                      >
                        <span>{t('sliderApplyCta')}</span>
                        <ArrowRight className="w-4 h-4 text-[#1E3A8A]" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Left / Right Arrow Buttons */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous project"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 text-white border border-white/25 backdrop-blur-sm items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next project"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/20 hover:bg-white/35 text-white border border-white/25 backdrop-blur-sm items-center justify-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Dot / Pill Indicators + Mobile Prev/Next */}
      {count > 1 && (
        <div className="flex items-center justify-between sm:justify-center gap-3 pt-0.5">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous project"
            className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#E2E8F0] bg-white text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            {projects.map((proj, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={proj.project_name}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`View ${proj.project_name}`}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    isActive
                      ? 'w-7 bg-[#1E3A8A]'
                      : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={goNext}
            aria-label="Next project"
            className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#E2E8F0] bg-white text-slate-700"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
