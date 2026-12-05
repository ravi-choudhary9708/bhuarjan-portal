const API_BASE = '/api';
const TOKEN_KEY = 'bhuarjan_token';
const LEGACY_KEYS = ['bhuarjan_token', 'bhuarjan_user'];

export function clearLegacyStorage() {
  for (const key of LEGACY_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage access issues
    }
  }
}

export function getStoredToken() {
  clearLegacyStorage();
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  clearLegacyStorage();
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem('bhuarjan_user');
    }
  } catch {
    // ignore storage access issues
  }
}

function handleUnauthorizedResponse(path) {
  if (path && (path.startsWith('/auth/login') || path.startsWith('/auth/register'))) return;
  setStoredToken('');
  window.dispatchEvent(new CustomEvent('bhuarjan:unauthorized'));
}

const REQUEST_TIMEOUT_MS = 30_000;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs || REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...options,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('Server request timed out. Please check your connection and retry.');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = { ...(options.headers || {}) };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetchWithTimeout(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    handleUnauthorizedResponse(path);
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export async function fetchProtectedBlob(docId, signal) {
  const token = getStoredToken();
  const response = await fetchWithTimeout(`${API_BASE}/documents/${docId}/view`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });

  if (response.status === 401) {
    handleUnauthorizedResponse(`/documents/${docId}/view`);
  }

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    throw new Error(errJson.error || `Failed to load document (${response.status})`);
  }

  return await response.blob();
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function maskAccount(accountNo) {
  const s = String(accountNo || '');
  if (s.length <= 4) return s;
  return `${'•'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`;
}
