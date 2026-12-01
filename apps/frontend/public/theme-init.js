// Applies the saved theme before first paint (external file so a strict Content-Security-Policy can forbid inline scripts).
(function () {
  try {
    var t = localStorage.getItem('cp-theme') || 'system';
    var dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('app-dark');
  } catch (e) {}
})();
