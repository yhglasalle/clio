/* ============================================================
   Clio — espace Correction (professeur)
   Rassemble les copies envoyées par les activités, par activité
   et par code de session. Les notes sont enregistrées dans la base
   (à côté des copies) : elles suivent le professeur sur tous ses
   appareils.
   ============================================================ */
window.KleoCorrection = (() => {
  'use strict';

  const DB = 'https://sync-3626f-default-rtdb.europe-west1.firebasedatabase.app';
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  const HISTORY_KEY = 'clio_session_history';
  const POLL_MS = 20000;

  const D = window.KleoData;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pts = (v) => Number(v || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const nl2br = (v) => esc(v).replace(/\n/g, '<br>');

  const st = {
    mounted: false,
    kits: {},          // projectId -> kit chargé (contenu de l'activité)
    sessions: {},      // projectId -> { code: { meta, copies, grades } }
    loading: false,
    loaded: false,
    error: '',
    pid: null,
    code: null,
    copyId: null,
    timer: null,
    saveTimers: {},
    saving: {},        // copyKey -> 'saving' | 'saved' | 'error'
    localGrades: {},   // copyKey -> grades en cours d'édition (prioritaires sur la base)
    pendingImport: '',
    view: 'copies',    // 'copies' | 'bareme'
    showHidden: false, // copies masquees (anciennes) visibles ?
    listPinned: false, // volet liste rouvert pendant une correction
    bareme: {},        // projectId -> brouillon du barème
    baremeSaving: '',
    returnComments: {}, // copyKey -> message du professeur pour l'élève
    returned: {}        // copyKey -> { at, total, max, note } dernier envoi de copie corrigée
  };
  try { st.returned = JSON.parse(localStorage.getItem('clio.parc.corr.returns.v1') || '{}') || {}; } catch (e) { st.returned = {}; }

  const copyKey = (pid, code, id) => pid + '|' + code + '|' + id;
  const HIDDEN_KEY = 'clio_hidden_copies';
  function hiddenMap() {
    try { const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function isHidden(key) { return !!hiddenMap()[key]; }
  function hideKeys(keys) {
    const h = hiddenMap();
    keys.forEach((k) => { h[k] = Date.now(); });
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(h)); } catch (e) {}
  }
  function unhideKeys(keys) {
    const h = hiddenMap();
    keys.forEach((k) => { delete h[k]; });
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(h)); } catch (e) {}
  }
  /* Copies recues avant cette date : masquees par defaut (demande du
     16 decembre 2026, elles ne sont pas supprimees). Le bouton
     « Afficher les copies masquees » les fait reapparaitre. */
  const HIDE_BEFORE = Date.parse('2026-12-16T15:31:00+01:00');
  function copyHidden(pid, code, id, payload) {
    if (st.showHidden) return false;
    if (isHidden(copyKey(pid, code, id))) return true;
    const at = Date.parse(payload?.at || payload?.submittedAt || '');
    return Number.isFinite(at) && at < HIDE_BEFORE;
  }
  function hiddenCount() {
    let n = 0;
    withCopies().forEach((p) => Object.entries(st.sessions[p.id] || {}).forEach(([code, s]) => {
      Object.entries(s.copies || {}).forEach(([id, payload]) => {
        const at = Date.parse(payload?.at || payload?.submittedAt || '');
        if (isHidden(copyKey(p.id, code, id)) || (Number.isFinite(at) && at < HIDE_BEFORE)) n += 1;
      });
    }));
    return n;
  }
  /* Volet de gauche : il glisse hors ecran quand une copie est ouverte. */
  function syncFocus() {
    const screen = $('#screen-correction');
    const focus = !!(st.copyId && !st.listPinned && st.view === 'copies');
    if (screen) screen.classList.toggle('is-corr-focus', focus);
    const btn = $('#corr-list-toggle');
    if (btn) {
      btn.hidden = !st.copyId;
      btn.textContent = focus ? '☰ Liste des copies' : 'Masquer la liste';
    }
  }

  async function deleteAllCopies() {
    const keys = [];
    let denied = 0;
    for (const project of withCopies()) {
      const codes = new Set(Object.keys(st.sessions[project.id] || {}));
      try {
        const index = (await getJson(project.copies.root + '/index')) || {};
        Object.keys(index).forEach((c) => codes.add(c));
      } catch (e) {}
      for (const code of codes) {
        const copies = st.sessions[project.id]?.[code]?.copies || {};
        Object.keys(copies).forEach((id) => keys.push(copyKey(project.id, code, id)));
        try {
          await delJson(project.copies.root + '/sessions/' + code + '/copies');
          try { await delJson(project.copies.root + '/sessions/' + code + '/grades'); } catch (e) {}
        } catch (e) {
          if (String(e.message).indexOf('401') >= 0) denied += 1;
          else throw e;
        }
      }
    }
    return { keys, denied };
  }

  async function deleteCopy(pid, code, id) {
    const project = projectById(pid);
    if (!project || !project.copies) throw new Error('projet');
    if (project.copies.kind === 'asterix') {
      const sess = st.sessions[pid]?.[code];
      if (sess) { if (sess.copies) delete sess.copies[id]; if (sess.grades) delete sess.grades[id]; }
      saveLocalBackup();
      return;
    }
    await delJson(project.copies.root + '/sessions/' + code + '/copies/' + id);
    try { await delJson(project.copies.root + '/sessions/' + code + '/grades/' + id); } catch (e) {}
    const sess = st.sessions[pid]?.[code];
    if (sess) { if (sess.copies) delete sess.copies[id]; if (sess.grades) delete sess.grades[id]; }
    const k = copyKey(pid, code, id);
    delete st.localGrades[k];
    delete st.saving[k];
  }
  const projects = () => (D.PROJECTS || []);
  const projectById = (id) => projects().find((p) => p.id === id);
  const withCopies = () => projects().filter((p) => p.copies);

  function toast(msg) {
    if (window.KleoToast) window.KleoToast(msg);
  }

  /* ---------------- Base ---------------- */
  const encPath = (path) => String(path).split('/').map(encodeURIComponent).join('/');
  async function getJson(path) {
    const r = await fetch(DB + '/' + encPath(path) + '.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function putJson(path, value) {
    const r = await fetch(DB + '/' + encPath(path) + '.json', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function delJson(path) {
    const r = await fetch(DB + '/' + encPath(path) + '.json', { method: 'DELETE' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  function sessionHistory() {
    try { const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function rememberSession(projectId, code) {
    const h = sessionHistory();
    const list = Array.isArray(h[projectId]) ? h[projectId] : [];
    if (!list.includes(code)) list.push(code);
    h[projectId] = list;
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
  }

  /** Enregistre un code de session créé dans le Panneau (méta + index). */
  async function registerSession(project, code) {
    rememberSession(project.id, code);
    if (!project.copies) return;
    if (project.copies.kind === 'asterix') {
      try { if (window.KleoParcCorrection && KleoParcCorrection.setActiveSession) KleoParcCorrection.setActiveSession(code); } catch (e) {}
      return;
    }
    try {
      await putJson(project.copies.root + '/index/' + code, { createdAt: Date.now(), app: 'clio', project: project.id });
    } catch (e) { /* l'historique local suffit sur cet appareil */ }
  }

  function loadAsterixSessions(project) {
    const out = {};
    let list = [];
    try { list = window.KleoParcCorrection ? KleoParcCorrection.copies() : []; } catch (e) { list = []; }
    list.forEach((c) => {
      const code = /^[A-Za-z0-9-]{4,16}$/.test(c.session || '') ? c.session : 'DIRECT';
      const copyId = c.id + '-' + c.activity;
      const at = Number(c.at) || Date.now();
      const cur = out[code] || (out[code] = { meta: { createdAt: at, app: 'clio', project: project.id }, copies: {}, grades: {} });
      if (!cur.meta.createdAt || at < cur.meta.createdAt) cur.meta.createdAt = at;
      cur.copies[copyId] = { v: 1, id: copyId, at, session: code, name: c.name, activity: c.activity, device: c.id, data: c.data };
    });
    const current = (function () { try { return JSON.parse(localStorage.getItem('clio_enquete_sessions') || '{}')[project.id] || ''; } catch (e) { return ''; } })();
    const codes = new Set([current].concat(sessionHistory()[project.id] || []));
    codes.forEach((code) => { if (/^[A-Za-z0-9-]{4,16}$/.test(code) && !out[code]) out[code] = { meta: { createdAt: Date.now(), app: 'clio', project: project.id }, copies: {}, grades: {} }; });
    Object.entries(out).forEach(([code, sess]) => {
      Object.keys(sess.copies).forEach((id) => {
        try {
          const g = window.KleoParcCorrection ? KleoParcCorrection.grade(code, id) : null;
          if (g) sess.grades[id] = g;
        } catch (e) {}
      });
    });
    return out;
  }

  async function loadProjectSessions(project) {
    if (project.copies && project.copies.kind === 'asterix') return loadAsterixSessions(project);
    const root = project.copies.root;
    let index = {};
    try { index = (await getJson(root + '/index')) || {}; } catch (e) { index = {}; }
    const codes = new Set(Object.keys(index).filter((c) => /^[A-Za-z0-9-]{4,16}$/.test(c)).slice(0, 100));
    (sessionHistory()[project.id] || []).forEach((c) => codes.add(c));
    try {
      const last = JSON.parse(localStorage.getItem('clio_enquete_sessions') || '{}')[project.id];
      if (last) codes.add(last);
    } catch (e) {}
    const out = {};
    await Promise.all(Array.from(codes).map(async (code) => {
      try {
        const data = await getJson(root + '/sessions/' + code);
        if (data) out[code] = { meta: data.meta || index[code] || {}, copies: data.copies || {}, grades: data.grades || {} };
      } catch (e) { /* session illisible : ignorée */ }
    }));
    return out;
  }

  /* ---- Sauvegarde locale des copies : le travail des élèves ne doit
     jamais disparaître. A chaque chargement reussi, une copie de
     secours est gardee sur cet appareil ; si la base renvoie moins de
     copies un jour (panne, effacement), celles de la sauvegarde sont
     remises dans la liste. La sauvegarde ne retrecit jamais. ---- */
  const BACKUP_KEY = 'clio_copies_backup_v1';
  function countCopies(sessions) {
    let n = 0;
    Object.values(sessions || {}).forEach((byCode) => Object.values(byCode || {}).forEach((s) => { n += Object.keys((s && s.copies) || {}).length; }));
    return n;
  }
  function readLocalBackup() {
    try { const v = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null'); return v && v.sessions ? v : null; } catch (e) { return null; }
  }
  function mergeLocalBackup() {
    const bak = readLocalBackup();
    if (!bak) return;
    Object.entries(bak.sessions).forEach(([pid, byCode]) => {
      st.sessions[pid] = st.sessions[pid] || {};
      Object.entries(byCode || {}).forEach(([code, s]) => {
        const cur = st.sessions[pid][code] || (st.sessions[pid][code] = { meta: s.meta || {}, copies: {}, grades: {} });
        cur.copies = cur.copies || {}; cur.grades = cur.grades || {};
        Object.entries(s.copies || {}).forEach(([id, payload]) => { if (!cur.copies[id]) cur.copies[id] = payload; });
        Object.entries(s.grades || {}).forEach(([id, g]) => { if (!cur.grades[id]) cur.grades[id] = g; });
      });
    });
  }
  function saveLocalBackup() {
    const n = countCopies(st.sessions);
    if (!n) return;
    const old = readLocalBackup();
    if (old && countCopies(old.sessions) > n) return;
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), sessions: st.sessions })); } catch (e) {}
  }
  function downloadBackup() {
    const bak = readLocalBackup();
    const data = bak && countCopies(bak.sessions) >= countCopies(st.sessions)
      ? bak : { at: Date.now(), sessions: st.sessions };
    const blob = new Blob([JSON.stringify({ sauvegarde_le: new Date(data.at).toISOString(), copies: countCopies(data.sessions), sessions: data.sessions }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sauvegarde-copies-clio-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Sauvegarde des copies téléchargée (' + countCopies(data.sessions) + ' copies).');
  }

  async function refresh(silent) {
    if (st.loading) return;
    st.loading = true;
    const before = openSignature();
    if (!silent) renderList();
    try {
      const results = await Promise.all(withCopies().map(async (p) => [p.id, await loadProjectSessions(p)]));
      results.forEach(([id, sessions]) => { st.sessions[id] = sessions; });
      mergeLocalBackup();
      saveLocalBackup();
      st.error = '';
    } catch (e) {
      st.error = 'Base injoignable. Vérifie la connexion.';
    }
    st.loading = false;
    st.loaded = true;
    if (!st.code) autoSelect();
    renderList();
    const sig = openSignature();
    if (!silent || (sig !== before && !isTyping())) renderView(true);
  }

  /** Empreinte de la copie ouverte : on ne redessine que si elle a changé. */
  function openSignature() {
    const s = st.sessions[st.pid]?.[st.code];
    if (!s || !st.copyId) return '';
    const local = st.localGrades[copyKey(st.pid, st.code, st.copyId)];
    return JSON.stringify([s.copies?.[st.copyId]?.at, local ? 'local' : s.grades?.[st.copyId]?.at]);
  }

  function autoSelect() {
    for (const p of withCopies()) {
      const list = sortedSessions(p.id).filter((s) => Object.keys(s.copies).length);
      if (list.length) { st.pid = p.id; st.code = list[0].code; return; }
    }
  }

  function sortedSessions(pid) {
    const sessions = st.sessions[pid] || {};
    return Object.entries(sessions)
      .map(([code, s]) => ({ code, ...s }))
      .sort((a, b) => (Number(b.meta?.createdAt) || 0) - (Number(a.meta?.createdAt) || 0));
  }

  function isTyping() {
    const el = document.activeElement;
    return !!(el && el.closest && el.closest('#corr-view') && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
  }

  /* ---------------- Contenu des activités ---------------- */
  /* ---------------- Contenu Parc Astérix (copies A, B et Débat) ---------------- */
  const ASTERIX_ACT = {
    a: 'Activité — Le Parc Astérix',
    b: 'Ancienne activité B',
    debat: 'Exposition des faits — Les acteurs du Parc Astérix'
  };
  const ASTERIX_SECTION_LABELS = {
    qcm: 'Questions', constraints: 'Contraintes', actors: 'Acteurs', match: 'Acteurs et rôles', critiques: 'Critiques',
    rank: 'Classement', bilan: 'Bilan', rapport: 'Rapport écrit', avis: 'Avis', tache: 'Tâche complexe',
    carte: 'Carte', calc: 'Calculs', conclusion: 'Conclusion',
    mapqcm: 'Questions carte', role: 'Rôle', fiche: 'Fiche de préparation', vote: 'Vote',
    argument: 'Argument', chiffre: 'Chiffre et question'
  };
  const ASTERIX_RANK_REF = [
    { id: 'investissements', label: 'Les investissements (250 M€ d’ici 2030)' },
    { id: 'nouveautes', label: 'Les nouveautés et nouvelles zones (Grèce 2027, L’Odyssée 2027, Londinium 2028)' },
    { id: 'proximite', label: 'La proximité de Paris et l’accès par l’A1' },
    { id: 'hotels', label: 'Les hôtels (3 hôtels, 450 chambres, 750 avec L’Odyssée)' },
    { id: 'saisons', label: 'Les saisons événementielles (Halloween, Noël gaulois)' }
  ];

  function makeAsterixKit() {
    const S = (v, max) => (v == null ? '' : String(v).slice(0, max));
    const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const findSec = (sections, re) => (sections || []).find((sec) => re.test(norm(sec.title))) || null;
    const val = (item) => {
      const v = item && item.value != null ? String(item.value) : '';
      return v === '-' ? '' : v;
    };
    const closed = (key, label, answer, correct, max, expectedText) => ({
      key, label: S(label, 400), answer: S(answer, 400), correct: correct === true, written: false,
      max: Number(max) || 0, expectedText: expectedText || ''
    });
    const written = (key, label, answer, expected, expectedText, max) => ({
      key, label: S(label, 400), answer: S(answer, 12000), correct: null, written: true,
      max: Number(max) || 0, expected, expectedText: expectedText || ''
    });
    const EXPECT = {
      bilanAtouts: 'essor visiteurs millions 2016 2025 2026 investissements 250 M€ nouveautés attractions hôtels Paris A1 Franciliens Grèce Odyssée Londinium',
      bilanLimites: 'conflit usage terres agricoles artificialisation circulation nuisances bruit météo canicules saisonnalité 170 hectares 5000 m² emplois saisonniers',
      bilanActeurs: 'Compagnie des Alpes direction salariés permanents saisonniers commune Plailly habitants visiteurs Franciliens étrangers agriculteurs militants environnementaux',
      rapport: 'Parc Astérix Plailly Oise Paris A1 Franciliens visiteurs millions 2,93 2,95 2016 2025 2026 investissements 250 M€ 2030 Grèce Odyssée Londinium 420 2500 3400 emplois terres circulation météo favorable défavorable conditions',
      avis: 'visiteurs millions 2,93 2,95 2016 2025 2026 investissements 250 M€ 2030 Grèce Odyssée Londinium 420 2500 3400 emplois terres circulation météo favorable défavorable conditions',
      tache: 'Parc Astérix Plailly Oise Paris A1 Franciliens 170 hectares 1989 Compagnie des Alpes 3400 420 2500 visiteurs 2,93 2,95 250 M€ Grèce Odyssée Londinium touristique dynamique',
      conclusion: 'Plailly Oise Paris A1 10 millions Franciliens 170 hectares 2,93 2,95 visiteurs 15 étrangers 250 M€ 2030 Égypte Grèce Odyssée Londinium 3400 420 2500 emplois Disneyland concurrence terres circulation',
      debatArgument: 'expose rôle faits chiffres visiteurs emplois terres circulation météo investissements hôtels Grèce Odyssée Londinium salariés saisonniers habitants Plailly environnement agriculteurs favorable défavorable conditions',
      debatChiffre: 'chiffre 2,93 2,95 250 2030 420 2500 3400 217 270 450 750 300 2027 2028 idée classe retenir'
    };
    const EXPECT_TXT = {
      bilanAtouts: 'Atouts : localisation (Paris, A1, 10 M de Franciliens), offre renouvelée (attractions, zone Égypte 2026, Grèce et L’Odyssée 2027, Londinium 2028), 2,95 M de visiteurs en 2025 et 2,93 M sur l’exercice 2025-2026, 250 M€ d’investissements.',
      bilanLimites: 'Limites : conflit d’usage autour des terres agricoles (170 ha déjà occupés, 5 000 m² pour l’extension grecque, hausse du prix du foncier), artificialisation, circulation et nuisances, dépendance à la météo (canicules 2026), saisonnalité (217 jours en 2026), emplois saisonniers.',
      bilanActeurs: 'Acteurs : Compagnie des Alpes (propriétaire, 250 M€), direction, 3 400 employés dont 420 permanents et 2 500 saisonniers, commune de Plailly, visiteurs franciliens et étrangers (15 %), agriculteurs voisins et conflit d’usage autour des terres agricoles, militants environnementaux.',
      rapport: 'Rapport écrit : situer le parc (Plailly, Oise, Paris, A1, Franciliens), expliquer le succès (2,95 M en 2025, 2,93 M en 2025-2026, 15 % d’étrangers, nouveautés, 250 M€), évaluer le projet 2030 (atouts, contraintes, acteurs, conflit d’usage autour des terres agricoles) et prendre position avec au moins 3 chiffres.',
      avis: 'Avis argumenté : au moins 3 chiffres exacts, explication de l’essor, contraintes, acteurs, position argumentée et mention de ce que le dossier ne dit pas.',
      tache: 'Tâche complexe : situer le parc (Plailly, Oise, Paris, A1, Franciliens), décrire le complexe et ses acteurs (1989, 170 ha, Compagnie des Alpes, 3 400 employés), montrer son dynamisme (visiteurs, 250 M€, projets 2026-2028).',
      conclusion: 'Conclusion : localisation à Plailly (Oise), près de Paris et de l’A1 ; 2,95 M de visiteurs en 2025 et 2,93 M en 2025-2026 ; 15 % d’étrangers ; 250 M€ d’investissements ; 3 400 employés ; projets 2026-2028 ; limites (terres, circulation).',
      debatArgument: 'Faits et arguments à exposer : présenter clairement son rôle, deux ou trois faits précis, ce que le rôle défend ou craint, et l’idée que la classe doit retenir.',
      debatChiffre: 'Chiffre clé et idée à retenir : citer un chiffre exact du dossier (2,93 M de visiteurs, 2,95 M, 250 M€, 420 permanents, 2 500 saisonniers, 3 400 employés, 217 jours, 270 jours, 300 chambres, 170 ha, 5 000 m²) et l’idée à retenir.'
    };
    function causeIdFromText(text) {
      const s = norm(text);
      if (s.includes('investissement')) return 'investissements';
      if (s.includes('nouveaut')) return 'nouveautes';
      if (s.includes('proximit')) return 'proximite';
      if (s.includes('hotel')) return 'hotels';
      if (s.includes('saison')) return 'saisons';
      return '';
    }
    function tacheItems(prefix, sec, maxFormat, maxNotes) {
      const fmt = sec && sec.items && sec.items[0];
      const notes = sec && sec.items && sec.items[1];
      const fmtVal = val(fmt);
      return [
        closed(prefix + ':tac:format', 'Format de présentation choisi', fmtVal || 'Non choisi', !!fmtVal && !/non choisi/i.test(fmtVal), maxFormat, 'Rapport écrit, exposé oral ou courte vidéo.'),
        written(prefix + ':tac:notes', 'Notes / plan / script de la tâche complexe', val(notes), EXPECT.tache, EXPECT_TXT.tache, maxNotes)
      ];
    }
    function buildA(sub) {
      const secs = sub ? sub.sections : [];
      const consSec = findSec(secs, /contraintes/);
      const matchSec = findSec(secs, /acteurs et roles/);
      const criSec = findSec(secs, /critiques/);
      const rankSec = findSec(secs, /classement/);
      const bilSec = findSec(secs, /bilan/);
      const rapSec = findSec(secs, /rapport ecrit/) || findSec(secs, /avis argumente/);
      const out = [];
      const CONS_EXPECT = ['À cocher', 'À cocher', 'À cocher', 'À cocher', 'À écarter (fausse contrainte)', 'À écarter (fausse contrainte)'];
      const cons = (consSec && consSec.items) || [];
      for (let i = 0; i < 6; i++) {
        const it = cons[i];
        out.push(closed('a:cons:' + (i + 1), it && it.label ? it.label : 'Contrainte ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 0.5, CONS_EXPECT[i]));
      }
      const MATCH_EXPECT = ['Propriétaire du parc ; finance 250 M€ d’investissements d’ici 2030.', '420 salariés qui travaillent toute l’année pour faire fonctionner le parc.', '2 500 personnes embauchées aux pics (été, Halloween, Noël) ; des emplois plus précaires.', 'Commune qui accueille le parc ; gère circulation, bruit et retombées locales.', 'Clientèle de proximité (10 millions de Franciliens) et 15 % de visiteurs étrangers.', 'Subissent un conflit d’usage autour des terres agricoles, les nuisances et la hausse du prix des terres.'];
      const mat = (matchSec && matchSec.items) || [];
      for (let i = 0; i < 6; i++) {
        const it = mat[i];
        out.push(closed('a:match:' + (i + 1), it && it.label ? it.label : 'Acteur ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 1.5, MATCH_EXPECT[i]));
      }
      const CRI_EXPECT = ['Oui : capacité en intérieur (2/3)', 'Oui : objectif 270 jours', 'Non : rien de chiffré dans le dossier', 'Non : rien de chiffré dans le dossier', 'Non : rien de chiffré dans le dossier'];
      const cri = (criSec && criSec.items) || [];
      for (let i = 0; i < 5; i++) {
        const it = cri[i];
        out.push(closed('a:cri:' + (i + 1), it && it.label ? it.label : 'Critique ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 1, CRI_EXPECT[i]));
      }
      const rankItems = (rankSec && rankSec.items) || [];
      const byPos = {};
      rankItems.forEach((it) => { const m = /^\s*(\d)\.\s*(.+)$/.exec(String(it.label || '')); if (m && +m[1] >= 1 && +m[1] <= 5) byPos[+m[1]] = m[2]; });
      for (let pos = 1; pos <= 5; pos++) {
        const ref = ASTERIX_RANK_REF[pos - 1];
        const txt = byPos[pos] || '';
        out.push(closed('a:rank:' + pos, 'Place ' + pos + ' du classement', txt || 'Non placé', causeIdFromText(txt) === ref.id && !!txt, 1, 'Attendu : ' + ref.label));
      }
      const justif = rankItems.find((it) => /justification/i.test(String(it.label || '')));
      const justifVal = justif ? String(justif.value || '').trim() : '';
      const justifOk = /^(parce qu|car |c'est |ce sont )/i.test(justifVal) && norm(justifVal).length > 8;
      out.push(closed('a:rank:justif', 'Justification du 1er choix', justifVal || 'Non choisie', justifOk, 2, 'Justification cohérente avec la cause placée en 1re position.'));
      const bil = (bilSec && bilSec.items) || [];
      const bilDefs = [
        ['a:bilan:atouts', 'Atouts de l’essor', EXPECT.bilanAtouts, EXPECT_TXT.bilanAtouts],
        ['a:bilan:limites', 'Contraintes et limites', EXPECT.bilanLimites, EXPECT_TXT.bilanLimites],
        ['a:bilan:acteurs', 'Acteurs et tensions', EXPECT.bilanActeurs, EXPECT_TXT.bilanActeurs]
      ];
      bilDefs.forEach((d, i) => { out.push(written(d[0], bil[i] && bil[i].label ? bil[i].label : d[1], val(bil[i]), d[2], d[3], 2)); });
      out.push(written('a:rapport', 'Rapport écrit', rapSec && rapSec.text ? rapSec.text : '', EXPECT.rapport, EXPECT_TXT.rapport, 10));
      return out;
    }
    function buildB(sub) {
      const secs = sub ? sub.sections : [];
      const carteSec = findSec(secs, /carte reelle/);
      const mqcmSec = findSec(secs, /questions sur la localisation/);
      const calcSec = findSec(secs, /calculs/);
      const rankSec = findSec(secs, /classement/);
      const matchSec = findSec(secs, /acteurs et roles/);
      const conSec = findSec(secs, /conclusion/);
      const tacSec = findSec(secs, /tache complexe/);
      const out = [];
      const carteItems = (carteSec && carteSec.items) || [];
      for (let i = 0; i < 5; i++) {
        const it = carteItems[i];
        out.push(closed('b:carte:' + (i + 1), it && it.label ? it.label : 'Repère ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 2, 'Repère bien placé sur la carte (tolérance autour du point réel).'));
      }
      const qcmItems = (mqcmSec && mqcmSec.items) || [];
      const B_QCM_EXPECT = ['À la limite sud de l’Oise, près des 10 millions de Franciliens et relié à l’A1', 'L’A1 rapproche le parc d’un immense bassin de clientèle : les Franciliens, mais aussi les visiteurs venus de plus loin.', 'Concurrent : même clientèle et même région ; atout : les deux forment un pôle touristique qui attire des visiteurs de loin.'];
      for (let i = 0; i < 3; i++) {
        const it = qcmItems[i];
        out.push(closed('b:qcm:' + (i + 1), it && it.label ? it.label : 'Question ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 1, B_QCM_EXPECT[i] || 'Réponse attendue.'));
      }
      const calcItems = (calcSec && calcSec.items) || [];
      for (let i = 0; i < 3; i++) {
        const it = calcItems[i];
        out.push(closed('b:calc:' + (i + 1), it && it.label ? it.label : 'Calcul ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 1, ['1,23 million (≈ +72 %)', '220 permanents (≈ +110 %)', '53 jours (≈ +24 %)'][i]));
      }
      const rankItems = (rankSec && rankSec.items) || [];
      const byPos = {};
      rankItems.forEach((it) => { const m = /^\s*(\d)\.\s*(.+)$/.exec(String(it.label || '')); if (m && +m[1] >= 1 && +m[1] <= 5) byPos[+m[1]] = m[2]; });
      for (let pos = 1; pos <= 5; pos++) {
        const ref = ASTERIX_RANK_REF[pos - 1];
        const txt = byPos[pos] || '';
        out.push(closed('b:rank:' + pos, 'Place ' + pos + ' du classement', txt || 'Non placé', causeIdFromText(txt) === ref.id && !!txt, 1, 'Attendu : ' + ref.label));
      }
      const justif = rankItems.find((it) => /justification/i.test(String(it.label || '')));
      const justifVal = justif ? String(justif.value || '').trim() : '';
      const justifOk = /^(parce qu|car |c'est |ce sont )/i.test(justifVal) && norm(justifVal).length > 8;
      out.push(closed('b:rank:justif', 'Justification du 1er choix', justifVal || 'Non choisie', justifOk, 1, 'Justification cohérente avec la cause placée en 1re position.'));
      const matchItems = (matchSec && matchSec.items) || [];
      const MATCH_EXPECT = ['Propriétaire du parc ; finance 250 M€ d’investissements d’ici 2030.', '420 salariés qui travaillent toute l’année pour faire fonctionner le parc.', '2 500 personnes embauchées aux pics (été, Halloween, Noël) ; des emplois plus précaires.', 'Commune qui accueille le parc ; gère circulation, bruit et retombées locales.', 'Clientèle de proximité (10 millions de Franciliens) et 15 % de visiteurs étrangers.', 'Subissent un conflit d’usage autour des terres agricoles, les nuisances et la hausse du prix des terres.'];
      for (let i = 0; i < 6; i++) {
        const it = matchItems[i];
        out.push(closed('b:match:' + (i + 1), it && it.label ? it.label : 'Acteur ' + (i + 1), it ? it.value : '', !!(it && it.ok === true), 1, MATCH_EXPECT[i] || 'Association acteur-rôle attendue.'));
      }
      out.push(written('b:conclusion', 'Conclusion', conSec && conSec.text ? conSec.text : '', EXPECT.conclusion, EXPECT_TXT.conclusion, 9));
      tacheItems('b', tacSec, 1, 2).forEach((it) => out.push(it));
      return out;
    }
    function buildDebat(sub) {
      const secs = sub ? sub.sections : [];
      const roleSec = findSec(secs, /^role/);
      const ficSec = findSec(secs, /fiche de preparation/);
      const out = [];
      const role = roleSec && roleSec.items && roleSec.items[0];
      const roleVal = val(role);
      out.push(closed('debat:role', 'Rôle attribué', roleVal || 'Non choisi', !!roleVal && !/non choisi/i.test(roleVal), 6, 'Rôle choisi parmi les six fiches.'));
      const fic = (ficSec && ficSec.items) || [];
      out.push(written('debat:arg', fic[0] && fic[0].label ? fic[0].label : 'Faits et arguments à exposer', val(fic[0]), EXPECT.debatArgument, EXPECT_TXT.debatArgument, 17));
      out.push(written('debat:chiffre', fic[1] && fic[1].label ? fic[1].label : 'Chiffre clé et idée à retenir', val(fic[1]), EXPECT.debatChiffre, EXPECT_TXT.debatChiffre, 17));
      return out;
    }
    function build(sub) {
      const act = sub && sub.activity ? sub.activity : 'a';
      const list = act === 'b' ? buildB(sub) : act === 'debat' ? buildDebat(sub) : buildA(sub);
      return list;
    }
    const ORDER = ['qcm', 'constraints', 'match', 'critiques', 'rank', 'bilan', 'rapport', 'actors', 'avis', 'tache', 'carte', 'mapqcm', 'calc', 'conclusion', 'role', 'fiche', 'vote'];
    const sectionOf = (key) => {
      const p = key.split(':');
      if (p[0] === 'debat') return p[1] === 'arg' || p[1] === 'chiffre' ? 'fiche' : p[1];
      if (p[0] === 'b' && p[1] === 'qcm') return 'mapqcm';
      if (p[1] === 'tac') return 'tache';
      return p[1] === 'cons' ? 'constraints' : p[1] === 'act' ? 'actors' : p[1] === 'cri' ? 'critiques' : p[1];
    };
    const bareme = { max: {} };
    function itemWithMax(it) {
      const m = bareme.max[it.key];
      if (m !== undefined && m !== null && Number.isFinite(Number(m))) it.max = Math.max(0, Math.min(100, Number(m)));
      return it;
    }
    function blankSub(activity) { return { activity, sections: [] }; }
    const defaults = { max: {} };
    ['a', 'debat'].forEach((act) => { build(blankSub(act)).forEach((it) => { defaults.max[it.key] = it.max; }); });
    function items(sub) {
      return build(sub).map((it) => { const x = itemWithMax(it); x.section = sectionOf(x.key); return x; });
    }
    function expand(p) {
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('format');
      const activity = ['a', 'b', 'debat'].includes(p.activity) ? p.activity : (p.data && ['a', 'b', 'debat'].includes(p.data.activity) ? p.data.activity : '');
      if (!activity) throw new Error('format');
      const data = p.data && typeof p.data === 'object' ? p.data : {};
      const sections = (Array.isArray(data.sections) ? data.sections : []).slice(0, 30).map((sec) => ({
        title: S(sec && sec.title, 200),
        text: S(sec && sec.text, 20000),
        items: (Array.isArray(sec && sec.items) ? sec.items : []).slice(0, 80).map((it) => ({
          label: S(it && it.label, 600),
          value: S(it && it.value, 20000),
          ok: it && typeof it.ok === 'boolean' ? it.ok : undefined
        }))
      }));
      const id = S(p.id || ('copie-' + Date.now()), 80).replace(/[^A-Za-z0-9_-]/g, '-');
      const atNum = Number(p.at) || Date.parse(p.at) || Date.now();
      const name = S(p.name || 'Élève', 60);
      const sub = {
        version: 1, id, submittedAt: new Date(atNum).toISOString(),
        group: { className: ASTERIX_ACT[activity], members: [{ firstName: name, lastName: '' }] },
        activity, name, sections, summary: S(data.summary, 600), conclusion: ''
      };
      const lastText = sections.map((s) => s.text).filter((t) => t && t !== '-').pop();
      const conSec = findSec(sections, /rapport ecrit/) || findSec(sections, /conclusion/) || findSec(sections, /avis argumente/);
      sub.conclusion = lastText || (conSec && conSec.text !== '-' ? conSec.text : '');
      return sub;
    }
    function compact(sub) {
      return {
        v: 1, id: sub.id, at: sub.submittedAt || new Date().toISOString(), name: sub.name, activity: sub.activity,
        data: { summary: sub.summary, sections: sub.sections }
      };
    }
    function blankFor(act) { return build(blankSub(act)); }
    function csvHeader() {
      const out = [];
      ['a', 'b', 'debat'].forEach((act) => { blankFor(act).forEach((it) => out.push((ASTERIX_ACT[act].split(' — ')[0].replace('Activité ', '') + ' ' + it.label).slice(0, 80))); });
      return out;
    }
    function csvKeys() {
      const out = [];
      ['a', 'debat'].forEach((act) => { blankFor(act).forEach((it) => out.push(it.key)); });
      return out;
    }
    function currentBareme() {
      const max = {};
      Object.keys(defaults.max).forEach((k) => { max[k] = defaults.max[k]; });
      Object.keys(bareme.max).forEach((k) => { if (Number.isFinite(Number(bareme.max[k]))) max[k] = Number(bareme.max[k]); });
      return { max };
    }
    function applyBareme(b) {
      bareme.max = {};
      if (b && b.max && typeof b.max === 'object') {
        Object.keys(b.max).forEach((k) => { const n = Number(b.max[k]); if (Number.isFinite(n)) bareme.max[k] = Math.max(0, Math.min(100, n)); });
      }
    }
    function baremeGroups() {
      return ['a', 'debat'].map((act) => ({
        act, title: ASTERIX_ACT[act],
        items: blankFor(act).map((it) => ({ key: it.key, label: it.label, section: sectionOf(it.key) }))
      }));
    }
    function baremeTotals(b) {
      const out = {};
      ['a', 'debat'].forEach((act) => {
        let sum = 0;
        blankFor(act).forEach((it) => { const v = b && b.max ? Number(b.max[it.key]) : NaN; sum += Number.isFinite(v) ? v : defaults.max[it.key]; });
        out[act] = sum;
      });
      return out;
    }
    function copyText(sub) {
      return (sub.sections || []).map((sec) => (sec.text || '') + ' ' + (sec.items || []).map((it) => it.value || '').join(' ')).join(' ');
    }
    return {
      kind: 'asterix', baremeLayout: 'asterix', autoSections: ORDER, sectionOrder: ORDER, sectionLabels: ASTERIX_SECTION_LABELS,
      sectionOrderBy: {
        a: ['qcm', 'constraints', 'match', 'critiques', 'rank', 'bilan', 'rapport'],
        b: ['carte', 'mapqcm', 'calc', 'rank', 'match', 'conclusion', 'tache'],
        debat: ['role', 'fiche']
      },
      expand, compact, items, totalMax: () => 40, currentBareme, applyBareme, defaults, baremeGroups, baremeTotals, copyText, sectionOf, sectionTitle: (id, activity) => asterixSectionTitle(id, activity),
      csvHeader, csvKeys, render: (ctx) => renderAsterix(ctx, makeAsterixKit.api)
    };
  }
  makeAsterixKit.api = { sectionOf: (key) => { const p = String(key).split(':'); if (p[0] === 'debat') return p[1] === 'arg' || p[1] === 'chiffre' ? 'fiche' : p[1]; if (p[0] === 'b' && p[1] === 'qcm') return 'mapqcm'; if (p[1] === 'tac') return 'tache'; return p[1] === 'cons' ? 'constraints' : p[1] === 'act' ? 'actors' : p[1] === 'cri' ? 'critiques' : p[1]; } };

  function asterixSectionTitle(id, activity) {
    if (id === 'qcm' && activity === 'b') return 'Questions sur la localisation';
    if (id === 'mapqcm') return 'Questions sur la localisation';
    if (id === 'qcm') return 'Questions de compréhension';
    if (id === 'constraints') return 'Contraintes environnementales et territoriales';
    if (id === 'actors') return 'Positions des acteurs';
    if (id === 'critiques') return 'Critiques et réponses du projet';
    if (id === 'bilan') return 'Bilan d’enquête';
    if (id === 'rapport') return 'Rapport écrit';
    if (id === 'avis') return 'Avis argumenté';
    if (id === 'carte') return 'Carte réelle';
    if (id === 'calc') return 'Calculs';
    if (id === 'rank') return 'Classement des causes';
    if (id === 'match') return 'Acteurs et rôles';
    if (id === 'conclusion') return 'Conclusion';
    if (id === 'role') return 'Rôle';
    if (id === 'fiche') return 'Fiche de préparation';
    if (id === 'vote') return 'Vote';
    if (id === 'tache') return 'Tâche complexe — Présenter le Parc Astérix';
    if (id === 'constraints') return 'Contraintes';
    return (ASTERIX_SECTION_LABELS && ASTERIX_SECTION_LABELS[id]) || id;
  }

  function renderAsterix(ctx, api) {
    const { sub, grades, kit, copy } = ctx;
    const pending = ctx.pending || [];
    const max = kit.totalMax();
    const allItems = kit.items(sub);
    const order = (kit.sectionOrderBy && kit.sectionOrderBy[sub.activity]) || kit.sectionOrder || [];
    const sectionOf = (key) => api.sectionOf(key);
    const labels = kit.sectionLabels || {};
    const sections = order.map((id) => ({ id, items: allItems.filter((i) => sectionOf(i.key) === id) })).filter((s) => s.items.length);
    const secMax = (id) => allItems.filter((i) => sectionOf(i.key) === id).reduce((s, i) => s + i.max, 0);
    const secTitle = (id, items) => asterixSectionTitle(id, sub.activity);
    const secHead = (title, id, label) => {
      const auto = pending.includes(id);
      const action = auto
        ? `<button type="button" class="btn btn-primary btn-sm corr-sec-ok" data-section-ok="${esc(id)}" title="Valider la correction automatique">OK</button>`
        : `<button type="button" class="btn btn-ghost btn-sm corr-sec-max" data-section-max="${esc(id)}">${esc(label)}</button>`;
      return `<header class="corr-sec-head${auto ? ' is-auto' : ''}">
        <div><h3>${esc(title)}</h3>${auto ? '<p class="corr-auto-note">Corrigé automatiquement. Vérifie, ajuste si besoin, puis appuie sur OK.</p>' : ''}</div>
        <div class="corr-sec-right"><span class="corr-sec-total" data-sec-total="${esc(id)}">0</span><span class="meta"> / ${pts(secMax(id))}</span>${action}</div>
      </header>`;
    };
    const sectionsHtml = sections.map(({ id, items }) => {
      const closedItems = items.filter((i) => !i.written);
      const writtenItems = items.filter((i) => i.written);
      const good = closedItems.filter((i) => i.correct).length;
      const table = closedItems.length ? `<div class="corr-table-wrap"><table class="corr-table">
        <thead><tr><th>Question</th><th>Réponse de l’élève</th><th>Attendu</th><th></th><th>Points</th></tr></thead>
        <tbody>${closedItems.map((it) => {
          const blank = !String(it.answer || '').trim() || /^sans reponse|non place|non choisi|non choisie|non associe|pas encore vote/i.test(normNoAccents(it.answer));
          const ok = it.correct === true;
          return `<tr class="${blank ? 'is-blank' : ok ? 'is-ok' : 'is-bad'}">
            <td class="corr-mech-label">${esc(it.label)}</td>
            <td><span class="corr-pill">${esc(it.answer || 'Non répondu')}</span></td>
            <td><span class="corr-pill is-key">${esc(it.expectedText || (ok ? 'Réponse juste' : 'Réponse attendue'))}</span></td>
            <td class="corr-mark">${blank ? '–' : ok ? '✓' : '✗'}</td>
            <td>${gradeCtl(it.key, it.max, grades)}</td>
          </tr>`;
        }).join('')}</tbody></table></div>` : '';
      const writtenHtml = writtenItems.map((it, idx) => {
        const a = String(it.answer || '').trim();
        return `<article class="corr-q">
          <header class="corr-q-head"><span class="corr-q-num">${esc((labels[id] || id) + ' ' + (idx + 1))}</span><p>${esc(it.label)}</p>${gradeCtl(it.key, it.max, grades)}</header>
          <div class="corr-q-body">
            <div class="corr-answer${a ? '' : ' is-blank'}"><span>Réponse de l’élève</span><p>${a ? nl2br(a) : 'Non répondu.'}</p></div>
            <div class="corr-key"><span>Attendu</span><p>${esc(it.expectedText || '')}</p><small class="corr-why">${esc(proposalOf(it).why)}</small></div>
          </div>
        </article>`;
      }).join('');
      const extra = closedItems.length ? `<p class="meta">${good} / ${closedItems.length} réponses justes</p>` : '';
      const maxLabel = id === 'tache' ? 'Tout au max' : (closedItems.length && !writtenItems.length ? 'Max aux réponses justes' : 'Tout au max');
      return `<section class="panel corr-sec">
        ${secHead(secTitle(id), id, maxLabel)}
        ${extra}
        ${table}
        ${writtenHtml}
      </section>`;
    }).join('');
    return `<article class="corr-doc">
      <header class="panel corr-head">
        <div>
          <p class="eyebrow">Copie · ${esc(ASTERIX_ACT[sub.activity] || 'Parc Astérix')} · session ${esc(ctx.code)}</p>
          <h2>${esc(copy.names)}</h2>
          <p class="meta">${esc(sub.group.className || 'Parc Astérix')} · envoyée le ${esc(fmtDate(copy.at, true))}</p>
        </div>
        <div class="corr-total"><div class="corr-total-score"><strong data-total>0</strong><span>/ ${pts(max)} pts</span></div><div class="corr-note20">Note : <strong data-note20>0</strong> / 20</div><p class="corr-total-names">${esc(copy.names)}</p><small class="corr-save" data-save-state></small></div>
      </header>
      ${sectionsHtml}
      <section class="panel corr-sec corr-send">
        <header class="corr-sec-head">
          <div><h3>Envoyer la copie corrigée à l’élève</h3><p class="meta">L’élève recevra sa copie corrigée et ton message dans l’activité, sur son appareil.</p></div>
          <div class="corr-sec-right"><span class="badge ${ctx.returned ? 'badge-ready' : 'badge-soft'}" data-return-badge>${ctx.returned ? 'Envoyée le ' + esc(fmtDate(ctx.returned.at, true)) : 'Pas encore envoyée'}</span></div>
        </header>
        <div class="corr-send-box">
          <label class="corr-send-label" for="corr-return-comment">Message pour l’élève (facultatif)</label>
          <textarea class="einput corr-send-comment" id="corr-return-comment" rows="3" maxlength="1200" placeholder="Ton commentaire, un conseil, des encouragements…">${esc(ctx.comment || '')}</textarea>
          <div class="corr-send-actions">
            <button type="button" class="btn btn-primary btn-sm" data-send-corrected>Envoyer la copie corrigée</button>
            <span class="meta" data-send-state>${ctx.returned ? 'Dernier envoi : ' + esc(fmtDate(ctx.returned.at, true)) : 'La copie corrigée apparaîtra dans l’activité de l’élève.'}</span>
          </div>
        </div>
      </section>
      <footer class="panel corr-foot">
        <div class="corr-foot-total"><strong>Total <span data-total>0</span> / ${pts(max)} pts · Note <span data-note20>0</span> / 20</strong><span class="corr-total-names">${esc(copy.names)}</span></div>
        <span class="corr-save" data-save-state></span>
        <button type="button" class="btn btn-primary btn-sm" data-corr-next>Copie suivante<svg class="ico"><use href="#i-arrow-right"/></svg></button>
      </footer>
    </article>`;
  }
  function normNoAccents(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  function renderAsterixBareme(project, kit, b) {
    const mount = $('#corr-view');
    if (!mount) return;
    const groups = kit.baremeGroups();
    const secTitles = { qcm: 'Questions', constraints: 'Contraintes', actors: 'Acteurs', match: 'Acteurs et rôles', critiques: 'Critiques', bilan: 'Bilan', rapport: 'Rapport écrit', avis: 'Avis', tache: 'Tâche complexe', carte: 'Carte', mapqcm: 'Questions carte', calc: 'Calculs', rank: 'Classement', conclusion: 'Conclusion', role: 'Rôle', fiche: 'Fiche de préparation', argument: 'Argument', chiffre: 'Chiffre et question', vote: 'Vote' };
    const input = (key, v) => `<input type="number" class="cg-input bar-input" data-bar="${esc(key)}" min="0" step="0.25" inputmode="decimal" value="${esc(v)}" aria-label="Points">`;
    const body = groups.map((g) => {
      const lastSec = { id: '' };
      const rows = g.items.map((it) => {
        const id = kit.sectionOf ? kit.sectionOf(it.key) : it.section;
        const head = id !== lastSec.id ? `<h4 style="margin:10px 0 4px;font-family:var(--font-display);font-weight:500">${esc(secTitles[id] || id)}</h4>` : '';
        lastSec.id = id;
        const v = b && b.max && b.max[it.key] !== undefined ? b.max[it.key] : (kit.defaults.max[it.key] || 0);
        return `${head}<li class="bar-row"><p>${esc(it.label)}</p>${input(it.key, v)}<span class="cg-of">pt</span></li>`;
      }).join('');
      return `<section class="panel corr-sec">
        <header class="corr-sec-head"><div><h3>${esc(g.title)}</h3></div>
          <div class="corr-sec-right"><span class="corr-sec-total" data-bar-total="${esc(g.act)}">0</span><span class="meta"> pts</span></div></header>
        <ul class="bar-list">${rows}</ul>
      </section>`;
    }).join('');
    mount.innerHTML = `<article class="corr-doc bar-doc">
      <header class="panel corr-head">
        <div><p class="eyebrow">Barème</p><h2>${esc(project.title)}</h2>
          <p class="meta">L’activité et l’exposition des faits sont notées sur 40 points : la note sur 20 est calculée automatiquement (total ÷ 2). Les propositions de correction automatique sont faites pour chaque question ; le professeur vérifie, ajuste puis valide avec OK.</p></div>
        <div class="corr-total"><small class="corr-save" data-bar-state></small></div>
      </header>
      ${body}
      <footer class="panel corr-foot">
        <strong>Barème par activité</strong>
        <span class="corr-save" data-bar-state></span>
        <button type="button" class="btn btn-ghost btn-sm" data-bar-reset>Barème d’origine</button>
        <button type="button" class="btn btn-primary btn-sm" data-bar-save>Enregistrer le barème</button>
      </footer>
    </article>`;
    updateBaremeTotals();
  }


async function loadKit(project) {
  if (st.kits[project.id]) return st.kits[project.id];
  const cfg = project.copies;
  if (cfg.kind === 'asterix') {
    const ak = makeAsterixKit();
    try {
      const raw = localStorage.getItem('clio.parc.bareme.v1');
      if (raw) { const saved = JSON.parse(raw); if (saved && saved.max) ak.applyBareme(saved); }
    } catch (e) {}
    st.kits[project.id] = ak;
    return ak;
  }
  if (cfg.kind !== 'regimes') throw new Error('kind');
  const v = '?v=' + Math.floor(Date.now() / 3600000);
  const [content, map] = await Promise.all([
    import(cfg.base + 'content.js' + v),
    import(cfg.base + 'map.js' + v).catch(() => null)
  ]);
  const overrides = await fetchTextOverrides(cfg.textsTopic);
  try {
    const extra = JSON.parse(String(overrides.__sort_extra || '[]').slice(0, 65536)) || [];
    (Array.isArray(extra) ? extra.slice(0, 50) : []).forEach((item) => {
      if (item && typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(item.id)
        && typeof item.text === 'string' && item.text.length <= 1000
        && ['commun', 'urss', 'allemagne', 'nuance'].includes(item.answer)
        && !content.SORT_ITEMS.some((x) => x.id === item.id)) {
        content.SORT_ITEMS.push({
          id: item.id, text: item.text, answer: item.answer,
          feedback: typeof item.feedback === 'string' ? item.feedback.slice(0, 2000) : '',
          points: Math.max(0, Math.min(10, Number(item.points) || 0))
        });
      }
    });
  } catch (e) {}
  const kit = makeRegimesKit(content, map);
  try {
    const saved = await getJson(cfg.root + '/bareme');
    /* v2 = bareme sur 40. Un ancien bareme enregistre (sur 16/20) est
       ignore pour ne pas ecraser la nouvelle repartition. */
    if (saved && saved.v === 2) kit.applyBareme(saved);
  } catch (e) {}
  st.kits[project.id] = kit;
  if (Object.keys(overrides).length) {
    kit.applyOverrides(overrides);
    renderView(true);
  }
  return kit;
}

/** Message MQTT retenu : textes et tuiles ajoutees par le professeur. */
function fetchTextOverrides(topic) {
  return new Promise((resolve) => {
    if (!topic || typeof mqtt === 'undefined') { resolve({}); return; }
    let best = null;
    const clients = [];
    const done = () => {
      clients.forEach((c) => { try { c.end(true); } catch (e) {} });
      resolve(best || {});
    };
    BROKERS.forEach((url) => {
      let c;
      try { c = mqtt.connect(url, { clientId: 'clio-corr-' + Math.random().toString(16).slice(2), clean: true, connectTimeout: 6000, reconnectPeriod: 0 }); } catch (e) { return; }
      clients.push(c);
      c.on('connect', () => c.subscribe(topic, { qos: 1 }));
      c.on('message', (t, payload) => {
        if (t !== topic) return;
        const data = window.ClioAuth ? ClioAuth.parseBounded(payload, 524288) : null;
        if (data && (!best || String(data.__at || '') > String(best.__at || ''))) best = data;
      });
      c.on('error', () => {});
    });
    setTimeout(done, 2500);
  });
}

  /** Textes modifiés par le professeur dans l'activité (message MQTT retenu). */
  function loadTextOverrides(topic, cb) {
    if (!topic || typeof mqtt === 'undefined') return;
    let done = false;
    let best = null;
    const clients = [];
    const stop = () => clients.forEach((c) => { try { c.end(true); } catch (e) {} });
    BROKERS.forEach((url) => {
      let c;
      try { c = mqtt.connect(url, { clientId: 'clio-corr-' + Math.random().toString(16).slice(2), clean: true, connectTimeout: 6000, reconnectPeriod: 0 }); } catch (e) { return; }
      clients.push(c);
      c.on('connect', () => c.subscribe(topic, { qos: 1 }));
      c.on('message', (t, payload) => {
        if (t !== topic || done) return;
        const data = window.ClioAuth ? ClioAuth.parseBounded(payload, 524288) : null;
        if (data && (!best || String(data.__at || '') > String(best.__at || ''))) { best = data; cb(data); }
      });
      c.on('error', () => {});
    });
    setTimeout(() => { done = true; stop(); }, 8000);
  }

  function makeRegimesKit(C, M) {
    const { DOSSIERS, MECHANISMS, SORT_COLUMNS, SORT_ITEMS, EVALUATION } = C;
    const QIDS = DOSSIERS.flatMap((d) => d.questions.map((q) => q.id));
    const MIDS = MECHANISMS.map((m) => m.id);
    const SIDS = SORT_ITEMS.map((i) => i.id);
    const MECH = { u: 'urss', a: 'allemagne', b: 'both' };
    const MECH_CODE = { urss: 'u', allemagne: 'a', both: 'b' };
    const COL = { c: 'commun', u: 'urss', a: 'allemagne', n: 'nuance' };
    const COL_CODE = { commun: 'c', urss: 'u', allemagne: 'a', nuance: 'n' };

    function target(key) {
      const parts = String(key || '').split('.');
      const root = parts[0];
      if (root === 'evaluation') return { obj: EVALUATION, rest: parts.slice(1) };
      if (root === 'dossier') { const d = DOSSIERS.find((x) => x.id === parts[1]); return d ? { obj: d, rest: parts.slice(2) } : null; }
      if (root === 'question') {
        for (const d of DOSSIERS) { const q = d.questions.find((x) => x.id === parts[1]); if (q) return { obj: q, rest: parts.slice(2) }; }
        return null;
      }
      if (root === 'mechanism') { const m = MECHANISMS.find((x) => x.id === parts[1]); return m ? { obj: m, rest: parts.slice(2) } : null; }
      if (root === 'sort') { const i = SORT_ITEMS.find((x) => x.id === parts[1]); return i ? { obj: i, rest: parts.slice(2) } : null; }
      return null;
    }
    /* Seuls les textes que l'éditeur du professeur peut toucher sont
       modifiables par le canal partagé : jamais les réponses attendues,
       les points, les identifiants ni les URL. */
    const EDITABLE = [
      /^briefing\.(mission|rules|warning|method)$/,
      /^briefing\.(intro|steps|objectives)\.\d{1,3}$/,
      /^dossier\.[A-Za-z0-9_-]+\.title$/,
      /^dossier\.[A-Za-z0-9_-]+\.texts\.\d{1,3}\.(title|paragraphs\.\d{1,3})$/,
      /^question\.[A-Za-z0-9_-]+\.(prompt|correction)$/,
      /^mechanism\.[A-Za-z0-9_-]+\.(label|feedback)$/,
      /^sort\.[A-Za-z0-9_-]+\.(text|feedback)$/,
      /^evaluation\.(map|conclusion)\.correction$/
    ];
    function applyOverrides(overrides) {
      Object.entries(overrides || {}).slice(0, 400).forEach(([key, value]) => {
        if (typeof value !== 'string' || !value.trim() || value.length > 4000) return;
        if (!EDITABLE.some((re) => re.test(key))) return;
        const t = target(key);
        if (!t || !t.rest.length) return;
        let node = t.obj;
        for (let i = 0; i < t.rest.length - 1; i++) {
          if (t.rest[i] === '__proto__' || t.rest[i] === 'constructor' || t.rest[i] === 'prototype') return;
          node = node[t.rest[i]];
          if (node == null || typeof node !== 'object') return;
        }
        const last = t.rest[t.rest.length - 1];
        if (typeof node[last] !== 'string') return;
        node[last] = value;
      });
    }

    const S = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const N = (v, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0; };
    function cleanNodes(raw) {
      if (!Array.isArray(raw)) return [];
      return raw.slice(0, 200).filter((n) => n && typeof n === 'object').map((n, i) => ({
        id: S(String(n.id || 'n-' + i), 64) || 'n-' + i,
        category: S(n.category, 32) || 'commun',
        x: N(n.x, -10000, 10000), y: N(n.y, -10000, 10000),
        w: n.w === undefined ? undefined : N(n.w, 0, 2000),
        h: n.h === undefined ? undefined : N(n.h, 0, 2000),
        shape: S(n.shape, 32) || 'rounded',
        title: S(n.title, 300) || 'Idée', note: S(n.note, 2000),
        source: S(n.source, 500), sourceUrl: S(n.sourceUrl, 500)
      }));
    }
    function cleanLinks(raw) {
      if (!Array.isArray(raw)) return [];
      return raw.slice(0, 400).filter((l) => l && typeof l === 'object' && l.from && l.to)
        .map((l, i) => ({ id: 'l-' + i, from: S(String(l.from), 64), to: S(String(l.to), 64), label: S(l.label, 200) }));
    }
    function expand(p) {
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('format');
      if (p.version === 1) {
        /* Copie v1 relue champ par champ : rien n'est repris tel quel. */
        const dossiers = {};
        DOSSIERS.forEach((d) => {
          const answers = {};
          const raw = p.dossiers && typeof p.dossiers === 'object' ? p.dossiers[d.id]?.answers : null;
          d.questions.forEach((q) => { answers[q.id] = S(raw && raw[q.id], 8000); });
          dossiers[d.id] = { answers };
        });
        const mechanisms = {};
        MECHANISMS.forEach((m) => {
          const c = p.mechanisms && typeof p.mechanisms === 'object' ? p.mechanisms[m.id]?.choice : '';
          mechanisms[m.id] = { choice: ['urss', 'allemagne', 'both'].includes(c) ? c : '' };
        });
        const sort = {};
        SORT_ITEMS.forEach((i) => {
          const c = p.sort && typeof p.sort === 'object' ? p.sort[i.id] : '';
          if (['commun', 'urss', 'allemagne', 'nuance'].includes(c)) sort[i.id] = c;
        });
        const members = Array.isArray(p.group?.members) ? p.group.members.slice(0, 4) : [];
        return {
          version: 1, id: S(String(p.id || ''), 80), submittedAt: S(p.submittedAt, 40),
          group: {
            className: S(p.group?.className, 60),
            members: members.map((m) => ({ firstName: S(m && m.firstName, 60), lastName: S(m && m.lastName, 60) }))
          },
          dossiers, mechanisms, sort,
          map: { nodes: cleanNodes(p.map?.nodes), links: cleanLinks(p.map?.links) },
          conclusion: S(p.conclusion, 8000)
        };
      }
      if (p.v !== 2) throw new Error('format');
      const dossiers = {};
      DOSSIERS.forEach((d) => {
        const answers = {};
        d.questions.forEach((q) => { answers[q.id] = S(Array.isArray(p.a) ? p.a[QIDS.indexOf(q.id)] : '', 8000); });
        dossiers[d.id] = { answers };
      });
      const mechanisms = {};
      MIDS.forEach((id, i) => { mechanisms[id] = { choice: MECH[S(p.m, 64)[i]] || '' }; });
      const sort = {};
      SIDS.forEach((id, i) => { const c = COL[S(p.s, 64)[i]]; if (c) sort[id] = c; });
      const nodes = cleanNodes((Array.isArray(p.n) ? p.n.slice(0, 200) : []).map((r) => (Array.isArray(r) ? {
        id: r[0], category: r[1], x: r[2], y: r[3], w: r[4] || undefined, h: r[5] || undefined,
        shape: r[6], title: r[7], note: r[8], source: r[9], sourceUrl: r[10]
      } : null)));
      const links = cleanLinks((Array.isArray(p.l) ? p.l.slice(0, 400) : []).map((r) => (Array.isArray(r) ? { from: r[0], to: r[1], label: r[2] } : null)));
      const g = Array.isArray(p.g) ? p.g : [];
      const rawMembers = Array.isArray(g[1]) ? g[1].slice(0, 4) : [];
      return {
        version: 1, id: S(String(p.id || ''), 80), submittedAt: S(p.at, 40),
        group: {
          className: S(g[0], 60),
          members: rawMembers.map((m) => ({ firstName: S(Array.isArray(m) ? m[0] : '', 60), lastName: S(Array.isArray(m) ? m[1] : '', 60) }))
        },
        dossiers, mechanisms, sort, map: { nodes, links }, conclusion: S(p.c, 8000)
      };
    }

    function compact(sub) {
      return {
        v: 2, id: sub.id, at: sub.submittedAt || new Date().toISOString(),
        g: [sub.group?.className || '', (sub.group?.members || []).map((m) => [m.firstName || '', m.lastName || ''])],
        a: QIDS.map((qid) => {
          const d = DOSSIERS.find((x) => x.questions.some((q) => q.id === qid));
          return String(sub.dossiers?.[d.id]?.answers?.[qid] || '');
        }),
        m: MIDS.map((id) => MECH_CODE[sub.mechanisms?.[id]?.choice] || '').join(''),
        s: SIDS.map((id) => COL_CODE[sub.sort?.[id]] || '').join(''),
        n: (sub.map?.nodes || []).map((n) => [n.id, n.category, Math.round(+n.x || 0), Math.round(+n.y || 0), Math.round(+n.w || 0), Math.round(+n.h || 0), n.shape || 'rounded', n.title || '', n.note || '', n.source || '', n.sourceUrl || '']),
        l: (sub.map?.links || []).map((l) => [l.from, l.to, l.label || '']),
        c: sub.conclusion || ''
      };
    }

    /** Barème complet : clé -> { max, correct } (correct = null si jugement du professeur). */
    function items(sub) {
      const list = [];
      DOSSIERS.forEach((d) => d.questions.forEach((q) => list.push({ key: 'q:' + q.id, max: Number(q.points) || 0, section: 'questions', correct: null, written: true, answer: sub ? String(sub.dossiers?.[d.id]?.answers?.[q.id] || '') : '', expected: q.correction || '' })));
      MECHANISMS.forEach((m) => list.push({ key: 'm:' + m.id, max: Number(m.points) || 0, section: 'mechanisms', correct: sub ? sub.mechanisms?.[m.id]?.choice === m.answer : null }));
      SORT_ITEMS.forEach((i) => list.push({ key: 's:' + i.id, max: Number(i.points) || 0, section: 'sort', correct: sub ? sub.sort?.[i.id] === i.answer : null }));
      list.push({ key: 'conclusion', max: Number(EVALUATION.conclusion.points) || 0, section: 'conclusion', correct: null, written: true, answer: sub ? String(sub.conclusion || '') : '', expected: EVALUATION.conclusion.correction || '' });
      return list;
    }
    const totalMax = () => items(null).reduce((s, i) => s + i.max, 0);

    /* Barème modifiable par le professeur (enregistré dans la base). */
    const DEFAULTS = {
      q: Object.fromEntries(DOSSIERS.flatMap((d) => d.questions.map((q) => [q.id, Number(q.points) || 0]))),
      m: Object.fromEntries(MECHANISMS.map((m) => [m.id, Number(m.points) || 0])),
      s: Object.fromEntries(SORT_ITEMS.map((i) => [i.id, Number(i.points) || 0])),
      conclusion: Number(EVALUATION.conclusion.points) || 0
    };
    function currentBareme() {
      return {
        q: Object.fromEntries(DOSSIERS.flatMap((d) => d.questions.map((q) => [q.id, Number(q.points) || 0]))),
        m: Object.fromEntries(MECHANISMS.map((m) => [m.id, Number(m.points) || 0])),
        s: Object.fromEntries(SORT_ITEMS.map((i) => [i.id, Number(i.points) || 0])),
        conclusion: Number(EVALUATION.conclusion.points) || 0
      };
    }
    function applyBareme(b) {
      if (!b) return;
      const num = (v, d) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Math.min(100, Math.max(0, Number(v))));
      DOSSIERS.forEach((d) => d.questions.forEach((q) => { q.points = num(b.q?.[q.id], DEFAULTS.q[q.id]); }));
      MECHANISMS.forEach((m) => { m.points = num(b.m?.[m.id], DEFAULTS.m[m.id]); });
      SORT_ITEMS.forEach((i) => { i.points = num(b.s?.[i.id], DEFAULTS.s[i.id]); });
      EVALUATION.conclusion.points = num(b.conclusion, DEFAULTS.conclusion);
    }

    function mapSvg(sub) {
      if (!M || !M.toSVGFromData || !sub.map?.nodes?.length) return '';
      try { return M.toSVGFromData(sub.map); } catch (e) { return ''; }
    }

    function csvHeader() {
      return [...QIDS.map((_, i) => 'Q' + (i + 1)), ...MIDS.map((_, i) => 'M' + (i + 1)), ...SIDS.map((_, i) => 'T' + (i + 1)), 'Carte', 'Conclusion'];
    }
    function csvKeys() {
      return [...QIDS.map((id) => 'q:' + id), ...MIDS.map((id) => 'm:' + id), ...SIDS.map((id) => 's:' + id), 'map', 'conclusion'];
    }

    return { C, expand, compact, items, totalMax, currentBareme, applyBareme, defaults: DEFAULTS, mapSvg, applyOverrides, csvHeader, csvKeys, render: (ctx) => renderRegimes(C, ctx) };
  }

  /* ---------------- Notes ---------------- */
  function gradesFor(pid, code, id) {
    const k = copyKey(pid, code, id);
    if (st.localGrades[k]) return st.localGrades[k];
    const g = st.sessions[pid]?.[code]?.grades?.[id];
    return (g && g.g) || {};
  }
  function totalOf(grades) {
    return Object.entries(grades || {}).reduce((s, [k, v]) => (k === 'map' ? s : s + (Number(v) || 0)), 0);
  }
  function isGraded(pid, code, id) {
    return Object.keys(gradesFor(pid, code, id)).some((k) => k !== 'map');
  }

  /* Correction automatique : boîte à outils et tri (réponses fermées). Proposée tant que le professeur n'a pas validé avec OK. */
  const AUTO_SECTIONS = ['questions', 'mechanisms', 'sort', 'conclusion'];
  const STOP = new Set('avec dans pour plus sont cette ces des les une est qui que aux par sur pas ont comme aussi leur leurs alors donc mais tout tous deux entre apres avant pendant contre chez nous vous elle elles ne se sa son ses au du de la le un en et'.split(' '));
  const normWords = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
  function writtenProposal(item) {
    const answer = String(item.answer || '').trim();
    if (!answer) return { value: 0, why: 'Réponse vide : 0 proposé.' };
    const expected = [...new Set(normWords(item.expected))];
    const got = new Set(normWords(answer));
    const hits = expected.filter((w) => got.has(w) || [...got].some((g) => g.length > 4 && w.length > 4 && (g.startsWith(w.slice(0, 5)) || w.startsWith(g.slice(0, 5)))));
    const coverage = expected.length ? hits.length / expected.length : 0;
    const words = answer.split(/\s+/).filter(Boolean).length;
    let ratio = Math.min(1, coverage * 1.7);
    if (words < 5) ratio = Math.min(ratio, 0.25);
    else if (words < 12) ratio = Math.min(ratio, 0.6);
    ratio = Math.min(1, ratio * (200 - autoSettings().hardness) / 100);
    const value = Math.round(item.max * ratio * 4) / 4;
    return { value, why: 'Proposition à valider : ' + hits.length + ' idée(s) du corrigé retrouvée(s)' + (hits.length ? ' (' + hits.slice(0, 5).join(', ') + ')' : '') + ', réponse de ' + words + ' mot(s).' };
  }
  const autoSettings = () => {
    try { return { on: localStorage.getItem('clio.corr.auto') !== '0', hardness: Math.min(150, Math.max(50, Number(localStorage.getItem('clio.corr.durete')) || 100)) }; }
    catch (e) { return { on: true, hardness: 100 }; }
  };
  function proposalOf(item) {
    if (!item) return { value: 0, why: '' };
    if (item.written) return writtenProposal(item);
    return { value: item.correct ? item.max : 0, why: item.correct ? 'Réponse juste.' : 'Réponse fausse ou vide.' };
  }
  function copySub(pid, code, id) {
    const c = copiesOf(pid, code).find((x) => x.id === id);
    return c && c.sub;
  }
  function autoItems(pid, code, id, section) {
    const kit = st.kits[pid];
    const sub = copySub(pid, code, id);
    if (!kit || !sub) return [];
    const secs = kit.autoSections || AUTO_SECTIONS;
    return kit.items(sub).filter((i) => secs.includes(i.section) && (!section || i.section === section)
      && (autoSettings().on || !i.written));
  }
  function pendingSections(pid, code, id) {
    const saved = gradesFor(pid, code, id);
    const kit0 = st.kits[pid];
    const autoSecs = (kit0 && kit0.autoSections) || AUTO_SECTIONS;
    return autoSecs.filter((sec) => {
      const list = autoItems(pid, code, id, sec);
      return list.length && !list.some((i) => saved[i.key] !== undefined);
    });
  }
  function proposalsFor(pid, code, id, sections) {
    const out = {};
    (sections || pendingSections(pid, code, id)).forEach((sec) => {
      autoItems(pid, code, id, sec).forEach((i) => { out[i.key] = proposalOf(i).value; });
    });
    return out;
  }
  function shownGrades(pid, code, id) {
    return { ...proposalsFor(pid, code, id), ...gradesFor(pid, code, id) };
  }
  function validateSection(section) {
    const { pid, code, copyId } = st;
    if (!pid || !code || !copyId) return;
    const k = copyKey(pid, code, copyId);
    st.localGrades[k] = { ...gradesFor(pid, code, copyId), ...proposalsFor(pid, code, copyId, [section]) };
    scheduleSave(pid, code, copyId);
    renderView(true);
  }

  function setGrade(key, value, max) {
    const { pid, code, copyId } = st;
    if (!pid || !code || !copyId) return;
    const k = copyKey(pid, code, copyId);
    const pend = pendingSections(pid, code, copyId);
    const own = autoItems(pid, code, copyId).find((i) => i.key === key);
    const grades = { ...(own && pend.includes(own.section) ? proposalsFor(pid, code, copyId, [own.section]) : {}), ...gradesFor(pid, code, copyId) };
    if (value === '' || value == null || Number.isNaN(Number(value))) delete grades[key];
    else grades[key] = Math.min(Math.max(0, Number(value)), max);
    st.localGrades[k] = grades;
    scheduleSave(pid, code, copyId);
  }

  function scheduleSave(pid, code, id) {
    const k = copyKey(pid, code, id);
    st.saving[k] = 'saving';
    updateTotals();
    clearTimeout(st.saveTimers[k]);
    st.saveTimers[k] = setTimeout(() => saveGrades(pid, code, id), 600);
  }

  async function saveGrades(pid, code, id) {
    const k = copyKey(pid, code, id);
    const project = projectById(pid);
    const grades = st.localGrades[k] || {};
    const record = { g: grades, t: Math.round(totalOf(grades) * 100) / 100, at: Date.now() };
    try {
      if (project.copies.kind === 'asterix' && window.KleoParcCorrection) {
        const saved = await KleoParcCorrection.saveGrades(code, id, record);
        const sess = st.sessions[pid]?.[code];
        if (sess) { sess.grades = sess.grades || {}; sess.grades[id] = saved || record; }
        saveLocalBackup();
      } else {
        await putJson(project.copies.root + '/sessions/' + code + '/grades/' + id, record);
        const sess = st.sessions[pid]?.[code];
        if (sess) { sess.grades = sess.grades || {}; sess.grades[id] = record; }
        saveLocalBackup();
      }
      if (st.saveTimers[k] && st.localGrades[k] === grades) delete st.localGrades[k];
      st.saving[k] = 'saved';
    } catch (e) {
      st.saving[k] = 'error';
    }
    updateTotals();
    renderList();
  }

  /* ---------------- Rendu : liste ---------------- */
  function memberNames(sub) {
    return (sub.group?.members || [])
      .map((m) => [m.firstName, m.lastName].filter(Boolean).join(' ').trim())
      .filter(Boolean).join(' & ');
  }
  function fmtDate(v, withTime) {
    const d = new Date(typeof v === 'number' ? v : Date.parse(v));
    if (Number.isNaN(d.getTime())) return '';
    return withTime
      ? d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function copiesOf(pid, code) {
    const kit = st.kits[pid];
    const raw = st.sessions[pid]?.[code]?.copies || {};
    return Object.entries(raw).filter(([id, payload]) => !copyHidden(pid, code, id, payload)).map(([id, payload]) => {
      let sub = null;
      try { sub = kit ? kit.expand(payload) : null; } catch (e) { sub = null; }
      const at = payload?.at || payload?.submittedAt;
      const names = sub ? memberNames(sub) : '';
      const cls = sub ? sub.group.className : '';
      return { id, payload, sub, at, names: names || payload?.name || 'Élève', cls };
    }).sort((a, b) => String(a.names).localeCompare(String(b.names), 'fr'));
  }

  /* Detection des copies quasi identiques (reponses recopiees d'un
     groupe a l'autre, toutes sessions confondues). Signal discret
     pour le professeur, aucun blocage automatique. */
  let dupCache = { key: '', flags: {} };
  function dupFlags(pid) {
    const kit = st.kits[pid];
    if (!kit) return {};
    const all = [];
    Object.keys(st.sessions[pid] || {}).forEach((code) => {
      copiesOf(pid, code).forEach((c) => { if (c.sub) all.push({ code, ...c }); });
    });
    const key = pid + '|' + all.length + '|' + all.map((c) => c.id + ':' + c.at).join(',');
    if (dupCache.key === key) return dupCache.flags;
    const words = (c) => {
      const text = kit.copyText ? kit.copyText(c.sub) : (() => {
        const texts = [c.sub.conclusion || ''];
        Object.values(c.sub.dossiers || {}).forEach((d) => Object.values(d.answers || {}).forEach((a) => texts.push(a || '')));
        return texts.join(' ');
      })();
      return new Set(String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/).filter((w) => w.length > 2));
    };
    const sets = all.map(words);
    const flags = {};
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (sets[i].size < 40 || sets[j].size < 40) continue;
        let inter = 0;
        sets[i].forEach((w) => { if (sets[j].has(w)) inter++; });
        const sim = inter / (sets[i].size + sets[j].size - inter);
        if (sim >= 0.8) {
          const pct = Math.round(sim * 100);
          flags[all[i].code + '|' + all[i].id] = { with: all[j].names, cls: all[j].cls, pct };
          flags[all[j].code + '|' + all[j].id] = { with: all[i].names, cls: all[i].cls, pct };
        }
      }
    }
    dupCache = { key, flags };
    return flags;
  }

  function renderList() {
    syncFocus();
    const mount = $('#corr-list');
    if (!mount) return;
    const blocks = projects().map((p) => {
      if (!p.copies) {
        return `<section class="corr-act is-paper">
          <h3>${esc(p.title)}</h3>
          <p class="meta">Réponses sur copie papier : aucune copie à recevoir ici.</p>
          ${p.answerKeyUrl ? `<a class="btn btn-ghost btn-sm" href="${esc(p.answerKeyUrl)}" target="_blank" rel="noopener"><svg class="ico"><use href="#i-doc"/></svg>Ouvrir le corrigé</a>` : ''}
        </section>`;
      }
      let current = null;
      try { current = JSON.parse(localStorage.getItem('clio_enquete_sessions') || '{}')[p.id] || null; } catch (e) {}
      const recent = Date.now() - 12 * 3600000;
      /* Les codes sans copie ne restent visibles que s'ils sont récents ou en cours. */
      const sessions = sortedSessions(p.id).filter((s) => copiesOf(p.id, s.code).length
        || s.code === current || s.code === st.code || (Number(s.meta?.createdAt) || 0) > recent);
      const kit = st.kits[p.id];
      const max = kit ? kit.totalMax() : 20;
      const rows = sessions.map((s) => {
        const copies = copiesOf(p.id, s.code);
        const on = st.pid === p.id && st.code === s.code;
        const graded = copies.filter((c) => isGraded(p.id, s.code, c.id)).length;
        const head = `<button type="button" class="corr-session${on ? ' is-on' : ''}${copies.length ? '' : ' is-empty'}" data-corr-session="${esc(p.id)}|${esc(s.code)}">
            <span class="corr-code">${esc(s.code)}</span>
            <span class="corr-session-meta">${esc(fmtDate(s.meta?.createdAt))}</span>
            <span class="badge ${copies.length && graded === copies.length ? 'badge-ready' : 'badge-soft'}">${copies.length ? graded + '/' + copies.length + ' corrigée' + (graded > 1 ? 's' : '') : '0 copie'}</span>
          </button>`;
        if (!on) return head;
        const list = copies.length
          ? copies.map((c) => {
            const done = isGraded(p.id, s.code, c.id);
            const dup = dupFlags(p.id)[s.code + '|' + c.id];
            const total = totalOf(gradesFor(p.id, s.code, c.id));
            return `<button type="button" class="corr-copy${st.copyId === c.id ? ' is-on' : ''}" data-corr-copy="${esc(c.id)}">
                <span><strong>${esc(c.names)}</strong><small>${esc(c.cls || 'Classe ?')} · ${esc(fmtDate(c.at, true))}${dup ? ' · ⚠️ réponses à ' + dup.pct + ' % identiques à ' + esc(dup.with) + (dup.cls ? ' (' + esc(dup.cls) + ')' : '') : ''}</small></span>
                <span class="corr-copy-score${done ? ' is-done' : ''}">${done ? pts(total) + '/' + pts(max) + ' · ' + pts(total / 2) + '/20' : 'À corriger'}</span>
              </button>`;
          }).join('')
          : '<p class="meta corr-none">Aucune copie reçue pour ce code.</p>';
        const tools = copies.length
          ? `<button type="button" class="link-btn corr-export" data-corr-export="${esc(p.id)}|${esc(s.code)}"><svg class="ico"><use href="#i-download"/></svg>Exporter les notes (.csv)</button>`
          : '';
        return head + `<div class="corr-copies">${list}${tools}</div>`;
      }).join('');
      return `<section class="corr-act">
        <div class="corr-act-head"><h3>${esc(p.title)}</h3><button type="button" class="btn btn-ghost btn-sm${st.view === 'bareme' && st.pid === p.id ? ' is-on' : ''}" data-corr-bareme="${esc(p.id)}">Barème</button> <button type="button" class="btn btn-ghost btn-sm${st.view === 'notes' && st.pid === p.id ? ' is-on' : ''}" data-corr-notes="${esc(p.id)}">Notes proposées</button></div>
        ${sessions.length ? rows : `<p class="meta">${st.loaded ? 'Aucun code de session. Crée-le dans le Panneau.' : 'Chargement…'}</p>`}
      </section>`;
    }).join('');
    const nHidden = hiddenCount();
    const auto = autoSettings();
    const autoCtl = `<section class="corr-act corr-auto-ctl"><div class="corr-act-head"><h3>Correction automatique</h3><button type="button" class="btn btn-ghost btn-sm" data-auto-toggle>${auto.on ? 'Désactiver' : 'Activer'}</button></div>
      <label class="meta">Dureté : <strong>${auto.hardness < 85 ? 'douce' : auto.hardness > 115 ? 'sévère' : 'normale'} (${auto.hardness} %)</strong></label>
      <input type="range" min="50" max="150" step="10" value="${auto.hardness}" data-auto-hardness ${auto.on ? '' : 'disabled'} style="width:100%">
      <p class="meta tiny">Douce = plus de points proposés, sévère = moins. Les réponses fermées (mécanismes, tri) ne changent pas. Réglage gardé sur cet appareil.</p></section>`;
    mount.innerHTML = `${st.error ? `<p class="form-warn">${esc(st.error)}</p>` : ''}${autoCtl}${blocks}
      ${nHidden ? `<button type="button" class="btn btn-ghost btn-sm" id="corr-toggle-hidden">${st.showHidden ? 'Masquer les anciennes copies' : 'Afficher les copies masquées (' + nHidden + ')'}</button>` : ''}
      <p class="meta tiny">🛡️ Copies protégées : sauvegarde automatique sur cet appareil à chaque ouverture${readLocalBackup() ? ' · dernière le ' + esc(fmtDate(readLocalBackup().at, true)) + ' (' + countCopies(readLocalBackup().sessions) + ' copies)' : ''}. Si la base tombe, les copies restent affichées depuis la sauvegarde.</p>
      <button type="button" class="btn btn-ghost btn-sm" id="corr-backup">Télécharger la sauvegarde des copies</button>
      <details class="corr-import">
        <summary>Importer une copie (secours)</summary>
        <p class="meta tiny">Lien ou code de correction envoyé par un binôme, ou fichier .json. La copie est rangée dans la session ouverte.</p>
        <textarea class="einput" id="corr-import-text" rows="3" placeholder="Colle le lien ou le code…">${esc(st.pendingImport)}</textarea>
        <div class="corr-import-actions">
          <button type="button" class="btn btn-ghost btn-sm" id="corr-import-btn">Importer</button>
          <label class="btn btn-ghost btn-sm">Fichier .json<input type="file" id="corr-import-file" accept=".json,application/json" hidden></label>
        </div>
      </details>`;
  }

  /* ---------------- Rendu : copie ---------------- */
  function gradeCtl(key, max, grades) {
    const v = grades[key];
    const val = v === undefined || v === null ? '' : v;
    const full = v !== undefined && Number(v) >= max;
    return `<span class="cg${full ? ' is-full' : ''}" data-cg="${esc(key)}">
      <input type="number" class="cg-input" data-grade="${esc(key)}" data-max="${max}" min="0" max="${max}" step="0.25" inputmode="decimal" value="${esc(val)}" aria-label="Points">
      <span class="cg-of">/ ${pts(max)}</span>
      <button type="button" class="cg-max" data-grade-max="${esc(key)}" data-max="${max}" title="Mettre tous les points">Max</button>
    </span>`;
  }

  function renderView(keepScroll) {
    const mount = $('#corr-view');
    if (!mount) return;
    if (st.view === 'bareme') { renderBareme(); return; }
    if (st.view === 'notes') { renderNotes(); return; }
    const project = projectById(st.pid);
    if (!project || !st.code) {
      mount.innerHTML = `<div class="panel corr-empty"><h2>Choisis une copie</h2>
        <p class="meta">Les copies envoyées par les binômes arrivent ici automatiquement, rangées par activité et par code de session. Le code se crée dans le Panneau.</p></div>`;
      return;
    }
    const kit = st.kits[project.id];
    if (!kit) {
      mount.innerHTML = '<div class="panel corr-empty"><p class="meta">Chargement de l’activité…</p></div>';
      loadKit(project).then(() => { renderList(); renderView(); }, () => {
        mount.innerHTML = '<div class="panel corr-empty"><p class="form-warn">Impossible de charger le contenu de l’activité. Vérifie la connexion.</p></div>';
      });
      return;
    }
    const copies = copiesOf(project.id, st.code);
    const copy = copies.find((c) => c.id === st.copyId);
    if (!copy) {
      mount.innerHTML = `<div class="panel corr-empty"><h2>Session ${esc(st.code)}</h2>
        <p class="meta">${copies.length ? 'Choisis un binôme dans la liste.' : 'Aucune copie reçue pour l’instant. La liste se met à jour toute seule.'}</p></div>`;
      return;
    }
    if (!copy.sub) {
      mount.innerHTML = '<div class="panel corr-empty"><p class="form-warn">Copie illisible (format inconnu).</p></div>';
      return;
    }
    const y = window.scrollY;
    const grades = shownGrades(project.id, st.code, copy.id);
    const pending = pendingSections(project.id, st.code, copy.id);
    const ck = copyKey(project.id, st.code, copy.id);
    mount.innerHTML = kit.render({ copy, sub: copy.sub, grades, kit, code: st.code, pending, comment: st.returnComments[ck] || '', returned: st.returned[ck] || null });
    mount.insertAdjacentHTML('beforeend', `<div class="corr-common-actions">
      <button type="button" class="btn btn-ghost btn-sm" id="corr-hide" data-project="${esc(project.id)}" data-code="${esc(st.code)}" data-copy="${esc(copy.id)}">Masquer la copie</button>
    </div>`);
    updateTotals();
    if (keepScroll) window.scrollTo({ top: y });
  }

  function renderRegimes(C, ctx) {
    const { DOSSIERS, MECHANISMS, SORT_COLUMNS, SORT_ITEMS, EVALUATION } = C;
    const { sub, grades, kit, copy } = ctx;
    const pending = ctx.pending || [];
    const max = kit.totalMax();
    const mechLabels = { urss: 'URSS de Staline', allemagne: 'Allemagne nazie', both: 'Les deux' };
    const colLabel = (id) => (SORT_COLUMNS.find((c) => c.id === id) || {}).label || 'Non placé';
    const secMax = (section) => kit.items(sub).filter((i) => i.section === section).reduce((s, i) => s + i.max, 0);

    const questions = DOSSIERS.map((d) => {
      const answers = sub.dossiers?.[d.id]?.answers || {};
      return `<div class="corr-dossier"><h4>Dossier ${esc(d.number)} · ${esc(d.title)}</h4>
        ${d.questions.map((q, i) => {
          const a = String(answers[q.id] || '').trim();
          return `<article class="corr-q">
            <header class="corr-q-head"><span class="corr-q-num">${esc(d.number)}.${i + 1}</span><p>${esc(q.prompt)}</p>${gradeCtl('q:' + q.id, Number(q.points) || 0, grades)}</header>
            <div class="corr-q-body">
              <div class="corr-answer${a ? '' : ' is-blank'}"><span>Réponse du binôme</span><p>${a ? nl2br(a) : 'Non répondu.'}</p></div>
              <div class="corr-key"><span>Corrigé</span><p>${esc(q.correction || '—')}</p><small class="corr-why">${esc(proposalOf(kit.items(sub).find((i) => i.key === 'q:' + q.id)).why)}</small></div>
            </div>
          </article>`;
        }).join('')}
      </div>`;
    }).join('');

    const mechanisms = MECHANISMS.map((m) => {
      const choice = sub.mechanisms?.[m.id]?.choice || '';
      const ok = choice === m.answer;
      return `<tr class="${choice ? (ok ? 'is-ok' : 'is-bad') : 'is-blank'}">
        <td class="corr-mech-label">${esc(m.label)}<small>${esc(m.feedback || '')}</small></td>
        <td><span class="corr-pill">${esc(mechLabels[choice] || 'Non répondu')}</span></td>
        <td><span class="corr-pill is-key">${esc(mechLabels[m.answer] || m.answer)}</span></td>
        <td class="corr-mark">${choice ? (ok ? '✓' : '✗') : '–'}</td>
        <td>${gradeCtl('m:' + m.id, Number(m.points) || 0, grades)}</td>
      </tr>`;
    }).join('');

    const sortCols = SORT_COLUMNS.map((col) => {
      const placed = SORT_ITEMS.filter((i) => sub.sort?.[i.id] === col.id);
      return `<div class="corr-col corr-col-${esc(col.id)}">
        <h5>${esc(col.label)}<small>${placed.length} élément${placed.length > 1 ? 's' : ''}</small></h5>
        ${placed.length ? placed.map((i) => sortChip(i, true)).join('') : '<p class="meta tiny">Rien de placé ici.</p>'}
      </div>`;
    }).join('');
    const unplaced = SORT_ITEMS.filter((i) => !sub.sort?.[i.id]);
    function sortChip(i, placed) {
      const ok = placed && sub.sort?.[i.id] === i.answer;
      return `<div class="corr-chip ${placed ? (ok ? 'is-ok' : 'is-bad') : 'is-blank'}" title="${esc(i.feedback || '')}">
        <p><span class="corr-mark">${placed ? (ok ? '✓' : '✗') : '–'}</span>${esc(i.text)}</p>
        ${ok ? '' : `<small>Attendu : ${esc(colLabel(i.answer))}</small>`}
        ${gradeCtl('s:' + i.id, Number(i.points) || 0, grades)}
      </div>`;
    }
    const sortRight = SORT_ITEMS.filter((i) => sub.sort?.[i.id] === i.answer).length;
    const mechRight = MECHANISMS.filter((m) => sub.mechanisms?.[m.id]?.choice === m.answer).length;

    const svg = kit.mapSvg(sub);
    const nodes = sub.map?.nodes || [];
    const sourced = nodes.filter((n) => n.source).length;
    const conclusion = String(sub.conclusion || '').trim();
    const sentences = conclusion ? conclusion.split(/[.!?…]+(?:\s|$)/).filter((x) => x.trim().length > 2).length : 0;

    const secHead = (title, section, label, extra = '') => {
      const auto = pending.includes(section);
      const action = auto
        ? `<button type="button" class="btn btn-primary btn-sm corr-sec-ok" data-section-ok="${section}" title="Valider la correction automatique">OK</button>`
        : `<button type="button" class="btn btn-ghost btn-sm corr-sec-max" data-section-max="${section}">${esc(label)}</button>`;
      return `<header class="corr-sec-head${auto ? ' is-auto' : ''}">
        <div><h3>${esc(title)}</h3>${extra}${auto ? '<p class="corr-auto-note">Corrigé automatiquement. Vérifie, ajuste si besoin, puis appuie sur OK.</p>' : ''}</div>
        <div class="corr-sec-right"><span class="corr-sec-total" data-sec-total="${section}">0</span><span class="meta"> / ${pts(secMax(section))}</span>
        ${action}</div>
      </header>`;
    };

    return `<article class="corr-doc">
      <header class="panel corr-head">
        <div>
          <p class="eyebrow">Copie · session ${esc(ctx.code)}</p>
          <h2>${esc(copy.names)}</h2>
          <p class="meta">${esc(sub.group.className || 'Classe non renseignée')} · envoyée le ${esc(fmtDate(copy.at, true))}</p>
        </div>
        <div class="corr-total"><div class="corr-total-score"><strong data-total>0</strong><span>/ ${pts(max)} pts</span></div><div class="corr-note20">Note : <strong data-note20>0</strong> / 20</div><p class="corr-total-names">${esc(copy.names)}</p><small class="corr-save" data-save-state></small></div>
      </header>

      <section class="panel corr-sec">
        ${secHead("Questions d'enquête", 'questions', 'Tout au max', '<p class="meta">Notes proposées automatiquement, à vérifier puis valider avec OK.</p>')}
        ${questions}
      </section>

      <section class="panel corr-sec">
        ${secHead('Boîte à outils · mécanismes', 'mechanisms', 'Max aux réponses justes', `<p class="meta">${mechRight} / ${MECHANISMS.length} justes</p>`)}
        <div class="corr-table-wrap"><table class="corr-table">
          <thead><tr><th>Affirmation</th><th>Binôme</th><th>Attendu</th><th></th><th>Points</th></tr></thead>
          <tbody>${mechanisms}</tbody>
        </table></div>
      </section>

      <section class="panel corr-sec">
        ${secHead('Tri comparatif', 'sort', 'Max aux réponses justes', `<p class="meta">${sortRight} / ${SORT_ITEMS.length} bien placés · survole un élément pour lire le corrigé</p>`)}
        <div class="corr-cols">${sortCols}</div>
        ${unplaced.length ? `<div class="corr-unplaced"><h5>Non placés</h5>${unplaced.map((i) => sortChip(i, false)).join('')}</div>` : ''}
      </section>

      <section class="panel corr-sec">
        <header class="corr-sec-head"><div><h3>Carte mentale</h3><p class="meta">${nodes.length} nœud${nodes.length > 1 ? 's' : ''} · ${(sub.map?.links || []).length} lien${(sub.map?.links || []).length > 1 ? 's' : ''} · ${sourced} sourcé${sourced > 1 ? 's' : ''}</p></div>
          <div class="corr-sec-right"><span class="badge badge-soft">Non notée</span></div></header>
        <div class="corr-map" data-corr-zoom role="button" tabindex="0" aria-label="Agrandir la carte">${svg || '<p class="meta">Carte non fournie.</p>'}</div>
        ${svg ? '<p class="meta tiny">Touche la carte pour l’agrandir.</p>' : ''}
        ${nodes.length ? `<details class="corr-nodes"><summary>Détail des nœuds et des sources</summary><ul>${nodes.filter((n) => n.category !== 'central').map((n) => `<li><strong>${esc(n.title)}</strong>${n.note ? ' · ' + esc(n.note) : ''}${n.source ? `<small>Source : ${esc(n.source)}</small>` : '<small class="is-missing">Sans source</small>'}</li>`).join('')}</ul></details>` : ''}
      </section>

      <section class="panel corr-sec">
        <header class="corr-sec-head"><div><h3>Conclusion</h3><p class="meta">${conclusion ? sentences + ' phrase' + (sentences > 1 ? 's' : '') : 'Non rédigée'}</p></div>
          <div class="corr-sec-right">${gradeCtl('conclusion', Number(EVALUATION.conclusion.points) || 0, grades)}</div></header>
        <div class="corr-answer${conclusion ? '' : ' is-blank'}"><span>Réponse du binôme</span><p>${conclusion ? nl2br(conclusion) : 'Non rédigée.'}</p></div>
        <div class="corr-key"><span>Attendu</span><p>${esc(EVALUATION.conclusion.correction)}</p><small class="corr-why">${esc(proposalOf(kit.items(sub).find((i) => i.key === 'conclusion')).why)}</small></div>
      </section>

      <footer class="panel corr-foot">
        <div class="corr-foot-total"><strong>Total <span data-total>0</span> / ${pts(max)} pts · Note <span data-note20>0</span> / 20</strong><span class="corr-total-names">${esc(copy.names)}</span></div>
        <span class="corr-save" data-save-state></span>
        <button type="button" class="btn btn-primary btn-sm" data-corr-next>Copie suivante<svg class="ico"><use href="#i-arrow-right"/></svg></button>
      </footer>
    </article>`;
  }

  async function sendCorrectedCopy() {
    const { pid, code, copyId } = st;
    if (!pid || !code || !copyId) return;
    const project = projectById(pid);
    const kit = st.kits[pid];
    if (!project || !kit || project.copies.kind !== 'asterix') return;
    const copy = copiesOf(pid, code).find((c) => c.id === copyId);
    if (!copy || !copy.sub) return;
    const pending = pendingSections(pid, code, copyId);
    if (pending.length && !window.confirm('Certaines sections ne sont pas encore validées. Envoyer la copie corrigée avec les notes proposées ?')) return;
    const k = copyKey(pid, code, copyId);
    const comment = String(st.returnComments[k] || '').trim().slice(0, 1200);
    const grades = shownGrades(pid, code, copyId);
    const sub = copy.sub;
    const allItems = kit.items(sub);
    const order = (kit.sectionOrderBy && kit.sectionOrderBy[sub.activity]) || kit.sectionOrder || [];
    const sectionOf = (key) => (kit.sectionOf ? kit.sectionOf(key) : key);
    const sections = [];
    order.forEach((id) => {
      const list = allItems.filter((it) => sectionOf(it.key) === id);
      if (!list.length) return;
      sections.push({
        id,
        title: kit.sectionTitle ? kit.sectionTitle(id, sub.activity) : id,
        items: list.map((it) => ({
          label: it.label,
          answer: String(it.answer == null ? '' : it.answer),
          written: !!it.written,
          correct: it.written ? null : !!it.correct,
          expected: it.expectedText || '',
          max: Number(it.max) || 0,
          points: Number(grades[it.key]) || 0
        }))
      });
    });
    const total = totalOf(grades);
    const maxPts = kit.totalMax();
    const note = maxPts ? total * 20 / maxPts : total / 2;
    const device = copy.payload.device || copy.id.slice(0, -(String(sub.activity).length + 1));
    const payload = {
      v: 1, kind: 'parc-asterix-correction', at: Date.now(),
      name: copy.names, activity: sub.activity, session: code, device,
      total, max: maxPts, note, comment, pending: pending.length > 0, sections
    };
    const btn = document.querySelector('#corr-view [data-send-corrected]');
    if (btn) { btn.disabled = true; btn.textContent = 'Envoi…'; }
    let res = null;
    try { res = await window.KleoParcCorrection.sendCorrection(device, sub.activity, payload); } catch (e) { res = { ok: false }; }
    if (res && res.ok) {
      st.returned[k] = { at: payload.at, total, max: maxPts, note };
      try { localStorage.setItem('clio.parc.corr.returns.v1', JSON.stringify(st.returned)); } catch (e) {}
      toast('Copie corrigée envoyée à ' + copy.names + '.');
      renderView(true);
    } else {
      if (btn) { btn.disabled = false; btn.textContent = 'Envoyer la copie corrigée'; }
      toast('Envoi impossible. Vérifie la connexion.');
    }
  }

  function notesRows(pid) {
    const kit = st.kits[pid]; if (!kit) return [];
    const dup = dupFlags(pid); const rows = [];
    Object.keys(st.sessions[pid] || {}).forEach((code) => copiesOf(pid, code).forEach((c) => {
      if (!c.sub) return;
      const items = kit.items(c.sub);
      const proposed = items.filter((i) => autoSettings().on || !i.written).reduce((sum, i) => sum + proposalOf(i).value, 0);
      const saved = gradesFor(pid, code, c.id);
      rows.push({ code, id: c.id, names: c.names, cls: c.cls || 'Classe ?', members: (c.sub.group?.members || []), proposed,
        validated: Object.keys(saved).length ? totalOf(saved) : null,
        empty: items.filter((i) => i.written && !String(i.answer || '').trim()).length,
        dup: dup[code + '|' + c.id] || null });
    }));
    return rows.sort((a, b) => a.cls.localeCompare(b.cls, 'fr') || a.names.localeCompare(b.names, 'fr'));
  }
  function renderNotes() {
    const mount = $('#corr-view'); const project = baremeProject(); if (!mount || !project) return;
    if (!st.kits[project.id]) { mount.innerHTML = '<div class="panel corr-empty"><p class="meta">Chargement…</p></div>'; loadKit(project).then(() => renderView(), () => {}); return; }
    const rows = notesRows(project.id);
    mount.innerHTML = `<article class="corr-doc"><header class="panel corr-head"><div><p class="eyebrow">Correcteur automatique</p><h2>Notes proposées</h2><p class="meta">Proposition seulement : rien n'est enregistré tant que le professeur n'a pas validé chaque copie. Triées par classe.</p></div></header>
    <section class="panel corr-sec"><div class="corr-table-wrap"><table class="corr-table"><thead><tr><th>Classe</th><th>Groupe</th><th>Proposée /40</th><th>Note /20</th><th>Validée</th><th>Alertes</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.cls)}</td><td>${esc(r.names)}</td><td><strong>${pts(r.proposed)}</strong></td><td>${pts(r.proposed / 2)}</td><td>${r.validated === null ? '—' : pts(r.validated) + '/40'}</td><td>${r.empty ? r.empty + ' réponse(s) vide(s) ' : ''}${r.dup ? '⚠️ ' + r.dup.pct + ' % identique à ' + esc(r.dup.with) : ''}</td></tr>`).join('') || '<tr><td colspan="6">Aucune copie.</td></tr>'}
    </tbody></table></div><p><button type="button" class="btn btn-primary btn-sm" data-notes-copy>Copier le tableau (prêt à recopier)</button> <button type="button" class="btn btn-ghost btn-sm" data-notes-csv>Télécharger (.csv)</button> <button type="button" class="btn btn-ghost btn-sm" data-notes-ed>Export École Directe (un élève par ligne)</button></p></section>${bilanHtml(project.id)}</article>`;
  }
  function bilanHtml(pid) {
    const kit = st.kits[pid]; if (!kit) return '';
    const stats = {};
    Object.keys(st.sessions[pid] || {}).forEach((code) => copiesOf(pid, code).forEach((c) => {
      if (!c.sub) return;
      kit.items(c.sub).forEach((i) => {
        const key = i.section + '|' + i.label;
        stats[key] = stats[key] || { label: i.label, section: i.section, sum: 0, max: i.max, n: 0, zero: 0 };
        const v = proposalOf(i).value;
        stats[key].sum += v; stats[key].n++; if (!v) stats[key].zero++;
      });
    }));
    const list = Object.values(stats).filter((x) => x.n)
      .map((x) => ({ ...x, pct: Math.round(100 * x.sum / (x.max * x.n)) }))
      .sort((a, b) => a.pct - b.pct);
    if (!list.length) return '';
    const sectionName = { questions: 'Questions', mecanismes: 'Mécanismes', tri: 'Comparer', conclusion: 'Conclusion', ...(kit.sectionLabels || {}) };
    return `<section class="panel corr-sec"><h3>Bilan de classe — à réexpliquer en priorité</h3>
    <p class="meta">Réussite moyenne par question, de la plus ratée à la mieux réussie, d'après les notes proposées.</p>
    ${list.map((x) => `<div class="corr-bilan-row"><span class="corr-bilan-label"><strong>${esc(sectionName[x.section] || x.section)}</strong> · ${esc(x.label)} <small>(${x.zero}/${x.n} à zéro)</small></span>
      <span class="corr-bilan-bar"><i style="width:${x.pct}%"></i></span><strong>${x.pct} %</strong></div>`).join('')}
    </section>`;
  }
  function ecoleDirecteText(pid) {
    const f = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
    const lines = [['Classe', 'Nom', 'Prénom', 'Note /20'].join(';')];
    notesRows(pid).forEach((r) => {
      const note = (r.validated === null ? r.proposed : r.validated) / 2;
      (r.members.length ? r.members : [{ firstName: r.names, lastName: '' }]).forEach((m) => {
        lines.push([r.cls, m.lastName || '', m.firstName || '', f(note)].join(';'));
      });
    });
    return lines.join('\n');
  }
  function notesText(pid, sep) {
    const f = (v) => String(v).replace('.', ',');
    return [['Classe', 'Groupe', 'Note proposée /40', 'Note /20', 'Note validée /40'].join(sep),
      ...notesRows(pid).map((r) => [r.cls, r.names, f(r.proposed), f(r.proposed / 2), r.validated === null ? '' : f(r.validated)].join(sep))].join('\n');
  }

  /* ---------------- Barème ---------------- */
  function baremeProject() {
    return projectById(st.pid) && projectById(st.pid).copies ? projectById(st.pid) : withCopies()[0];
  }
  function renderBareme() {
    const mount = $('#corr-view');
    const project = baremeProject();
    if (!mount || !project) return;
    const kit = st.kits[project.id];
    if (!kit) {
      mount.innerHTML = '<div class="panel corr-empty"><p class="meta">Chargement du barème…</p></div>';
      loadKit(project).then(() => renderView(), () => {
        mount.innerHTML = '<div class="panel corr-empty"><p class="form-warn">Impossible de charger l’activité. Vérifie la connexion.</p></div>';
      });
      return;
    }
    const b = st.bareme[project.id] || (st.bareme[project.id] = kit.currentBareme());
    if (kit.baremeLayout === 'asterix') { renderAsterixBareme(project, kit, b); return; }
    const { DOSSIERS, MECHANISMS, SORT_ITEMS } = kit.C;
    const input = (path, v) => `<input type="number" class="cg-input bar-input" data-bar="${esc(path)}" min="0" step="0.25" inputmode="decimal" value="${esc(v)}" aria-label="Points">`;
    const row = (label, path, v) => `<li class="bar-row"><p>${label}</p>${input(path, v)}<span class="cg-of">pt</span></li>`;
    const all = (sec) => `<span class="bar-all"><span class="meta tiny">Tout à</span><input type="number" class="cg-input bar-input" data-bar-all="${sec}" min="0" step="0.25" inputmode="decimal" placeholder="…" aria-label="Mettre la même valeur partout"></span>`;
    const head = (title, sec) => `<header class="corr-sec-head"><div><h3>${esc(title)}</h3></div>
      <div class="corr-sec-right"><span class="corr-sec-total" data-bar-total="${sec}">0</span><span class="meta"> pts</span>${sec === 'conclusion' ? '' : all(sec)}</div></header>`;
    mount.innerHTML = `<article class="corr-doc bar-doc">
      <header class="panel corr-head">
        <div><p class="eyebrow">Barème</p><h2>${esc(project.title)}</h2>
          <p class="meta">Contrôle noté sur 40 : chaque question, chaque mécanisme et chaque tuile du tri valent 1 point, la conclusion 4 points. La note sur 20 est calculée automatiquement (total ÷ 2). La carte mentale n’est pas notée.</p></div>
        <div class="corr-total"><div class="corr-total-score"><strong data-bar-grand>0</strong><span>/ 40 pts</span></div><small class="corr-save" data-bar-state></small></div>
      </header>
      <section class="panel corr-sec">${head("Questions d'enquête", 'q')}
        ${DOSSIERS.map((d) => `<div class="corr-dossier"><h4>Dossier ${esc(d.number)} · ${esc(d.title)}</h4><ul class="bar-list">
          ${d.questions.map((q, i) => row(`<span class="corr-q-num">${esc(d.number)}.${i + 1}</span>${esc(q.prompt)}`, 'q.' + q.id, b.q[q.id])).join('')}</ul></div>`).join('')}
      </section>
      <section class="panel corr-sec">${head('Boîte à outils · mécanismes', 'm')}
        <ul class="bar-list">${MECHANISMS.map((m) => row(esc(m.label), 'm.' + m.id, b.m[m.id])).join('')}</ul>
      </section>
      <section class="panel corr-sec">${head('Tri comparatif', 's')}
        <ul class="bar-list">${SORT_ITEMS.map((i) => row(esc(i.text), 's.' + i.id, b.s[i.id])).join('')}</ul>
      </section>
      <section class="panel corr-sec">${head('Conclusion', 'conclusion')}
        <ul class="bar-list">${row('Conclusion comparative', 'conclusion', b.conclusion)}</ul>
      </section>
      <footer class="panel corr-foot">
        <strong>Total <span data-bar-grand>0</span> / 40 pts</strong>
        <span class="corr-save" data-bar-state></span>
        <button type="button" class="btn btn-ghost btn-sm" data-bar-reset>Barème d’origine</button>
        <button type="button" class="btn btn-primary btn-sm" data-bar-save>Enregistrer le barème</button>
      </footer>
    </article>`;
    updateBaremeTotals();
  }
  function baremeSum(b, sec) {
    if (sec === 'conclusion') return Number(b.conclusion) || 0;
    return Object.values(b[sec] || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  }
  function updateBaremeTotals() {
    const project = baremeProject();
    const b = project && st.bareme[project.id];
    if (!b) return;
    const kitB = project && st.kits[project.id];
    if (kitB && kitB.baremeLayout === 'asterix') {
      const totals = kitB.baremeTotals(b);
      document.querySelectorAll('#corr-view [data-bar-total]').forEach((el) => { el.textContent = pts(totals[el.dataset.barTotal] || 0); });
      const labelA = st.baremeSaving === 'saving' ? 'Enregistrement…' : st.baremeSaving === 'error' ? 'Non enregistré : vérifie la connexion'
        : st.baremeSaving === 'saved' ? 'Enregistré' : st.baremeSaving === 'dirty' ? 'Modifications non enregistrées' : '';
      const off = Object.values(totals).some((v) => Math.abs(v - 40) > 0.001);
      document.querySelectorAll('#corr-view [data-bar-state]').forEach((el) => {
        el.textContent = (off ? 'Total différent de 40. ' : '') + labelA;
        el.classList.toggle('is-error', st.baremeSaving === 'error');
      });
      return;
    }
    const secs = ['q', 'm', 's', 'conclusion'];
    document.querySelectorAll('#corr-view [data-bar-total]').forEach((el) => { el.textContent = pts(baremeSum(b, el.dataset.barTotal)); });
    const grand = secs.reduce((s, k) => s + baremeSum(b, k), 0);
    document.querySelectorAll('#corr-view [data-bar-grand]').forEach((el) => {
      el.textContent = pts(grand);
      el.classList.toggle('is-off', Math.abs(grand - 40) > 0.001);
    });
    const label = st.baremeSaving === 'saving' ? 'Enregistrement…' : st.baremeSaving === 'error' ? 'Non enregistré : vérifie la connexion'
      : st.baremeSaving === 'saved' ? 'Enregistré' : st.baremeSaving === 'dirty' ? 'Modifications non enregistrées' : '';
    document.querySelectorAll('#corr-view [data-bar-state]').forEach((el) => {
      el.textContent = (Math.abs(grand - 40) > 0.001 ? 'Total différent de 40. ' : '') + label;
      el.classList.toggle('is-error', st.baremeSaving === 'error');
    });
  }
  function setBar(path, value) {
    const project = baremeProject();
    const b = project && st.bareme[project.id];
    if (!b) return;
    const v = value === '' || Number.isNaN(Number(value)) ? 0 : Math.max(0, Number(value));
    if (b && b.max && typeof b.max === 'object') {
      b.max[path] = v;
      st.baremeSaving = 'dirty';
      updateBaremeTotals();
      return;
    }
    const [sec, id] = path.split('.');
    if (sec === 'conclusion') b.conclusion = v; else b[sec][id] = v;
    st.baremeSaving = 'dirty';
    updateBaremeTotals();
  }
  async function saveBareme() {
    const project = baremeProject();
    const kit = project && st.kits[project.id];
    const b = project && st.bareme[project.id];
    if (!kit || !b) return;
    st.baremeSaving = 'saving'; updateBaremeTotals();
    try {
      if (project.copies.kind === 'asterix') {
        try { localStorage.setItem('clio.parc.bareme.v1', JSON.stringify(b)); } catch (e) {}
      } else {
        await putJson(project.copies.root + '/bareme', { ...b, v: 2, at: Date.now() });
      }
      kit.applyBareme(b);
      st.baremeSaving = 'saved';
      toast('Barème enregistré.');
      renderList();
    } catch (e) { st.baremeSaving = 'error'; }
    updateBaremeTotals();
  }

  function updateTotals() {
    const { pid, code, copyId } = st;
    if (!pid || !code || !copyId) return;
    const kit = st.kits[pid];
    const grades = shownGrades(pid, code, copyId);
    const pend = pendingSections(pid, code, copyId);
    const pendKeys = new Set(Object.keys(proposalsFor(pid, code, copyId, pend)));
    document.querySelectorAll('#corr-view [data-total]').forEach((el) => { el.textContent = pts(totalOf(grades)); });
    document.querySelectorAll('#corr-view [data-note20]').forEach((el) => { el.textContent = pts(totalOf(grades) / 2); });
    if (kit) {
      const copy = copiesOf(pid, code).find((c) => c.id === copyId);
      const list = kit.items(copy && copy.sub);
      document.querySelectorAll('#corr-view [data-sec-total]').forEach((el) => {
        const sec = el.dataset.secTotal;
        el.textContent = pts(list.filter((i) => i.section === sec).reduce((s, i) => s + (Number(grades[i.key]) || 0), 0));
      });
    }
    document.querySelectorAll('#corr-view [data-cg]').forEach((el) => {
      const input = el.querySelector('input');
      const max = Number(input.dataset.max);
      const v = grades[el.dataset.cg];
      el.classList.toggle('is-full', v !== undefined && Number(v) >= max);
      el.classList.toggle('is-auto', pendKeys.has(el.dataset.cg));
      if (document.activeElement !== input) input.value = v === undefined ? '' : v;
    });
    const s = st.saving[copyKey(pid, code, copyId)];
    const label = s === 'saving' ? 'Enregistrement…' : s === 'error' ? 'Non enregistré : vérifie la connexion' : s === 'saved' ? 'Enregistré' : (isGraded(pid, code, copyId) ? 'Enregistré' : '');
    document.querySelectorAll('#corr-view [data-save-state]').forEach((el) => {
      el.textContent = label;
      el.classList.toggle('is-error', s === 'error');
    });
  }

  /* ---------------- Import de secours ---------------- */
  function b64urlToBytes(v) {
    const clean = String(v || '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(clean + '==='.slice((clean.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function decodeCopyCode(input) {
    let value = String(input || '').trim();
    try { const u = new URL(value); value = u.searchParams.get('copie') || (u.hash.split('/copie/')[1] || value); } catch (e) {}
    try { value = decodeURIComponent(value); } catch (e) {}
    value = value.replace(/\s+/g, '');
    if (value.length > 400000) throw new Error('trop gros');
    const prefix = value[0];
    const body = value.slice(1);
    let json = '';
    if (prefix === 'z') {
      const stream = new Blob([b64urlToBytes(body)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      json = await new Response(stream).text();
      if (json.length > 1000000) throw new Error('trop gros');
    } else if (prefix === 'j') {
      json = new TextDecoder().decode(b64urlToBytes(body));
    } else {
      json = value;
    }
    return JSON.parse(json);
  }

  async function importPayload(parsed) {
    const project = withCopies()[0];
    if (!project) return;
    const kit = await loadKit(project);
    const sub = kit.expand(parsed);
    if (!sub || !sub.group || !sub.map) throw new Error('format');
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(sub.id || '')) sub.id = 'copie-' + Date.now();
    let code = st.pid === project.id ? st.code : null;
    if (!code) code = (sortedSessions(project.id)[0] || {}).code;
    if (!code) { toast('Crée d’abord un code de session dans le Panneau.'); return; }
    await putJson(project.copies.root + '/sessions/' + code + '/copies/' + sub.id, kit.compact(sub));
    st.pid = project.id; st.code = code; st.copyId = sub.id;
    st.pendingImport = '';
    await refresh(true);
    renderView();
    toast('Copie ajoutée à la session ' + code + '.');
  }

  /* ---------------- Export CSV ---------------- */
  function exportCsv(pid, code) {
    const kit = st.kits[pid];
    if (!kit) return;
    const keys = kit.csvKeys();
    const header = ['Classe', 'Binôme', 'Envoi', ...kit.csvHeader(), 'Total', 'Barème', 'Note /20'];
    const rows = copiesOf(pid, code).map((c) => {
      const g = gradesFor(pid, code, c.id);
      return [c.cls, c.names, fmtDate(c.at, true), ...keys.map((k) => g[k] ?? ''), pts(totalOf(g)), pts(kit.totalMax()), pts(totalOf(g) / 2)];
    });
    /* Cellules texte neutralisées contre les formules de tableur. */
    const cell = (v) => {
      let text = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'notes-' + code + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------------- Événements ---------------- */
  function bind() {
    const screen = $('#screen-correction');
    if (!screen || st.mounted) return;
    st.mounted = true;

    screen.addEventListener('click', async (e) => {
      const t = e.target;
      const sess = t.closest('[data-corr-session]');
      if (sess) {
        const [pid, code] = sess.dataset.corrSession.split('|');
        const same = st.pid === pid && st.code === code;
        st.view = 'copies';
        st.pid = pid; st.code = same ? null : code; st.copyId = null;
        if (!same) {
          const project = projectById(pid);
          if (project && !st.kits[pid]) loadKit(project).then(() => { renderList(); }, () => {});
        }
        renderList(); renderView();
        return;
      }
      if (t.closest('#corr-list-toggle')) { st.listPinned = !st.listPinned; syncFocus(); return; }
      if (t.closest('#corr-backup')) { downloadBackup(); return; }
      if (t.closest('#corr-toggle-hidden')) { st.showHidden = !st.showHidden; renderList(); renderView(); return; }
      const hideBtn = t.closest('#corr-hide');
      if (hideBtn) {
        hideKeys([copyKey(hideBtn.dataset.project, hideBtn.dataset.code, hideBtn.dataset.copy)]);
        st.copyId = null; st.listPinned = false;
        renderList(); renderView();
        toast('Copie masquée. Elle reste récupérable avec « Afficher les copies masquées ».');
        return;
      }
      const cp = t.closest('[data-corr-copy]');
      if (cp) {
        st.view = 'copies';
        st.listPinned = false;
        st.copyId = cp.dataset.corrCopy;
        renderList(); renderView();
        $('#corr-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const mx = t.closest('[data-grade-max]');
      if (mx) { setGrade(mx.dataset.gradeMax, Number(mx.dataset.max), Number(mx.dataset.max)); return; }
      if (t.closest('[data-auto-toggle]')) { try { localStorage.setItem('clio.corr.auto', autoSettings().on ? '0' : '1'); } catch (e) {} renderList(); renderView(); return; }
      const openNotes = t.closest('[data-corr-notes]');
      if (openNotes) { st.view = 'notes'; st.pid = openNotes.dataset.corrNotes; st.copyId = null; renderList(); renderView(); $('#corr-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (t.closest('[data-notes-copy]')) { navigator.clipboard?.writeText(notesText(st.pid, '\t')); toast('Tableau copié.'); return; }
      if (t.closest('[data-notes-ed]')) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + ecoleDirecteText(st.pid)], { type: 'text/csv;charset=utf-8' })); a.download = 'notes-ecole-directe.csv'; document.body.appendChild(a); a.click(); a.remove(); toast('Export École Directe téléchargé : un élève par ligne, note validée si elle existe, sinon proposée.'); return; }
      if (t.closest('[data-notes-csv]')) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + notesText(st.pid, ';')], { type: 'text/csv;charset=utf-8' })); a.download = 'notes-proposees-clio.csv'; document.body.appendChild(a); a.click(); a.remove(); return; }
      const openBar = t.closest('[data-corr-bareme]');
      if (openBar) { st.view = 'bareme'; st.pid = openBar.dataset.corrBareme; st.copyId = null; renderList(); renderView(); $('#corr-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (t.closest('[data-bar-save]')) { saveBareme(); return; }
      if (t.closest('[data-bar-reset]')) {
        const project = baremeProject(); const kit = project && st.kits[project.id];
        if (kit) { st.bareme[project.id] = JSON.parse(JSON.stringify(kit.defaults)); st.baremeSaving = 'dirty'; renderView(); }
        return;
      }
      const ok = t.closest('[data-section-ok]');
      if (ok) { validateSection(ok.dataset.sectionOk); toast('Correction validée.'); return; }
      const sm = t.closest('[data-section-max]');
      if (sm) {
        const kit = st.kits[st.pid];
        const copy = copiesOf(st.pid, st.code).find((c) => c.id === st.copyId);
        if (!kit || !copy) return;
        kit.items(copy.sub).filter((i) => i.section === sm.dataset.sectionMax).forEach((i) => {
          const value = i.correct === null ? i.max : (i.correct ? i.max : 0);
          setGrade(i.key, value, i.max);
        });
        return;
      }
      if (t.closest('[data-send-corrected]')) { sendCorrectedCopy(); return; }
      const next = t.closest('[data-corr-next]');
      if (next) {
        const list = copiesOf(st.pid, st.code);
        const i = list.findIndex((c) => c.id === st.copyId);
        const after = list.slice(i + 1).find((c) => !isGraded(st.pid, st.code, c.id)) || list[i + 1];
        if (after) { st.copyId = after.id; renderList(); renderView(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        else toast('C’était la dernière copie de la session.');
        return;
      }
      const ex = t.closest('[data-corr-export]');
      if (ex) { const [pid, code] = ex.dataset.corrExport.split('|'); exportCsv(pid, code); return; }
      const zoom = t.closest('[data-corr-zoom]');
      if (zoom && zoom.querySelector('svg')) {
        const box = $('#corr-zoom');
        if (box) { box.querySelector('.corr-zoom-body').innerHTML = zoom.innerHTML; box.hidden = false; }
        return;
      }
      if (t.closest('#corr-zoom')) { $('#corr-zoom').hidden = true; return; }
      if (t.closest('#corr-refresh')) { refresh(); return; }
      const delAll = t.closest('#corr-delete-all');
      if (delAll) {
        if (!confirm('Masquer toutes les copies existantes ? Elles ne sont pas supprimées : tu pourras les réafficher avec « Afficher les copies masquées ».')) return;
        const keys = [];
        withCopies().forEach((p) => Object.entries(st.sessions[p.id] || {}).forEach(([code, s]) => {
          Object.keys(s.copies || {}).forEach((id) => keys.push(copyKey(p.id, code, id)));
        }));
        hideKeys(keys);
        st.copyId = null; st.listPinned = false;
        renderList(); renderView();
        toast('Toutes les copies existantes sont masquées.');
        return;
      }
      const del = t.closest('#corr-delete');
      if (del) {
        const pid = del.dataset.project || '';
        const code = del.dataset.code || '';
        const id = del.dataset.copy || '';
        if (!pid || !code || !id) return;
        if (!confirm('Supprimer cette copie ? Cette action est définitive.')) return;
        del.disabled = true;
        del.textContent = 'Suppression…';
        deleteCopy(pid, code, id).then(() => {
          st.copyId = null;
          renderList();
          renderView();
          toast('Copie supprimée.');
        }, (err) => {
          del.disabled = false;
          del.textContent = 'Supprimer la copie';
          if (String(err && err.message).indexOf('401') >= 0) {
            if (confirm('La base de données refuse la suppression définitive (règles Firebase). Masquer cette copie sur cet appareil ?')) {
              hideKeys([copyKey(pid, code, id)]);
              st.copyId = null;
              renderList();
              renderView();
              toast('Copie masquée sur cet appareil.');
            } else {
              toast('Suppression refusée par la base de données.');
            }
          } else {
            toast('Suppression impossible. Vérifie la connexion.');
          }
        });
        return;
      }
      if (t.closest('#corr-import-btn')) {
        const text = $('#corr-import-text')?.value || '';
        if (!text.trim()) return;
        try { await importPayload(await decodeCopyCode(text)); } catch (err) { toast('Lien ou code illisible.'); }
      }
    });

    screen.addEventListener('input', (e) => {
      const input = e.target.closest('[data-grade]');
      if (input) setGrade(input.dataset.grade, input.value, Number(input.dataset.max));
      const bar = e.target.closest('[data-bar]');
      if (bar) setBar(bar.dataset.bar, bar.value);
      const barAll = e.target.closest('[data-bar-all]');
      if (barAll && barAll.value !== '') {
        const sec = barAll.dataset.barAll;
        document.querySelectorAll('#corr-view [data-bar^="' + sec + '."]').forEach((el) => { el.value = barAll.value; setBar(el.dataset.bar, barAll.value); });
      }
      const hard = e.target.closest('[data-auto-hardness]');
      if (hard) { try { localStorage.setItem('clio.corr.durete', hard.value); } catch (e) {} renderList(); renderView(true); }
      const rc = e.target.closest('#corr-return-comment');
      if (rc) { const k = copyKey(st.pid, st.code, st.copyId); st.returnComments[k] = rc.value; }
      const imp = e.target.closest('#corr-import-text');
      if (imp) st.pendingImport = imp.value;
    });
    screen.addEventListener('change', async (e) => {
      const input = e.target.closest('[data-grade]');
      if (input) { updateTotals(); return; }
      const file = e.target.closest('#corr-import-file');
      if (file && file.files && file.files[0]) {
        try {
          if (file.files[0].size > 1000000) throw new Error('trop gros');
          await importPayload(JSON.parse(await file.files[0].text()));
        } catch (err) { toast('Fichier illisible ou trop gros.'); }
        file.value = '';
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { const z = $('#corr-zoom'); if (z) z.hidden = true; }
    });
  }

  /** Ouvre l'espace (appelé par la navigation de Clio). arg : 'CODE' ou 'copie/<code>'. */
  function ensureParcReception() {
    if (!window.KleoParcCorrection) return;
    try {
      KleoParcCorrection.configure({ onUpdate: () => { if (document.body.classList.contains('is-correction')) refresh(true); } });
      const code = window.ClioAuth && ClioAuth.teacherCode ? ClioAuth.teacherCode() : '';
      if (code) KleoParcCorrection.start(code);
    } catch (e) {}
  }

  function show(arg) {
    bind();
    ensureParcReception();
    const parts = String(arg || '').split('/');
    if (parts[0] === 'bareme') {
      const p = (parts[1] && projectById(parts[1])) || withCopies()[0];
      if (p) { st.view = 'bareme'; st.pid = p.id; st.copyId = null; }
      history.replaceState(null, '', '#/correction');
      refresh();
    } else if (parts[0] === 'copie' && parts[1]) {
      st.pendingImport = decodeURIComponent(parts.slice(1).join('/'));
      history.replaceState(null, '', '#/correction');
      refresh().then(() => decodeCopyCode(st.pendingImport).then(importPayload).catch(() => toast('Lien de correction illisible.')));
    } else if (parts[0]) {
      const code = parts[0].toUpperCase();
      const p = withCopies()[0];
      if (p) { st.pid = p.id; st.code = code; st.copyId = null; }
      history.replaceState(null, '', '#/correction');
      refresh();
    } else {
      refresh();
    }
    withCopies().forEach((p) => loadKit(p).then(() => { renderList(); renderView(true); }, () => {}));
    renderList();
    renderView();
    clearInterval(st.timer);
    st.timer = setInterval(() => {
      if (!document.body.classList.contains('is-correction')) { clearInterval(st.timer); return; }
      if (document.visibilityState === 'visible') refresh(true);
    }, POLL_MS);
  }

  return { show, registerSession };
})();
