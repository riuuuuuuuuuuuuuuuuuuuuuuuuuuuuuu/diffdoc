# @diffdoc/engine

The comparison engine. It never imports anything from `apps/web`. The web app
only sees the shared language and the change cards this package produces.

Empty until Stage 2. Layout, following the four desks in `docs/ROADMAP.md`:

| Folder | Desk | What goes here |
| --- | --- | --- |
| `src/intake/` | Front desk | Real file type check, pairing rules (locked decision 6), limits (locked decision 5) |
| `src/model/` | Shared language | Document, image and SVG descriptions, and the change card (SPEC section 4). Stage 2 |
| `src/readers/<format>/` | Translators | One reader per format: `txt`, `md`, `docx`, `pdf`, `png`, `jpg`, `webp`, `svg` |
| `src/compare/` | Comparers | Text, table, image and SVG comparers that write change cards |

Adding a format means adding one folder under `src/readers/`. Nothing else changes.
