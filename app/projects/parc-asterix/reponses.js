/* ============================================================
   Parc Astérix — tableau professeur des réponses des élèves
   Reçoit les réponses chiffrées (RSA-OAEP + AES-GCM) via MQTT et
   via PubNub en HTTPS (secours si les WebSockets sont bloqués),
   les déchiffre avec la clé privée du professeur et les affiche.
   ============================================================ */
(function () {
  'use strict';

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://mqtt-dashboard.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'clio/parc-asterix/reponses/v1';
  const T_KEY = ROOT + '/key';
  const T_RESP = ROOT + '/r/';
  const PN_BASE = 'https://ps.pndsn.com';
  const PN_KEY_CHANNEL = 'clio_hgemc_parc_asterix_reponses_key_v1_7f3c9a';
  const PN_RESP_CHANNEL = 'clio_hgemc_parc_asterix_reponses_copies_v1_7f3c9a';
  const PN_LOOKBACK = 3 * 3600 * 1e7;
  const PN_CHUNK = 1500;
  const KEY_LS = 'clio.parc.reponses.key.v2';
  const ACT_LABELS = { a: 'Activité A — Projet 2030', b: 'Activité B — Enquête', debat: 'Débat — Agrandir le parc ?' };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  const S = {
    code: '',
    clients: [],
    keyRec: null,
    priv: null,
    keys: new Map(),
    responses: new Map(),
    openKeys: new Set(),
    filter: 'all',
    search: '',
    expanded: false,
    connected: 0,
    connectedFlags: [],
    pnActive: false,
    renderQueued: false,
    started: false
  };

  /* ---------- clé de session (chiffrée par le code professeur) ---------- */
  async function wrapKey(salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(S.code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function readRecord() {
    try { const raw = JSON.parse(localStorage.getItem(KEY_LS) || 'null'); return raw && raw.at && raw.spki ? raw : null; } catch (e) { return null; }
  }
  function saveRecord(rec) { try { localStorage.setItem(KEY_LS, JSON.stringify(rec)); } catch (e) {} }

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
    return rec;
  }

  function publishKeyAll() {
    if (!S.keyRec) return;
    S.clients.forEach((c) => { if (c && c.connected) { try { c.publish(T_KEY, JSON.stringify(S.keyRec), { qos: 1, retain: true }); } catch (e) {} } });
    publishKeyPubNub();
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

  function ingest(id, body) {
    if (!/^[a-z0-9]{8,24}$/.test(id)) return;
    if (!body || !body.activity || !ACT_LABELS[body.activity]) return;
    const at = Number(body.at) || 0;
    const key = id + '|' + body.activity;
    const prev = S.responses.get(key);
    if (prev && prev.at >= at) return;
    S.responses.set(key, {
      id,
      activity: body.activity,
      name: String(body.name || 'Élève').slice(0, 60),
      at,
      data: body.data && typeof body.data === 'object' ? body.data : {}
    });
    queueRender();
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

  const pnEnvParts = new Map();
  async function onPnMessage(msg) {
    if (!msg || msg.t !== 'r' || !msg.id || !msg.act || typeof msg.c !== 'string') return;
    const total = Number(msg.n) || 1;
    const idx = Number(msg.i) || 0;
    if (idx < 0 || idx >= total || total > 30) return;
    const partKey = msg.id + '|' + msg.act + '|' + (msg.at || '');
    let entry = pnEnvParts.get(partKey);
    if (!entry) {
      if (pnEnvParts.size > 300) pnEnvParts.delete(pnEnvParts.keys().next().value);
      entry = { total, chunks: [] };
      pnEnvParts.set(partKey, entry);
    }
    entry.chunks[idx] = msg.c;
    for (let i = 0; i < entry.total; i += 1) { if (!entry.chunks[i]) return; }
    pnEnvParts.delete(partKey);
    let env;
    try { env = JSON.parse(entry.chunks.join('')); } catch (e) { return; }
    if (!env || env.id !== msg.id) return;
    const body = await openMessage(env);
    if (!body || body.activity !== msg.act) return;
    ingest(msg.id, body);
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
        await new Promise((res) => setTimeout(res, 1800));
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
    setConn();
  }

  /* ---------- connexion MQTT ---------- */
  function connect() {
    startPubNub();
    if (typeof window.mqtt === 'undefined') { setConn(); return; }
    BROKERS.forEach((url, i) => {
      let c;
      try {
        c = window.mqtt.connect(url, { clientId: 'clio-parc-prof-' + Math.random().toString(16).slice(2, 10), clean: true, connectTimeout: 6000, reconnectPeriod: 5000 });
      } catch (e) { return; }
      S.clients[i] = c;
      S.connectedFlags[i] = false;
      c.on('connect', () => {
        S.connectedFlags[i] = true;
        S.connected += 1;
        setConn();
        try { c.subscribe([T_KEY, T_RESP + '+/+'], { qos: 1 }); } catch (e) {}
        publishKeyAll();
      });
      c.on('close', () => {
        if (S.connectedFlags[i]) { S.connectedFlags[i] = false; S.connected = Math.max(0, S.connected - 1); }
        setConn();
      });
      c.on('error', () => {});
      c.on('message', async (topic, payload) => {
        let msg;
        try { msg = JSON.parse(String(payload && payload.toString ? payload.toString() : '').slice(0, 900000)); } catch (e) { return; }
        if (topic === T_KEY) {
          if (!msg || !msg.at) return;
          if (S.keyRec && msg.at === S.keyRec.at) return;
          if (S.keyRec && String(msg.at) < String(S.keyRec.at)) { publishKeyAll(); return; }
          if (await useRecord(msg)) {
            saveRecord(msg);
            S.responses.clear();
            publishKeyPubNub(true);
            renderAll();
          }
          return;
        }
        if (!topic.startsWith(T_RESP)) return;
        const id = topic.slice(T_RESP.length).split('/')[0];
        const body = await openMessage(msg);
        ingest(id, body);
      });
    });
  }

  function setConn() {
    const el = $('#resp-conn');
    if (!el) return;
    const on = S.connected > 0 || S.pnActive;
    el.classList.toggle('is-on', on);
    $('#resp-conn-text').textContent = on
      ? `Connecté — les réponses arrivent en direct${S.connected > 0 ? ` (${S.connected} serveur${S.connected > 1 ? 's' : ''})` : ' (HTTPS)'}`
      : 'Connexion aux réponses en cours…';
  }

  /* ---------- rendu ---------- */
  function initials(name) {
    const parts = String(name || '?').trim().split(/[\s&]+/).filter(Boolean);
    return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : (parts[0] || '')[1] || '')).toUpperCase();
  }

  function fmtTime(at) {
    if (!at) return '';
    const d = new Date(at);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }

  function filteredList() {
    const q = S.search.trim().toLowerCase();
    return Array.from(S.responses.values())
      .filter((r) => (S.filter === 'all' || r.activity === S.filter) && (!q || r.name.toLowerCase().includes(q)))
      .sort((a, b) => b.at - a.at || a.name.localeCompare(b.name, 'fr'));
  }

  function renderStats() {
    const all = Array.from(S.responses.values());
    const students = new Set(all.map((r) => r.id)).size;
    const count = (act) => all.filter((r) => r.activity === act).length;
    $('#resp-stats').innerHTML = `
      <div class="resp-stat is-accent"><span>Élèves</span><b>${students}</b></div>
      <div class="resp-stat"><span>Réponses</span><b>${all.length}</b></div>
      <div class="resp-stat"><span>Activité A</span><b>${count('a')}</b></div>
      <div class="resp-stat"><span>Activité B</span><b>${count('b')}</b></div>
      <div class="resp-stat"><span>Débat</span><b>${count('debat')}</b></div>`;
    const labels = { all: 'Toutes', a: 'Activité A', b: 'Activité B', debat: 'Débat' };
    const counts = { all: all.length, a: count('a'), b: count('b'), debat: count('debat') };
    $$('[data-resp-filter]').forEach((btn) => {
      const f = btn.dataset.respFilter;
      btn.classList.toggle('is-on', S.filter === f);
      btn.textContent = `${labels[f]} (${counts[f]})`;
    });
  }

  function itemHtml(item) {
    const value = String(item.value == null ? '' : item.value);
    const long = value.length > 90 || value.includes('\n');
    const cls = item.ok === true ? ' ok' : item.ok === false ? ' ko' : '';
    const mark = item.ok === true ? '✓' : item.ok === false ? '✗' : '';
    return `<div class="resp-item${cls}${long ? ' is-long' : ''}">
      <div class="ri-label">${esc(item.label)}</div>
      <div class="ri-val">${esc(value || '—')}</div>
      <div class="ri-mark" aria-hidden="true">${mark}</div>
    </div>`;
  }

  function detailHtml(data) {
    const sections = Array.isArray(data.sections) ? data.sections : [];
    return sections.map((sec) => {
      const items = Array.isArray(sec.items) ? sec.items : [];
      return `<section class="resp-section">
        <h3>${esc(sec.title || '')}</h3>
        ${sec.text ? `<div class="resp-text">${esc(sec.text)}</div>` : ''}
        ${items.length ? `<div class="resp-items"${sec.text ? ' style="margin-top:8px"' : ''}>${items.map(itemHtml).join('')}</div>` : ''}
      </section>`;
    }).join('');
  }

  function cardHtml(r) {
    const key = r.id + '|' + r.activity;
    const open = S.expanded || S.openKeys.has(key);
    return `<details class="resp-card" data-activity="${esc(r.activity)}" data-key="${esc(key)}"${open ? ' open' : ''}>
      <summary>
        <span class="resp-avatar" aria-hidden="true">${esc(initials(r.name))}</span>
        <span class="resp-main"><strong>${esc(r.name)}</strong><span>${esc(ACT_LABELS[r.activity] || r.activity)}</span></span>
        <span class="resp-summary">${esc(r.data.summary || '')}</span>
        <span class="resp-badges"><span class="tag ${r.activity === 'a' ? 'is-gold' : r.activity === 'b' ? 'is-blue' : ''}">${r.activity === 'a' ? 'Activité A' : r.activity === 'b' ? 'Activité B' : 'Débat'}</span><span class="resp-time">${esc(fmtTime(r.at))}</span><span class="resp-chevron" aria-hidden="true">▾</span></span>
      </summary>
      <div class="resp-body">${detailHtml(r.data)}</div>
    </details>`;
  }

  function renderList() {
    const list = filteredList();
    const mount = $('#resp-list');
    const empty = $('#resp-empty');
    if (!S.responses.size) {
      empty.hidden = false;
      empty.innerHTML = '<strong>Aucune réponse pour l’instant</strong><p>Les réponses des élèves apparaissent ici dès qu’ils ont saisi leur prénom et commencé l’activité. Laisse cette page ouverte pendant la séance.</p>';
      mount.innerHTML = '';
      return;
    }
    if (!list.length) {
      empty.hidden = false;
      empty.innerHTML = '<strong>Aucune réponse pour ce filtre</strong><p>Change de filtre ou efface la recherche pour revoir les réponses.</p>';
      mount.innerHTML = '';
      return;
    }
    empty.hidden = true;
    mount.innerHTML = list.map(cardHtml).join('');
  }

  function renderAll() {
    renderStats();
    renderList();
    setConn();
    const btn = $('#resp-toggle-all');
    if (btn) btn.textContent = S.expanded ? 'Tout replier' : 'Tout déplier';
  }

  function queueRender() {
    if (S.renderQueued) return;
    S.renderQueued = true;
    setTimeout(() => { S.renderQueued = false; renderAll(); }, 160);
  }

  /* ---------- actions ---------- */
  function csvEscape(v) {
    const s = String(v == null ? '' : v);
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    const list = filteredList();
    if (!list.length) return;
    const rows = [['Nom', 'Activité', 'Reçu le', 'Résumé', 'Détail']];
    list.forEach((r) => {
      const detail = (Array.isArray(r.data.sections) ? r.data.sections : []).map((sec) => {
        const parts = [];
        if (sec.text) parts.push(sec.text);
        (sec.items || []).forEach((it) => parts.push(`${it.label} : ${it.value == null ? '' : it.value}${it.ok === true ? ' [OK]' : it.ok === false ? ' [NON]' : ''}`));
        return `[${sec.title || ''}] ` + parts.join(' | ');
      }).join(' || ');
      rows.push([r.name, ACT_LABELS[r.activity] || r.activity, new Date(r.at).toLocaleString('fr-FR'), r.data.summary || '', detail]);
    });
    const csv = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'reponses-parc-asterix-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function bindUi() {
    $('#resp-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-resp-filter]');
      if (!btn) return;
      S.filter = btn.dataset.respFilter;
      renderAll();
    });
    $('#resp-search').addEventListener('input', (e) => { S.search = e.target.value; renderList(); });
    $('#resp-toggle-all').addEventListener('click', () => {
      S.expanded = !S.expanded;
      if (!S.expanded) S.openKeys.clear();
      renderAll();
    });
    $('#resp-list').addEventListener('toggle', (e) => {
      const card = e.target.closest && e.target.closest('.resp-card');
      if (!card || !card.dataset.key) return;
      if (card.open) S.openKeys.add(card.dataset.key); else S.openKeys.delete(card.dataset.key);
    }, true);
    $('#resp-print').addEventListener('click', () => {
      S.expanded = true;
      renderAll();
      setTimeout(() => window.print(), 160);
    });
    $('#resp-csv').addEventListener('click', exportCsv);
    $('#resp-new-session').addEventListener('click', async () => {
      if (!window.confirm('Ouvrir une nouvelle session de réponses ? L’affichage est effacé et les élèves connectés renvoient leurs réponses en cours.')) return;
      S.responses.clear();
      S.openKeys.clear();
      S.expanded = false;
      await createRecord();
      renderAll();
    });
  }

  /* ---------- démarrage après code professeur ---------- */
  async function start(code) {
    if (S.started) return;
    S.started = true;
    S.code = code;
    const auth = window.ClioAuth;
    if (auth && auth.grantTeacher) auth.grantTeacher();
    if (auth && auth.storeTeacherCode) auth.storeTeacherCode(code);
    $('#resp-lock').hidden = true;
    $('#resp-app').hidden = false;
    if (!window.crypto || !crypto.subtle) {
      $('#resp-conn-text').textContent = 'Ce navigateur ne permet pas le déchiffrement des réponses.';
      return;
    }
    const saved = readRecord();
    if (!(saved && await useRecord(saved))) await createRecord();
    else publishKeyAll();
    startPubNub();
    publishKeyPubNub();
    setInterval(() => publishKeyPubNub(true), 240000);
    connect();
    bindUi();
    renderAll();
  }

  function bindLock() {
    const form = $('#resp-lock-form');
    const msg = $('#resp-lock-msg');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#resp-code').value.trim();
      if (!code) return;
      msg.textContent = 'Vérification…';
      const auth = window.ClioAuth;
      if (!auth) { msg.textContent = 'Vérification impossible sur cette page.'; return; }
      const remaining = auth.lockRemaining ? auth.lockRemaining('clio.teacher.lock') : 0;
      if (remaining > 0) { msg.textContent = auth.lockMessage ? auth.lockMessage(remaining) : 'Trop d’essais.'; return; }
      let ok = false;
      try { ok = await auth.checkTeacherCode(code); } catch (err) { ok = false; }
      if (!ok) {
        msg.textContent = 'Code incorrect.';
        if (auth.lockFail) auth.lockFail('clio.teacher.lock');
        return;
      }
      if (auth.lockReset) auth.lockReset('clio.teacher.lock');
      msg.textContent = '';
      start(code);
    });
    const auth = window.ClioAuth;
    if (auth && auth.teacherAuthed()) {
      const code = auth.teacherCode ? auth.teacherCode() : '';
      if (code) start(code);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindLock);
  else bindLock();
})();
