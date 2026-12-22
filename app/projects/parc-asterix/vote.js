/* ============================================================
   Vote en direct du débat — MQTT public, sans serveur
   Un message retenu par électeur : .../vote/<code>/vote/<id>
   Le tableau professeur s'abonne à .../vote/<code>/vote/+
   ============================================================ */
(function () {
  'use strict';

  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const ROOT = 'clio/parc-asterix/debat/v1/';
  const CHOICES = ['oui', 'non', 'abstention'];
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const VOTER_KEY = 'clio_parc_voter_id';

  function cleanCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  }

  function randomCode() {
    const bytes = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < 4; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes).map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  }

  function voterId() {
    let id = '';
    try { id = localStorage.getItem(VOTER_KEY) || ''; } catch (e) {}
    if (!/^[a-z0-9]{8,32}$/.test(id)) {
      id = '';
      const bytes = new Uint8Array(12);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
      else for (let i = 0; i < 12; i += 1) bytes[i] = Math.floor(Math.random() * 256);
      id = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem(VOTER_KEY, id); } catch (e) {}
    }
    return id;
  }

  function available() { return typeof window.mqtt !== 'undefined' && typeof window.mqtt.connect === 'function'; }

  /* -------- Élève : envoyer son vote -------- */
  function cast(code, choice, done) {
    const c = cleanCode(code);
    if (!/^[A-Z0-9]{4}$/.test(c)) { done && done({ ok: false, error: 'code' }); return; }
    if (!CHOICES.includes(choice)) { done && done({ ok: false, error: 'choice' }); return; }
    if (!available()) { done && done({ ok: false, error: 'mqtt' }); return; }

    const id = voterId();
    const topic = ROOT + c + '/vote/' + id;
    const payload = JSON.stringify({ choice, at: Date.now() });
    const clients = [];
    let finished = false;

    function finish(res) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      setTimeout(() => { clients.forEach((cl) => { try { cl.end(true); } catch (e) {} }); }, 700);
      done && done(res);
    }

    const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), 9500);

    BROKERS.forEach((url) => {
      let cl;
      try {
        cl = window.mqtt.connect(url, {
          clientId: 'clio-parc-vote-' + Math.random().toString(16).slice(2, 12),
          clean: true,
          connectTimeout: 6500,
          reconnectPeriod: 0
        });
      } catch (e) { return; }
      clients.push(cl);
      cl.on('connect', () => {
        try {
          cl.publish(topic, payload, { qos: 1, retain: true }, (err) => {
            if (!err) finish({ ok: true, choice, at: JSON.parse(payload).at });
          });
        } catch (e) {}
      });
      cl.on('error', () => {});
      cl.on('close', () => {});
    });
  }

  /* -------- Professeur : écouter les votes -------- */
  let teacherClients = [];
  let teacherStopped = true;

  function stopTeacher() {
    teacherStopped = true;
    teacherClients.forEach((cl) => { try { cl.end(true); } catch (e) {} });
    teacherClients = [];
  }

  function connectTeacher(code, onUpdate) {
    stopTeacher();
    const c = cleanCode(code);
    teacherStopped = false;
    if (!/^[A-Z0-9]{4}$/.test(c)) return { stop: stopTeacher, getVotes: () => ({}) };
    const votes = {};
    let connectedCount = 0;
    let status = 'connecting';
    let offlineTimer = null;

    function emit() {
      if (teacherStopped) return;
      onUpdate && onUpdate({ status, votes: Object.assign({}, votes), count: Object.keys(votes).length, connected: connectedCount });
    }
    function setStatus(next) {
      if (teacherStopped) return;
      status = next;
      emit();
    }
    function scheduleOfflineCheck() {
      clearTimeout(offlineTimer);
      offlineTimer = setTimeout(() => {
        if (teacherStopped) return;
        if (connectedCount === 0) setStatus('offline');
      }, 6500);
    }

    if (!available()) { status = 'offline'; setTimeout(emit, 0); return { stop: stopTeacher, getVotes: () => votes }; }

    BROKERS.forEach((url) => {
      let cl;
      try {
        cl = window.mqtt.connect(url, {
          clientId: 'clio-parc-board-' + Math.random().toString(16).slice(2, 12),
          clean: true,
          connectTimeout: 6500,
          reconnectPeriod: 3500
        });
      } catch (e) { return; }
      teacherClients.push(cl);
      cl.on('connect', () => {
        if (teacherStopped) return;
        connectedCount += 1;
        clearTimeout(offlineTimer);
        try { cl.subscribe(ROOT + c + '/vote/+', { qos: 1 }); } catch (e) {}
        setStatus('online');
      });
      cl.on('message', (topic, buf) => {
        if (teacherStopped) return;
        try {
          if (!topic.startsWith(ROOT + c + '/vote/')) return;
          const id = topic.slice((ROOT + c + '/vote/').length);
          if (!/^[a-z0-9]{8,32}$/.test(id)) return;
          const raw = String(buf && buf.toString ? buf.toString() : '').slice(0, 200);
          const data = JSON.parse(raw);
          if (!data || !CHOICES.includes(data.choice) || typeof data.at !== 'number' || !isFinite(data.at)) return;
          const prev = votes[id];
          if (prev && data.at < prev.at) return;
          votes[id] = { choice: data.choice, at: data.at };
          emit();
        } catch (e) {}
      });
      cl.on('close', () => {
        if (teacherStopped) return;
        connectedCount = Math.max(0, connectedCount - 1);
        if (connectedCount === 0) { setStatus('connecting'); scheduleOfflineCheck(); }
      });
      cl.on('error', () => {});
    });

    setTimeout(emit, 0);
    return { stop: stopTeacher, getVotes: () => Object.assign({}, votes) };
  }

  window.ParcVote = { cleanCode, randomCode, voterId, cast, connectTeacher, stopTeacher, available, CHOICES };
})();
