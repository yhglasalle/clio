/* ============================================================
   Parc Astérix — contrôle du débat (onglet élève verrouillé)
   Deux canaux redondants :
   - MQTT retenu : kleo/parc-asterix/debat-gate/v1
   - PubNub (HTTPS, CORS) : fonctionne même si les WebSockets sont bloqués
   Par défaut : verrouillé. Le professeur ouvre depuis le panneau.
   ============================================================ */
(function () {
  'use strict';
  if (window.ParcGate) return;

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://mqtt-dashboard.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const TOPIC = 'kleo/parc-asterix/debat-gate/v1';
  const EDIT_MODE = /(?:^|[?&])(?:clioedit|edit)=1(?:&|$)/.test(location.search);
  const PN_BASE = 'https://ps.pndsn.com';
  const PN_CHANNEL = 'clio_hgemc_parc_asterix_debat_gate_v2_7f3c9a';
  const PN_LOOKBACK = 3 * 3600 * 1e7; /* 3 h en unités timetoken PubNub (100 ns) */

  const state = { open: false, known: false, status: 'connecting', updatedAt: null, defaulted: false };
  const listeners = new Set();
  const clients = [];
  let started = false;
  let connected = 0;
  let defaultTimer = null;
  let waiters = [];
  let pnStarted = false;
  let pnUuid = 'clio-parc-' + Math.random().toString(16).slice(2, 12);

  function cleanStamp(v) {
    if (typeof v !== 'string' || v.length > 40) return null;
    const t = Date.parse(v);
    return Number.isFinite(t) ? v : null;
  }

  function emit() {
    const snap = Object.assign({}, state);
    listeners.forEach((fn) => { try { fn(snap); } catch (e) {} });
    paint(snap);
  }

  function applyData(data) {
    if (!data || typeof data.open !== 'boolean') return;
    const at = cleanStamp(data.updatedAt) || new Date().toISOString();
    if (state.known && state.updatedAt) {
      if (String(at) < String(state.updatedAt)) return;
      if (String(at) === String(state.updatedAt) && state.open === !!data.open) return;
    }
    state.open = !!data.open;
    state.known = true;
    state.updatedAt = at;
    state.status = connected > 0 || pnStarted ? 'online' : state.status;
    state.defaulted = false;
    emit();
  }

  /* ---------- canal MQTT ---------- */
  function onConnect(client) {
    connected += 1;
    try { client.subscribe(TOPIC, { qos: 1 }); } catch (e) {}
    state.status = 'online';
    const list = waiters;
    waiters = [];
    list.forEach((fn) => { try { fn(true); } catch (e) {} });
    emit();
  }

  function onClose() {
    connected = Math.max(0, connected - 1);
    if (connected === 0 && !pnStarted) {
      state.status = 'connecting';
      emit();
    }
  }

  /* ---------- canal PubNub (HTTPS, CORS, sans WebSocket) ---------- */
  async function pnLoop(initialToken) {
    let tt = initialToken;
    while (true) {
      const startedAt = Date.now();
      try {
        const ctrl = new AbortController();
        const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 34000);
        const url = PN_BASE + '/subscribe/demo/' + PN_CHANNEL + '/0/' + tt + '?uuid=' + pnUuid;
        const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(guard);
        if (!r || !r.ok) throw new Error('http ' + (r ? r.status : 'error'));
        const data = await r.json();
        if (Array.isArray(data)) {
          if (Array.isArray(data[0])) {
            data[0].forEach((m) => {
              if (m && typeof m === 'object' && typeof m.open === 'boolean' && cleanStamp(m.updatedAt)) applyData(m);
            });
          }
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

  async function startPubNub() {
    if (pnStarted) return;
    pnStarted = true;
    state.status = 'online';
    let tt = null;
    try {
      const ctrl = new AbortController();
      const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 6000);
      const r = await fetch(PN_BASE + '/time/0', { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(guard);
      const t = await r.json();
      const now = Array.isArray(t) ? Number(t[0]) : 0;
      if (now > 0) tt = String(now - PN_LOOKBACK);
    } catch (e) {}
    if (!tt) tt = String(Date.now() * 10000 - PN_LOOKBACK);
    pnLoop(tt);
  }

  function publishPubNub(open, updatedAt) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('fetch indisponible'));
    const msg = encodeURIComponent(JSON.stringify({ open: !!open, updatedAt }));
    return fetch(PN_BASE + '/publish/demo/demo/0/' + PN_CHANNEL + '/0/' + msg, { cache: 'no-store' })
      .then((r) => (r && r.ok ? r.json() : Promise.reject(new Error('PubNub ' + (r ? r.status : 'erreur')))))
      .then((data) => {
        if (!Array.isArray(data) || data[0] !== 1) throw new Error('PubNub : publication refusée');
        return true;
      });
  }

  /* ---------- connexion ---------- */
  function connect(cb) {
    startPubNub();
    if (typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function') {
      if (cb) cb(false);
      return;
    }
    if (connected > 0) { if (cb) cb(true); return; }
    if (cb) {
      waiters.push(cb);
      setTimeout(() => {
        const i = waiters.indexOf(cb);
        if (i >= 0) { waiters.splice(i, 1); cb(false); }
      }, 7000);
    }
    if (!started) {
      started = true;
      BROKERS.forEach((url) => {
        let client;
        try {
          client = window.mqtt.connect(url, {
            clientId: 'clio-parc-gate-' + Math.random().toString(16).slice(2, 12),
            clean: true,
            connectTimeout: 6000,
            reconnectPeriod: 5000
          });
        } catch (e) { return; }
        clients.push(client);
        client.on('connect', () => onConnect(client));
        client.on('close', onClose);
        client.on('error', () => {});
        client.on('message', (topic, payload) => {
          if (topic !== TOPIC) return;
          try {
            const raw = String(payload && payload.toString ? payload.toString() : '').slice(0, 500);
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.open === 'boolean') applyData(parsed);
          } catch (e) {}
        });
      });
    }
    if (!defaultTimer) {
      defaultTimer = setTimeout(() => {
        if (state.known) return;
        state.known = true;
        state.open = false;
        state.defaulted = true;
        state.status = connected > 0 || pnStarted ? 'online' : 'offline';
        emit();
      }, 3800);
    }
  }

  function setOpen(open, cb) {
    const updatedAt = new Date().toISOString();
    const payload = JSON.stringify({ open: !!open, updatedAt });
    let finished = false;
    let failures = 0;
    let total = 0;
    function succeed(via) {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      state.open = !!open;
      state.known = true;
      state.updatedAt = updatedAt;
      state.status = 'online';
      state.defaulted = false;
      emit();
      if (cb) cb(null, { open: !!open, updatedAt, via });
    }
    function fail() {
      if (finished) return;
      failures += 1;
      if (total > 0 && failures >= total) {
        finished = true;
        clearTimeout(guard);
        if (cb) cb(new Error('Publication impossible. Vérifie la connexion.'));
      }
    }
    const guard = setTimeout(() => {
      if (finished) return;
      finished = true;
      if (cb) cb(new Error("Le contrôle de l'exposition des faits ne répond pas."));
    }, 6500);

    connect();

    /* 1) PubNub en HTTPS : canal principal de secours */
    total += 1;
    publishPubNub(!!open, updatedAt).then(() => succeed('pubnub')).catch(fail);

    /* 2) MQTT retenu, en parallèle, pour les appareils déjà connectés */
    const live = clients.filter((c) => c.connected);
    if (live.length) {
      live.forEach((c) => {
        total += 1;
        try {
          c.publish(TOPIC, payload, { qos: 1, retain: true }, (err) => {
            if (err) fail(); else succeed('mqtt');
          });
        } catch (e) { fail(); }
      });
    } else {
      connect((ok) => {
        if (!ok || finished) return;
        clients.filter((c) => c.connected).forEach((c) => {
          try { c.publish(TOPIC, payload, { qos: 1, retain: true }); } catch (e) {}
        });
      });
    }
  }

  function paint(snap) {
    const tabs = document.querySelectorAll('[data-debat-tab]');
    tabs.forEach((tab) => {
      const open = !!snap.open || EDIT_MODE;
      tab.classList.toggle('is-open', open);
      tab.classList.toggle('is-locked', !open);
      tab.setAttribute('data-open', open ? '1' : '0');
      tab.setAttribute('aria-disabled', open ? 'false' : 'true');
      const st = tab.querySelector('[data-debat-tab-status]');
      if (st) st.textContent = open ? 'Ouvert' : (snap.known ? 'Verrouillé' : 'Vérification…');
    });
    const locked = document.getElementById('debat-locked');
    const content = document.getElementById('debat-content');
    if (locked && content) {
      if (snap.open || EDIT_MODE) {
        locked.hidden = true;
        content.hidden = false;
      } else {
        locked.hidden = false;
        content.hidden = true;
        const st = locked.querySelector('[data-debat-lock-status]');
        if (st) st.textContent = snap.known
          ? "L'exposition des faits est verrouillée par le professeur. Il l'ouvrira au moment prévu."
          : 'Vérification du contrôle du professeur…';
      }
    }
  }

  /* ---------- Navigation : on ne quitte jamais l'activité par erreur ---------- */
  const ORIGIN_KEY = 'parc_activity_origin_v1';

  function notify(msg) {
    try { if (window.ParcUtils && window.ParcUtils.toast) { window.ParcUtils.toast(msg, 'warn'); return; } } catch (e) {}
    try { if (window.KleoToast) { window.KleoToast(msg); return; } } catch (e) {}
  }

  function rememberOrigin() {
    try {
      const file = (location.pathname.split('/').pop() || '').toLowerCase();
      if (file === 'a.html' || file === 'b.html') sessionStorage.setItem(ORIGIN_KEY, file);
    } catch (e) {}
  }

  function goBackToActivity() {
    let origin = '';
    try { origin = sessionStorage.getItem(ORIGIN_KEY) || ''; } catch (e) {}
    if (origin !== 'a.html' && origin !== 'b.html') {
      try {
        const ref = document.referrer ? new URL(document.referrer) : null;
        const f = ref && ref.origin === location.origin ? (ref.pathname.split('/').pop() || '').toLowerCase() : '';
        if (f === 'a.html' || f === 'b.html') origin = f;
      } catch (e) {}
    }
    if (origin === 'a.html' || origin === 'b.html') { location.href = origin; return; }
    if (history.length > 1) { history.back(); return; }
    location.href = 'index.html';
  }

  function bindTabGuard() {
    document.addEventListener('click', (e) => {
      const tab = e.target && e.target.closest ? e.target.closest('[data-debat-tab]') : null;
      if (!tab) return;
      if (!state.open && !EDIT_MODE) {
        e.preventDefault();
        notify(state.known ? "L'exposition des faits est verrouillée par le professeur." : "Vérification de l'exposition en cours…");
        return;
      }
      rememberOrigin();
    });
    const back = document.getElementById('debat-back-btn');
    if (back) back.addEventListener('click', goBackToActivity);
  }

  function watch(cb) {
    if (typeof cb === 'function') listeners.add(cb);
    connect();
    if (typeof cb === 'function') cb(Object.assign({}, state));
    return () => { if (typeof cb === 'function') listeners.delete(cb); };
  }

  function boot() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startUi);
    else startUi();
  }
  let uiStarted = false;
  function startUi() {
    if (uiStarted) return;
    uiStarted = true;
    listeners.add(paint);
    bindTabGuard();
    paint(state);
    connect();
  }

  window.ParcGate = {
    TOPIC,
    watch,
    connect,
    setOpen,
    getState: () => Object.assign({}, state)
  };

  boot();
})();
