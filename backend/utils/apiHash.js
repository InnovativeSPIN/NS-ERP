// The website and the phone app call /api/h/<code> instead of readable addresses such as /api/v1/students.
// The code is the address scrambled with a fixed key, led by its own hash. It hides the addresses from view; it is
// not what protects the records (signing in is). Plain addresses still work: older phone apps, the update check
// and plain downloads use them. Same code in frontend/src/lib/apiHash.ts and mobile/lib/core/api_hash.dart.
const KEY = 0x5e1f2b37;

const fnv = (bytes) => bytes.reduce((h, b) => Math.imul(h ^ b, 16777619) >>> 0, 2166136261);
const scramble = (bytes, seed) => {
  let x = ((seed ^ KEY) >>> 0) || 1;
  return bytes.map((b) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return b ^ (x & 255); });
};

/** "/api/v1/auth/me?x=1" -> "/api/h/a/..." (sign-in addresses keep a prefix of their own, for Cloudflare's rate limit). */
export const hashApi = (url) => {
  const bytes = [...Buffer.from(url)];
  const h = fnv(bytes);
  const code = Buffer.from([h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, ...scramble(bytes, h)]).toString('base64url');
  return `/api/h/${url.startsWith('/api/v1/auth/') ? 'a/' : ''}${code}`;
};

/** The address behind a code, or null when it is not one of ours. */
export const readApi = (url) => {
  const [, auth, code] = /^\/api\/h\/(a\/)?([\w-]+)$/.exec(url) || [];
  if (!code) return null;
  const all = [...Buffer.from(code, 'base64url')];
  const h = all.length > 4 ? ((all[0] << 24) | (all[1] << 16) | (all[2] << 8) | all[3]) >>> 0 : 0;
  const bytes = scramble(all.slice(4), h);
  const plain = Buffer.from(bytes).toString();
  // an auth address must come through its own prefix, or the sign-in rate limit could be walked around
  return fnv(bytes) === h && plain.startsWith('/api/') && plain.startsWith('/api/v1/auth/') === Boolean(auth) ? plain : null;
};
