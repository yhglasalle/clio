/* ==================================================================
   Clio - suivi en direct des eleves (cote eleve)
   - Envoie toutes les quelques secondes : prenom, activite, etape,
     champs remplis, actif / inactif, erreurs de la page.
   - Envoie un apercu de l'ecran seulement quand le prof le regarde.
   - Tout est chiffre pour le prof (cle publique RSA publiee par la
     page Suivi), puis passe par les serveurs MQTT publics deja utilises
     par l'acces de classe. Aucun serveur payant.
   Attributs du <script> :
     data-project  id de l'activite (ex. proj_monument)
     data-title    titre lisible
     data-name     selecteur CSS des champs prenom (optionnel)
     data-ask      "1" : demander le prenom si l'activite n'a pas de champ
   ================================================================== */
(function () {
  'use strict';
  if (window.__clioSuivi) return;
  window.__clioSuivi = true;

  const script = document.currentScript;
  const ds = (script && script.dataset) || {};
  const PROJECT = ds.project || document.documentElement.dataset.clioProject || location.pathname.split('/').filter(Boolean).slice(-1)[0] || 'activite';
  const TITLE = ds.title || document.title || PROJECT;
  const NAME_SEL = ds.name || '';
  const ASK = ds.ask === '1';
  const BASE = 'https://yhglasalle.github.io/clio/';
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'kleo/live/7d3f9a1c/suivi/v1';
  const T_KEY = ROOT + '/key';
  const T_HB = ROOT + '/hb';
  const T_WATCH = ROOT + '/watch';
  const T_SCREEN = ROOT + '/screen/';
  const T_BOARD = ROOT + '/board';

  // Pas de suivi pour le prof, ni dans un apercu integre.
  try {
    if (window.top !== window.self) return;
    if (/[?&](clioedit|edit|prof)=1/.test(location.search)) return;
    if (window.ClioAuth && ClioAuth.teacherAuthed()) return;
    if (window.ClioAuth && ClioAuth.proofValid('clio.edit.unlocked.' + PROJECT, ClioAuth.TEACHER_SHA256)) return;
  } catch (e) {}
  if (!window.crypto || !crypto.subtle) return;

  const SS = (() => { try { return sessionStorage; } catch (e) { return null; } })();
  const sget = (k) => { try { return SS && SS.getItem(k); } catch (e) { return null; } };
  const sset = (k, v) => { try { SS && SS.setItem(k, v); } catch (e) {} };

  let ID = sget('clio.suivi.id');
  if (!ID) { ID = Math.random().toString(36).slice(2, 10); sset('clio.suivi.id', ID); }
  const NAME_KEY = 'clio.suivi.nom.' + PROJECT;

  const st = {
    clients: [], pubKey: null, keyAt: null, aes: null, encKey: null,
    name: sget(NAME_KEY) || '', since: Date.now(), lastInput: Date.now(),
    errors: [], alerts: [], alertAt: {}, hiddenAt: 0, watchUntil: 0, lastShot: '', lastShotAt: 0, busy: false, hbTimer: 0, changeTimer: 0
  };

  /* ---------------- outils ---------------- */
  const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const enc = new TextEncoder();
  async function gzip(text) {
    if (typeof CompressionStream === 'undefined') return { z: 0, data: enc.encode(text) };
    const cs = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return { z: 1, data: new Uint8Array(await new Response(cs).arrayBuffer()) };
  }
  async function seal(obj, compress) {
    if (!st.aes) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    let z = 0; let data = enc.encode(JSON.stringify(obj));
    if (compress) { const g = await gzip(JSON.stringify(obj)); z = g.z; data = g.data; }
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, st.aes, data);
    return JSON.stringify({ v: 1, id: ID, k: st.encKey, ka: st.keyAt, iv: b64(iv), z, d: b64(ct) });
  }

  /* ---------------- connexion ---------------- */
  function loadMqtt(cb) {
    if (typeof mqtt !== 'undefined') return cb();
    const s = document.createElement('script');
    s.src = BASE + 'vendor/mqtt.min.js';
    s.onload = cb; s.onerror = () => {};
    document.head.appendChild(s);
  }
  const live = () => st.clients.filter((c) => c.connected);
  function publish(topic, payload, one) {
    const cs = live();
    (one ? cs.slice(0, 1) : cs).forEach((c) => { try { c.publish(topic, payload, { qos: 0 }); } catch (e) {} });
  }

  let lastKeyChange = 0;
  async function onKey(data) {
    if (!data || typeof data.spki !== 'string' || data.spki.length > 2000
      || typeof data.at !== 'string' || data.at.length > 40) return;
    const atMs = Date.parse(data.at);
    if (!Number.isFinite(atMs) || atMs > Date.now() + 300000) return;
    if (st.keyAt && String(data.at) <= String(st.keyAt)) return;
    if (st.keyAt && Date.now() - lastKeyChange < 10000) return;
    lastKeyChange = Date.now();
    try {
      const pk = await crypto.subtle.importKey('spki', unb64(data.spki), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
      const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
      const raw = await crypto.subtle.exportKey('raw', aes);
      st.encKey = b64(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pk, raw));
      st.pubKey = pk; st.aes = aes; st.keyAt = data.at;
      heartbeat();
    } catch (e) {}
  }

  /* ---------------- yeux au tableau ---------------- */
  let boardUntil = 0, boardEl = null, boardTimer = 0;
  function onBoard(d) {
    if (!d) return;
    if (!d.on) { boardUntil = 0; hideBoard(); return; }
    const until = Number(d.until), now = Number(d.now);
    boardUntil = Date.now() + (Number.isFinite(until) ? Math.min(40000, Math.max(0, until - (Number.isFinite(now) ? now : Date.now()))) : 25000);
    showBoard(String(d.msg || '').slice(0, 140));
  }
  function showBoard(msg) {
    if (!boardEl) {
      boardEl = document.createElement('div');
      boardEl.setAttribute('data-clio-suivi', '');
      boardEl.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#0F2B26;color:#F7F2E7;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30px;font-family:Georgia,"Iowan Old Style",serif;user-select:none';
      boardEl.innerHTML = '<div style="font-size:96px;line-height:1;margin-bottom:20px">👀</div><div style="font-size:44px;font-weight:600">Les yeux au tableau</div><div data-m style="font-size:22px;margin-top:14px;opacity:.85;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif"></div>';
      ['click', 'keydown', 'touchstart', 'wheel'].forEach((ev) => boardEl.addEventListener(ev, (e) => { e.stopPropagation(); e.preventDefault(); }, { passive: false }));
      document.body.appendChild(boardEl);
      try { document.activeElement && document.activeElement.blur(); } catch (e) {}
    }
    boardEl.querySelector('[data-m]').textContent = msg || 'Pose ton crayon et regarde le professeur.';
    clearInterval(boardTimer);
    boardTimer = setInterval(() => { if (Date.now() > boardUntil) hideBoard(); }, 1000);
  }
  function hideBoard() { clearInterval(boardTimer); if (boardEl) { boardEl.remove(); boardEl = null; } }

  function start() {
    BROKERS.forEach((url) => {
      let c;
      try {
        c = mqtt.connect(url, { clientId: 'clio-s-' + ID + '-' + Math.random().toString(16).slice(2, 6), clean: true, connectTimeout: 6000, reconnectPeriod: 6000 });
      } catch (e) { return; }
      st.clients.push(c);
      c.on('connect', () => { c.subscribe([T_KEY, T_WATCH, T_BOARD], { qos: 0 }); heartbeat(); });
      c.on('message', (topic, payload) => {
        if (payload.length > 16384) return;
        let data; try { data = JSON.parse(payload.toString()); } catch (e) { return; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;
        if (topic === T_KEY) onKey(data);
        else if (topic === T_BOARD) onBoard(data);
        else if (topic === T_WATCH) {
          /* Pause demandee par le professeur pour alleger le Wi-Fi :
             on arrete completement d'envoyer les ecrans. Le battement
             leger continue, l'activite n'est pas touchee. */
          if (data.pause === true) { st.watchUntil = 0; st.paused = true; return; }
          if (data.pause === false) st.paused = false;
          if (st.paused) return;
          if (!Number.isFinite(Number(data.until))) return;
          const ids = data.ids === 'all' ? 'all'
            : (Array.isArray(data.ids) ? data.ids.filter((x) => typeof x === 'string').slice(0, 200) : []);
          if (ids === 'all' || ids.indexOf(ID) >= 0) {
            const was = st.watchUntil > Date.now();
            const wNow = Number(data.now);
            st.watchUntil = Math.max(st.watchUntil, Date.now() + Math.min(40000, Math.max(0, Number(data.until) - (Number.isFinite(wNow) ? wNow : Date.now()))));
            if (!was || data.force) { st.lastShot = ''; screenshot(); }
          }
        }
      });
      c.on('error', () => {});
    });
    st.hbTimer = setInterval(heartbeat, 5000);
    setInterval(() => { if (st.watchUntil > Date.now() && (st.lastInput > (st.lastTry || 0) || Date.now() - (st.lastTry || 0) > 5000)) screenshot(); }, 1000);
  }

  /* ---------------- ce que fait l'eleve ---------------- */
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  function readName() {
    let found = [];
    if (NAME_SEL) {
      document.querySelectorAll(NAME_SEL).forEach((el) => { const v = (el.value || '').trim(); if (v) found.push(v); });
    }
    if (found.length) {
      const n = found.join(' & ').slice(0, 60);
      if (n !== st.name) { st.name = n; sset(NAME_KEY, n); }
    }
    return st.name;
  }
  function section() {
    const hs = Array.from(document.querySelectorAll('h1, h2, h3, [role="heading"], legend'));
    const h = hs.find((x) => visible(x) && x.textContent.trim());
    return (h ? h.textContent : document.title).replace(/\s+/g, ' ').trim().slice(0, 90);
  }
  function fields() {
    const els = Array.from(document.querySelectorAll('input[type="text"], input:not([type]), input[type="number"], textarea, select'));
    let filled = 0;
    els.forEach((el) => { if ((el.value || '').trim()) filled += 1; });
    return { f: filled, t: els.length };
  }
  function device() {
    const u = navigator.userAgent;
    if (/iPad|Macintosh.*Mobile|Macintosh/.test(u) && 'ontouchend' in document) return 'iPad';
    if (/iPhone/.test(u)) return 'iPhone';
    if (/Android/.test(u)) return /Mobile/.test(u) ? 'Android' : 'Tablette Android';
    if (/CrOS/.test(u)) return 'Chromebook';
    if (/Windows/.test(u)) return 'PC';
    if (/Mac/.test(u)) return 'Mac';
    return 'Autre';
  }

  async function heartbeat() {
    if (!st.aes || !live().length) return;
    const fl = fields();
    const payload = await seal({
      n: readName(), cl: (sget('clio.suivi.classe.' + PROJECT) || ''), p: PROJECT, ti: TITLE, s: section(), f: fl.f, t: fl.t,
      idle: Math.round((Date.now() - st.lastInput) / 1000), vis: document.visibilityState,
      since: st.since, sc: Math.round(scrollY), url: location.pathname + location.hash,
      dev: device(), err: st.errors.slice(-3), al: st.alerts.slice(-5), at: Date.now()
    });
    if (payload) publish(T_HB, payload);
  }
  function changed() {
    st.lastInput = Date.now();
    clearTimeout(st.changeTimer);
    st.changeTimer = setTimeout(() => { heartbeat(); if (st.watchUntil > Date.now()) screenshot(); }, 900);
  }
  ['input', 'change', 'click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => addEventListener(ev, changed, { passive: true, capture: true }));
  /* Actions a signaler discretement au professeur (surveillance).
     Limite honnete : une capture d'ecran iPad (boutons physiques) ne
     laisse aucune trace dans un navigateur ; on detecte les touches
     de capture, les sorties de l'activite, copies/collages, impression. */
  function alertProf(kind) {
    const now = Date.now();
    if (now - (st.alertAt[kind] || 0) < 30000) return;
    st.alertAt[kind] = now;
    st.alerts = st.alerts.slice(-9); st.alerts.push({ k: kind, at: now });
    heartbeat();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { st.hiddenAt = Date.now(); heartbeat(); }
    else {
      if (st.hiddenAt && Date.now() - st.hiddenAt > 4000) alertProf('sortie');
      st.hiddenAt = 0; heartbeat();
    }
  });
  addEventListener('keydown', (e) => {
    const k = String(e.key || '');
    if (k === 'PrintScreen' || ((e.metaKey || e.ctrlKey) && e.shiftKey && ['s', 'S', '3', '4', '5'].includes(k))) alertProf('capture');
    else if (k === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'I', 'j', 'J', 'c', 'C'].includes(k))) alertProf('inspecteur');
  }, true);
  addEventListener('copy', () => { const s = String(getSelection() || ''); if (s.length >= 20) alertProf('copie'); }, true);
  addEventListener('cut', () => alertProf('copie'), true);
  addEventListener('paste', (e) => {
    try { const t = e.clipboardData && e.clipboardData.getData('text'); if (t && t.length >= 80) alertProf('collage'); } catch (_) {}
  }, true);
  addEventListener('beforeprint', () => alertProf('impression'));
  addEventListener('error', (e) => { st.errors = st.errors.slice(-9); st.errors.push(String(e.message || 'Erreur').slice(0, 140) + (e.lineno ? ' (l.' + e.lineno + ')' : '')); heartbeat(); });
  addEventListener('unhandledrejection', (e) => { st.errors.push(('Promesse : ' + String(e.reason && e.reason.message || e.reason)).slice(0, 140)); });

  /* ---------------- apercu de l'ecran ---------------- */
  function snapshotHtml(quality) {
    const live = document.documentElement;
    const clone = live.cloneNode(true);
    const srcFields = live.querySelectorAll('input, textarea, select');
    const dstFields = clone.querySelectorAll('input, textarea, select');
    srcFields.forEach((el, i) => {
      const d = dstFields[i]; if (!d) return;
      if (el.tagName === 'TEXTAREA') d.textContent = el.value;
      else if (el.tagName === 'SELECT') { Array.from(d.options).forEach((o, j) => { if (el.options[j] && el.options[j].selected) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); }
      else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) d.setAttribute('checked', ''); else d.removeAttribute('checked'); }
      else if (el.type !== 'password' && el.type !== 'file') d.setAttribute('value', el.value);
    });
    const srcCanvas = live.querySelectorAll('canvas');
    const dstCanvas = clone.querySelectorAll('canvas');
    srcCanvas.forEach((cv, i) => {
      const d = dstCanvas[i]; if (!d) return;
      const img = document.createElement('img');
      try { if (cv.width * cv.height > 0) img.src = cv.toDataURL('image/jpeg', quality); } catch (e) {}
      img.style.cssText = (cv.getAttribute('style') || '') + ';width:' + cv.getBoundingClientRect().width + 'px;height:' + cv.getBoundingClientRect().height + 'px';
      img.className = cv.className;
      d.replaceWith(img);
    });
    clone.querySelectorAll('script, noscript, iframe, video, audio, object, embed, meta[http-equiv="refresh" i], link[rel="manifest"], link[rel="preload"], link[rel="modulepreload"]').forEach((n) => n.remove());
    clone.querySelectorAll('*').forEach((n) => {
      Array.from(n.attributes).forEach((a) => {
        if (/^on/i.test(a.name)) n.removeAttribute(a.name);
        else if (/^(href|src|action|formaction|xlink:href)$/i.test(a.name)
          && /^\s*(javascript|vbscript|data\s*:\s*text\/html)/i.test(a.value)) n.removeAttribute(a.name);
      });
    });
    clone.querySelectorAll('[data-clio-suivi]').forEach((n) => n.remove());
    const freeze = document.createElement('style');
    freeze.textContent = '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
    (clone.querySelector('head') || clone).appendChild(freeze);
    const head = clone.querySelector('head') || clone;
    const base = document.createElement('base'); base.href = location.href;
    head.insertBefore(base, head.firstChild);
    return '<!doctype html>' + clone.outerHTML;
  }
  async function screenshot() {
    if (st.busy || !st.aes || !live().length) return;
    /* Au plus un envoi toutes les 6 s : avec 20 tablettes en classe,
       le Wi-Fi reste leger et l'image cote professeur reste stable. */
    if (st.paused) return;
    if (Date.now() - (st.lastShotAt || 0) < 6000 && st.lastShot) return;
    st.busy = true; st.lastTry = Date.now();
    try {
      let html = snapshotHtml(0.4);
      /* Empreinte de tout l'ecran : si rien n'a change, on n'envoie rien. */
      let hash = 0;
      for (let i = 0; i < html.length; i += 7) hash = ((hash << 5) - hash + html.charCodeAt(i)) | 0;
      const sig = html.length + ':' + hash + ':' + Math.round(scrollY) + ':' + innerWidth;
      if (sig === st.lastShot && Date.now() - st.lastShotAt < 15000) return;
      let payload = await seal({ h: html, sc: Math.round(scrollY), sx: Math.round(scrollX), w: innerWidth, hgt: innerHeight, at: Date.now() }, true);
      if (payload && payload.length > 900000) {
        html = snapshotHtml(0.25);
        payload = await seal({ h: html, sc: Math.round(scrollY), sx: Math.round(scrollX), w: innerWidth, hgt: innerHeight, at: Date.now() }, true);
      }
      if (!payload || payload.length > 1000000) return;
      st.lastShot = sig; st.lastShotAt = Date.now();
      publish(T_SCREEN + ID, payload, true);
    } catch (e) {
    } finally { st.busy = false; }
  }

  /* ---------------- prenom si l'activite n'en demande pas ---------------- */
  function askName() {
    if (!ASK || st.name) return;
    const box = document.createElement('div');
    box.setAttribute('data-clio-suivi', '');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
    box.innerHTML = '<form style="background:#fff;color:#0f172a;border-radius:16px;padding:24px;max-width:360px;width:100%;box-shadow:0 20px 50px rgba(0,0,0,.3)">'
      + '<div style="font-size:20px;font-weight:700;margin-bottom:6px">Ton prénom</div>'
      + '<div style="font-size:14px;color:#475569;margin-bottom:14px">Pour que ton professeur voie ton avancée. Si vous êtes deux, écrivez les deux prénoms.</div>'
      + '<input required maxlength="50" autocomplete="given-name" placeholder="Prénom" style="width:100%;box-sizing:border-box;font-size:18px;padding:12px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:12px">'
      + '<button style="width:100%;font-size:17px;font-weight:600;padding:12px;border:0;border-radius:10px;background:#2563eb;color:#fff">Commencer</button></form>';
    document.body.appendChild(box);
    const input = box.querySelector('input');
    setTimeout(() => input.focus(), 50);
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim(); if (!v) return;
      st.name = v.slice(0, 60); sset(NAME_KEY, st.name); box.remove(); heartbeat();
    });
  }

  function boot() { askName(); loadMqtt(start); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
