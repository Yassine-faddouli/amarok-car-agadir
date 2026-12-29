# Amarok Car, Agadir

Runs on Cloudflare: Worker `amarok-car-agadir` (account Aura Acquisition) with the D1 database `amarok-car`.

- `public/` the pages, served as static files. `_headers` and `_redirects` are read by Cloudflare.
- `server/` the code behind `/api/*` (`worker.js` is the entry). `server/fleet.js` holds the cars, prices and options, same content as `public/assets/data.js`.
- `schema.sql` the database tables. `wrangler.jsonc` the settings.
- `python3 tools/address.py https://www.example.com` changes the site's address everywhere (pages, robots, sitemap) and refreshes the `?v=` marks.
- The old address (amarok-car-agadir.vercel.app) only sends people to the new site: `vercel.json`. When the domain is linked, change it there too.
- Owner space: `/admin`. Google is asked to wait (`noindex`, set by `assets/app.js`) as long as the owner has not switched his own prices on in /admin.

Secrets in the Worker: `OTP_API_KEY` (WhatsApp code, OTP.com). Optional: `RESEND_API_KEY` + `MAIL_FROM` (forgotten password by email), `SITE_URL`. Never set `TEST_IP`: local tests only.

`api/pack.js` moved the site and its data from Vercel to Cloudflare. It never answers in production.

## Phone alerts
`server/alerts.js` (shared with Amarok Spa) sends web push to the owner's phones: tables `push` and `told`, signing key made by itself in `kv` (`push-key`). He switches it on in the admin page (`public/assets/alertes.js`, `public/alerte.js`). A check runs every 5 minutes (cron) for clients who paid and closed the page.
