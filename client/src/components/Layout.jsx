import React, { useState } from 'react';
import {
  LogOut,
  LogIn,
  UserPlus,
  Menu,
  X,
  ShieldCheck,
  UserCheck,
  Building2,
  ArrowLeft,
  Languages,
  LayoutDashboard,
  Home,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import BrandLogo from './BrandLogo';

export default function Layout({
  user,
  onLogout,
  navItems = [],
  activeNav,
  onNavChange,
  currentRoute = 'landing',
  onGoLogin,
  onGoRegister,
  onGoLanding,
  onGoDashboard,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { lang, setLang, t } = useLanguage();

  const roleMeta = {
    beneficiary: {
      label: t('roleBeneficiary'),
      badgeClass: 'bg-indigo-50 text-[#1E3A8A] border-indigo-200',
      icon: UserCheck,
    },
    officer: {
      label: t('roleOfficer'),
      badgeClass: 'bg-amber-50 text-[#D97706] border-amber-200',
      icon: ShieldCheck,
    },
    dm: {
      label: t('roleDm'),
      badgeClass: 'bg-emerald-50 text-[#059669] border-emerald-200',
      icon: Building2,
    },
  };

  const roleInfo = user ? roleMeta[user.role] || roleMeta.beneficiary : null;
  const RoleIcon = roleInfo?.icon;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Minimal Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0] print:hidden no-print">
        <div className="h-1 bg-[#1E3A8A]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-3">
            {/* Left: Minimalist Emblem + Brand */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (onGoLanding) onGoLanding();
              }}
              title={user && currentRoute === 'dashboard' ? t('navBackHome') : undefined}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
            >
              <BrandLogo className="w-10 h-10" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    {t('brandTitle')}
                  </span>
                </div>
                <p className="hidden sm:block text-xs text-slate-500 truncate">
                  {t('brandSubtitle')}
                </p>
              </div>
            </button>

            {/* Center: Authenticated Role Nav (only on Dashboard route) */}
            {user && currentRoute === 'dashboard' && navItems.length > 0 && (
              <nav className="hidden md:flex items-center gap-1" aria-label="Primary Navigation">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavChange?.(item.id)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#1E3A8A] text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      {Icon && <Icon className="w-4 h-4" />}
                      <span>{item.label}</span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`ml-0.5 px-1.5 py-0.5 text-[11px] font-semibold rounded-full ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : item.badgeTone === 'red'
                                ? 'bg-red-100 text-[#DC2626]'
                                : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Right: Language Toggle (EN | हिन्दी) + Login / User Controls */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* Bilingual Language Toggle */}
              <div
                className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                role="group"
                aria-label="Language Switch"
              >
                <Languages className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1 hidden sm:block" />
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    lang === 'en'
                      ? 'bg-white text-[#1E3A8A] shadow-sm border border-[#E2E8F0]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('hi')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    lang === 'hi'
                      ? 'bg-white text-[#1E3A8A] shadow-sm border border-[#E2E8F0]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  हिन्दी
                </button>
              </div>

              {user ? (
                <>
                  <div className="hidden lg:flex flex-col items-end">
                    <span className="text-sm font-semibold text-slate-900 leading-tight">
                      {user.name}
                    </span>
                    <span className="text-xs text-slate-500 leading-tight">
                      {user.designation} • {user.anchal}
                    </span>
                  </div>

                  {roleInfo && (
                    <span
                      className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${roleInfo.badgeClass}`}
                    >
                      {RoleIcon && <RoleIcon className="w-3.5 h-3.5" />}
                      <span>{roleInfo.label}</span>
                    </span>
                  )}

                  {currentRoute === 'landing' && (
                    <button
                      type="button"
                      onClick={onGoDashboard}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#1E3A8A] hover:bg-[#1E40AF] text-white transition-colors"
                    >
                      <LayoutDashboard className="w-4 h-4" />
                      <span>{t('navGoDashboard')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onLogout}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 hover:text-[#DC2626] transition-colors"
                    title={t('signOut')}
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('signOut')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen((prev) => !prev)}
                    className={`${
                      currentRoute === 'dashboard' ? 'md:hidden' : 'sm:hidden'
                    } p-2 rounded-lg border border-[#E2E8F0] text-slate-700 hover:bg-slate-50`}
                    aria-label="Toggle Menu"
                  >
                    {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  </button>
                </>
              ) : currentRoute === 'login' || currentRoute === 'register' ? (
                <button
                  type="button"
                  onClick={onGoLanding}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t('backToHome')}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  {onGoRegister && (
                    <button
                      type="button"
                      onClick={onGoRegister}
                      className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 hover:bg-blue-50 transition-colors"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{t('registerBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onGoLogin}
                    className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1E3A8A] hover:bg-[#1E40AF] text-white transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{t('loginBtn')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Drawer */}
        {user && mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-2">
            <div className="pb-2 border-b border-[#E2E8F0]">
              <p className="text-sm font-semibold text-slate-900">{user.name}</p>
              <p className="text-xs text-slate-500">
                {user.designation} • {user.anchal}
              </p>
            </div>
            {currentRoute === 'landing' ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGoDashboard?.();
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold bg-[#1E3A8A] text-white"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>{t('navGoDashboard')}</span>
              </button>
            ) : (
              <>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavChange?.(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-[#1E3A8A] text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {Icon && <Icon className="w-4 h-4" />}
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="px-2 py-0.5 text-xs rounded-full bg-white/20">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onGoLanding?.();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Home className="w-4 h-4" />
                  <span>{t('navBackHome')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-[#DC2626] hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('signOut')}</span>
            </button>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>

      {/* Global Footer Across All Pages */}
      <footer className="bg-white border-t border-[#E2E8F0] mt-auto print:hidden no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-center sm:justify-start gap-2 text-xs text-slate-500">
          <BrandLogo className="w-5 h-5" />
          <p className="font-medium text-slate-700">{t('footerLeft')}</p>
        </div>
      </footer>
    </div>
  );
}
