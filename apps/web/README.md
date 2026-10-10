# apps/web

The website (the display desk in `docs/ROADMAP.md`). It holds the user's
original files (to show their name and size and to offer them for download,
as the mockup does) but never parses them. Reading file contents is the
engine's job; the website only reads change cards from `@diffdoc/engine`.

Empty until Stage 3. The framework is chosen in Stage 2.
