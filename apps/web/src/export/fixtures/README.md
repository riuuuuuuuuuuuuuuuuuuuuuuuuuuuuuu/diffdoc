# HTML export safety fixtures (Stage 9 Part C, plan decision 11 (b))

Test files for the HTML export only; they are not answer-key pairs and are never scored.

- `markup-txt`: a TXT pair whose new file holds `<script>alert(1)</script>`, an `onerror` attribute, a
  `javascript:` link and a closing tag, as plain text.
- `markup-md`: the same in a Markdown pair (a heading, a paragraph, a list item, raw HTML blocks).
- `script-svg`: an SVG pair whose new file has a `script` element, an `onload` and an `onclick`, a
  `javascript:` link, and a text element whose words are `<script>alert(1)</script>`; one real change
  (the dot's fill).

The exported HTML must show the markup as plain text or drop it, run no script and make no request
(`HtmlSafety.test.tsx`, `tools/browser-checks/exports.mjs`). The answer key's `unsafe-04-svg-with-script`
is used as well, read only.
