/* ============================================================
   Activité — Le Parc Astérix, un espace touristique dynamique
   Dossier, atelier d'analyse, enquête de chiffres, bilan et
   rapport écrit (fusion des anciennes activités A et B).
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const { $, $$, esc, load, save, fmt, fmtInt, toast, findFigures, normalizeText } = U;
  const KEY = 'a_dossier';

  /* ============================================================
     1. QUESTIONS DE COMPRÉHENSION
     ============================================================ */
  const QCM = [
    {
      id: 'q1', q: "Quel est l'objectif d'augmentation de la capacité du parc d'ici 2030 ?",
      opts: ['+10 %', '+20 %', '+50 %'], correct: 1
    },
    {
      id: 'q2', q: 'Combien de jours le parc a-t-il ouverts en 2026 ?',
      opts: ['208 jours', '217 jours', '300 jours'], correct: 1
    },
    {
      id: 'q3', q: 'Pourquoi le projet prévoit-il deux tiers de la capacité supplémentaire en intérieur ?',
      opts: ['Pour moins dépendre de la météo', 'Pour supprimer les hôtels', 'Pour réduire la fréquentation'], correct: 0
    },
    {
      id: 'q4', q: "Qui finance les 250 M€ d'investissement d'ici 2030 ?",
      opts: ['La Compagnie des Alpes', 'La commune de Plailly', 'Disneyland Paris'], correct: 0
    },
    {
      id: 'q5', q: 'Quelle nouvelle zone doit ouvrir en 2028 à la place des Rues de Paris ?',
      opts: ['Londinium, une zone inspirée de Londres antique', 'La zone Égypte', 'Un parking supplémentaire'], correct: 0
    }
  ];

  const CONSTRAINTS = [
    { id: 'land', correct: true, text: "La consommation de terres agricoles et l'artificialisation des sols" },
    { id: 'traffic', correct: true, text: 'La circulation et les nuisances pour les habitants' },
    { id: 'weather', correct: true, text: 'La dépendance aux conditions météorologiques (canicules, pluie)' },
    { id: 'disney', correct: true, text: 'La concurrence de Disneyland Paris dans le même pôle touristique' },
    { id: 'visitors', correct: false, text: 'Une baisse continue de la fréquentation depuis 2016' },
    { id: 'road', correct: false, text: "L'absence de raccordement à l'autoroute" }
  ];

  const CRITIQUE_OPTIONS = [
    { value: '', label: '- Choisis une réponse -' },
    { value: 'interieur', label: 'Oui : capacité en intérieur (2/3)' },
    { value: 'jours', label: 'Oui : objectif 270 jours' },
    { value: 'none', label: 'Non : rien de chiffré dans le dossier' }
  ];

  const CRITIQUES = [
    { id: 'weather', answer: 'interieur', text: '« Le parc dépend de la météo : un été caniculaire ou pluvieux réduit la fréquentation. »' },
    { id: 'seasons', answer: 'jours', text: "« Le parc n'ouvre que 217 jours en 2026 : l'activité reste concentrée sur une partie de l'année. »" },
    { id: 'land', answer: 'none', text: '« Les extensions vont consommer de nouvelles terres agricoles. »' },
    { id: 'traffic', answer: 'none', text: '« Plus de visiteurs signifiera plus de circulation et de nuisances. »' },
    { id: 'jobs', answer: 'none', text: '« Les emplois créés seront surtout saisonniers et précaires. »' }
  ];

  /* ============================================================
     2. ACTEURS ET RÔLES (exercice 4 de l'ancienne activité B)
     ============================================================ */
  const PAIRS = [
    { id: 'ca', actor: 'Compagnie des Alpes', role: "Propriétaire du parc ; finance 250 M€ d'investissements d'ici 2030." },
    { id: 'permanents', actor: 'Salariés permanents', role: "420 salariés qui travaillent toute l'année pour faire fonctionner le parc." },
    { id: 'saisonniers', actor: 'Saisonniers', role: "2 500 personnes embauchées aux pics (été, Halloween, Noël) ; des emplois plus précaires." },
    { id: 'plailly', actor: 'Commune de Plailly', role: 'Commune qui accueille le parc ; gère circulation, bruit et retombées locales.' },
    { id: 'visiteurs', actor: 'Visiteurs franciliens et étrangers', role: "Clientèle de proximité (10 millions de Franciliens) et 15 % de visiteurs étrangers." },
    { id: 'agriculteurs', actor: 'Agriculteurs voisins', role: 'Subissent un conflit d’usage autour des terres agricoles, les nuisances et la hausse du prix des terres.' }
  ];
  const ACTOR_ORDER = ['ca', 'permanents', 'saisonniers', 'plailly', 'visiteurs', 'agriculteurs'];
  const ROLE_ORDER = ['saisonniers', 'ca', 'agriculteurs', 'plailly', 'permanents', 'visiteurs'];
  const pairById = (id) => PAIRS.find((p) => p.id === id);

  /* ============================================================
     3. CLASSEMENT DES CAUSES
     ============================================================ */
  const CAUSES = [
    { id: 'investissements', label: "Les investissements (250 M€ d'ici 2030)" },
    { id: 'nouveautes', label: "Les nouveautés et nouvelles zones (Grèce 2027, L'Odyssée 2027, Londinium 2028)" },
    { id: 'proximite', label: "La proximité de Paris et l'accès par l'A1" },
    { id: 'hotels', label: "Les hôtels (3 hôtels, 450 chambres, bientôt 750 avec L'Odyssée)" },
    { id: 'saisons', label: 'Les saisons événementielles (Halloween, Noël gaulois)' }
  ];
  const POOL_ORDER = ['saisons', 'nouveautes', 'investissements', 'hotels', 'proximite'];
  const JUSTIFS = [
    { id: 'investissements', text: "Parce qu'il finance l'ensemble des autres projets." },
    { id: 'nouveautes', text: "Parce qu'il renouvelle l'offre et attire de nouveaux visiteurs." },
    { id: 'proximite', text: "Parce qu'il apporte la clientèle francilienne." },
    { id: 'hotels', text: "Parce qu'il prolonge les séjours." },
    { id: 'saisons', text: "Parce qu'il étale la fréquentation sur l'année." }
  ];
  const causeById = (id) => CAUSES.find((c) => c.id === id) || null;

  /* ============================================================
     4. CHIFFRES REPÉRÉS DANS LE RAPPORT
     ============================================================ */
  const FIGURES = [
    { id: 'v2026', label: '2,93 M de visiteurs (exercice 2025-2026)', test: (t) => /2[.,]93\s*(m\b|millions?)/.test(t) || /2\s?930\s?000/.test(t) },
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'invest', label: "250 M€ d'investissement", test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?)/.test(t) },
    { id: 'j270', label: "270 jours d'ouverture visés", test: (t) => /270\s*jours?/.test(t) },
    { id: 'j217', label: "217 jours d'ouverture (2026)", test: (t) => /217\s*jours?/.test(t) },
    { id: 'j208', label: "208 jours d'ouverture (2025)", test: (t) => /208\s*jours?/.test(t) },
    { id: 'perm', label: '420 salariés permanents', test: (t) => /420\s*(salari[eé]s?\s*)?permanents?/.test(t) || /420\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent|vingt\s*pour\s*cent)/.test(t) && /(capacit|agrand|augment|plus)/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'fr', label: '10 M de Franciliens', test: (t) => /(10\s*(m\b|millions?)|dix\s*millions).*(francilien|habitants|ile-de-france|region parisienne)/.test(t) || /(francilien|ile-de-france|region parisienne).*(10\s*(m\b|millions?)|dix\s*millions)/.test(t) },
    { id: 'chambres', label: "300 chambres (L'Odyssée)", test: (t) => /300\s*chambres?/.test(t) },
    { id: 'totalchambres', label: "750 chambres d'hôtel", test: (t) => /750\s*chambres?/.test(t) },
    { id: 'grece', label: '5 000 m² (extension grecque)', test: (t) => /5\s?000\s*(m2|m²|metres? carres?|m[eè]tres? carr[eé]s?)/.test(t) },
    { id: 'londinium', label: 'Londinium en 2028', test: (t) => /londinium/.test(t) },
    { id: 'odyssee', label: "L'Odyssée en 2027", test: (t) => /odyssee/.test(t) },
    { id: 'emplois', label: '3 400 employés', test: (t) => /3\s?400\s*(employ|salari)/.test(t) },
    { id: 'etrangers', label: "15 % de visiteurs étrangers", test: (t) => /15\s*%/.test(t) && /(etranger|étranger)/.test(t) }
  ];

  const defaultState = {
    qcm: { answers: {} },
    constraints: { answers: {} },
    match: { links: [], pickedActor: null, pickedRole: null },
    critiques: { answers: {} },
    rank: { order: [], justif: '' },
    bilan: { atouts: '', limites: '', acteurs: '' },
    conclusion: ''
  };

  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.qcm = Object.assign({ answers: {} }, stored.qcm || {});
  state.constraints = Object.assign({ answers: {} }, stored.constraints || {});
  state.critiques = Object.assign({ answers: {} }, stored.critiques || {});
  state.rank = Object.assign({ order: [], justif: '' }, stored.rank || {});
  state.rank.order = Array.isArray(state.rank.order) ? state.rank.order.filter((id) => causeById(id)) : [];
  if (!JUSTIFS.some((j) => j.id === state.rank.justif)) state.rank.justif = '';
  const oldMatched = stored.match && !Array.isArray(stored.match.links) && Array.isArray(stored.match.matched) ? stored.match.matched : [];
  state.match = Object.assign({ links: [], pickedActor: null, pickedRole: null }, stored.match || {});
  state.match.links = Array.isArray(state.match.links) ? state.match.links : oldMatched.filter((id) => pairById(id)).map((id) => ({ actor: id, role: id }));
  {
    const usedA = new Set();
    const usedR = new Set();
    state.match.links = state.match.links.filter((l) => {
      if (!l || !pairById(l.actor) || !pairById(l.role) || usedA.has(l.actor) || usedR.has(l.role)) return false;
      usedA.add(l.actor);
      usedR.add(l.role);
      return true;
    });
  }
  const links = () => (Array.isArray(state.match.links) ? state.match.links : []);
  const linkForActor = (actorId) => links().find((l) => l.actor === actorId) || null;
  const linkForRole = (roleId) => links().find((l) => l.role === roleId) || null;
  if (state.match.pickedActor && linkForActor(state.match.pickedActor)) state.match.pickedActor = null;
  if (state.match.pickedRole && linkForRole(state.match.pickedRole)) state.match.pickedRole = null;
  state.bilan = Object.assign({ atouts: '', limites: '', acteurs: '' }, stored.bilan || {});
  if (!state.bilan || typeof state.bilan !== 'object') state.bilan = { atouts: '', limites: '', acteurs: '' };
  state.conclusion = typeof state.conclusion === 'string' ? state.conclusion : '';

  /* ============================================================
     ENVOI AU PROFESSEUR
     ============================================================ */
  function buildSyncPayload() {
    const qcmItems = QCM.map((q) => {
      const val = state.qcm.answers[q.id];
      const has = val !== undefined && val !== null && val !== '';
      return { label: q.q, value: has ? q.opts[Number(val)] : 'Sans réponse', ok: has ? Number(val) === q.correct : undefined };
    });
    const qcmOk = QCM.filter((q) => Number(state.qcm.answers[q.id]) === q.correct).length;
    const constraintItems = CONSTRAINTS.map((c) => ({
      label: c.text,
      value: state.constraints.answers[c.id] ? 'Cochée' : 'Non cochée',
      ok: !!state.constraints.answers[c.id] === c.correct
    }));
    const consOk = CONSTRAINTS.filter((c) => !!state.constraints.answers[c.id] === c.correct).length;
    const linkList = links();
    const matchItems = PAIRS.map((p) => {
      const link = linkList.find((l) => l && l.actor === p.id);
      const chosen = link ? pairById(link.role) : null;
      return { label: p.actor, value: chosen ? 'Associé : ' + chosen.role : 'Non associé', ok: chosen ? link.role === p.id : undefined };
    });
    const matchOk = PAIRS.filter((p) => { const l = linkList.find((x) => x.actor === p.id); return l && l.role === p.id; }).length;
    const critiqueItems = CRITIQUES.map((c) => {
      const val = state.critiques.answers[c.id] || '';
      return { label: c.text, value: val ? (CRITIQUE_OPTIONS.find((o) => o.value === val) || {}).label : 'Sans réponse', ok: val ? val === c.answer : undefined };
    });
    const critOk = CRITIQUES.filter((c) => state.critiques.answers[c.id] === c.answer).length;
    const rankItems = state.rank.order.map((id, i) => ({ label: `${i + 1}. ${causeById(id).label}`, value: '' }));
    if (state.rank.justif) {
      rankItems.push({ label: 'Justification du 1er choix', value: (JUSTIFS.find((j) => j.id === state.rank.justif) || {}).text || state.rank.justif });
    }
    const rapport = (state.conclusion || '').trim();
    const figures = findFigures(normalizeText(rapport), FIGURES).map((f) => f.label);
    return {
      activity: 'a',
      title: "Le Parc Astérix, un espace touristique dynamique",
      summary: `QCM ${qcmOk}/${QCM.length} · Contraintes ${consOk}/${CONSTRAINTS.length} · Acteurs ${matchOk}/${PAIRS.length} · Critiques ${critOk}/${CRITIQUES.length} · Classement ${state.rank.order.length}/5 · Rapport ${rapport ? 'rédigé' : 'à rédiger'}`,
      sections: [
        { title: 'Questions de compréhension', items: qcmItems },
        { title: 'Contraintes environnementales et territoriales', items: constraintItems },
        { title: 'Acteurs et rôles', items: matchItems },
        { title: 'Critiques et réponses du projet', items: critiqueItems },
        { title: 'Classement des causes', items: rankItems.length ? rankItems : [{ label: 'Classement', value: 'Non commencé' }] },
        { title: "Bilan d'enquête", items: [
          { label: "Atouts de l'essor", value: state.bilan.atouts || '—' },
          { label: 'Contraintes et limites', value: state.bilan.limites || '—' },
          { label: 'Acteurs et tensions', value: state.bilan.acteurs || '—' }
        ] },
        { title: 'Rapport écrit', text: rapport || '—', items: [{ label: 'Chiffres repérés', value: figures.length ? figures.join(' · ') : 'Aucun chiffre repéré' }] }
      ]
    };
  }

  function scheduleSync() {
    if (!window.ParcSync) return;
    try { window.ParcSync.publish('a', buildSyncPayload()); } catch (e) {}
  }

  function persist() { save(KEY, state); scheduleSync(); }

  /* ============================================================
     QCM DE COMPRÉHENSION (réponses enregistrées, sans correction affichée)
     ============================================================ */
  function buildQcm() {
    $('#qcm-list').innerHTML = QCM.map((q, i) => `<div class="qcm-item" data-q="${q.id}">
      <div class="qcm-q"><span class="q-num">${i + 1}</span><span>${esc(q.q)}</span></div>
      <div class="qcm-opts${q.opts.length === 3 ? ' is-3' : ''}" role="radiogroup" aria-label="${esc(q.q)}">
        ${q.opts.map((opt, j) => `<label class="opt${String(state.qcm.answers[q.id]) === String(j) ? ' is-picked' : ''}">
          <input type="radio" name="${q.id}" value="${j}" ${String(state.qcm.answers[q.id]) === String(j) ? 'checked' : ''}>
          <span>${esc(opt)}</span>
        </label>`).join('')}
      </div>
    </div>`).join('');
  }

  function paintQcm() {
    QCM.forEach((q) => {
      const item = $(`#qcm-list [data-q="${q.id}"]`);
      if (!item) return;
      $$('.opt', item).forEach((lab) => {
        const input = $('input', lab);
        const on = String(state.qcm.answers[q.id]) === String(input.value);
        input.checked = on;
        lab.classList.toggle('is-picked', on);
      });
    });
  }

  $('#qcm-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.qcm.answers[input.name] = Number(input.value);
    persist();
    paintQcm();
  });

  /* ============================================================
     ATELIER 1 — CONTRAINTES
     ============================================================ */
  function buildConstraints() {
    $('#constraints-list').innerHTML = CONSTRAINTS.map((c) => `<div data-constraint-item="${c.id}">
      <label class="opt">
        <input type="checkbox" data-constraint="${c.id}">
        <span>${esc(c.text)}</span>
      </label>
    </div>`).join('');
  }

  function paintConstraints() {
    CONSTRAINTS.forEach((c) => {
      const item = $(`[data-constraint-item="${c.id}"]`);
      if (!item) return;
      const input = $('input', item);
      const selected = !!state.constraints.answers[c.id];
      input.checked = selected;
      $('.opt', item).classList.toggle('is-picked', selected);
    });
  }

  $('#constraints-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-constraint]');
    if (!input) return;
    state.constraints.answers[input.dataset.constraint] = input.checked;
    persist();
    paintConstraints();
  });

  /* ============================================================
     ATELIER 2 — ACTEURS ET RÔLES
     ============================================================ */
  function renderMatch() {
    const m = state.match;
    const list = links();
    $('#actors').innerHTML = ACTOR_ORDER.map((id, i) => {
      const done = !!linkForActor(id);
      const picked = m.pickedActor === id && !done;
      return `<button type="button" class="match-item is-actor${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}" data-actor="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : String.fromCharCode(65 + i)}</span><span>${esc(pairById(id).actor)}</span>
      </button>`;
    }).join('');
    $('#roles').innerHTML = ROLE_ORDER.map((id, i) => {
      const done = !!linkForRole(id);
      const picked = m.pickedRole === id && !done;
      return `<button type="button" class="match-item${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}" data-role="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : i + 1}</span><span>${esc(pairById(id).role)}</span>
      </button>`;
    }).join('');
    $('#match-count').textContent = `${list.length} / ${PAIRS.length} associations`;
    const mount = $('#match-links');
    if (mount) {
      mount.innerHTML = list.length
        ? list.map((l, idx) => `<div class="match-link">
            <span><strong>${esc(pairById(l.actor).actor)}</strong> → ${esc(pairById(l.role).role)}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-remove-link="${idx}" aria-label="Retirer cette association">Retirer</button>
          </div>`).join('')
        : '';
    }
  }

  function setMatchFeedback(text, tone) {
    const el = $('#match-feedback');
    if (!el) return;
    el.textContent = text;
    el.className = 'match-feedback' + (tone ? ' ' + tone : '');
  }

  function tryMatch(actorId, roleId) {
    if (!pairById(actorId) || !pairById(roleId)) return;
    if (linkForActor(actorId) || linkForRole(roleId)) return;
    state.match.links.push({ actor: actorId, role: roleId });
    state.match.pickedActor = null;
    state.match.pickedRole = null;
    persist();
    renderMatch();
    const left = PAIRS.length - state.match.links.length;
    setMatchFeedback(left
      ? `Association enregistrée. Il reste ${left} rôle${left > 1 ? 's' : ''} à associer.`
      : 'Toutes les associations sont faites. Tu peux en retirer pour modifier ta réponse.');
  }

  $('#actors').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-actor]');
    if (!btn || btn.disabled) return;
    state.match.pickedActor = state.match.pickedActor === btn.dataset.actor ? null : btn.dataset.actor;
    persist();
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedActor) setMatchFeedback('Acteur sélectionné : choisis maintenant un rôle.');
  });
  $('#roles').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-role]');
    if (!btn || btn.disabled) return;
    state.match.pickedRole = state.match.pickedRole === btn.dataset.role ? null : btn.dataset.role;
    persist();
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedRole) setMatchFeedback('Rôle sélectionné : choisis maintenant un acteur.');
  });
  $('#match-links').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-link]');
    if (!btn) return;
    const idx = Number(btn.dataset.removeLink);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.match.links.length) return;
    state.match.links.splice(idx, 1);
    persist();
    renderMatch();
    setMatchFeedback('Association retirée.');
  });
  $('#btn-reset-match').addEventListener('click', () => {
    state.match = { links: [], pickedActor: null, pickedRole: null };
    persist();
    renderMatch();
    setMatchFeedback('');
  });

  /* ============================================================
     ATELIER 3 — CRITIQUES ET RÉPONSES DU PROJET
     ============================================================ */
  function optionsHtml(options, selected) {
    return options.map((o) => `<option value="${o.value}"${o.value === selected ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  }

  function buildCritiques() {
    $('#critiques-list').innerHTML = CRITIQUES.map((c) => `<div class="critique-row" data-critique-item="${c.id}">
      <div class="cr-text">${esc(c.text)}</div>
      <select class="answer-input" data-critique-select="${c.id}" aria-label="Réponse du projet pour : ${esc(c.text)}">${optionsHtml(CRITIQUE_OPTIONS, state.critiques.answers[c.id] || '')}</select>
    </div>`).join('');
  }

  function paintCritiques() {
    CRITIQUES.forEach((c) => {
      const sel = $(`[data-critique-item="${c.id}"] select`);
      if (sel) sel.value = state.critiques.answers[c.id] || '';
    });
  }

  $('#critiques-list').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-critique-select]');
    if (!sel) return;
    state.critiques.answers[sel.dataset.critiqueSelect] = sel.value;
    persist();
  });

  /* ============================================================
     ENQUÊTE DE CHIFFRES — GRAPHIQUES
     ============================================================ */
  function renderCharts() {
    /* Visiteurs */
    const vW = 360, vH = 240, vBase = 190, vTop = 30, vPlot = vBase - vTop, vMax = 3.2;
    const vData = [
      { year: '2016', val: 1.7, fill: '#C9B58E' },
      { year: '2024', val: 2.84, fill: '#6FA592' },
      { year: '2025', val: 2.95, fill: '#2E7562' },
      { year: '2026*', val: 2.93, fill: '#CF6028' }
    ];
    const vCenters = [76, 152, 228, 304], vBw = 46;
    let v = `<svg class="chart-svg" viewBox="0 0 ${vW} ${vH}" role="img" aria-label="Visiteurs : 1,7 million en 2016, 2,84 millions en 2024, 2,95 millions en 2025, 2,93 millions sur l'exercice 2025-2026.">`;
    [0, 1, 2, 3].forEach((tick) => {
      const y = vBase - (tick / vMax) * vPlot;
      v += `<line x1="42" y1="${y}" x2="${vW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      v += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${tick}</text>`;
    });
    vData.forEach((d, i) => {
      const h = (d.val / vMax) * vPlot;
      const y = vBase - h;
      const x = vCenters[i] - vBw / 2;
      v += `<rect x="${x}" y="${y}" width="${vBw}" height="${h}" rx="7" fill="${d.fill}"/>`;
      v += `<text x="${vCenters[i]}" y="${y - 8}" text-anchor="middle" class="chart-value">${fmt(d.val, 2).replace(/,?0+$/, '')}</text>`;
      v += `<text x="${vCenters[i]}" y="${vBase + 23}" text-anchor="middle" class="chart-label">${d.year}</text>`;
    });
    v += `<text x="${vW - 10}" y="${vH - 5}" text-anchor="end" class="chart-note">millions de visiteurs · *exercice clos le 30 sept. 2026</text></svg>`;
    $('#chart-visitors').innerHTML = v;

    /* Emplois */
    const jW = 360, jH = 248, jBase = 192, jTop = 32, jPlot = jBase - jTop, jMax = 2700;
    const jGroups = [
      { name: 'Permanents', cx: 108, a: 200, b: 420 },
      { name: 'Saisonniers', cx: 252, a: 1000, b: 2500 }
    ];
    let j = `<svg class="chart-svg" viewBox="0 0 ${jW} ${jH}" role="img" aria-label="Emplois : permanents 200 en 2016 et 420 en 2026 ; saisonniers 1 000 en 2016 et 2 500 en 2026.">`;
    [0, 1000, 2000].forEach((tick) => {
      const y = jBase - (tick / jMax) * jPlot;
      j += `<line x1="42" y1="${y}" x2="${jW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      j += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${fmtInt(tick)}</text>`;
    });
    const jBw = 32;
    jGroups.forEach((g) => {
      const hA = (g.a / jMax) * jPlot, hB = (g.b / jMax) * jPlot;
      const xA = g.cx - jBw - 2, xB = g.cx + 2;
      j += `<rect x="${xA}" y="${jBase - hA}" width="${jBw}" height="${hA}" rx="6" fill="#E8C98F"/>`;
      j += `<text x="${xA + jBw / 2}" y="${jBase - hA - 7}" text-anchor="middle" class="chart-value">${fmtInt(g.a)}</text>`;
      const fillB = g.name === 'Permanents' ? '#CF6028' : '#2C6D8C';
      j += `<rect x="${xB}" y="${jBase - hB}" width="${jBw}" height="${hB}" rx="6" fill="${fillB}"/>`;
      j += `<text x="${xB + jBw / 2}" y="${jBase - hB - 7}" text-anchor="middle" class="chart-value">${fmtInt(g.b)}</text>`;
      j += `<text x="${g.cx}" y="${jBase + 23}" text-anchor="middle" class="chart-label">${g.name}</text>`;
      j += `<text x="${xA + jBw / 2}" y="${jBase + 40}" text-anchor="middle" class="chart-note">2016</text>`;
      j += `<text x="${xB + jBw / 2}" y="${jBase + 40}" text-anchor="middle" class="chart-note">2026</text>`;
    });
    j += `</svg>`;
    $('#chart-jobs').innerHTML = j;

    /* Jours d'ouverture */
    const dW = 340, dH = 232, dBase = 186, dTop = 30, dPlot = dBase - dTop, dMax = 300;
    const dData = [
      { label: '2025', val: 208, fill: '#1F5A4A' },
      { label: '2026', val: 217, fill: '#2E7562' },
      { label: 'Objectif', val: 270, fill: '#E2A63A' }
    ];
    const dCenters = [78, 170, 262], dBw = 52;
    let d = `<svg class="chart-svg" viewBox="0 0 ${dW} ${dH}" role="img" aria-label="Jours d'ouverture : 208 en 2025, 217 en 2026, objectif 270.">`;
    [0, 100, 200, 300].forEach((tick) => {
      const y = dBase - (tick / dMax) * dPlot;
      d += `<line x1="42" y1="${y}" x2="${dW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      d += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${tick}</text>`;
    });
    dData.forEach((item, i) => {
      const h = (item.val / dMax) * dPlot;
      const y = dBase - h;
      const x = dCenters[i] - dBw / 2;
      d += `<rect x="${x}" y="${y}" width="${dBw}" height="${h}" rx="8" fill="${item.fill}"/>`;
      d += `<text x="${dCenters[i]}" y="${y - 8}" text-anchor="middle" class="chart-value">${item.val}</text>`;
      d += `<text x="${dCenters[i]}" y="${dBase + 23}" text-anchor="middle" class="chart-label">${item.label}</text>`;
    });
    d += `<text x="${dW - 10}" y="${dH - 5}" text-anchor="end" class="chart-note">+53 jours visés par rapport à 2026</text></svg>`;
    $('#chart-days').innerHTML = d;
  }

  /* ============================================================
     ENQUÊTE DE CHIFFRES — CLASSEMENT DES CAUSES
     ============================================================ */
  function renderRank() {
    const order = state.rank.order.filter((id) => causeById(id));
    state.rank.order = order;
    const pool = POOL_ORDER.filter((id) => !order.includes(id));
    const poolEl = $('#rank-pool');
    const orderEl = $('#rank-order');
    poolEl.innerHTML = pool.length
      ? pool.map((id) => `<button type="button" class="rank-item" data-rank-add="${id}"><span class="ri-text">${esc(causeById(id).label)}</span><span class="ri-plus" aria-hidden="true">+</span></button>`).join('')
      : '<div class="rank-empty">Toutes les causes sont classées. Tu peux encore les déplacer ou en retirer.</div>';
    orderEl.innerHTML = order.length
      ? order.map((id, i) => `<div class="rank-item" data-rank-item="${id}">
          <span class="rank-badge">${i + 1}</span>
          <span class="ri-text">${esc(causeById(id).label)}</span>
          <span class="rank-tools">
            <button type="button" data-rank-up="${id}" aria-label="Monter"${i === 0 ? ' disabled' : ''}>↑</button>
            <button type="button" data-rank-down="${id}" aria-label="Descendre"${i === order.length - 1 ? ' disabled' : ''}>↓</button>
            <button type="button" data-rank-remove="${id}" aria-label="Retirer">×</button>
          </span>
        </div>`).join('')
      : "<div class=\"rank-empty\">Clique les causes à gauche dans l'ordre de ton choix.</div>";
    $$('.opt', $('#justif-list')).forEach((lab) => {
      const input = $('input', lab);
      input.checked = state.rank.justif === input.value;
      lab.classList.toggle('is-picked', input.checked);
    });
  }

  $('#justif-list').innerHTML = JUSTIFS.map((j) => `<label class="opt">
    <input type="radio" name="justif" value="${j.id}">
    <span>${esc(j.text)}</span>
  </label>`).join('');
  $('#justif-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.rank.justif = input.value;
    persist();
    renderRank();
  });
  $('#rank-pool').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rank-add]');
    if (!btn) return;
    state.rank.order.push(btn.dataset.rankAdd);
    persist();
    renderRank();
  });
  $('#rank-order').addEventListener('click', (e) => {
    const up = e.target.closest('[data-rank-up]');
    const down = e.target.closest('[data-rank-down]');
    const rem = e.target.closest('[data-rank-remove]');
    if (!up && !down && !rem) return;
    const order = state.rank.order;
    if (up) {
      const i = order.indexOf(up.dataset.rankUp);
      if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; }
    } else if (down) {
      const i = order.indexOf(down.dataset.rankDown);
      if (i >= 0 && i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; }
    } else if (rem) {
      const i = order.indexOf(rem.dataset.rankRemove);
      if (i >= 0) order.splice(i, 1);
    }
    persist();
    renderRank();
  });
  $('#btn-reset-rank').addEventListener('click', () => {
    state.rank = { order: [], justif: '' };
    persist();
    renderRank();
    toast('Classement réinitialisé.');
  });

  /* ============================================================
     BILAN — NOTES
     ============================================================ */
  const BILAN_FIELDS = { 'bilan-atouts': 'atouts', 'bilan-limites': 'limites', 'bilan-acteurs': 'acteurs' };
  Object.keys(BILAN_FIELDS).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = state.bilan[BILAN_FIELDS[id]] || '';
    el.addEventListener('input', () => {
      state.bilan[BILAN_FIELDS[id]] = el.value;
      persist();
    });
  });

  /* ============================================================
     RAPPORT ÉCRIT (fusion de l'avis argumenté et de la tâche complexe)
     ============================================================ */
  function countFigures() {
    const text = normalizeText($('#conclusion-text').value);
    return findFigures(text, FIGURES);
  }

  function updateWriting() {
    const ta = $('#conclusion-text');
    if (ta.value !== state.conclusion) ta.value = state.conclusion || '';
    const count = countFigures().length;
    $('#figure-counter').innerHTML = `<span class="fc-label">Chiffres cités dans ton rapport : ${count} / 3 minimum</span>`;
    const st = $('#save-state-a');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? 'Rapport enregistré automatiquement' : `Rapport enregistré automatiquement · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
      st.classList.toggle('is-saved', count >= 3);
    } else {
      st.textContent = 'Enregistrement automatique sur cet appareil';
      st.classList.remove('is-saved');
    }
  }

  $('#conclusion-text').addEventListener('input', (e) => {
    state.conclusion = e.target.value;
    persist();
    updateWriting();
  });

  $('#btn-save-conclusion').addEventListener('click', () => {
    persist();
    updateWriting();
    toast('Rapport enregistré.', 'ok');
  });

  /* ============================================================
     RAIL D'ÉTAPES
     ============================================================ */
  const railSteps = $$('[data-rail]');
  function updateRail() {
    const ids = ['mission', 'dossier', 'analyse', 'chiffres', 'bilan', 'rapport'];
    let current = 'mission';
    const y = window.scrollY + 150;
    ids.forEach((id) => { const el = document.getElementById(id); if (el && el.offsetTop <= y) current = id; });
    let passed = false;
    railSteps.forEach((a) => {
      const id = a.dataset.rail;
      a.classList.toggle('is-current', id === current);
      a.classList.toggle('is-done', !passed && id !== current);
      if (id === current) passed = true;
    });
  }
  let raf = null;
  window.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = null; updateRail(); });
  }, { passive: true });

  /* ============================================================
     DÉMARRAGE
     ============================================================ */
  buildQcm();
  paintQcm();
  buildConstraints();
  paintConstraints();
  renderCharts();
  renderMatch();
  if (links().length === PAIRS.length) {
    setMatchFeedback('Toutes les associations sont faites. Tu peux en retirer pour modifier ta réponse.');
  } else if (links().length > 0) {
    setMatchFeedback(`${links().length} association${links().length > 1 ? 's' : ''} enregistrée${links().length > 1 ? 's' : ''}.`);
  }
  buildCritiques();
  paintCritiques();
  renderRank();
  updateWriting();
  updateRail();
  if (window.ParcSync) window.ParcSync.bindActivity('a', buildSyncPayload);
  scheduleSync();

  window.addEventListener('beforeunload', persist);
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
