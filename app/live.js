/* ============================================================
   Kléo — accès de classe : porte, QR et séance en direct
   Broker public MQTT, sans serveur.
   ============================================================ */
window.KleoLive = (() => {
  'use strict';

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'kleo/live/7d3f9a1c';
  const GATE_TOPIC = ROOT + '/gate';
  const SESSION_PREFIX = ROOT + '/session/';
  const PROJECT_PREFIX = ROOT + '/project/';
  const TEXTS_TOPIC = ROOT + '/texts';
  const STUDENTS_TOPIC = ROOT + '/students/v1';
  const TEACHER_HASH = '49a796ba';
  function codeHash(value) {
    let h = 0x811c9dc5;
    const str = String(value == null ? '' : value).trim();
    for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  const checkTeacherCode = (value) => codeHash(value) === TEACHER_HASH;
  const APP_URL = location.protocol === 'file:'
    ? 'https://yhglasalle.github.io/clio/'
    : location.href.split('#')[0];

  const $ = (s, r = document) => r.querySelector(s);
  const state = { open: true, updatedAt: null, known: false, projects: {}, texts: null, students: null };
  const listeners = new Set();

  let client = null;
  let connected = false;
  let connectWaiters = [];
  let joining = false;

  const isProf = () => {
    if (/^#\/(prof|correction)/.test(location.hash)) return true;
    try { return sessionStorage.getItem('kleo_teacher') === '1'; } catch (e) { return false; }
  };
  const randomCode = (n = 5) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    const bytes = new Uint8Array(n);
    (crypto.getRandomValues ? crypto.getRandomValues(bytes) : bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 255); }));
    for (let i = 0; i < n; i++) out += chars[bytes[i] % chars.length];
    return out;
  };

  function emit() {
    listeners.forEach((cb) => { try { cb({ ...state }); } catch (e) {} });
  }

  /* Plusieurs serveurs publics en parallèle : si l'un tombe, les autres
     prennent le relais. Le prof publie sur tous ; les élèves écoutent tous
     et gardent l'état le plus récent. */
  const SUBS = [GATE_TOPIC, PROJECT_PREFIX + '+', TEXTS_TOPIC, STUDENTS_TOPIC];
  const clients = [];
  let started = false;
  let defaultTimer = null;
  const live = () => clients.filter((c) => c.connected);
  const newer = (a, b) => !b || !a || String(a) >= String(b);

  function handleMessage(topic, payload) {
    let data;
    try { data = JSON.parse(payload.toString()); } catch (e) { return; }
    if (topic === TEXTS_TOPIC) {
      if (!data || typeof data !== 'object') return;
      if (state.textsAt && data.__at && String(data.__at) < String(state.textsAt)) return;
      state.textsAt = data.__at || state.textsAt;
      state.texts = data;
      emit();
      return;
    }
    if (topic === STUDENTS_TOPIC) {
      if (!data || typeof data !== 'object') return;
      if (state.students && !newer(data.updatedAt, state.students.updatedAt)) return;
      state.students = data;
      emit();
      return;
    }
    if (topic.startsWith(PROJECT_PREFIX)) {
      const id = topic.slice(PROJECT_PREFIX.length);
      const cur = state.projects[id];
      if (cur && !newer(data.updatedAt, cur.updatedAt)) return;
      state.projects[id] = { open: !!data.open, updatedAt: data.updatedAt || null };
      emit();
      return;
    }
    if (topic !== GATE_TOPIC) return;
    if (state.known && state.updatedAt && !state.defaulted && !newer(data.updatedAt, state.updatedAt)) return;
    state.open = !!data.open;
    state.updatedAt = data.updatedAt || new Date().toISOString();
    state.known = true;
    state.defaulted = false;
    state.offline = false;
    emit();
    applyGate();
  }

  function onAnyConnect(c) {
    connected = true;
    client = c;
    SUBS.forEach((t) => c.subscribe(t, { qos: 1 }));
    if (!defaultTimer) {
      // Aucun état publié sur les serveurs joignables : accès ouvert par défaut.
      defaultTimer = setTimeout(() => {
        if (!state.known) { state.known = true; state.open = true; state.defaulted = true; state.offline = false; emit(); applyGate(); }
      }, 3000);
    }
    if (isProf()) setTimeout(() => healBroker(c), 3500);
    const ws = connectWaiters; connectWaiters = [];
    ws.forEach((w) => w?.(true));
  }

  /* Le prof recopie l'état connu sur un serveur qui vient de (re)connecter. */
  function healBroker(c) {
    if (!c.connected) return;
    const pub = (t, obj) => { try { c.publish(t, JSON.stringify(obj), { qos: 1, retain: true }); } catch (e) {} };
    if (state.known && !state.defaulted && state.updatedAt) pub(GATE_TOPIC, { open: state.open, updatedAt: state.updatedAt });
    Object.keys(state.projects).forEach((id) => { const p = state.projects[id]; if (p && p.updatedAt) pub(PROJECT_PREFIX + id, p); });
    if (state.texts && Object.keys(state.texts).length) pub(TEXTS_TOPIC, state.texts);
    if (state.students) pub(STUDENTS_TOPIC, state.students);
  }

  function connect(cb) {
    if (typeof mqtt === 'undefined') { cb?.(false); return; }
    if (live().length) { cb?.(true); return; }
    if (cb) {
      connectWaiters.push(cb);
      setTimeout(() => {
        const i = connectWaiters.indexOf(cb);
        if (i >= 0) { connectWaiters.splice(i, 1); cb(live().length > 0); }
      }, 7000);
    }
    if (started) return;
    started = true;
    BROKERS.forEach((url) => {
      let c;
      try {
        c = mqtt.connect(url, {
          clientId: 'kleo-' + Math.random().toString(16).slice(2),
          clean: true,
          connectTimeout: 6000,
          reconnectPeriod: 5000
        });
      } catch (e) { return; }
      clients.push(c);
      c.on('connect', () => onAnyConnect(c));
      c.on('message', handleMessage);
      c.on('close', () => { connected = live().length > 0; if (client === c) client = live()[0] || null; });
      c.on('error', () => {});
    });
  }

  /* Publie sur tous les serveurs joignables ; réussite si au moins un accepte. */
  function publishAll(topic, payload, cb) {
    const targets = live();
    if (!targets.length) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
    let left = targets.length, ok = false, lastErr = null;
    targets.forEach((c) => {
      c.publish(topic, payload, { qos: 1, retain: true }, (err) => {
        if (err) lastErr = err; else ok = true;
        if (--left === 0) cb?.(ok ? null : lastErr);
      });
    });
  }

  function onGate(cb) {
    listeners.add(cb);
    cb({ ...state });
    return () => listeners.delete(cb);
  }

  function publishGate(open, cb) {
    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const updatedAt = new Date().toISOString();
      publishAll(GATE_TOPIC, JSON.stringify({ open, updatedAt }), (err) => {
        if (!err) {
          state.open = open;
          state.updatedAt = updatedAt;
          state.known = true;
          emit();
          applyGate();
        }
        cb?.(err || null);
      });
    });
  }

  function publishProjectGate(projectId, open, cb) {
    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const updatedAt = new Date().toISOString();
      publishAll(PROJECT_PREFIX + String(projectId), JSON.stringify({ open, updatedAt }), (err) => {
        if (!err) {
          state.projects[projectId] = { open, updatedAt };
          emit();
        }
        cb?.(err || null);
      });
    });
  }

  function publishTexts(texts, cb) {
    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const stamped = { ...(texts || {}), __at: new Date().toISOString() };
      publishAll(TEXTS_TOPIC, JSON.stringify(stamped), (err) => {
        if (!err) { state.texts = stamped; state.textsAt = stamped.__at; emit(); }
        cb?.(err || null);
      });
    });
  }

  function publishStudents(manifest, cb) {
    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const payload = { ...(manifest || {}), updatedAt: new Date().toISOString() };
      publishAll(STUDENTS_TOPIC, JSON.stringify(payload), (err) => {
        if (!err) { state.students = payload; emit(); }
        cb?.(err || null);
      });
    });
  }

  function onStudents(cb) {
    listeners.add(cb);
    cb({ ...state });
    return () => listeners.delete(cb);
  }

  function studentsState() {
    return state.students;
  }

  function projectState(projectId) {
    return state.projects[projectId] || null;
  }

  function publishSession(session, code, cb) {    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const payload = JSON.stringify({ ...session, liveCode: code, publishedAt: new Date().toISOString() });
      publishAll(SESSION_PREFIX + code, payload, (err) => cb?.(err || null));
    });
  }

  function fetchSession(code, cb) {
    connect((ok) => {
      if (!ok) { cb?.(null); return; }
      const topic = SESSION_PREFIX + String(code || '').toUpperCase();
      const targets = live();
      let done = false;
      let pending = targets.length;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        targets.forEach((c) => { c.removeListener('message', handler); try { c.unsubscribe(topic); } catch (e) {} });
        cb?.(value);
      };
      const handler = (t, payload) => {
        if (t !== topic) return;
        try {
          const data = JSON.parse(payload.toString());
          if (data && Array.isArray(data.pages)) finish(data);
        } catch (e) {}
      };
      const timer = setTimeout(() => finish(null), 6000);
      targets.forEach((c) => {
        c.on('message', handler);
        c.subscribe(topic, { qos: 1 }, (err) => { if (err && --pending === 0) finish(null); });
      });
    });
  }

  function makeQR(el, text, size = 220) {
    if (!el) return false;
    el.innerHTML = '';
    if (typeof QRCode === 'undefined') { el.textContent = text; return false; }
    try {
      new QRCode(el, {
        text,
        width: size,
        height: size,
        colorDark: '#152420',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel ? QRCode.CorrectLevel.M : 0
      });
      return true;
    } catch (e) {
      el.textContent = 'Lien trop long pour un QR.';
      return false;
    }
  }

  /* ------------------------------------------------------------
     Écran d'accès (élèves)
     ------------------------------------------------------------ */
  function showGate() {
    const el = $('#gate-screen');
    if (!el) return;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.remove('is-hidden'));
  }

  function hideGate() {
    const el = $('#gate-screen');
    if (!el) return;
    el.classList.add('is-hidden');
    setTimeout(() => { if (el.classList.contains('is-hidden')) el.hidden = true; }, 320);
  }

  function setGateContent(mode) {
    const title = $('#gate-title');
    const text = $('#gate-text');
    const actions = $('#gate-actions');
    const icon = $('#gate-icon');
    if (!title || !text || !actions) return;
    if (mode === 'loading') {
      icon?.classList.add('is-loading');
      title.textContent = 'Vérification de l’accès…';
      text.textContent = 'Connexion au panneau du professeur.';
      actions.innerHTML = '<span class="gate-loader" aria-hidden="true"></span>';
    } else if (mode === 'join') {
      icon?.classList.remove('is-loading');
      title.textContent = 'Chargement de la séance…';
      text.textContent = 'Récupération de la séance publiée par le professeur.';
      actions.innerHTML = '<span class="gate-loader" aria-hidden="true"></span>';
    } else if (mode === 'offline') {
      icon?.classList.remove('is-loading');
      title.textContent = 'Connexion impossible';
      text.textContent = "Impossible de joindre la classe. Vérifie le réseau, puis réessaie.";
      actions.innerHTML = '<button class="btn btn-cream" onclick="location.reload()">Réessayer</button>';
    } else {
      icon?.classList.remove('is-loading');
      title.textContent = 'Séance fermée';
      text.textContent = 'Le professeur n’a pas ouvert l’accès pour le moment. Revenez quand il l’ouvrira, ou demandez-lui d’ouvrir la séance.';
      actions.innerHTML = '<button class="btn btn-cream" onclick="location.reload()">Réessayer</button>';
    }
  }

  function showClosed(title, text) {
    const t = $('#gate-title');
    const p = $('#gate-text');
    const a = $('#gate-actions');
    const i = $('#gate-icon');
    if (i) i.classList.remove('is-loading');
    if (t) t.textContent = title || 'Accès fermé';
    if (p) p.textContent = text || "Le professeur n'a pas ouvert cet accès.";
    if (a) a.innerHTML = '<button class="btn btn-cream" onclick="location.reload()">Réessayer</button>';
    showGate();
  }

  function applyGate() {
    if (isProf()) { hideGate(); return; }
    if (state.known && !state.open) { setGateContent(state.offline ? 'offline' : 'closed'); showGate(); return; }
    if (joining) { setGateContent('join'); showGate(); return; }
    if (!state.known) { setGateContent('loading'); showGate(); return; }
    hideGate();
  }

  function startGate() {
    connect();
    if (isProf()) {
      const el = $('#gate-screen');
      if (el) { el.hidden = true; el.classList.add('is-hidden'); }
    } else {
      setGateContent('loading');
      showGate();
      setTimeout(() => {
        if (!state.known) { state.known = true; state.open = false; state.offline = true; emit(); applyGate(); }
      }, 10000);
    }
    window.addEventListener('hashchange', applyGate);
    applyGate();
  }

  function beginJoin() { joining = true; applyGate(); }
  function endJoin() { joining = false; applyGate(); }

  window.addEventListener('load', startGate);

  return {
    checkTeacherCode,
    APP_URL,
    gateState: () => ({ ...state }),
    onGate,
    publishGate,
    publishProjectGate,
    projectState,
    publishTexts,
    publishStudents,
    onStudents,
    studentsState,
    texts: () => state.texts || {},
    publishSession,
    fetchSession,
    makeQR,
    randomCode,
    joinURL: (code) => `${APP_URL}#/join/${code}`,
    applyGate,
    showClosed,
    beginJoin,
    endJoin,
    isProf
  };
})();
