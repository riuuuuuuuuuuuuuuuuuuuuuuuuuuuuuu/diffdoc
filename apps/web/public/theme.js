// Apply the saved or system colour scheme before first paint, so dark mode
// never flashes light. A separate file because the content security policy
// blocks inline scripts.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('diffdoc-theme'); } catch (e) { /* storage blocked */ }
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
