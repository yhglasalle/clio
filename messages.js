/* ============================================================
   Clio — Messages privés lou <-> professeur
   Chiffrés de bout en bout : la clé est dérivée du code secret
   partagé (PBKDF2 + AES-GCM). Le canal public ne transporte
   que du texte chiffré. Onglet visible seulement après le
   code professeur dans le panneau d'accès.
   ============================================================ */
window.KleoMessages = (() => {
  'use strict';
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const ROOT = 'clio/msg/v1/';
  let role = 'lou', key = null, mine = [], theirs = [], clients = [], mounted = false;
  const $ = (s) => document.querySelector(s);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  async function derive(code) {
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('clio-messages-prives'), iterations: 210000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(list) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(list)));
    return JSON.stringify({ iv: b64(iv), ct: b64(ct) });
  }
  async function unseal(payload) {
    const o = JSON.parse(payload);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
    const list = JSON.parse(dec.decode(pt));
    return Array.isArray(list) ? list.filter((m) => m && typeof m.t === 'string' && Number.isFinite(m.at)).slice(-50) : [];
  }
  function render() {
    const box = $('#msg-list'); if (!box) return;
    const all = [...mine.map((m) => ({ ...m, me: true })), ...theirs.map((m) => ({ ...m, me: false }))]
      .sort((a, b) => a.at - b.at);
    box.innerHTML = all.length ? all.map((m) =>
      '<div class="msg-bubble ' + (m.me ? 'is-me' : 'is-them') + '">' + esc(m.t) +
      '<span class="msg-when">' + new Date(m.at).toLocaleString('fr-FR') + '</span></div>').join('')
      : '<p class="meta">Aucun message pour le moment.</p>';
    box.scrollTop = box.scrollHeight;
  }
  async function publish() {
    if (!key) return;
    const payload = await seal(mine.slice(-50));
    clients.forEach((c) => { if (c.connected) c.publish(ROOT + role, payload, { qos: 1, retain: true }); });
  }
  async function open() {
    const code = ($('#msg-code')?.value || '').trim();
    const err = $('#msg-err');
    if (code.length < 6) { if (err) err.textContent = 'Code trop court : 6 caractères minimum, et le même pour vous deux.'; return; }
    key = await derive(code);
    $('#msg-lock').hidden = true;
    $('#msg-chat').hidden = false;
    render();
    const other = role === 'lou' ? 'prof' : 'lou';
    BROKERS.forEach((url) => {
      let c;
      try { c = mqtt.connect(url, { clientId: 'clio-msg-' + Math.random().toString(16).slice(2), clean: true, reconnectPeriod: 5000 }); } catch (e) { return; }
      clients.push(c);
      c.on('connect', () => {
        c.subscribe(ROOT + other, { qos: 1 });
        const st = $('#msg-state'); if (st) st.textContent = 'Connecté. Les messages arrivent tout seuls.';
        publish();
      });
      c.on('message', async (topic, payload) => {
        if (topic !== ROOT + other) return;
        try {
          const list = await unseal(String(payload));
          if (list.length >= theirs.length) { theirs = list; render(); }
        } catch (e) {
          const st = $('#msg-state');
          if (st) st.textContent = 'Messages reçus mais illisibles : vérifiez que vous utilisez bien le même code.';
        }
      });
      c.on('error', () => {});
    });
  }
  function mount() {
    if (mounted) return;
    mounted = true;
    document.querySelectorAll('[data-msg-role]').forEach((b) => {
      b.addEventListener('click', () => {
        role = b.dataset.msgRole;
        document.querySelectorAll('[data-msg-role]').forEach((x) => x.classList.toggle('is-on', x === b));
      });
    });
    $('#msg-open')?.addEventListener('click', open);
    $('#msg-code')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    $('#msg-send')?.addEventListener('click', async () => {
      const txt = $('#msg-txt');
      const t = (txt?.value || '').trim();
      if (!t || !key) return;
      mine.push({ t: t.slice(0, 2000), at: Date.now() });
      mine = mine.slice(-50);
      txt.value = '';
      render();
      await publish();
    });
  }
  return { show: mount };
})();
