import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FilePlus2,
  ClipboardCheck,
  Banknote,
  BarChart3,
  ShieldAlert,
} from 'lucide-react';
import Layout from './components/Layout';
import ClaimDetailModal from './components/ClaimDetailModal';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import {
  apiRequest,
  clearLegacyStorage,
  getStoredToken,
  setStoredToken,
} from './utils/api';
import { useLanguage } from './utils/i18n';

const BeneficiaryDashboard = lazy(() => import('./pages/BeneficiaryDashboard'));
const OfficerDashboard = lazy(() => import('./pages/OfficerDashboard'));
const DmDashboard = lazy(() => import('./pages/DmDashboard'));

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

function parseHashRoute(hashStr = '') {
  const clean = String(hashStr || '').trim().toLowerCase();
  if (clean === '#/login' || clean.startsWith('#/login?')) return 'login';
  if (clean === '#/register' || clean.startsWith('#/register?')) return 'register';
  if (clean === '#/dashboard' || clean.startsWith('#/dashboard?')) return 'dashboard';
  return 'landing';
}

export default function App() {
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [route, setRoute] = useState(() => parseHashRoute(window.location.hash));
  const [logoutNoticeReason, setLogoutNoticeReason] = useState('');
  const [activeNav, setActiveNav] = useState('');
  const [selectedClaimId, setSelectedClaimId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [escalationCount, setEscalationCount] = useState(0);
  const [pendingProject, setPendingProject] = useState(null);

  const userRef = useRef(null);
  const pendingProjectRef = useRef(null);
  const bootstrappingRef = useRef(true);
  const sessionEpochRef = useRef(0);
  const bootAbortRef = useRef(null);

  const clearSessionState = useCallback((noticeReason = '') => {
    sessionEpochRef.current += 1;
    if (bootAbortRef.current) {
      bootAbortRef.current.abort();
      bootAbortRef.current = null;
    }
    setStoredToken('');
    clearLegacyStorage();
    userRef.current = null;
    setUser(null);
    setActiveNav('');
    setSelectedClaimId(null);
    setEscalationCount(0);
    setRefreshKey((k) => k + 1);
    setLogoutNoticeReason(noticeReason || '');
  }, []);

  const syncRouteWithSession = useCallback(() => {
    const nextRoute = parseHashRoute(window.location.hash);
    const hasSession = Boolean(userRef.current || getStoredToken());

    if (nextRoute === 'login' || nextRoute === 'register') {
      if (hasSession) {
        clearSessionState('back_to_login');
      }
      setRoute(nextRoute);
      return;
    }

    if (nextRoute === 'dashboard') {
      setLogoutNoticeReason('');
      if (!userRef.current) {
        if (bootstrappingRef.current && getStoredToken()) {
          setRoute('dashboard');
          return;
        }
        clearSessionState('');
        window.history.replaceState(null, '', '#/login');
        setRoute('login');
        return;
      }
      setRoute('dashboard');
      return;
    }

    setLogoutNoticeReason('');
    setRoute('landing');
  }, [clearSessionState]);

  useEffect(() => {
    window.addEventListener('hashchange', syncRouteWithSession);
    window.addEventListener('popstate', syncRouteWithSession);
    const onPageShow = () => syncRouteWithSession();
    window.addEventListener('pageshow', onPageShow);

    const onUnauthorized = () => {
      clearSessionState('');
      window.history.replaceState(null, '', '#/login');
      setRoute('login');
    };
    window.addEventListener('bhuarjan:unauthorized', onUnauthorized);

    return () => {
      window.removeEventListener('hashchange', syncRouteWithSession);
      window.removeEventListener('popstate', syncRouteWithSession);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('bhuarjan:unauthorized', onUnauthorized);
    };
  }, [syncRouteWithSession, clearSessionState]);

  useEffect(() => {
    clearLegacyStorage();
    const initialRoute = parseHashRoute(window.location.hash);
    const token = getStoredToken();

    if (initialRoute === 'login' || initialRoute === 'register') {
      if (token) {
        clearSessionState('back_to_login');
      }
      bootstrappingRef.current = false;
      setBootstrapping(false);
      setRoute(initialRoute);
      return;
    }

    if (!token) {
      if (initialRoute === 'dashboard') {
        window.history.replaceState(null, '', '#/login');
        setRoute('login');
      }
      bootstrappingRef.current = false;
      setBootstrapping(false);
      return;
    }

    const epoch = sessionEpochRef.current;
    const controller = new AbortController();
    bootAbortRef.current = controller;

    apiRequest('/auth/me', { signal: controller.signal })
      .then((res) => {
        const currentHashRoute = parseHashRoute(window.location.hash);
        if (
          epoch !== sessionEpochRef.current ||
          currentHashRoute === 'login' ||
          currentHashRoute === 'register'
        ) {
          return;
        }
        userRef.current = res.user;
        setUser(res.user);
      })
      .catch(() => {
        if (epoch !== sessionEpochRef.current) return;
        clearSessionState('');
        if (parseHashRoute(window.location.hash) === 'dashboard') {
          window.history.replaceState(null, '', '#/login');
          setRoute('login');
        }
      })
      .finally(() => {
        bootstrappingRef.current = false;
        setBootstrapping(false);
      });

    return () => controller.abort();
  }, [clearSessionState]);

  // 15-minute inactivity auto-logout when authenticated
  useEffect(() => {
    if (!user) return undefined;

    let timerId = null;
    const resetTimer = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        clearSessionState('inactivity');
        window.history.replaceState(null, '', '#/login');
        setRoute('login');
      }, INACTIVITY_TIMEOUT_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timerId) window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [user, clearSessionState]);

  useEffect(() => {
    if (!user) {
      setActiveNav('');
      return;
    }
    if (user.role === 'beneficiary') {
      setActiveNav(pendingProjectRef.current ? 'submit' : 'claims');
    }
    if (user.role === 'officer') setActiveNav('queue');
    if (user.role === 'dm') setActiveNav('overview');
  }, [user]);

  useEffect(() => {
    if (user?.role === 'dm') {
      apiRequest('/analytics/dm')
        .then((res) => setEscalationCount(Number(res.summary?.escalation_count || 0)))
        .catch(() => {});
    }
  }, [user, refreshKey]);

  const navItems = useMemo(() => {
    if (!user) return [];
    if (user.role === 'beneficiary') {
      return [
        { id: 'claims', label: t('navMyClaims'), icon: FileText },
        { id: 'submit', label: t('navSubmitClaim'), icon: FilePlus2 },
      ];
    }
    if (user.role === 'officer') {
      return [
        { id: 'queue', label: t('navQueue'), icon: ClipboardCheck },
        { id: 'disbursement', label: t('navDisbursement'), icon: Banknote },
      ];
    }
    if (user.role === 'dm') {
      return [
        { id: 'overview', label: t('navOverview'), icon: BarChart3 },
        {
          id: 'escalations',
          label: t('navEscalations'),
          icon: ShieldAlert,
          badge: escalationCount,
          badgeTone: 'red',
        },
      ];
    }
    return [];
  }, [user, escalationCount, t]);

  function navigateAuthRoute(targetRoute) {
    if (userRef.current || getStoredToken()) {
      clearSessionState('back_to_login');
    } else {
      setLogoutNoticeReason('');
    }
    setRoute(targetRoute);
    const targetHash = targetRoute === 'register' ? '#/register' : '#/login';
    if (parseHashRoute(window.location.hash) !== targetRoute) {
      window.location.hash = targetHash;
    }
  }

  function handleApplyProject(project) {
    pendingProjectRef.current = project;
    setPendingProject(project);
    if (userRef.current?.role === 'beneficiary') {
      setActiveNav('submit');
      setRoute('dashboard');
      window.location.hash = '#/dashboard';
      return;
    }
    navigateAuthRoute('login');
  }

  function clearPendingProject() {
    pendingProjectRef.current = null;
    setPendingProject(null);
  }

  function goToLogin() {
    navigateAuthRoute('login');
  }

  function goToRegister() {
    navigateAuthRoute('register');
  }

  function goToLanding() {
    setLogoutNoticeReason('');
    setRoute('landing');
    if (parseHashRoute(window.location.hash) !== 'landing') {
      window.location.hash = '#/';
    }
  }

  function goToDashboard() {
    if (!userRef.current && !getStoredToken()) {
      clearSessionState('');
      window.history.replaceState(null, '', '#/login');
      setRoute('login');
      return;
    }
    setLogoutNoticeReason('');
    setRoute('dashboard');
    if (parseHashRoute(window.location.hash) !== 'dashboard') {
      window.location.hash = '#/dashboard';
    }
  }

  function handleLoginSuccess(token, loggedInUser) {
    sessionEpochRef.current += 1;
    setStoredToken(token);
    userRef.current = loggedInUser;
    setUser(loggedInUser);
    setLogoutNoticeReason('');
    setSelectedClaimId(null);
    setRoute('dashboard');
    window.location.hash = '#/dashboard';
  }

  function handleLogout() {
    clearSessionState('');
    window.history.replaceState(null, '', '#/login');
    setRoute('login');
  }

  return (
    <Layout
      user={user}
      onLogout={handleLogout}
      navItems={navItems}
      activeNav={activeNav}
      onNavChange={setActiveNav}
      currentRoute={route}
      onGoLogin={goToLogin}
      onGoRegister={goToRegister}
      onGoLanding={goToLanding}
      onGoDashboard={goToDashboard}
    >
      {bootstrapping ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center text-sm text-slate-500">
          Initializing Bhuarjan Portal...
        </div>
      ) : route === 'login' || route === 'register' ? (
        <LoginPage
          initialMode={route === 'register' ? 'register' : 'login'}
          onModeChange={(nextMode) => navigateAuthRoute(nextMode === 'register' ? 'register' : 'login')}
          onLoginSuccess={handleLoginSuccess}
          securityNoticeReason={logoutNoticeReason}
          onDismissNotice={() => setLogoutNoticeReason('')}
        />
      ) : route === 'dashboard' && user ? (
        <Suspense
          fallback={
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center text-sm text-slate-500">
              Loading workspace...
            </div>
          }
        >
          {user.role === 'beneficiary' ? (
            <BeneficiaryDashboard
              key={refreshKey}
              user={user}
              activeTab={activeNav || 'claims'}
              onTabChange={setActiveNav}
              onSelectClaim={setSelectedClaimId}
              initialProject={pendingProject}
              onClearInitialProject={clearPendingProject}
            />
          ) : user.role === 'officer' ? (
            <OfficerDashboard
              activeTab={activeNav || 'queue'}
              onSelectClaim={setSelectedClaimId}
              refreshKey={refreshKey}
            />
          ) : (
            <DmDashboard
              activeTab={activeNav || 'overview'}
              onSelectClaim={setSelectedClaimId}
              refreshKey={refreshKey}
              onRefresh={() => setRefreshKey((k) => k + 1)}
            />
          )}
        </Suspense>
      ) : (
        <LandingPage
          onGoLogin={goToLogin}
          onGoRegister={goToRegister}
          onApplyProject={handleApplyProject}
        />
      )}

      {selectedClaimId && user && route === 'dashboard' && (
        <ClaimDetailModal
          claimId={selectedClaimId}
          user={user}
          onClose={() => setSelectedClaimId(null)}
          onUpdated={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </Layout>
  );
}
