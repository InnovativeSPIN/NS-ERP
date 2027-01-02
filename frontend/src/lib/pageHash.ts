// Keeps page addresses out of the address bar: /admin/department-admin/dashboard shows as /p/<code>.
// The app and the router keep working with the readable paths. This only hides them; signing in protects the pages.
const KEY = 'ns-erp pages';
const mix = (bytes: Uint8Array) => bytes.map((b, i) => b ^ KEY.charCodeAt(i % KEY.length) ^ ((i * 31) & 255));

export const hidePath = (url: string): string => {
  const u = new URL(url, window.location.origin);
  if (u.origin !== window.location.origin || u.pathname.startsWith('/p/') || (u.pathname === '/' && !u.search)) return url;
  const code = btoa(String.fromCharCode(...mix(new TextEncoder().encode(u.pathname + u.search))));
  return `/p/${code.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}${u.hash}`;
};

const readPath = (pathname: string): string | null => {
  const code = /^\/p\/([\w-]+)$/.exec(pathname)?.[1];
  if (!code) return null;
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const path = new TextDecoder().decode(mix(bytes));
    return path.startsWith('/') ? path : null;
  } catch {
    return null;
  }
};

/** What the router sees as `window`: it reads readable paths and writes hidden ones. */
export const hiddenWindow = {
  get location() {
    const real = readPath(window.location.pathname);
    if (!real) return window.location;
    const u = new URL(real, window.location.origin);
    return {
      origin: u.origin, pathname: u.pathname, search: u.search, hash: window.location.hash, href: u.href + window.location.hash,
      assign: (to: string) => window.location.assign(to),
    };
  },
  history: {
    get state() { return window.history.state; },
    pushState: (state: unknown, title: string, url?: string) => window.history.pushState(state, title, url ? hidePath(url) : url),
    replaceState: (state: unknown, title: string, url?: string) => window.history.replaceState(state, title, url ? hidePath(url) : url),
    go: (n?: number) => window.history.go(n),
  },
  addEventListener: window.addEventListener.bind(window),
  removeEventListener: window.removeEventListener.bind(window),
} as unknown as Window;

/** An address opened directly (a notification, a full page load) is hidden as soon as the app starts. */
export const hideCurrentAddress = () =>
  window.history.replaceState(window.history.state, '', hidePath(window.location.pathname + window.location.search + window.location.hash));
