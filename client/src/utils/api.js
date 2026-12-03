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
  if (path && path.startsWith('/auth/login')) return;
  setStoredToken('');
  window.dispatchEvent(new CustomEvent('bhuarjan:unauthorized'));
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

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    cache: 'no-store',
    headers,
  });

  if (response.status === 401) {
    handleUnauthorizedResponse(path);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export async function fetchProtectedBlob(docId, signal) {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE}/documents/${docId}/view`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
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

export function getDocumentViewUrl(docId) {
  const token = getStoredToken();
  return `${API_BASE}/documents/${docId}/view?token=${encodeURIComponent(token)}`;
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
