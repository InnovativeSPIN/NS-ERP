// Keeps search engines, AI crawlers and scraping tools away from the ERP.
// It goes by the name a program gives itself, so it stops the honest and the lazy ones. A program pretending to
// be a browser is what Cloudflare's bot protection is for (docs/CLOUDFLARE-SETUP.md); the records themselves are
// behind the login either way.
const BOTS = /(?<!cu)bot\b|bot\/|crawl|spider|scrap|slurp|GPTBot|ChatGPT|OAI-Search|ClaudeBot|Claude-|anthropic|Perplexity|Google-Extended|Applebot|meta-external|facebookexternalhit|cohere|Diffbot|Bytespider|python-requests|python-urllib|aiohttp|httpx|Go-http-client|libwww|curl\/|Wget|HeadlessChrome|PhantomJS|Selenium|Puppeteer|Playwright/i;

const ROBOTS = 'User-agent: *\nDisallow: /\n';
const local = (ip) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);

export default function botGuard(req, res, next) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  if (req.path === '/robots.txt') return res.type('text/plain').send(ROBOTS);
  // the server's own checks run on the same machine
  if (!local(req.ip) && BOTS.test(req.get('user-agent') || '')) return res.status(403).json({ success: false, error: 'Automated access is not allowed' });
  next();
}
