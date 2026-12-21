/* Dossier professeur — impression */
(function () {
  'use strict';
  const btn = document.getElementById('btn-print-prof');
  if (btn) btn.addEventListener('click', () => window.print());
})();
