/* ============================================================
   Parc Astérix — envoi chiffré des réponses au professeur
   - Le tableau professeur (reponses.html) publie une clé publique RSA.
   - Chaque appareil élève chiffre ses réponses (AES-GCM + RSA-OAEP)
     et les publie sur un topic MQTT public, sans données en clair.
   - Le professeur retrouve les réponses dans « Réponses des élèves ».
   ============================================================ */
(function () {
  'use strict';
  if (window.ParcSync) return;

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'clio/parc-asterix/reponses/v1';
  const T_KEY = ROOT + '/key';
  const T_RESP = ROOT + '/r/';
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
  const state = {
    clients: [],
    aes: null,
    encKey: null,
    keyAt: null,
    keyAtMs: 0,
    queue: {},
    timers: {},
    ready: false
  };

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
        try { client.subscribe(T_KEY, { qos: 1 }); } catch (e) {}
        flushAll();
      });
      client.on('message', (topic, payload) => {
        if (topic !== T_KEY) return;
        let data;
        try { data = JSON.parse(String(payload && payload.toString ? payload.toString() : '').slice(0, 8000)); } catch (e) { return; }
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

  async function flush(activity) {
    if (!state.aes || !state.encKey || !name) return;
    if (!Object.prototype.hasOwnProperty.call(state.queue, activity)) return;
    const live = state.clients.filter((c) => c.connected);
    if (!live.length) return;
    try {
      const body = {
        v: 1,
        name: name.slice(0, 60),
        activity,
        at: Date.now(),
        data: state.queue[activity]
      };
      const packed = await pack(body);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.aes, packed.data);
      const envelope = JSON.stringify({
        v: 1,
        id,
        k: state.encKey,
        ka: state.keyAt,
        iv: b64(iv),
        z: packed.z,
        d: b64(ct)
      });
      const topic = T_RESP + id + '/' + activity;
      live.forEach((c) => {
        try { c.publish(topic, envelope, { qos: 1, retain: true }); } catch (e) {}
      });
    } catch (e) {}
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

  function publish(activity, data) {
    if (!activity || typeof data !== 'object' || data == null) return;
    state.queue[activity] = data;
    if (state.timers[activity]) clearTimeout(state.timers[activity]);
    state.timers[activity] = setTimeout(() => {
      state.timers[activity] = 0;
      flush(activity);
    }, 500);
  }

  /* ---------- prénom de l'élève ---------- */
  let modal = null;
  let chip = null;

  function buildUi() {
    chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'sync-name-chip';
    chip.title = 'Modifier mon prénom';
    chip.addEventListener('click', () => openNameModal(false));
    document.body.appendChild(chip);
    paintChip();
    if (!name) openNameModal(true);
  }

  function paintChip() {
    if (!chip) return;
    chip.innerHTML = name
      ? '<span class="snc-label">Élève</span><strong>' + esc(name) + '</strong><span class="snc-edit" aria-hidden="true">✎</span>'
      : '<span class="snc-label">Élève</span><strong>Saisir mon prénom</strong>';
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
      <p>Ton prénom permet au professeur de retrouver tes réponses. Il reste sur cet appareil et n’apparaît pas dans les activités.</p>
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
      paintChip();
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
    start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.ParcSync = {
    publish,
    getName: () => name,
    getId: () => id
  };
})();
