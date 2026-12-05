import React, { useState } from 'react';
import {
  UserCheck,
  ShieldCheck,
  Building2,
  ArrowRight,
  Lock,
  Phone,
  Mail,
  ShieldAlert,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useLanguage } from '../utils/i18n';
import BrandLogo from '../components/BrandLogo';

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

export default function LoginPage({ onLoginSuccess, securityNoticeReason = '', onDismissNotice }) {
  const { t } = useLanguage();
  const [selectedRole, setSelectedRole] = useState('beneficiary');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const activeTab = ROLE_TABS.find((tab) => tab.id === selectedRole) || ROLE_TABS[0];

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
            <h1 className="text-xl font-bold text-slate-900">{t('loginTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">{t('loginSubtitle')}</p>
          </div>

          {/* 3 Role Tabs */}
          <div
            className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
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
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-5">
          {securityNoticeReason && (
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
          </form>
        </div>
      </div>
    </div>
  );
}
