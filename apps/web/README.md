# apps/web

The website (the display desk in `docs/ROADMAP.md`). It holds the user's
original files (to show their name and size and to offer them for download,
as the mockup does) but never parses them. Reading file contents is the
engine's job; the website only reads change cards from `@diffdoc/engine`.

Vite + React + TypeScript, built to static files in `dist/`. No server.

- `npm run dev` (from the repo root): local dev server.
- `npm run build`: static build in `apps/web/dist/`.
- `npm run preview`: serve the build locally.

The production build carries a Content-Security-Policy meta tag
(`vite.config.ts`) that only allows the site's own origin, so a library
fetched from a CDN, or file content sent anywhere, fails in the browser
(PRV-1, PRV-2). Fonts are the system's; icons are inline SVG.

The policy text lives in one place, `csp.ts`. The host must also send it as
an HTTP header, because a meta tag does not reach the comparison worker:
`public/_headers` (copied into `dist/`) holds it for the host, and
`npm run preview` sends it on every response. `npm run dev` sends no policy,
because its hot reload injects inline scripts. `scripts/csp-header.test.mjs`
fails if the meta tag, the preview header and `_headers` differ.

Stage 3 state: the home screen runs the whole journey for TXT files. The
upload boxes take a file by click or drag and drop, a Swap button between
them exchanges the two files, the front desk
(`checkFiles`) runs on the page, and the comparison runs in the engine's
worker (`src/comparer.ts`) with progress and a working Cancel. Every message
the user sees is an engine `MESSAGES` string.

The result screen (`src/Result.tsx`) shows the RES-1 summary, the change list,
Side by Side and Redline views, previous and next with N and P, and the "no
differences found" state. The document views draw the engine's
`DocumentView` (`packages/engine/src/view/document.ts`), which the worker
builds alongside the result, so the page never parses a file.
