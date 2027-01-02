# MRGNT

Site for MRGNT — a festival/collective covering noticias, eventos, artistas, and an open call (convocatoria) — plus an admin panel for managing that content.

Built from the [MRGNT design system](https://claude.ai/code/artifact/4e73a9ea-2324-43f3-85e7-b6564c559261): Londrina Solid 900 + VT323 type, `amarillo-estrella` / `tinta` base palette plus the six «señal» colors, square corners, no shadows. Tokens live at the top of `public/styles.css`; the site uses a light theme: white (`--blanco`) backgrounds with `tinta` text, sections separated by 2px rules (`.mr-zona--blanco`). `.mr-zona--tinta` is available for a dark section if ever needed. Official logos are in `public/assets/mrgnt-logo-*` — never retype «MRGNT» in a font. The public site is plain HTML/CSS/JS with no build step, served from Firebase Hosting. A Firebase Cloud Function (Express app) exposes the JSON API at `/api/*`, backed by Firestore, and powers the `/admin` panel.

## Structure

- `public/` — the public site (`index.html`, `noticias.html`, `eventos.html`, `eventos-archivo.html` (past events, newest first), `artistas.html`, `premios.html`, `convocatoria.html`, `privacidad.html`, `terminos.html`, their renderer scripts, `styles.css`, `nav.js`, `assets/logo.png`) and the `admin/` panel (login, dashboard, CRUD pages for artistas/eventos/noticias). Renderer scripts fetch content from the API at `/api/*` instead of hardcoded data.
- `functions/` — the Cloud Function (Express app): routes (`functions/routes/*`), Firestore/Auth/Storage access via `firebase-admin`, secrets (`functions/secrets.js` — Spotify and Google Maps API credentials), and one-off migration/backfill scripts (`functions/scripts/*`).
- `firestore.rules`, `firestore.indexes.json`, `storage.rules` — Firestore and Storage security rules and indexes.
- `dev-local.js` — a tiny static file server for local iteration; proxies `/api/*` requests to the deployed dev environment instead of running functions locally.

## Setup

```bash
npm install
firebase login
npm run dev          # Firebase emulators (Auth, Functions, Firestore, Hosting, Storage)
# or
npm run dev:local     # serves public/ on http://localhost:3000, proxying /api/* to the dev environment
```

`npm run create-admin` creates (or resets) an admin login in the target Firebase project.

## Admin panel

Log in at `/admin/login.html` to add, edit, or delete artistas, eventos, and noticias. Changes are saved to Firestore immediately and appear on the public site on next page load — no redeploy needed. The fixed category/discipline lists (noticias categories, artist disciplines) are not editable from the admin panel; they live in `functions/constants.js`.

Each noticia has: Título, Categoría, Fecha, Autor, Resumen (short excerpt shown in listings), Nota (the full article body, shown on its own page), and an optional Media upload (one image or video). Clicking a noticia's title anywhere on the public site opens its detail page at `/noticia.html?slug=...`. Uploaded media files are stored in Firebase Storage.

**Carrete para redes sociales.** On the noticias admin page, «Generar carrete» builds the MRGNT article carousel (1080×1350 JPG slides: portada, alternating texto/foto slides, cierre with mrgnt.mx) in the browser with the Canvas API (`public/admin/carousel-image.js`, a port of the approved `template_carrete_articulos` format). It takes 1 to 5 photos — the article's cover photo is added automatically, extra photos are only used for the carrete and aren't uploaded. Slide texts are pre-filled from the note and editable before generating; numbering and colors are automatic. Each slide downloads individually or all at once, plus a ready-to-paste caption.

**Lecturas (read counter).** Every published noticia in the admin list shows how many people have read it, and the «Más leídos» filter sorts them by that count. Artists work the same way: each one in the admin list shows its profile visits, with a «Más vistos» filter. A read is counted once per browser per article, so reloads don't add more. Browsers that have signed in to the admin panel and known crawlers aren't counted. Counting started when this feature shipped, so older articles start from 0.

**Caching.** Public pages and the `/api/articles`, `/api/events`, `/api/artists` and `/api/meta` lists are cached by Firebase Hosting's CDN for up to 5 minutes (`functions/lib/cache.js`), which keeps Firestore reads flat as traffic grows. Edits, publishes and deletions can take up to 5 minutes to show on the public site. The admin panel is never cached and always shows changes immediately.

**Premios 2026.** `/premios.html` presents the 12 categories; its text is static HTML and `premios.js` adds the published nominees from `/api/premios`, in random order. Nominees are managed in `/admin/premios.html` and start as drafts, so they can be loaded before being announced. The API enforces the rules: up to 5 nominees per category and 2 nominations per name (accents and capitals are ignored). Category ids live in `functions/constants.js` and must match the `data-category` attributes in the page. The sign-up form stores email, optional newsletter consent and the channel (`utm_source` or `ref` in the link, e.g. `/premios.html?ref=instagram`) in `premios_signups`; admins can download it as CSV. Emails there are only verified when the same person confirms a vote with the newsletter ticked.

**Votación.** `/votar.html` takes one choice per category and an email. `POST /api/premios/votes` stores it as pending and emails a link to `/confirmar-voto.html`; the vote counts when that link is opened, and the first confirmed vote of each mailbox is final. Dates are in `PREMIOS_VOTING` (`functions/constants.js`) and enforced by the server. Results, ties, CSV and annulling a vote are in `/admin/premios.html`. «Copiar enlace» on a published nominee gives the link they share to invite people to vote.

Emails go out through Gmail as `premios@mrgnt.mx`, at most 1,500 a day and 5 per address. To turn them on, set the `GMAIL_USER` (the account's main login) and `GMAIL_APP_PASSWORD` secrets, then change `PREMIOS_MAIL_READY` to `true` in `functions/index.js`. Until then the live site refuses votes.

Dev and production share one database. On the dev site voting is always open and votes, sign-ups and email counters use `dev_premios_*` collections, so tests never count; **nominees are shared with the live site**. While email is off, the dev site shows the confirmation link on screen.

**Legal pages.** `/privacidad.html` and `/terminos.html` describe what the site actually collects and which providers it uses. Update them whenever a form, analytics, pixel or email provider is added.

Each artista has an optional Spotify link — pick a result from the built-in Spotify search or paste an artist ID/URL — which powers the artist photo, Spotify player, and top tracks on their public page.

## Deployment

```bash
npm run deploy   # deploys hosting, functions, firestore rules/indexes, and storage rules
```

Requires a Firebase project with Hosting, Functions (2nd gen), Firestore, Auth, and Storage enabled, and the `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `GOOGLE_MAPS_API_KEY` secrets set via `firebase functions:secrets:set`.
