import React, { useEffect, useState } from 'react';
import {
  UserCheck,
  UserPlus,
  User,
  MapPin,
  ShieldCheck,
  Building2,
  ArrowRight,
  Lock,
  Phone,
  Mail,
  ShieldAlert,
  Info,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import BrandLogo from '../components/BrandLogo';

const ANCHAL_OPTIONS = ['Pandaul', 'Rahika', 'Benipatti', 'Jhanjharpur', 'Madhubani HQ'];

const ROLE_TABS = [
  {
    id: 'beneficiary',
    labelKey: 'roleBeneficiary',
    icon: UserCheck,
    placeholder: '9876543210',
  },
  {
    id: 'officer',
    labelKey: 'roleOfficer',
    icon: ShieldCheck,
    placeholder: 'officer@bhuarjan.bihar.gov.in',
  },
  {
    id: 'dm',
    labelKey: 'roleDm',
    icon: Building2,
    placeholder: 'dm@bhuarjan.bihar.gov.in',
  },
];

export default function LoginPage({
  initialMode = 'login',
  onModeChange,
  onLoginSuccess,
  securityNoticeReason = '',
  onDismissNotice,
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState(initialMode);
  const [selectedRole, setSelectedRole] = useState('beneficiary');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regIdentifier, setRegIdentifier] = useState('');
  const [regAnchal, setRegAnchal] = useState('Pandaul');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode]);

  const activeTab = ROLE_TABS.find((tab) => tab.id === selectedRole) || ROLE_TABS[0];

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    if (onModeChange) onModeChange(nextMode);
  }

  async function performLogin(emailOrPhone, pwd, expectedRole) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email_or_phone: emailOrPhone,
          password: pwd,
          expected_role: expectedRole,
        }),
      });
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setError('');

    if (regPassword.length < 8) {
      setError(t('registerPasswordTooShort'));
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError(t('registerPasswordMismatch'));
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          email_or_phone: regIdentifier,
          anchal: regAnchal,
          password: regPassword,
        }),
      });
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleRoleChange(roleId) {
    setSelectedRole(roleId);
    setError('');
  }

  function handleSubmit(e) {
    e.preventDefault();
    performLogin(identifier, password, selectedRole);
  }

  return (
    <div className="max-w-xl mx-auto py-4 sm:py-8">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-5 border-b border-[#E2E8F0]">
          <div className="flex flex-col items-center text-center">
            <BrandLogo className="w-14 h-14 mb-3" />
            <h1 className="text-xl font-bold text-slate-900">
              {mode === 'register' ? t('registerTitle') : t('loginTitle')}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'register' ? t('registerSubtitle') : t('loginSubtitle')}
            </p>
          </div>

          {/* Sign In / Register Switch */}
          <div className="mt-4 grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'login'
                  ? 'bg-white text-[#1E3A8A] shadow-sm border border-[#E2E8F0]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('authTabLogin')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                mode === 'register'
                  ? 'bg-white text-[#1E3A8A] shadow-sm border border-[#E2E8F0]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t('authTabRegister')}</span>
            </button>
          </div>

          {/* 3 Role Tabs (Login Mode Only) */}
          {mode === 'login' && (
            <div
              className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
              role="tablist"
              aria-label="Role Selection"
            >
              {ROLE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isSelected = selectedRole === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleRoleChange(tab.id)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-[#1E3A8A] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t(tab.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-5">
          {securityNoticeReason && mode === 'login' && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start justify-between gap-2.5"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <span>
                  {securityNoticeReason === 'inactivity'
                    ? t('inactivityLogoutNotice')
                    : t('autoLogoutNotice')}
                </span>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="text-amber-700 hover:text-amber-900 p-0.5 rounded"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-[#DC2626]">
              {error}
            </div>
          )}

          {mode === 'register' ? (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-slate-700 flex items-start gap-2">
                <Info className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
                <span>{t('registerOfficialNote')}</span>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {t('registerNameLabel')}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder={t('registerNamePlaceholder')}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('registerIdentifierLabel')}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={regIdentifier}
                      onChange={(e) => setRegIdentifier(e.target.value)}
                      placeholder={t('registerIdentifierPlaceholder')}
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('registerAnchalLabel')}
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={regAnchal}
                      onChange={(e) => setRegAnchal(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    >
                      {ANCHAL_OPTIONS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('registerPasswordLabel')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('registerConfirmPasswordLabel')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                <span>{loading ? t('registerSubmitting') : t('registerSubmitBtn')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                >
                  {t('registerSwitchToLogin')}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {selectedRole === 'beneficiary'
                    ? t('loginIdentifierLabelBeneficiary')
                    : t('loginIdentifierLabelOfficial')}
                </label>
                <div className="relative">
                  {selectedRole === 'beneficiary' ? (
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  ) : (
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={activeTab.placeholder}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {t('loginPasswordLabel')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                <span>{loading ? t('loginSigningIn') : t('loginSubmitBtn')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                >
                  {t('loginSwitchToRegister')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
