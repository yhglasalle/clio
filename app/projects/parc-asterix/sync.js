/* ============================================================
   Parc Astérix — envoi chiffré des réponses au professeur
   - Le tableau professeur (reponses.html) publie une clé publique RSA.
   - Chaque appareil élève chiffre ses réponses (AES-GCM + RSA-OAEP)
     et les envoie au professeur :
       * MQTT (message retenu) ;
       * PubNub en HTTPS (secours si les WebSockets sont bloqués).
   - Une barre en bas de l'activité affiche le prénom de l'élève et
     un bouton « Envoyer mon travail au professeur ».
   ============================================================ */
(function () {
  'use strict';
  if (window.ParcSync) return;

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://mqtt-dashboard.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'clio/parc-asterix/reponses/v1';
  const T_KEY = ROOT + '/key';
  const T_RESP = ROOT + '/r/';
  const ACTIVE_TOPIC = 'clio/parc-asterix/active/v1';
  const PN_BASE = 'https://ps.pndsn.com';
  const PN_KEY_CHANNEL = 'clio_hgemc_parc_asterix_reponses_key_v1_7f3c9a';
  const PN_RESP_CHANNEL = 'clio_hgemc_parc_asterix_reponses_copies_v1_7f3c9a';
  const PN_RET_CHANNEL = 'clio_hgemc_parc_asterix_correction_v1_7f3c9a';
  const RET_ROOT = 'clio/parc-asterix/correction/v1/copies';
  const CORR_LS = 'clio_parc_correction_v1';
  const ACT_NAMES = { a: 'Activité — Le Parc Astérix', b: 'Ancienne activité B', debat: 'Exposition des faits — Les acteurs du Parc Astérix' };
  const PN_LOOKBACK = 3 * 3600 * 1e7; /* 3 h (timetoken PubNub en 100 ns) */
  const PN_CHUNK = 1500;
  const NAME_KEY = 'clio_parc_eleve_nom_v1';
  const ID_KEY = 'clio_parc_device_id_v1';

  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function b64(buf) {
    let s = '';
    const a = new Uint8Array(buf);
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }

  if (window.top !== window.self) return;
  if (/[?&](prof|clioedit|edit)=1/.test(location.search)) return;
  try {
    const proof = sessionStorage.getItem('kleo_teacher');
    if (proof === '1') return;
    if (proof) {
      const parsed = JSON.parse(proof);
      if (parsed && parsed.v === 2 && parsed.exp > Date.now()) return;
    }
  } catch (e) {}
  if (!window.crypto || !crypto.subtle) return;

  let id = lsGet(ID_KEY);
  if (!/^[a-z0-9]{8,24}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    id = Array.from(bytes).map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
    lsSet(ID_KEY, id);
  }

  let name = lsGet(NAME_KEY).slice(0, 60);
  function cleanCode(v) {
    const s = String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
    return /^[A-Z0-9-]{4,16}$/.test(s) ? s : '';
  }
  let sessionCode = '';
  try {
    const u = new URL(location.href);
    sessionCode = cleanCode(u.searchParams.get('classe') || u.searchParams.get('code') || '');
  } catch (e) {}
  let activeCode = '';
  function currentSession() { return sessionCode || activeCode || 'DIRECT'; }
  const state = {
    clients: [],
    aes: null,
    encKey: null,
    keyAt: null,
    keyAtMs: 0,
    queue: {},
    timers: {},
    pendingExplicit: {},
    ready: false,
    corrected: (function () { try { const v = JSON.parse(lsGet(CORR_LS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } })()
  };
  const sentListeners = new Set();
  let currentActivity = '';
  let payloadBuilder = null;
  let bar = null;
  let modal = null;
  let pnUuid = 'clio-parc-eleve-' + Math.random().toString(16).slice(2, 12);

  /* ---------- PubNub : publication par morceaux (GET, CORS) ---------- */
  function pnPublish(channel, obj) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('fetch indisponible'));
    const url = PN_BASE + '/publish/demo/demo/0/' + channel + '/0/' + encodeURIComponent(JSON.stringify(obj));
    return fetch(url, { cache: 'no-store' })
      .then((r) => (r && r.ok ? r.json() : Promise.reject(new Error('PubNub ' + (r ? r.status : 'erreur')))))
      .then((data) => {
        if (!Array.isArray(data) || data[0] !== 1) throw new Error('PubNub : publication refusée');
        return true;
      });
  }

  function pnPublishChunks(channel, base, raw) {
    const chunks = [];
    for (let i = 0; i < raw.length; i += PN_CHUNK) chunks.push(raw.slice(i, i + PN_CHUNK));
    if (!chunks.length) chunks.push('');
    let chain = Promise.resolve();
    chunks.forEach((c, i) => {
      chain = chain.then(() => pnPublish(channel, Object.assign({}, base, { i, n: chunks.length, c })));
    });
    return chain;
  }

  async function pnWatch(channel, onMsg, lookback) {
    const windowUnits = lookback || PN_LOOKBACK;
    let tt = null;
    try {
      const ctrl = new AbortController();
      const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 6000);
      const r = await fetch(PN_BASE + '/time/0', { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(guard);
      const t = await r.json();
      const now = Array.isArray(t) ? Number(t[0]) : 0;
      if (now > 0) tt = String(now - windowUnits);
    } catch (e) {}
    if (!tt) tt = String(Date.now() * 10000 - windowUnits);
    while (true) {
      const startedAt = Date.now();
      try {
        const ctrl = new AbortController();
        const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 34000);
        const url = PN_BASE + '/subscribe/demo/' + channel + '/0/' + tt + '?uuid=' + pnUuid;
        const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(guard);
        if (!r || !r.ok) throw new Error('http ' + (r ? r.status : 'error'));
        const data = await r.json();
        if (Array.isArray(data)) {
          if (Array.isArray(data[0])) data[0].forEach((m) => { try { onMsg(m); } catch (e) {} });
          if (data[1]) tt = String(data[1]);
        }
      } catch (e) {
        await new Promise((res) => setTimeout(res, 1800));
        continue;
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed < 900) await new Promise((res) => setTimeout(res, 900 - elapsed));
    }
  }

  /* ---------- MQTT ---------- */
  function start() {
    if (typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function') return;
    BROKERS.forEach((url) => {
      let client;
      try {
        client = window.mqtt.connect(url, {
          clientId: 'clio-parc-eleve-' + id + '-' + Math.random().toString(16).slice(2, 6),
          clean: true,
          connectTimeout: 6000,
          reconnectPeriod: 6000
        });
      } catch (e) { return; }
      state.clients.push(client);
      client.on('connect', () => {
        try { client.subscribe([T_KEY, ACTIVE_TOPIC, RET_ROOT + '/' + id + '/+'], { qos: 1 }); } catch (e) {}
        flushAll();
      });
      client.on('message', (topic, payload) => {
        const text = String(payload && payload.toString ? payload.toString() : '');
        if (topic.indexOf(RET_ROOT + '/' + id + '/') === 0) {
          const act = topic.slice((RET_ROOT + '/' + id + '/').length);
          try { ingestCorrected(act, JSON.parse(text.slice(0, 200000))); } catch (e) {}
          return;
        }
        if (topic === ACTIVE_TOPIC) {
          try {
            const a = JSON.parse(text.slice(0, 200));
            if (a && a.code) { const c = cleanCode(a.code); if (c) activeCode = c; }
          } catch (e) {}
          return;
        }
        if (topic !== T_KEY) return;
        let data;
        try { data = JSON.parse(text.slice(0, 8000)); } catch (e) { return; }
        onKey(data);
      });
      client.on('error', () => {});
      client.on('close', () => {});
    });
  }

  async function onKey(data) {
    if (!data || !data.spki || !data.at) return;
    if (state.keyAt && String(data.at) <= String(state.keyAt)) return;
    try {
      const pk = await crypto.subtle.importKey('spki', unb64(data.spki), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
      const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
      const raw = await crypto.subtle.exportKey('raw', aes);
      state.encKey = b64(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pk, raw));
      state.aes = aes;
      state.keyAt = data.at;
      state.keyAtMs = Date.parse(data.at) || Date.now();
      state.ready = true;
      flushAll();
    } catch (e) {}
  }

  /* Clé publique reçue par PubNub (morceaux reconstitués par `at`). */
  const pnKeyParts = new Map();
  function onKeyPn(msg) {
    if (!msg || msg.t !== 'key' || !msg.at || typeof msg.c !== 'string') return;
    const total = Number(msg.n) || 1;
    const idx = Number(msg.i) || 0;
    if (idx < 0 || idx >= total || total > 20) return;
    let entry = pnKeyParts.get(msg.at);
    if (!entry) {
      if (pnKeyParts.size > 30) pnKeyParts.delete(pnKeyParts.keys().next().value);
      entry = { total, chunks: [] };
      pnKeyParts.set(msg.at, entry);
    }
    entry.chunks[idx] = msg.c;
    let complete = true;
    for (let i = 0; i < entry.total; i += 1) { if (!entry.chunks[i]) { complete = false; break; } }
    if (!complete) return;
    pnKeyParts.delete(msg.at);
    try { onKey(JSON.parse(entry.chunks.join(''))); } catch (e) {}
  }

  /* ---------- copie corrigée envoyée par le professeur ---------- */
  function saveCorrected() { try { localStorage.setItem(CORR_LS, JSON.stringify(state.corrected)); } catch (e) {} }
  function ingestCorrected(activity, body) {
    if (!body || typeof body !== 'object' || !['a', 'b', 'debat'].includes(activity)) return;
    if (body.activity && body.activity !== activity) return;
    if (!Array.isArray(body.sections)) return;
    const at = Number(body.at) || Date.now();
    const prev = state.corrected[activity];
    if (prev && Number(prev.at) > at) return;
    const copy = Object.assign({}, body, { activity, at });
    state.corrected[activity] = copy;
    saveCorrected();
    paintCorrected();
    if (currentActivity === activity) {
      if (!document.querySelector('.sync-corrected-modal')) setStatus('Ta copie corrigée est disponible.', 'ok');
    }
  }

  const pnRetParts = new Map();
  function onRetPn(msg) {
    if (!msg || msg.t !== 'ret' || msg.device !== id || typeof msg.c !== 'string') return;
    const act = String(msg.act || '');
    if (!['a', 'b', 'debat'].includes(act)) return;
    const total = Number(msg.n) || 1;
    const idx = Number(msg.i) || 0;
    if (idx < 0 || idx >= total || total > 40) return;
    const key = act + '|' + (msg.at || '');
    let entry = pnRetParts.get(key);
    if (!entry) {
      if (pnRetParts.size > 40) pnRetParts.delete(pnRetParts.keys().next().value);
      entry = { total, chunks: new Array(total) };
      pnRetParts.set(key, entry);
    }
    entry.chunks[idx] = msg.c;
    for (let i = 0; i < entry.total; i += 1) { if (entry.chunks[i] === undefined) return; }
    pnRetParts.delete(key);
    try { ingestCorrected(act, JSON.parse(entry.chunks.join(''))); } catch (e) {}
  }

  /* ---------- affichage de la copie corrigée ---------- */
  function fmtPt(v) { return Number(v || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 }); }
  function fmtCorrDate(at) { try { return new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function nl2br(v) { return esc(v).replace(/\n/g, '<br>'); }
  function correctedHtml(c) {
    const sections = (c.sections || []).map((sec) => {
      const rows = (sec.items || []).map((it) => {
        if (it.written) {
          const ans = String(it.answer || '').trim();
          return `<article class="cs-written">
            <header><strong>${esc(it.label || '')}</strong><span class="cs-pts">${fmtPt(it.points)} / ${fmtPt(it.max)} pts</span></header>
            <div class="cs-answer"><span>Ta réponse</span><p>${ans ? nl2br(ans) : '<em>Non répondu.</em>'}</p></div>
            ${it.expected ? `<div class="cs-key"><span>Attendu</span><p>${esc(it.expected)}</p></div>` : ''}
          </article>`;
        }
        const ans = String(it.answer || '').trim();
        const blank = !ans || /^(sans réponse|non placé|non choisi|non choisie|non associé|non associée|pas encore voté)/i.test(ans.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^sans reponse/i, 'sans réponse'));
        const ok = it.correct === true;
        return `<div class="cs-row ${blank ? 'is-blank' : ok ? 'is-ok' : 'is-bad'}">
          <div class="cs-row-main">
            <span class="cs-label">${esc(it.label || '')}</span>
            <span class="cs-answer-line">Ta réponse : <strong>${esc(ans || 'Non répondu')}</strong></span>
            ${ok || blank ? '' : `<span class="cs-expected-line">Attendu : ${esc(it.expected || '—')}</span>`}
          </div>
          <span class="cs-mark" aria-hidden="true">${blank ? '–' : ok ? '✓' : '✗'}</span>
          <span class="cs-pts">${fmtPt(it.points)} / ${fmtPt(it.max)}</span>
        </div>`;
      }).join('');
      return `<section class="cs-sec"><h3>${esc(sec.title || '')}</h3>${rows}</section>`;
    }).join('');
    return `<div class="sync-corrected-head">
        <div><p class="kicker" style="color:var(--terracotta-dark)">Ma copie corrigée</p>
        <h2 id="sync-corrected-title">${esc(c.name || name || 'Ma copie')}</h2>
        <p class="sync-corrected-meta">${esc(ACT_NAMES[c.activity] || c.activity)} · corrigée le ${esc(fmtCorrDate(c.at))}</p></div>
        <div class="sync-corrected-score"><strong>${fmtPt(c.note)}</strong><span>/ 20</span><small>${fmtPt(c.total)} / ${fmtPt(c.max)} pts</small></div>
      </div>
      ${c.comment ? `<div class="cs-comment"><strong>Message du professeur</strong><p>${nl2br(c.comment)}</p></div>` : ''}
      <div class="cs-body">${sections || '<p class="meta">Aucun détail disponible.</p>'}</div>
      <div class="sync-corrected-actions"><button type="button" class="btn btn-primary" data-corr-close>Fermer</button></div>`;
  }
  function openCorrectedModal() {
    const c = currentActivity ? state.corrected[currentActivity] : null;
    if (!c) return;
    const old = document.querySelector('.sync-corrected-modal');
    if (old) old.remove();
    const modal = document.createElement('div');
    modal.className = 'sync-name-modal sync-corrected-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sync-corrected-title');
    modal.innerHTML = `<div class="sync-corrected-card">${correctedHtml(c)}</div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal || (e.target.closest && e.target.closest('[data-corr-close]'))) modal.remove();
    });
    document.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape') { modal.remove(); document.removeEventListener('keydown', onEsc); }
    });
  }
  function paintCorrected() {
    const btn = document.querySelector('#sync-see-btn');
    if (!btn) return;
    const c = currentActivity ? state.corrected[currentActivity] : null;
    if (c) {
      btn.hidden = false;
      btn.title = 'Copie corrigée' + (Number(c.note) ? ' · ' + fmtPt(c.note) + '/20' : '');
    } else {
      btn.hidden = true;
    }
    const modal = document.querySelector('.sync-corrected-modal');
    if (modal && c) modal.querySelector('.sync-corrected-card').innerHTML = correctedHtml(c);
  }

  async function pack(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const gz = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
        return { z: 1, data: new Uint8Array(await new Response(gz).arrayBuffer()) };
      } catch (e) {}
    }
    return { z: 0, data: bytes };
  }

  function notifySent(activity, at, explicit) {
    sentListeners.forEach((fn) => { try { fn(activity, at, !!explicit); } catch (e) {} });
  }

  async function sendActivity(activity) {
    if (!Object.prototype.hasOwnProperty.call(state.queue, activity)) return { ok: false, reason: 'empty' };
    if (!name) return { ok: false, reason: 'noname' };
    if (!state.aes || !state.encKey) return { ok: false, reason: 'nokey' };
    let body;
    let envelope;
    let topic;
    try {
      body = {
        v: 1,
        name: name.slice(0, 60),
        activity,
        session: currentSession(),
        at: Date.now(),
        data: state.queue[activity]
      };
      const packed = await pack(body);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.aes, packed.data);
      envelope = JSON.stringify({
        v: 1,
        id,
        k: state.encKey,
        ka: state.keyAt,
        iv: b64(iv),
        z: packed.z,
        d: b64(ct)
      });
      topic = T_RESP + id + '/' + activity;
    } catch (e) { return { ok: false, reason: 'crypto' }; }

    const live = state.clients.filter((c) => c.connected);
    return new Promise((resolve) => {
      let done = false;
      let fails = 0;
      let total = 0;
      const explicit = !!state.pendingExplicit[activity];
      const complete = (res) => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        if (res.ok) {
          delete state.pendingExplicit[activity];
          notifySent(activity, res.at, explicit);
        }
        resolve(res);
      };
      const maybeFail = () => {
        if (!done && total > 0 && fails >= total) complete({ ok: false, reason: 'publish' });
      };
      const guard = setTimeout(() => complete({ ok: false, reason: 'publish' }), 7000);

      /* 1) PubNub (HTTPS) : fonctionne même sans WebSocket */
      total += 1;
      pnPublishChunks(PN_RESP_CHANNEL, { t: 'r', id, act: activity, at: body.at, ka: state.keyAt }, envelope)
        .then(() => complete({ ok: true, at: body.at, via: 'pubnub' }))
        .catch(() => { fails += 1; maybeFail(); });

      /* 2) MQTT retenu, en parallèle */
      live.forEach((c) => {
        total += 1;
        try {
          c.publish(topic, envelope, { qos: 1, retain: true }, (err) => {
            if (err) { fails += 1; maybeFail(); } else complete({ ok: true, at: body.at, via: 'mqtt' });
          });
        } catch (e) { fails += 1; maybeFail(); }
      });
    });
  }

  function flush(activity) {
    return sendActivity(activity);
  }

  function flushAll() {
    Object.keys(state.queue).forEach((activity) => {
      if (!state.timers[activity]) {
        state.timers[activity] = setTimeout(() => {
          state.timers[activity] = 0;
          flush(activity);
        }, 350);
      }
    });
  }

  /* Mise à jour automatique (le professeur voit l'avancement en direct). */
  function publish(activity, data) {
    if (!activity || typeof data !== 'object' || data == null) return;
    state.queue[activity] = data;
    if (state.timers[activity]) clearTimeout(state.timers[activity]);
    state.timers[activity] = setTimeout(() => {
      state.timers[activity] = 0;
      flush(activity);
    }, 600);
  }

  /* Envoi explicite demandé par l'élève : attend la clé quelques secondes. */
  async function sendNow(activity, data) {
    if (data && typeof data === 'object') state.queue[activity] = data;
    if (!name) return { ok: false, reason: 'noname' };
    if (state.timers[activity]) { clearTimeout(state.timers[activity]); state.timers[activity] = 0; }
    state.pendingExplicit[activity] = true;
    const deadline = Date.now() + 5000;
    while (true) {
      if (state.aes && state.encKey) {
        return sendActivity(activity);
      }
      if (Date.now() >= deadline) return { ok: false, reason: 'nokey', queued: true };
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  function bindActivity(activity, builder) {
    currentActivity = activity;
    payloadBuilder = typeof builder === 'function' ? builder : null;
    paintCorrected();
    const c = state.corrected[activity];
    if (c && !document.querySelector('.sync-corrected-modal')) setStatus('Ta copie corrigée est disponible.', 'ok');
  }

  function onSent(cb) {
    if (typeof cb !== 'function') return () => {};
    sentListeners.add(cb);
    return () => sentListeners.delete(cb);
  }

  /* ---------- barre élève : prénom + envoi au professeur ---------- */
  function setStatus(text, tone) {
    const el = document.querySelector('#sync-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'student-bar-status' + (tone ? ' is-' + tone : '');
  }

  function paintName() {
    const el = document.querySelector('[data-sync-name]');
    if (el) el.textContent = name || 'Saisir mon prénom';
    const btn = document.querySelector('#sync-name-btn');
    if (btn) btn.classList.toggle('is-empty', !name);
  }

  function fmtHour(at) {
    try { return new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }

  function showSent(at) {
    setStatus('Travail envoyé au professeur ✓' + (at ? ' (' + fmtHour(at) + ')' : ''), 'ok');
  }

  async function handleSendClick() {
    const btn = document.querySelector('#sync-send-btn');
    if (!btn || btn.disabled) return;
    if (!currentActivity) return;
    if (!name) {
      setStatus('Entre ton prénom pour envoyer ton travail.', 'warn');
      openNameModal(false);
      return;
    }
    let payload = null;
    try { payload = payloadBuilder ? payloadBuilder() : state.queue[currentActivity]; } catch (e) { payload = state.queue[currentActivity]; }
    if (!payload) { setStatus('Rien à envoyer pour le moment.', 'warn'); return; }
    btn.disabled = true;
    btn.classList.add('is-sending');
    setStatus('Envoi en cours…', 'busy');
    let res;
    try { res = await sendNow(currentActivity, payload); } catch (e) { res = { ok: false, reason: 'error' }; }
    btn.disabled = false;
    btn.classList.remove('is-sending');
    if (res && res.ok) {
      showSent(res.at);
      return;
    }
    const reason = res && res.reason;
    if (reason === 'noname') {
      setStatus('Entre ton prénom pour envoyer ton travail.', 'warn');
      openNameModal(false);
    } else if (reason === 'nokey') {
      setStatus('En attente : le professeur n’a pas encore ouvert la réception. Ton travail partira dès qu’il l’ouvrira.', 'warn');
    } else {
      setStatus('L’envoi n’a pas abouti. Réessaie dans un instant.', 'ko');
    }
  }

  function buildUi() {
    if (!document.body || document.getElementById('sync-send-btn')) return;
    document.body.classList.add('has-workbar');
    bar = document.createElement('div');
    bar.className = 'student-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Mon travail');
    bar.innerHTML = `<div class="student-bar-inner">
      <button type="button" class="student-bar-name" id="sync-name-btn" title="Modifier mon prénom">
        <span class="sbn-label">Élève</span><strong data-sync-name>…</strong><span class="sbn-edit" aria-hidden="true">✎</span>
      </button>
      <span class="student-bar-status" id="sync-status" aria-live="polite"></span>
      <button type="button" class="btn btn-ghost btn-sm student-bar-see" id="sync-see-btn" hidden>Voir ma copie corrigée</button>
      <button type="button" class="btn btn-primary btn-sm student-bar-send" id="sync-send-btn"><span class="sbs-long">Envoyer mon travail au professeur</span><span class="sbs-short">Envoyer au professeur</span></button>
    </div>`;
    document.body.appendChild(bar);
    paintName();
    bar.querySelector('#sync-name-btn').addEventListener('click', () => openNameModal(false));
    bar.querySelector('#sync-see-btn').addEventListener('click', openCorrectedModal);
    bar.querySelector('#sync-send-btn').addEventListener('click', handleSendClick);
    paintCorrected();
    sentListeners.add((activity, at, explicit) => {
      if (explicit && activity === currentActivity) showSent(at);
    });
    if (!name) openNameModal(true);
  }

  function openNameModal(first) {
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.className = 'sync-name-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sync-name-title');
    modal.innerHTML = `<form class="sync-name-card">
      <p class="kicker" style="color:var(--terracotta-dark)">${first ? 'Avant de commencer' : 'Mon prénom'}</p>
      <h2 id="sync-name-title">Comment tu t’appelles ?</h2>
      <p>Ton prénom permet au professeur de retrouver tes réponses et ton travail. Il reste sur cet appareil et n’apparaît pas dans l’activité.</p>
      <label for="sync-name-input">Prénom (ou les deux prénoms du binôme)</label>
      <input id="sync-name-input" type="text" maxlength="60" autocomplete="given-name" required value="${esc(name)}" placeholder="Ex. Léa ou Léa & Tom">
      <div class="sync-name-actions">
        ${first ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-sync-name-cancel>Annuler</button>'}
        <button type="submit" class="btn btn-primary">${first ? 'Commencer l’activité' : 'Enregistrer'}</button>
      </div>
    </form>`;
    document.body.appendChild(modal);
    const input = modal.querySelector('#sync-name-input');
    const close = () => { if (modal) { modal.remove(); modal = null; } };
    modal.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const value = input.value.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!value) { input.focus(); return; }
      name = value;
      lsSet(NAME_KEY, name);
      paintName();
      close();
      flushAll();
    });
    const cancel = modal.querySelector('[data-sync-name-cancel]');
    if (cancel) cancel.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal && !first) close(); });
    setTimeout(() => { try { input.focus(); input.select(); } catch (e) {} }, 60);
  }

  function boot() {
    buildUi();
    /* La clé du professeur est republiée toutes les 4 min tant que son tableau est ouvert. */
    pnWatch(PN_KEY_CHANNEL, onKeyPn, 25 * 60 * 1e7);
    pnWatch(PN_RET_CHANNEL + '_' + id, onRetPn, 24 * 3600 * 1e7);
    start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.ParcSync = {
    publish,
    sendNow,
    bindActivity,
    onSent,
    getName: () => name,
    getId: () => id
  };
})();
