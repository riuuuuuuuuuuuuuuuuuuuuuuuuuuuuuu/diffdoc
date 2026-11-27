// Stage 12 Part E2: the switch the measurement uses.
//
// `?code=plain` draws a code result without the colours: the highlighter is not loaded at all, so
// the cost of the colours is measured against the same site without them. Nothing the user sees:
// there is no button, no setting and no word about it on the screen. The check
// (tools/browser-checks/code-view.mjs) uses it for the same reason.
export function plainFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('code') === 'plain';
  } catch {
    return false;
  }
}
