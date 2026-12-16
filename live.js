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
  /* Code professeur : empreinte SHA-256 via clio-auth.js (chargé avant).
     checkTeacherCode est asynchrone et renvoie une promesse de booléen. */
  const AUTH = window.ClioAuth || null;
  const checkTeacherCode = (value) => (AUTH ? AUTH.checkTeacherCode(value) : Promise.resolve(false));
  const teacherAuthed = () => !!(AUTH && AUTH.teacherAuthed());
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
    return teacherAuthed();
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

  /* Messages du serveur de classe : on ne garde que les champs attendus,
     avec des types et des tailles bornés. Un message forgé ou abîmé est
     ignoré au lieu de casser l'affichage des élèves. */
  /* Tampon ISO parsable, ni absent ni dans un futur lointain : sinon un
     message forgé verrouillerait l'état pour les messages légitimes. */
  const cleanStamp = (v) => {
    if (typeof v !== 'string' || v.length > 40) return null;
    const t = Date.parse(v);
    if (!Number.isFinite(t) || t > Date.now() + 86400000) return null;
    return v;
  };
  function cleanStudents(data) {
    const out = { levels: {}, experiences: {}, updatedAt: cleanStamp(data.updatedAt) };
    const levels = AUTH && AUTH.isPlain(data.levels) ? data.levels : {};
    Object.entries(levels).slice(0, 40).forEach(([id, v]) => {
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || !(AUTH && AUTH.isPlain(v))) return;
      out.levels[id] = { open: v.open !== false, label: AUTH.str(v.label, 60) };
    });
    const exps = AUTH && AUTH.isPlain(data.experiences) ? data.experiences : {};
    Object.entries(exps).slice(0, 100).forEach(([id, v]) => {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !(AUTH && AUTH.isPlain(v))) return;
      out.experiences[id] = { visible: v.visible !== false };
    });
    return out;
  }

  function handleMessage(topic, payload) {
    const data = AUTH ? AUTH.parseBounded(payload, 524288) : null;
    if (!data) return;
    if (topic === TEXTS_TOPIC) {
      const at = cleanStamp(data.__at);
      if (!at && state.textsAt) return;
      if (state.textsAt && at && at < state.textsAt) return;
      const texts = AUTH.cleanTextMap(data, 400, 4000);
      if (typeof data.__sort_extra === 'string') texts.__sort_extra = data.__sort_extra.slice(0, 65536);
      if (at) texts.__at = at;
      state.textsAt = at || state.textsAt;
      state.texts = texts;
      emit();
      return;
    }
    if (topic === STUDENTS_TOPIC) {
      const clean = cleanStudents(data);
      if (!clean.updatedAt && state.students?.updatedAt) return;
      if (state.students && !newer(clean.updatedAt, state.students.updatedAt)) return;
      state.students = clean;
      emit();
      return;
    }
    if (topic.startsWith(PROJECT_PREFIX)) {
      const id = topic.slice(PROJECT_PREFIX.length);
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || typeof data.open !== 'boolean') return;
      const cur = state.projects[id];
      const at = cleanStamp(data.updatedAt);
      if (!at && cur?.updatedAt) return;
      if (cur && !newer(at, cur.updatedAt)) return;
      if (!cur && Object.keys(state.projects).length >= 100) return;
      /* Ouverture par classe : { '3e-c': true, '3e-d': false }.
         Absent = ouverte pour toutes les classes. */
      let classes = null;
      if (AUTH && AUTH.isPlain(data.classes)) {
        classes = {};
        Object.entries(data.classes).slice(0, 40).forEach(([cid, v]) => {
          if (/^[A-Za-z0-9_-]{1,32}$/.test(cid) && typeof v === 'boolean') classes[cid] = v;
        });
        if (!Object.keys(classes).length) classes = null;
      }
      state.projects[id] = { open: data.open, classes, updatedAt: at };
      emit();
      return;
    }
    if (topic !== GATE_TOPIC) return;
    if (typeof data.open !== 'boolean') return;
    const at = cleanStamp(data.updatedAt);
    if (!at && state.known && state.updatedAt && !state.defaulted) return;
    if (state.known && state.updatedAt && !state.defaulted && !newer(at, state.updatedAt)) return;
    state.open = data.open;
    state.updatedAt = at || new Date().toISOString();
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

  function publishProjectGate(projectId, open, classes, cb) {
    if (typeof classes === 'function') { cb = classes; classes = null; }
    connect((ok) => {
      if (!ok) { cb?.(new Error('Connexion au serveur de classe impossible.')); return; }
      const updatedAt = new Date().toISOString();
      const payload = { open, updatedAt };
      if (classes && Object.keys(classes).length) payload.classes = classes;
      publishAll(PROJECT_PREFIX + String(projectId), JSON.stringify(payload), (err) => {
        if (!err) {
          state.projects[projectId] = { open, classes: payload.classes || null, updatedAt };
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
    const cleanCode = String(code || '').toUpperCase();
    if (!/^[A-Z0-9-]{4,16}$/.test(cleanCode)) { cb?.(null); return; }
    connect((ok) => {
      if (!ok) { cb?.(null); return; }
      const topic = SESSION_PREFIX + cleanCode;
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
        const data = AUTH ? AUTH.parseBounded(payload, 1048576) : null;
        if (data && data.liveCode === cleanCode && Array.isArray(data.pages) && data.pages.length <= 100
          && data.pages.every((pg) => AUTH.isPlain(pg))) finish(data);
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
    teacherAuthed,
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
