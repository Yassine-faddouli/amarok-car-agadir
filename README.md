# Amarok Car, Agadir

Static site plus `/api` functions. Prices, options and cars: `assets/data.js` (used by the site and by `api/_fleet.js`). Owner space: `/admin`.

Env: `ADMIN_KEY`, `OWNER_KEY`, and a private Vercel Blob store. Google is asked to wait (`noindex`, set by `assets/app.js`) as long as the owner has not switched his own prices on in /admin.
