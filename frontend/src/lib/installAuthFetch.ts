import { hashApi } from './apiHash';

/**
 * Installs an idempotent `window.fetch` interceptor for `/api/` requests so
 * components calling `fetch('/api/...')` directly always send the active
 * `localStorage.getItem('authToken')` Bearer token and bypass stale GET cache.
 */
export function installAuthFetch(): void {
  if (typeof window === 'undefined' || (window as any).__authFetchInstalled) return;
  (window as any).__authFetchInstalled = true;

  const originalFetch = window.fetch.bind(window);
  // a Request object keeps its own address; the app calls with plain strings
  const send = (input: RequestInfo | URL, rawUrl: string, init: RequestInit) =>
    originalFetch(input instanceof Request ? input : hashApi(rawUrl), init);
  const AUTH_EXEMPT_PATHS = ['/api/v1/auth/login', '/api/v1/auth/student-login', '/api/v1/auth/logout'];

  const PASSWORD_PATHS = ['/api/v1/auth/updatepassword', '/api/v1/auth/update-student-password', '/api/v1/auth/update-faculty-password'];

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.pathname + input.search
        : input.url;

    const isSameOriginApi =
      rawUrl.startsWith('/api/') ||
      (typeof window !== 'undefined' && rawUrl.startsWith(`${window.location.origin}/api/`));

    if (!isSameOriginApi) {
      return originalFetch(input, init);
    }

    const normalizedPath = rawUrl.startsWith('/')
      ? rawUrl.split('?')[0]
      : new URL(rawUrl).pathname;

    if (AUTH_EXEMPT_PATHS.includes(normalizedPath)) {
      return send(input, rawUrl, { credentials: 'include', ...init });
    }

    const token = localStorage.getItem('authToken');
    const mergedHeaders = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );

    if (token && !mergedHeaders.has('Authorization') && !mergedHeaders.has('authorization')) {
      mergedHeaders.set('Authorization', `Bearer ${token}`);
    }

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const nextInit: RequestInit = {
      ...init,
      headers: mergedHeaders,
      credentials: init?.credentials ?? 'include',
      ...(method === 'GET' && !init?.cache ? { cache: 'no-store' } : {}),
    };

    return send(input, rawUrl, nextInit).then(async (response) => {
      // Signed in on another device, signed out or expired: leave the protected screen
      if (response.status === 401 && response.headers.get('X-Session-Ended') && localStorage.getItem('authToken') === token && token) {
        localStorage.removeItem('authToken');
        localStorage.removeItem('ns_erp_user');
        window.location.assign('/login');
      }
      // A password change returns a replacement token; the old one stops working
      if (response.ok && PASSWORD_PATHS.includes(normalizedPath)) {
        const body = await response.clone().json().catch(() => null);
        if (body?.token) localStorage.setItem('authToken', body.token);
      }
      return response;
    });
  };
}
