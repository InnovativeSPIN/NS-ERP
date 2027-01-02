// Hides API addresses: /api/v1/students is called as /api/h/<code>. Explained in backend/utils/apiHash.js, which reads them.
const KEY = 0x5e1f2b37;

/** Takes "/api/..." or the same with this site's origin in front. */
export const hashApi = (url: string): string => {
  const path = url.startsWith(window.location.origin) ? url.slice(window.location.origin.length) : url;
  if (!path.startsWith('/api/') || path.startsWith('/api/h/')) return url;
  // what the browser itself would send: spaces and other letters percent-encoded, no #part
  const u = new URL(path, window.location.origin);
  const plain = u.pathname + u.search;
  const bytes = [...new TextEncoder().encode(plain)];
  const h = bytes.reduce((a, b) => Math.imul(a ^ b, 16777619) >>> 0, 2166136261);
  let x = ((h ^ KEY) >>> 0) || 1;
  const mixed = bytes.map((b) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return b ^ (x & 255); });
  const code = btoa(String.fromCharCode(h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255) + mixed.map((b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `/api/h/${plain.startsWith('/api/v1/auth/') ? 'a/' : ''}${code}`;
};
