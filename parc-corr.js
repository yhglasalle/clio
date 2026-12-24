/* ============================================================
   Parc Astérix — réception des copies pour l'onglet Correction
   Réutilise le transport chiffré des pages élèves (RSA-OAEP +
   AES-GCM) sur MQTT retenu (4 serveurs) et PubNub HTTPS
   (temps réel + historique). Les copies déchiffrées sont
   exposées à l'espace Correction de Clio, qui les affiche avec
   la même interface que les autres activités.
   ============================================================ */
(function () {
  'use strict';
  if (window.KleoParcCorrection) return;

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
  const GRADES = 'clio/parc-asterix/correction/v1/grades';
  const RETURNS = 'clio/parc-asterix/correction/v1/copies';
  const PN_BASE = 'https://ps.pndsn.com';
  const PN_KEY_CHANNEL = 'clio_hgemc_parc_asterix_reponses_key_v1_7f3c9a';
  const PN_RESP_CHANNEL = 'clio_hgemc_parc_asterix_reponses_copies_v1_7f3c9a';
  const PN_RET_CHANNEL = 'clio_hgemc_parc_asterix_correction_v1_7f3c9a';
  const KEY_LS = 'clio.parc.reponses.key.v2';
  const GRADES_LS = 'clio.parc.corr.grades.v1';
  const RETURNS_LS = 'clio.parc.corr.returns.full.v1';
  const PN_LOOKBACK = 3 * 3600 * 1e7;
  const PN_CHUNK = 1500;
  const ACT_LABELS = { a: 'Activité — Le Parc Astérix', b: 'Ancienne activité B', debat: 'Exposition des faits — Les acteurs du Parc Astérix' };

  const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  const S = {
    code: '',
    clients: [],
    connectedFlags: [],
    keyRec: null,
    priv: null,
    keys: new Map(),
    responses: new Map(),
    grades: new Map(),
    pnActive: false,
    started: false,
    starting: null,
    keyWaiters: [],
    lastHistory: 0,
    onUpdate: null,
    updateTimer: 0
  };

  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function notify() {
    if (!S.onUpdate) return;
    if (S.updateTimer) return;
    S.updateTimer = setTimeout(() => {
      S.updateTimer = 0;
      try { S.onUpdate(); } catch (e) {}
    }, 80);
  }

  /* ---------- clé de session (privée chiffrée par le code professeur) ---------- */
  async function wrapKey(salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(S.code || 'prof'), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function readRecord() {
    try { const raw = JSON.parse(lsGet(KEY_LS) || 'null'); return raw && raw.at && raw.spki ? raw : null; } catch (e) { return null; }
  }
  function saveRecord(rec) { lsSet(KEY_LS, JSON.stringify(rec)); }

  async function useRecord(rec) {
    try {
      if (!rec || !rec.spki || !rec.wpk || !rec.salt || !rec.iv || !rec.at) return false;
      const wk = await wrapKey(unb64(rec.salt));
      const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, wk, unb64(rec.wpk));
      const priv = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
      S.priv = priv;
      S.keyRec = rec;
      S.keys.clear();
      return true;
    } catch (e) { return false; }
  }

  async function createRecord() {
    const kp = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
    const spki = await crypto.subtle.exportKey('spki', kp.publicKey);
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wk = await wrapKey(salt);
    const wpk = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, pkcs8);
    const rec = { spki: b64(spki), wpk: b64(wpk), salt: b64(salt), iv: b64(iv), at: new Date().toISOString() };
    saveRecord(rec);
    await useRecord(rec);
    publishKeyAll();
    subscribeResponses();
    return rec;
  }

  function publishKeyAll() {
    if (!S.keyRec) return;
    S.clients.forEach((c) => { if (c && c.connected) { try { c.publish(T_KEY, JSON.stringify(S.keyRec), { qos: 1, retain: true }); } catch (e) {} } });
    publishKeyPubNub(true);
  }

  async function openMessage(msg) {
    if (!S.priv || !S.keyRec || !msg || msg.ka !== S.keyRec.at) return null;
    try {
      let key = S.keys.get(msg.k);
      if (!key) {
        const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, S.priv, unb64(msg.k));
        key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
        S.keys.set(msg.k, key);
      }
      let data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(msg.iv) }, key, unb64(msg.d)));
      if (msg.z) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      return JSON.parse(new TextDecoder().decode(data));
    } catch (e) { return null; }
  }

  function cleanSession(raw) {
    const v = String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
    return /^[A-Z0-9-]{4,16}$/.test(v) ? v : 'DIRECT';
  }

  /* ---------- copies corrigées : conservation locale + republication ---------- */
  function readReturnStore() {
    try { const v = JSON.parse(localStorage.getItem(RETURNS_LS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function writeReturnStore(map) { try { localStorage.setItem(RETURNS_LS, JSON.stringify(map)); } catch (e) {} }
  function rememberReturn(dev, act, data, notifyOnly) {
    if (!/^[a-z0-9]{8,24}$/.test(dev) || !['a', 'b', 'debat'].includes(act) || !data || typeof data !== 'object') return;
    const all = readReturnStore();
    const key = dev + '|' + act;
    const at = Number(data.at) || Date.now();
    const prev = all[key];
    if (prev && prev.payload && Number(prev.at) > at) return;
    if (prev && prev.payload && Number(prev.at) === at && !notifyOnly) return;
    all[key] = { at, payload: Object.assign({}, data, { activity: act }) };
    const keys = Object.keys(all);
    if (keys.length > 150) {
      keys.sort((a, b) => Number(all[a].at || 0) - Number(all[b].at || 0)).slice(0, keys.length - 150).forEach((k) => { delete all[k]; });
    }
    writeReturnStore(all);
  }
  function publishReturnMqtt(dev, act, data) {
    const raw = JSON.stringify(Object.assign({}, data, { activity: act }));
    const topic = RETURNS + '/' + dev + '/' + act;
    let ok = 0;
    S.clients.forEach((c) => {
      if (!c || !c.connected) return;
      try { c.publish(topic, raw, { qos: 1, retain: true }); ok += 1; } catch (e) {}
    });
    return ok;
  }
  function republishReturn(dev, act) {
    const rec = readReturnStore()[dev + '|' + act];
    if (!rec || !rec.payload) return 0;
    return publishReturnMqtt(dev, act, rec.payload);
  }
  function republishAllReturns(force) {
    const now = Date.now();
    if (!force && now - (S.lastRepublishAll || 0) < 8000) return;
    S.lastRepublishAll = now;
    const all = readReturnStore();
    Object.keys(all).forEach((k) => {
      const parts = k.split('|');
      const rec = all[k];
      if (!rec || !rec.payload || parts.length !== 2) return;
      publishReturnMqtt(parts[0], parts[1], rec.payload);
    });
  }

  function ingest(id, body) {
    if (!/^[a-z0-9]{8,24}$/.test(id)) return;
    if (!body || !body.activity || !ACT_LABELS[body.activity]) return;
    const at = Number(body.at) || Date.now();
    const key = id + '|' + body.activity;
    const prev = S.responses.get(key);
    if (prev && prev.at >= at) return;
    S.responses.set(key, {
      id,
      activity: body.activity,
      session: cleanSession(body.session),
      name: String(body.name || 'Élève').slice(0, 60),
      at,
      data: body.data && typeof body.data === 'object' ? body.data : {}
    });
    /* Si l'élève renvoie sa copie (ex. il rouvre l'activité plusieurs jours après),
       on lui republie aussitôt la copie corrigée conservée pour lui. */
    try { republishReturn(id, body.activity); } catch (e) {}
    notify();
  }

  /* ---------- secours HTTPS PubNub (sans WebSocket) ---------- */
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

  let lastPnKeyAt = 0;
  function publishKeyPubNub(force) {
    if (!S.keyRec) return;
    if (!force && Date.now() - lastPnKeyAt < 4000) return;
    lastPnKeyAt = Date.now();
    pnPublishChunks(PN_KEY_CHANNEL, { t: 'key', at: S.keyRec.at }, JSON.stringify(S.keyRec)).catch(() => {});
  }

  async function pnHistory(channel, count) {
    try {
      const ctrl = new AbortController();
      const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 8000);
      const r = await fetch(PN_BASE + '/v2/history/sub-key/demo/channel/' + channel + '?count=' + (count || 100), { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(guard);
      if (!r || !r.ok) return [];
      const data = await r.json();
      return Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
    } catch (e) { return []; }
  }

  /* ---------- PubNub : copies (temps réel + historique) ---------- */
  const pnEnvParts = new Map();
  async function onPnMessage(msg) {
    if (!msg || msg.t !== 'r' || !msg.id || !msg.act || typeof msg.c !== 'string') return;
    const total = Number(msg.n) || 1;
    const idx = Number(msg.i) || 0;
    if (idx < 0 || idx >= total || total > 30) return;
    const partKey = msg.id + '|' + msg.act + '|' + (msg.at || '');
    let entry = pnEnvParts.get(partKey);
    if (!entry) {
      if (pnEnvParts.size > 400) pnEnvParts.delete(pnEnvParts.keys().next().value);
      entry = { total, chunks: new Array(total) };
      pnEnvParts.set(partKey, entry);
    }
    entry.chunks[idx] = msg.c;
    for (let i = 0; i < entry.total; i += 1) { if (entry.chunks[i] === undefined) return; }
    pnEnvParts.delete(partKey);
    let env;
    try { env = JSON.parse(entry.chunks.join('')); } catch (e) { return; }
    if (!env || env.id !== msg.id) return;
    const body = await openMessage(env);
    if (!body || body.activity !== msg.act) return;
    ingest(msg.id, body);
  }

  async function pullHistory() {
    if (!S.priv || Date.now() - S.lastHistory < 12000) return;
    S.lastHistory = Date.now();
    const msgs = await pnHistory(PN_RESP_CHANNEL, 100);
    for (const m of msgs) { try { await onPnMessage(m); } catch (e) {} }
  }

  async function pnWatch(channel, onMsg) {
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
    const uuid = 'clio-parc-prof-' + Math.random().toString(16).slice(2, 12);
    while (true) {
      const startedAt = Date.now();
      try {
        const ctrl = new AbortController();
        const guard = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 34000);
        const r = await fetch(PN_BASE + '/subscribe/demo/' + channel + '/0/' + tt + '?uuid=' + uuid, { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(guard);
        if (!r || !r.ok) throw new Error('http ' + (r ? r.status : 'error'));
        const data = await r.json();
        if (Array.isArray(data)) {
          if (Array.isArray(data[0])) data[0].forEach((m) => { onPnMessage(m).catch(() => {}); });
          if (data[1]) tt = String(data[1]);
        }
      } catch (e) {
        await new Promise((res) => setTimeout(res, 3500));
        continue;
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed < 900) await new Promise((res) => setTimeout(res, 900 - elapsed));
    }
  }

  function startPubNub() {
    if (S.pnActive) return;
    S.pnActive = true;
    pnWatch(PN_RESP_CHANNEL, onPnMessage).catch(() => {});
    const loop = () => { pullHistory(); setTimeout(() => { if (document.visibilityState === 'visible') loop(); }, 45000); };
    setTimeout(loop, 300);
  }

  /* ---------- clé : récupérer un enregistrement existant (autre appareil) ---------- */
  async function tryRetainedKeyFromPn() {
    const msgs = await pnHistory(PN_KEY_CHANNEL, 100);
    const groups = new Map();
    msgs.forEach((m) => {
      if (!m || m.t !== 'key' || !m.at || typeof m.c !== 'string') return;
      const total = Number(m.n) || 1;
      const idx = Number(m.i) || 0;
      if (idx < 0 || idx >= total || total > 20) return;
      let g = groups.get(m.at);
      if (!g) { g = { total, chunks: new Array(total) }; groups.set(m.at, g); }
      g.chunks[idx] = m.c;
    });
    const candidates = [];
    groups.forEach((g, at) => {
      if (g.chunks.some((c) => c === undefined)) return;
      try { candidates.push({ at, rec: JSON.parse(g.chunks.join('')) }); } catch (e) {}
    });
    candidates.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    for (const c of candidates) {
      if (await useRecord(c.rec)) { saveRecord(c.rec); return true; }
    }
    return false;
  }

  function waitForKey(ms) {
    if (S.keyRec) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => { if (done) return; done = true; resolve(!!ok); };
      S.keyWaiters.push(finish);
      setTimeout(() => finish(!!S.keyRec), ms);
    });
  }

  function keyReady() {
    S.keyWaiters.splice(0).forEach((fn) => { try { fn(true); } catch (e) {} });
    subscribeResponses();
    publishKeyAll();
    startPubNub();
    pullHistory();
    notify();
  }

  async function handleKeyMessage(msg) {
    if (!msg || !msg.spki || !msg.at) return;
    if (S.keyRec && msg.at === S.keyRec.at) return;
    if (S.keyRec && String(msg.at) < String(S.keyRec.at)) { publishKeyAll(); return; }
    if (S.keyRec && String(msg.at) > String(S.keyRec.at)) {
      /* Une clé plus récente circule : ne l'adopter que si le code professeur la déchiffre. */
      if (await useRecord(msg)) {
        saveRecord(msg);
        S.grades.clear();
        S.responses.clear();
        keyReady();
      } else {
        publishKeyAll();
      }
      return;
    }
    if (!S.keyRec && await useRecord(msg)) {
      saveRecord(msg);
      keyReady();
    }
  }

  /* ---------- MQTT ---------- */
  function subscribeResponses() {
    if (!S.priv) return;
    S.clients.forEach((c) => {
      if (!c || !c.connected) return;
      try { c.subscribe([T_KEY, T_RESP + '+/+', GRADES + '/#', RETURNS + '/+/+'], { qos: 1 }); } catch (e) {}
    });
  }

  function connect() {
    if (typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function') return;
    BROKERS.forEach((url, i) => {
      let c;
      try {
        c = window.mqtt.connect(url, { clientId: 'clio-parc-corr-' + Math.random().toString(16).slice(2, 10), clean: true, connectTimeout: 6000, reconnectPeriod: 5000 });
      } catch (e) { return; }
      S.clients[i] = c;
      S.connectedFlags[i] = false;
      c.on('connect', () => {
        S.connectedFlags[i] = true;
        try { c.subscribe([T_KEY, GRADES + '/#', RETURNS + '/+/+'], { qos: 1 }); } catch (e) {}
        setTimeout(() => { try { republishAllReturns(true); } catch (e) {} }, 900);
        if (S.priv) subscribeResponses();
        if (S.keyRec) publishKeyAll();
      });
      c.on('close', () => { S.connectedFlags[i] = false; });
      c.on('error', () => {});
      c.on('message', async (topic, payload) => {
        const text = String(payload && payload.toString ? payload.toString() : '');
        if (topic === T_KEY) {
          let msg; try { msg = JSON.parse(text.slice(0, 8000)); } catch (e) { return; }
          await handleKeyMessage(msg);
          return;
        }
        if (topic.startsWith(RETURNS + '/')) {
          let rec; try { rec = JSON.parse(text.slice(0, 250000)); } catch (e) { return; }
          const parts = topic.slice(RETURNS.length + 1).split('/');
          if (parts.length !== 2 || !rec || typeof rec !== 'object') return;
          rememberReturn(parts[0], parts[1], rec, true);
          return;
        }
        if (topic.startsWith(GRADES + '/')) {
          let rec; try { rec = JSON.parse(text.slice(0, 200000)); } catch (e) { return; }
          const parts = topic.slice(GRADES.length + 1).split('/');
          if (parts.length !== 2 || !rec || typeof rec !== 'object') return;
          const code = parts[0];
          if (rec.at === 0) { S.grades.delete(code + '|' + parts[1]); notify(); return; }
          const k = code + '|' + parts[1];
          const prev = S.grades.get(k);
          if (!prev || Number(prev.at || 0) <= Number(rec.at || 0)) { S.grades.set(k, rec); notify(); }
          return;
        }
        if (!topic.startsWith(T_RESP)) return;
        let msg; try { msg = JSON.parse(text.slice(0, 900000)); } catch (e) { return; }
        const id = topic.slice(T_RESP.length).split('/')[0];
        const body = await openMessage(msg);
        ingest(id, body);
      });
    });
  }

  /* ---------- notes (barème) : sauvegarde locale + MQTT retenu ---------- */
  function readLocalGrades() {
    try { const v = JSON.parse(lsGet(GRADES_LS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function writeLocalGrade(code, id, rec) {
    const all = readLocalGrades();
    all[code + '|' + id] = rec;
    lsSet(GRADES_LS, JSON.stringify(all));
  }
  function grade(code, id) {
    const k = code + '|' + id;
    if (S.grades.has(k)) return S.grades.get(k);
    const all = readLocalGrades();
    const rec = all[k];
    if (rec) S.grades.set(k, rec);
    return rec || null;
  }
  async function saveGrades(code, id, record) {
    const cleanCode = cleanSession(code);
    const rec = { g: record.g || {}, t: Number(record.t) || 0, at: Number(record.at) || Date.now() };
    S.grades.set(cleanCode + '|' + id, rec);
    writeLocalGrade(cleanCode, id, rec);
    S.clients.forEach((c) => { if (c && c.connected) { try { c.publish(GRADES + '/' + cleanCode + '/' + id, JSON.stringify(rec), { qos: 1, retain: true }); } catch (e) {} } });
    return rec;
  }

  /* ---------- envoi d'une copie corrigée à l'élève (topic par appareil) ---------- */
  async function sendCorrection(deviceId, activity, payload) {
    const dev = String(deviceId || '').toLowerCase();
    const act = ['a', 'b', 'debat'].includes(activity) ? activity : '';
    if (!/^[a-z0-9]{8,24}$/.test(dev) || !act) return { ok: false, reason: 'device' };
    const at = Number(payload && payload.at) || Date.now();
    const data = Object.assign({}, payload, { at });
    rememberReturn(dev, act, data, true);
    const raw = JSON.stringify(data);
    const topic = RETURNS + '/' + dev + '/' + act;
    let mqttOk = 0;
    S.clients.forEach((c) => {
      if (!c || !c.connected) return;
      try { c.publish(topic, raw, { qos: 1, retain: true }); mqttOk += 1; } catch (e) {}
    });
    let pnOk = false;
    try {
      const channel = PN_RET_CHANNEL + '_' + dev;
      await pnPublishChunks(channel, { t: 'ret', device: dev, act, at }, raw);
      pnOk = true;
    } catch (e) {}
    return { ok: mqttOk > 0 || pnOk, at, mqtt: mqttOk, pn: pnOk };
  }

  /* ---------- session active (pour les liens sans paramètre classe) ---------- */
  function setActiveSession(code) {
    const v = cleanSession(code);
    if (v === 'DIRECT') return;
    const msg = JSON.stringify({ code: v, at: Date.now() });
    if (typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function') return;
    BROKERS.forEach((url) => {
      try {
        const c = window.mqtt.connect(url, { clientId: 'clio-parc-act-' + Math.random().toString(16).slice(2, 10), clean: true, connectTimeout: 5000, reconnectPeriod: 0 });
        c.on('connect', () => {
          try { c.publish(ACTIVE_TOPIC, msg, { qos: 1, retain: true }, () => { setTimeout(() => { try { c.end(true); } catch (e) {} }, 400); }); } catch (e) {}
        });
        c.on('error', () => {});
        setTimeout(() => { try { c.end(true); } catch (e) {} }, 7000);
      } catch (e) {}
    });
  }

  async function start(code) {
    if (S.started) return S.starting || true;
    S.started = true;
    S.code = String(code || 'prof').trim() || 'prof';
    S.starting = (async () => {
      const saved = readRecord();
      const localOk = saved && await useRecord(saved);
      connect();
      startPubNub();
      if (!localOk) {
        /* Chercher une clé déjà publiée par un autre appareil du professeur. */
        const got = await waitForKey(2200);
        if (!got) {
          const fromPn = await tryRetainedKeyFromPn();
          if (fromPn) keyReady();
          else { await createRecord(); startPubNub(); pullHistory(); }
        }
      } else {
        publishKeyAll();
      }
      subscribeResponses();
      setTimeout(() => { try { republishAllReturns(true); } catch (e) {} }, 1200);
      if (!S.republishTimer) S.republishTimer = setInterval(() => {
        if (document.visibilityState === 'visible') { try { republishAllReturns(true); } catch (e) {} }
      }, 5 * 60 * 1000);
      return true;
    })();
    return S.starting;
  }

  function copies() {
    return Array.from(S.responses.values()).sort((a, b) => b.at - a.at || a.name.localeCompare(b.name, 'fr'));
  }

  window.KleoParcCorrection = {
    start,
    configure(opts) { if (opts && typeof opts.onUpdate === 'function') S.onUpdate = opts.onUpdate; },
    copies,
    grade,
    saveGrades,
    sendCorrection,
    setActiveSession,
    activityLabel: (a) => ACT_LABELS[a] || a
  };
})();
