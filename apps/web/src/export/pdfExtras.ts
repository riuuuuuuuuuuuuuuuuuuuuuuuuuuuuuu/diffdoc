// The stub for jsPDF's optional extras (Stage 9 Part E1, plan decision 7): html2canvas,
// dompurify, canvg and core-js are optional dependencies of jsPDF, and its ES build imports the
// first three of them by name (the parts that render HTML and SVG pictures into the PDF).
//
// We never use those parts: the PDF report draws its own pages with jsPDF's own text and image
// calls. So the build points those imports at this file (the alias in vite.config.ts), and none
// of the four libraries is in the site at all. scripts/check-build.mjs fails the build if any of
// them ever is.
//
// The message names none of them, so the site's own words cannot name a library that is not there.
export default function notInThisExport(): never {
  throw new Error('The PDF report draws no HTML page and no SVG picture.');
}
