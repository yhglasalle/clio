/* ============================================================
   Activité A — Le projet d’agrandissement du Parc Astérix
   Étude de dossier : compréhension, analyse, avis argumenté.
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const { $, $$, esc, load, save, toast, findFigures, normalizeText } = U;
  const KEY = 'a_dossier';

  const QCM = [
    {
      id: 'q1', q: 'Quel est l’objectif d’augmentation de la capacité du parc d’ici 2030 ?',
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
      id: 'q4', q: 'Qui finance les 250 M€ d’investissement d’ici 2030 ?',
      opts: ['La Compagnie des Alpes', 'La commune de Plailly', 'Disneyland Paris'], correct: 0
    },
    {
      id: 'q5', q: 'Pourquoi les agriculteurs voisins s’inquiètent-ils des projets du parc ?',
      opts: [
        'Parce que les extensions peuvent consommer des terres agricoles et ajouter des nuisances',
        'Parce que le parc manque de visiteurs',
        'Parce que l’autoroute A1 doit être supprimée'
      ], correct: 0
    },
    {
      id: 'q6', q: 'Que prévoit le plan pour l’année 2027 ?',
      opts: [
        'L’ouverture de l’hôtel L’Odyssée (300 chambres) et l’agrandissement de la zone grecque',
        'La construction d’un troisième parc Disneyland',
        'La fermeture des hôtels du parc'
      ], correct: 0
    },
    {
      id: 'q7', q: 'Quelle nouvelle zone doit ouvrir en 2028 à la place des Rues de Paris ?',
      opts: [
        'Londinium, une zone inspirée de Londres antique',
        'La zone Égypte',
        'Un parking supplémentaire'
      ], correct: 0
    }
  ];

  const CONSTRAINTS = [
    { id: 'land', correct: true, text: 'La consommation de terres agricoles et l’artificialisation des sols' },
    { id: 'traffic', correct: true, text: 'La circulation et les nuisances pour les habitants' },
    { id: 'weather', correct: true, text: 'La dépendance aux conditions météorologiques (canicules, pluie)' },
    { id: 'disney', correct: true, text: 'La concurrence de Disneyland Paris dans le même pôle touristique' },
    { id: 'visitors', correct: false, text: 'Une baisse continue de la fréquentation depuis 2016' },
    { id: 'road', correct: false, text: 'L’absence de raccordement à l’autoroute' }
  ];

  const POSITION_OPTIONS = [
    { value: '', label: '— Choisis une position —' },
    { value: 'for', label: 'Favorable' },
    { value: 'cond', label: 'Favorable sous conditions' },
    { value: 'against', label: 'Opposé ou critique' }
  ];

  const ACTOR_POSITIONS = [
    { id: 'direction', name: 'Direction du parc / Compagnie des Alpes', sub: 'Investit 250 M€ dans le plan 2025-2030', answer: 'for' },
    { id: 'farmers', name: 'Agriculteurs voisins', sub: '170 hectares déjà occupés, extension grecque de 5 000 m²', answer: 'against' },
    { id: 'environment', name: 'Militants environnementaux', sub: 'Artificialisation, circulation, canicules', answer: 'against' },
    { id: 'town', name: 'Commune de Plailly et habitants', sub: 'Emplois et retombées, mais nuisances', answer: 'cond' },
    { id: 'seasonal', name: 'Salariés saisonniers', sub: '2 500 saisonniers, 420 permanents', answer: 'cond' },
    { id: 'visitors', name: 'Visiteurs franciliens et étrangers', sub: '10 millions de Franciliens, 15 % d’étrangers', answer: 'cond' }
  ];

  const CRITIQUE_OPTIONS = [
    { value: '', label: '— Choisis une réponse —' },
    { value: 'interieur', label: 'Oui : capacité en intérieur (2/3)' },
    { value: 'jours', label: 'Oui : objectif 270 jours' },
    { value: 'none', label: 'Non : rien de chiffré dans le dossier' }
  ];

  const CRITIQUES = [
    { id: 'weather', answer: 'interieur', text: '« Le parc dépend de la météo : un été caniculaire ou pluvieux réduit la fréquentation. »' },
    { id: 'seasons', answer: 'jours', text: '« Le parc n’ouvre que 217 jours en 2026 : l’activité reste concentrée sur une partie de l’année. »' },
    { id: 'land', answer: 'none', text: '« Les extensions vont consommer de nouvelles terres agricoles. »' },
    { id: 'traffic', answer: 'none', text: '« Plus de visiteurs signifiera plus de circulation et de nuisances. »' },
    { id: 'jobs', answer: 'none', text: '« Les emplois créés seront surtout saisonniers et précaires. »' }
  ];

  const FIGURES = [
    { id: 'v2026', label: '2,93 M de visiteurs (exercice 2025-2026)', test: (t) => /2[.,]93\s*(m\b|millions?)/.test(t) || /2\s?930\s?000/.test(t) },
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'invest', label: '250 M€ d’investissement', test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?|millions?\s*d['’]euros?)/.test(t) },
    { id: 'j270', label: '270 jours d’ouverture visés', test: (t) => /270\s*jours?/.test(t) },
    { id: 'j217', label: '217 jours d’ouverture (2026)', test: (t) => /217\s*jours?/.test(t) },
    { id: 'j208', label: '208 jours d’ouverture (2025)', test: (t) => /208\s*jours?/.test(t) },
    { id: 'perm', label: '420 salariés permanents', test: (t) => /420\s*(salari[ée]s?\s*)?permanents?/.test(t) || /420\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent|vingt\s*pour\s*cent)/.test(t) && /(capacit|agrand|augment|plus)/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'fr', label: '10 M de Franciliens', test: (t) => /(10\s*(m\b|millions?)|dix\s*millions).*(francilien|habitants|ile-de-france|region parisienne)/.test(t) || /(francilien|ile-de-france|region parisienne).*(10\s*(m\b|millions?)|dix\s*millions)/.test(t) },
    { id: 'chambres', label: '300 chambres (L’Odyssée)', test: (t) => /300\s*chambres?/.test(t) },
    { id: 'totalchambres', label: '750 chambres d’hôtel', test: (t) => /750\s*chambres?/.test(t) },
    { id: 'grece', label: '5 000 m² (extension grecque)', test: (t) => /5\s?000\s*(m2|m²|metres? carres?|m[eè]tres? carr[ée]s?)/.test(t) },
    { id: 'londinium', label: 'Londinium en 2028', test: (t) => /londinium/.test(t) },
    { id: 'odyssee', label: 'L’Odyssée en 2027', test: (t) => /odyssee/.test(t) }
  ];

  const defaultState = {
    qcm: { answers: {} },
    constraints: { answers: {} },
    actorPositions: { answers: {} },
    critiques: { answers: {} },
    bilan: { atouts: '', limites: '', acteurs: '' },
    conclusion: '',
    tache: { format: '', notes: '' }
  };

  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.qcm = Object.assign({ answers: {} }, stored.qcm || {});
  state.constraints = Object.assign({ answers: {} }, stored.constraints || {});
  state.actorPositions = Object.assign({ answers: {} }, stored.actorPositions || {});
  state.critiques = Object.assign({ answers: {} }, stored.critiques || {});
  state.bilan = Object.assign({ atouts: '', limites: '', acteurs: '' }, stored.bilan || {});
  state.conclusion = typeof state.conclusion === 'string' ? state.conclusion : '';
  if (!state.bilan || typeof state.bilan !== 'object') state.bilan = { atouts: '', limites: '', acteurs: '' };
  state.tache = Object.assign({ format: '', notes: '' }, stored.tache || {});
  if (!['rapport', 'oral', 'video'].includes(state.tache.format)) state.tache.format = '';
  if (typeof state.tache.notes !== 'string') state.tache.notes = '';

  const TACHE_FORMATS = { rapport: 'Rapport écrit', oral: 'Exposé oral', video: 'Courte vidéo' };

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
    const actorItems = ACTOR_POSITIONS.map((a) => {
      const val = state.actorPositions.answers[a.id] || '';
      return { label: a.name, value: val ? (POSITION_OPTIONS.find((o) => o.value === val) || {}).label : 'Sans réponse', ok: val ? val === a.answer : undefined };
    });
    const actorsOk = ACTOR_POSITIONS.filter((a) => state.actorPositions.answers[a.id] === a.answer).length;
    const critiqueItems = CRITIQUES.map((c) => {
      const val = state.critiques.answers[c.id] || '';
      return { label: c.text, value: val ? (CRITIQUE_OPTIONS.find((o) => o.value === val) || {}).label : 'Sans réponse', ok: val ? val === c.answer : undefined };
    });
    const critOk = CRITIQUES.filter((c) => state.critiques.answers[c.id] === c.answer).length;
    const figures = findFigures(normalizeText(state.conclusion), FIGURES).map((f) => f.label);
    const avis = (state.conclusion || '').trim();
    return {
      activity: 'a',
      title: 'Activité A — Le projet d’agrandissement',
      summary: `QCM ${qcmOk}/${QCM.length} · Contraintes ${consOk}/${CONSTRAINTS.length} · Acteurs ${actorsOk}/${ACTOR_POSITIONS.length} · Critiques ${critOk}/${CRITIQUES.length} · Avis ${avis ? 'rédigé' : 'à rédiger'}`,
      sections: [
        { title: 'Questions de compréhension', items: qcmItems },
        { title: 'Contraintes environnementales et territoriales', items: constraintItems },
        { title: 'Positions des acteurs', items: actorItems },
        { title: 'Critiques et réponses du projet', items: critiqueItems },
        { title: 'Bilan d’enquête', items: [
          { label: 'Atouts de l’essor', value: state.bilan.atouts || '—' },
          { label: 'Contraintes et limites', value: state.bilan.limites || '—' },
          { label: 'Acteurs et tensions', value: state.bilan.acteurs || '—' }
        ] },
        { title: 'Avis argumenté', text: avis || '—', items: [{ label: 'Chiffres repérés', value: figures.length ? figures.join(' · ') : 'Aucun chiffre repéré' }] },
        { title: 'Tâche complexe — Présenter le Parc Astérix', items: [
          { label: 'Format de présentation', value: TACHE_FORMATS[state.tache.format] || 'Non choisi' },
          { label: 'Notes / plan / script', value: (state.tache.notes || '').trim() || '—' }
        ] }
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
     ATELIER 2 — POSITIONS DES ACTEURS
     ============================================================ */
  function optionsHtml(options, selected) {
    return options.map((o) => `<option value="${o.value}"${o.value === selected ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  }

  function buildActors() {
    $('#actors-analysis').innerHTML = ACTOR_POSITIONS.map((a) => `<div class="analyse-item" data-actor-item="${a.id}">
      <div class="analyse-line">
        <span class="ai-name">${esc(a.name)}<small>${esc(a.sub)}</small></span>
        <select class="answer-input" data-actor-select="${a.id}" aria-label="Position de ${esc(a.name)}">${optionsHtml(POSITION_OPTIONS, state.actorPositions.answers[a.id] || '')}</select>
      </div>
    </div>`).join('');
  }

  function paintActors() {
    ACTOR_POSITIONS.forEach((a) => {
      const sel = $(`[data-actor-item="${a.id}"] select`);
      if (sel) sel.value = state.actorPositions.answers[a.id] || '';
    });
  }

  $('#actors-analysis').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-actor-select]');
    if (!sel) return;
    state.actorPositions.answers[sel.dataset.actorSelect] = sel.value;
    persist();
  });

  /* ============================================================
     ATELIER 3 — CRITIQUES ET RÉPONSES DU PROJET
     ============================================================ */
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
     AVIS ARGUMENTÉ
     ============================================================ */
  function countFigures() {
    const text = normalizeText($('#conclusion-text').value);
    return findFigures(text, FIGURES);
  }

  function updateWriting() {
    const ta = $('#conclusion-text');
    if (ta.value !== state.conclusion) ta.value = state.conclusion || '';
    const count = countFigures().length;
    $('#figure-counter').innerHTML = `<span class="fc-label">Chiffres cités dans ton avis : ${count} / 3 minimum</span>`;
    const st = $('#save-state-a');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? 'Avis enregistré automatiquement' : `Avis enregistré automatiquement · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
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
    toast('Avis enregistré.', 'ok');
  });

  /* ============================================================
     RAIL D’ÉTAPES
     ============================================================ */
  /* ============================================================
     TÂCHE COMPLEXE — PRÉSENTER LE PARC ASTÉRIX
     ============================================================ */
  function paintTache() {
    $$('input[name="tache-format"]').forEach((r) => { r.checked = state.tache.format === r.value; });
    const ta = document.getElementById('tache-notes');
    if (ta && ta.value !== (state.tache.notes || '')) ta.value = state.tache.notes || '';
    const st = document.getElementById('save-state-tache');
    if (st) {
      const has = !!(state.tache.notes.trim() || state.tache.format);
      st.textContent = has ? 'Tâche complexe enregistrée automatiquement' : 'Enregistrement automatique sur cet appareil';
      st.classList.toggle('is-saved', has);
    }
  }
  $$('input[name="tache-format"]').forEach((r) => r.addEventListener('change', () => {
    if (!r.checked) return;
    state.tache.format = r.value;
    persist();
    paintTache();
  }));
  {
    const ta = document.getElementById('tache-notes');
    if (ta) ta.addEventListener('input', () => { state.tache.notes = ta.value; persist(); paintTache(); });
  }

  const railSteps = $$('[data-rail]');
  function updateRail() {
    const ids = ['mission', 'dossier', 'analyse', 'bilan', 'conclusion', 'tache-complexe'];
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
  buildActors();
  paintActors();
  buildCritiques();
  paintCritiques();
  updateWriting();
  paintTache();
  updateRail();
  if (window.ParcSync) window.ParcSync.bindActivity('a', buildSyncPayload);
  scheduleSync();

  window.addEventListener('beforeunload', persist);
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
