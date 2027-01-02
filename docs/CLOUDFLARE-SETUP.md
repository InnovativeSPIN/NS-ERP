# Putting nserp.nscet.org behind Cloudflare

The ERP itself already tells crawlers to stay away and refuses the ones that name themselves
(`backend/middleware/botGuard.js`). Cloudflare adds what the server cannot do alone: spotting programs that
pretend to be a browser. It needs the college's domain account, so these steps are done by whoever manages DNS.

1. Create a free account at cloudflare.com and add the site `nscet.org`.
2. Check that Cloudflare copied **every** existing DNS record (website, mail `MX`, `SPF`, others). Mail stops if
   one is missing.
3. At the domain registrar, change the nameservers to the two Cloudflare shows. It can take up to a day.
4. DNS: turn the orange cloud (Proxied) on for `nserp`.
5. SSL/TLS: mode **Full (strict)**. The server must keep its own valid certificate.
6. Security > Bots: turn on **Bot Fight Mode** and **Block AI bots**.
7. Security > WAF > Rate limiting: limit `/api/v1/auth/` and `/api/h/a/` (for example 20 requests a minute per address).

**Test the phone app after step 6.** It is not a browser, so Bot Fight Mode can challenge it. If the app stops
logging in, turn Bot Fight Mode off and use a WAF custom rule that skips requests whose path starts with `/api/`
(keep the rate limit).

The server sits behind Cloudflare after this, so its web server must pass the visitor's real address
(`CF-Connecting-IP`) on to Node. Otherwise the login and rate limits count all users as one.

No protection stops every scraper. What keeps the records safe is that they need a login.
