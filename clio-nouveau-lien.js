/* Ancien Clio : propose de passer au nouveau lien en emportant les données de cet appareil. */
(function () {
  if (sessionStorage.getItem('clio.nouveau.cache')) return;
  function go() {
    var d = document.createElement('div');
    d.setAttribute('style', 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;display:flex;gap:10px;align-items:center;background:#2b2622;color:#fff;padding:10px 12px 10px 18px;border-radius:14px;font:15px -apple-system,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:92vw');
    d.innerHTML = '<span>Clio a un nouveau lien.</span><a href="transfert.html?to=/clio/" style="background:#fff;color:#2b2622;padding:7px 12px;border-radius:10px;text-decoration:none;font-weight:600">Y aller avec mes données</a><button type="button" aria-label="Fermer" style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer">×</button>';
    d.querySelector('button').onclick = function () { sessionStorage.setItem('clio.nouveau.cache', '1'); d.remove(); };
    document.body.appendChild(d);
  }
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
