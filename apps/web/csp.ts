// PRV-1 and PRV-2: the built site may only load code, styles, fonts and data
// from its own origin, and may not send file content anywhere. The one policy
// text: vite.config.ts puts it in the meta tag of the built page and in the
// header of `vite preview`; public/_headers holds the same text for the host,
// and scripts/csp-header.test.mjs fails if any of the three differ.
//
// The header is what protects the comparison worker: a meta tag reaches the
// page, but a worker loaded from its own URL takes its policy only from that
// script's HTTP response (measured in Stage 6 Part B2, review-shots/s6b2.md).
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' allows WebAssembly to compile and run, and nothing else:
  // the OCR engine's core is WebAssembly (Stage 7 Part B, decision 8). It does
  // not allow eval or new Function, which stay blocked.
  "script-src 'self' 'wasm-unsafe-eval'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');
