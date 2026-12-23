/* ============================================================
   Parc Astérix — contrôle du débat (onglet élève verrouillé)
   Topic MQTT retenu : kleo/parc-asterix/debat-gate/v1
   Par défaut : verrouillé. Le professeur ouvre depuis le panneau.
   ============================================================ */
(function () {
  'use strict';
  if (window.ParcGate) return;

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const TOPIC = 'kleo/parc-asterix/debat-gate/v1';
  const OPEN_TTL = 4 * 3600 * 1000;

  const state = { open: false, known: false, status: 'connecting', updatedAt: null, defaulted: false };
  const listeners = new Set();
  const clients = [];
  let started = false;
  let connected = 0;
  let defaultTimer = null;
  let waiters = [];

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
    if (state.known && state.updatedAt && String(at) < String(state.updatedAt)) return;
    let open = data.open;
    if (open && Date.parse(at) < Date.now() - OPEN_TTL) open = false;
    state.open = open;
    state.known = true;
    state.updatedAt = at;
    state.status = connected ? 'online' : state.status;
    state.defaulted = false;
    emit();
  }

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
    if (connected === 0) {
      state.status = 'connecting';
      emit();
    }
  }

  function connect(cb) {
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
            applyData(JSON.parse(raw));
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
        state.status = connected ? 'online' : 'offline';
        emit();
      }, 3800);
    }
  }

  function setOpen(open, cb) {
    connect((ok) => {
      if (!ok) { if (cb) cb(new Error('Connexion impossible au contrôle du débat.')); return; }
      const updatedAt = new Date().toISOString();
      const payload = JSON.stringify({ open: !!open, updatedAt });
      const live = clients.filter((c) => c.connected);
      if (!live.length) { if (cb) cb(new Error('Aucun serveur disponible.')); return; }
      let done = false;
      let failures = 0;
      let lastErr = null;
      let guard = null;
      function succeed() {
        if (done) return;
        done = true;
        clearTimeout(guard);
        state.open = !!open;
        state.known = true;
        state.updatedAt = updatedAt;
        state.status = 'online';
        state.defaulted = false;
        emit();
        if (cb) cb(null, { open: !!open, updatedAt });
      }
      function fail(err) {
        if (done) return;
        if (err) lastErr = err;
        failures += 1;
        if (failures >= live.length) {
          done = true;
          clearTimeout(guard);
          if (cb) cb(lastErr || new Error('Publication impossible.'));
        }
      }
      guard = setTimeout(succeed, 3000);
      live.forEach((c) => {
        try {
          c.publish(TOPIC, payload, { qos: 1, retain: true }, (err) => {
            if (err) fail(err); else succeed();
          });
        } catch (e) { fail(e); }
      });
    });
  }

  function paint(snap) {
    const tabs = document.querySelectorAll('[data-debat-tab]');
    tabs.forEach((tab) => {
      tab.classList.toggle('is-open', !!snap.open);
      tab.classList.toggle('is-locked', !snap.open);
      tab.setAttribute('data-open', snap.open ? '1' : '0');
      const st = tab.querySelector('[data-debat-tab-status]');
      if (st) st.textContent = snap.open ? 'Ouvert' : (snap.known ? 'Verrouillé' : 'Vérification…');
    });
    const locked = document.getElementById('debat-locked');
    const content = document.getElementById('debat-content');
    if (locked && content) {
      if (snap.open) {
        locked.hidden = true;
        content.hidden = false;
      } else {
        locked.hidden = false;
        content.hidden = true;
        const st = locked.querySelector('[data-debat-lock-status]');
        if (st) st.textContent = snap.known
          ? 'Le débat est verrouillé par le professeur. Il l’ouvrira au moment prévu.'
          : 'Vérification du contrôle du professeur…';
      }
    }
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
