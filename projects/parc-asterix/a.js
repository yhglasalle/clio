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
      opts: ['+10 %', '+20 %', '+50 %'], correct: 1,
      why: 'Le projet prévoit une capacité augmentée de 20 %, dont deux tiers en intérieur.'
    },
    {
      id: 'q2', q: 'Combien de jours d’ouverture le parc vise-t-il par an ?',
      opts: ['208 jours', '270 jours', '300 jours'], correct: 1,
      why: 'Le parc vise 270 jours d’ouverture par an, contre 208 en 2025, grâce aux saisons événementielles et aux hôtels.'
    },
    {
      id: 'q3', q: 'Pourquoi le projet prévoit-il deux tiers de la capacité supplémentaire en intérieur ?',
      opts: ['Pour moins dépendre de la météo', 'Pour supprimer les hôtels', 'Pour réduire la fréquentation'], correct: 0,
      why: 'Les espaces couverts permettent de fonctionner par tous les temps et de réduire la dépendance à la météo.'
    },
    {
      id: 'q4', q: 'Qui finance les 250 M€ d’investissement ?',
      opts: ['La Compagnie des Alpes', 'La commune de Plailly', 'Disneyland Paris'], correct: 0,
      why: 'Le plan d’investissement de 250 M€ d’ici 2030 est porté par la Compagnie des Alpes, propriétaire du parc.'
    },
    {
      id: 'q5', q: 'Pourquoi les agriculteurs voisins s’inquiètent-ils du projet ?',
      opts: [
        'Parce que l’extension peut consommer de nouvelles terres agricoles et ajouter des nuisances',
        'Parce que le parc manque de visiteurs',
        'Parce que l’autoroute A1 doit être supprimée'
      ], correct: 0,
      why: 'Le parc occupe déjà 170 hectares de campagne périurbaine. Les agriculteurs craignent de nouvelles pertes de terres, du bruit et de la circulation.'
    },
    {
      id: 'q6', q: 'Que peut-on dire du nombre d’hectares nouvellement artificialisés prévu par le projet ?',
      opts: [
        'Le dossier donne un chiffre précis',
        'Le dossier ne donne pas de chiffre précis',
        'Le projet ne consomme aucun sol'
      ], correct: 1,
      why: 'Le dossier ne précise ni la surface nouvellement artificialisée ni les mesures de compensation : c’est une information manquante à signaler.'
    }
  ];

  const CONSTRAINTS = [
    {
      id: 'land', correct: true,
      text: 'La consommation de terres agricoles et l’artificialisation des sols',
      why: 'Le parc occupe déjà 170 hectares de campagne périurbaine ; l’extension de +20 % de capacité nécessite de construire.'
    },
    {
      id: 'traffic', correct: true,
      text: 'La circulation et les nuisances pour les habitants',
      why: 'Le site est raccordé à l’A1 et proche de l’aéroport ; la hausse de la fréquentation peut accroître le trafic et le bruit.'
    },
    {
      id: 'weather', correct: true,
      text: 'La dépendance aux conditions météorologiques',
      why: 'Le parc investit dans le couvert (deux tiers de la capacité en intérieur) précisément pour moins dépendre de la météo.'
    },
    {
      id: 'disney', correct: true,
      text: 'La concurrence de Disneyland Paris dans le même pôle touristique',
      why: 'Disneyland Paris est proche : c’est à la fois un concurrent et un atout pour l’attractivité du pôle.'
    },
    {
      id: 'visitors', correct: false,
      text: 'Une baisse de la fréquentation depuis 2016',
      why: 'Faux : les visiteurs sont passés de 1,7 million en 2016 à 2,95 millions en 2025.'
    },
    {
      id: 'road', correct: false,
      text: 'L’absence de raccordement à l’autoroute',
      why: 'Faux : le parc est raccordé à l’A1.'
    }
  ];

  const POSITION_OPTIONS = [
    { value: '', label: '— Choisis une position —' },
    { value: 'for', label: 'Favorable' },
    { value: 'cond', label: 'Favorable sous conditions' },
    { value: 'against', label: 'Opposé ou critique' }
  ];

  const ACTOR_POSITIONS = [
    {
      id: 'direction', name: 'Direction du parc / Compagnie des Alpes', sub: 'Investit 250 M€ dans le projet', answer: 'for',
      why: 'La direction porte le projet : +20 % de capacité, 270 jours visés, nouvelles attractions et hôtels.'
    },
    {
      id: 'farmers', name: 'Agriculteurs voisins', sub: '170 hectares déjà occupés par le parc', answer: 'against',
      why: 'Ils craignent de nouvelles pertes de terres agricoles et davantage de nuisances et de circulation.'
    },
    {
      id: 'environment', name: 'Militants environnementaux', sub: 'Artificialisation, circulation, météo', answer: 'against',
      why: 'Ils contestent l’extension en l’état : artificialisation des sols, circulation automobile et dépendance à la météo.'
    },
    {
      id: 'town', name: 'Commune de Plailly et habitants', sub: 'Emplois et retombées, mais nuisances', answer: 'cond',
      why: 'Favorables sous conditions : ils veulent les emplois et les recettes, mais demandent de maîtriser bruit, circulation et terres.'
    },
    {
      id: 'seasonal', name: 'Salariés saisonniers', sub: '2 500 saisonniers, 430 permanents', answer: 'cond',
      why: 'Favorables sous conditions : plus de jours ouverts peut créer plus de travail, mais ils demandent des contrats plus stables.'
    },
    {
      id: 'visitors', name: 'Visiteurs franciliens', sub: '10 millions d’habitants à proximité', answer: 'cond',
      why: 'Favorables sous conditions : attirés par les nouveautés et le couvert, mais attendent des prix accessibles et un accès facilité.'
    }
  ];

  const CRITIQUE_OPTIONS = [
    { value: '', label: '— Choisis une réponse —' },
    { value: 'interieur', label: 'Oui : capacité en intérieur (2/3)' },
    { value: 'jours', label: 'Oui : objectif 270 jours' },
    { value: 'none', label: 'Non : rien de chiffré dans le dossier' }
  ];

  const CRITIQUES = [
    {
      id: 'weather', answer: 'interieur',
      text: '« Le parc dépend de la météo : un été pluvieux réduit la fréquentation. »',
      why: 'Le projet prévoit deux tiers de la capacité supplémentaire en intérieur pour moins dépendre de la météo.'
    },
    {
      id: 'seasons', answer: 'jours',
      text: '« Le parc n’ouvre que 208 jours par an : l’activité reste concentrée sur quelques mois. »',
      why: 'Le projet vise 270 jours d’ouverture par an, grâce aux saisons événementielles et aux hôtels.'
    },
    {
      id: 'land', answer: 'none',
      text: '« L’extension va consommer de nouvelles terres agricoles. »',
      why: 'Le dossier ne précise ni surface nouvellement artificialisée ni mesure de compensation pour les terres agricoles.'
    },
    {
      id: 'traffic', answer: 'none',
      text: '« Plus de visiteurs signifiera plus de circulation et de nuisances. »',
      why: 'Le dossier ne donne pas de prévision de trafic ni de mesure sur les transports collectifs.'
    },
    {
      id: 'jobs', answer: 'none',
      text: '« Les emplois créés seront surtout saisonniers et précaires. »',
      why: 'Le dossier ne prévoit pas de mesure sur la stabilité des contrats saisonniers.'
    }
  ];

  const FIGURES = [
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'v2024', label: '2,84 M de visiteurs (2024)', test: (t) => /2[.,]84\s*(m\b|millions?)/.test(t) || /2\s?840\s?000/.test(t) },
    { id: 'invest', label: '250 M€ d’investissement', test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?|millions?\s*d['’]euros?)/.test(t) },
    { id: 'j270', label: '270 jours d’ouverture visés', test: (t) => /270\s*jours?/.test(t) },
    { id: 'j208', label: '208 jours d’ouverture (2025)', test: (t) => /208\s*jours?/.test(t) },
    { id: 'perm', label: '430 salariés permanents', test: (t) => /430\s*(salari[ée]s?\s*)?permanents?/.test(t) || /430\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent|vingt\s*pour\s*cent)/.test(t) && /(capacit|agrand|augment|plus)/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'fr', label: '10 M de Franciliens', test: (t) => /(10\s*(m\b|millions?)|dix\s*millions).*(francilien|habitants|île-de-france|ile-de-france|r[ée]gion parisienne)/.test(t) || /(francilien|île-de-france|ile-de-france|r[ée]gion parisienne).*(10\s*(m\b|millions?)|dix\s*millions)/.test(t) },
    { id: 'hotels', label: '3 hôtels', test: (t) => /3\s*h[ôo]tels?/.test(t) },
    { id: 'interieur', label: 'deux tiers en intérieur', test: (t) => /(deux\s*tiers|2\s*\/\s*3|2\s*tiers)/.test(t) },
    { id: 'chambres', label: '300 chambres (L’Odyssée)', test: (t) => /300\s*chambres?/.test(t) }
  ];

  const defaultState = {
    qcm: { answers: {}, checked: false },
    constraints: { answers: {}, checked: false },
    actorPositions: { answers: {}, checked: false },
    critiques: { answers: {}, checked: false },
    bilan: { atouts: '', limites: '', acteurs: '' },
    conclusion: ''
  };

  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.qcm = Object.assign({ answers: {}, checked: false }, stored.qcm || {});
  state.constraints = Object.assign({ answers: {}, checked: false }, stored.constraints || {});
  state.actorPositions = Object.assign({ answers: {}, checked: false }, stored.actorPositions || {});
  state.critiques = Object.assign({ answers: {}, checked: false }, stored.critiques || {});
  state.bilan = Object.assign({ atouts: '', limites: '', acteurs: '' }, stored.bilan || {});
  state.conclusion = typeof state.conclusion === 'string' ? state.conclusion : '';
  if (!state.bilan || typeof state.bilan !== 'object') state.bilan = { atouts: '', limites: '', acteurs: '' };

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
        { title: 'Avis argumenté', text: avis || '—', items: [{ label: 'Chiffres repérés', value: figures.length ? figures.join(' · ') : 'Aucun chiffre repéré' }] }
      ]
    };
  }

  function scheduleSync() {
    if (!window.ParcSync) return;
    try { window.ParcSync.publish('a', buildSyncPayload()); } catch (e) {}
  }

  function persist() { save(KEY, state); scheduleSync(); }

  /* ============================================================
     QCM DE COMPRÉHENSION
     ============================================================ */
  function buildQcm() {
    $('#qcm-list').innerHTML = QCM.map((q, i) => `<div class="qcm-item" data-q="${q.id}">
      <div class="qcm-q"><span class="q-num">${i + 1}</span><span>${esc(q.q)}</span></div>
      <div class="qcm-opts${q.opts.length === 3 ? ' is-3' : ''}" role="radiogroup" aria-label="${esc(q.q)}">
        ${q.opts.map((opt, j) => `<label class="opt">
          <input type="radio" name="${q.id}" value="${j}" ${String(state.qcm.answers[q.id]) === String(j) ? 'checked' : ''}>
          <span>${esc(opt)}</span>
        </label>`).join('')}
      </div>
      <div class="q-feedback" hidden></div>
    </div>`).join('');
  }

  function paintQcm() {
    let correct = 0;
    QCM.forEach((q) => {
      const item = $(`#qcm-list [data-q="${q.id}"]`);
      if (!item) return;
      const selected = state.qcm.answers[q.id];
      const has = selected !== undefined && selected !== null && selected !== '';
      item.classList.remove('is-correct', 'is-wrong');
      $$('.opt', item).forEach((lab) => { lab.classList.toggle('is-picked', $('input', lab).checked); });
      const fb = $('.q-feedback', item);
      fb.hidden = true; fb.className = 'q-feedback'; fb.textContent = '';
      if (!state.qcm.checked) return;
      const ok = has && Number(selected) === q.correct;
      if (ok) correct += 1;
      item.classList.add(ok ? 'is-correct' : 'is-wrong');
      fb.hidden = false;
      fb.classList.add(ok ? 'ok' : 'ko');
      if (ok) fb.textContent = 'Bonne réponse. ' + q.why;
      else if (!has) fb.textContent = 'Tu n’as pas répondu à cette question. ' + q.why;
      else fb.textContent = 'Ce n’est pas la bonne réponse. ' + q.why;
    });
    const result = $('#quiz-result');
    if (!state.qcm.checked) { result.hidden = true; result.innerHTML = ''; return; }
    const total = QCM.length;
    const pct = Math.round((correct / total) * 100);
    let msg = 'Relis le dossier, puis corrige tes réponses et revérifie.';
    if (correct === total) msg = 'Parfait : tu maîtrises les chiffres et le contenu du dossier.';
    else if (pct >= 70) msg = 'Bien joué : quelques réglages et tu auras tout bon.';
    result.hidden = false;
    result.innerHTML = `<div class="quiz-result"><strong>Résultat : <span class="score">${correct} / ${total}</span></strong><span>${esc(msg)}</span></div>`;
  }

  $('#qcm-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.qcm.answers[input.name] = Number(input.value);
    persist();
    paintQcm();
  });

  $('#btn-check-qcm').addEventListener('click', () => {
    const unanswered = QCM.filter((q) => state.qcm.answers[q.id] === undefined || state.qcm.answers[q.id] === null || state.qcm.answers[q.id] === '').length;
    if (unanswered) {
      toast(`Il reste ${unanswered} question${unanswered > 1 ? 's' : ''} sans réponse.`, 'warn');
      state.qcm.checked = false;
      persist();
      paintQcm();
      return;
    }
    state.qcm.checked = true;
    persist();
    paintQcm();
    const correct = QCM.filter((q) => Number(state.qcm.answers[q.id]) === q.correct).length;
    toast(correct === QCM.length ? 'Tout est juste !' : `${correct} / ${QCM.length} bonnes réponses. Les corrigés sont affichés.`, correct === QCM.length ? 'ok' : '');
    const res = $('#quiz-result');
    if (res && !res.hidden) res.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      <div class="ai-feedback" hidden></div>
    </div>`).join('');
  }

  function paintConstraints() {
    let correct = 0;
    CONSTRAINTS.forEach((c) => {
      const item = $(`[data-constraint-item="${c.id}"]`);
      if (!item) return;
      const input = $('input', item);
      const selected = !!state.constraints.answers[c.id];
      input.checked = selected;
      const label = $('.opt', item);
      const fb = $('.ai-feedback', item);
      label.classList.remove('is-correct', 'is-wrong');
      fb.hidden = true; fb.className = 'ai-feedback'; fb.textContent = '';
      if (!state.constraints.checked) return;
      const ok = selected === c.correct;
      if (ok) correct += 1;
      label.classList.add(ok ? 'is-correct' : 'is-wrong');
      fb.hidden = false;
      fb.classList.add(ok ? 'ok' : 'ko');
      fb.textContent = (ok ? (c.correct ? 'Bien vu. ' : 'Bien écarté. ') : (c.correct ? 'Tu l’as manqué. ' : 'À écarter. ')) + c.why;
    });
    const result = $('#constraints-result');
    if (!state.constraints.checked) { result.hidden = true; result.innerHTML = ''; return; }
    const total = CONSTRAINTS.length;
    const ok = correct === total;
    result.hidden = false;
    result.className = 'analyse-result ' + (ok ? 'ok' : 'warn');
    result.innerHTML = `<strong>${correct} / ${total}.</strong> ` + (ok
      ? 'Tu as identifié les quatre contraintes et écarté les deux fausses pistes.'
      : 'Regarde les corrections : les contraintes sont à la fois environnementales (terres, météo, circulation) et territoriales (concurrence de Disneyland Paris).');
  }

  $('#constraints-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-constraint]');
    if (!input) return;
    state.constraints.answers[input.dataset.constraint] = input.checked;
    persist();
    paintConstraints();
  });

  $('#btn-check-constraints').addEventListener('click', () => {
    const count = Object.values(state.constraints.answers).filter(Boolean).length;
    if (!count) { toast('Coche au moins une contrainte avant de vérifier.', 'warn'); return; }
    state.constraints.checked = true;
    persist();
    paintConstraints();
    const correct = CONSTRAINTS.filter((c) => !!state.constraints.answers[c.id] === c.correct).length;
    toast(correct === CONSTRAINTS.length ? 'Contraintes parfaitement repérées !' : `${correct} / ${CONSTRAINTS.length} : lis les corrections.`, correct === CONSTRAINTS.length ? 'ok' : 'warn');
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
      <div class="ai-feedback" hidden></div>
    </div>`).join('');
  }

  function paintActors() {
    let correct = 0;
    ACTOR_POSITIONS.forEach((a) => {
      const item = $(`[data-actor-item="${a.id}"]`);
      if (!item) return;
      const sel = $('select', item);
      const val = state.actorPositions.answers[a.id] || '';
      sel.value = val;
      const fb = $('.ai-feedback', item);
      sel.classList.remove('is-correct', 'is-wrong');
      fb.hidden = true; fb.className = 'ai-feedback'; fb.textContent = '';
      if (!state.actorPositions.checked) return;
      const ok = val === a.answer;
      if (ok) correct += 1;
      sel.classList.add(ok ? 'is-correct' : 'is-wrong');
      fb.hidden = false;
      fb.classList.add(ok ? 'ok' : 'ko');
      const expected = POSITION_OPTIONS.find((o) => o.value === a.answer).label;
      fb.textContent = (ok ? 'Exact. ' : `Attendu : ${expected}. `) + a.why;
    });
    const result = $('#actors-result');
    if (!state.actorPositions.checked) { result.hidden = true; result.innerHTML = ''; return; }
    const total = ACTOR_POSITIONS.length;
    const ok = correct === total;
    result.hidden = false;
    result.className = 'analyse-result ' + (ok ? 'ok' : 'warn');
    result.innerHTML = `<strong>${correct} / ${total}.</strong> ` + (ok
      ? 'Tu sais situer les acteurs : un favorable, deux opposés ou critiques, trois favorables sous conditions.'
      : 'Les positions ne sont pas toutes justes : distingue bien ceux qui portent le projet, ceux qui le contestent et ceux qui posent des conditions.');
  }

  $('#actors-analysis').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-actor-select]');
    if (!sel) return;
    state.actorPositions.answers[sel.dataset.actorSelect] = sel.value;
    persist();
    paintActors();
  });

  $('#btn-check-actors').addEventListener('click', () => {
    const missing = ACTOR_POSITIONS.filter((a) => !state.actorPositions.answers[a.id]).length;
    if (missing) { toast(`Il reste ${missing} acteur${missing > 1 ? 's' : ''} sans position.`, 'warn'); return; }
    state.actorPositions.checked = true;
    persist();
    paintActors();
    const correct = ACTOR_POSITIONS.filter((a) => state.actorPositions.answers[a.id] === a.answer).length;
    toast(correct === ACTOR_POSITIONS.length ? 'Toutes les positions sont justes !' : `${correct} / ${ACTOR_POSITIONS.length} : lis les corrections.`, correct === ACTOR_POSITIONS.length ? 'ok' : 'warn');
  });

  /* ============================================================
     ATELIER 3 — CRITIQUES ET RÉPONSES DU PROJET
     ============================================================ */
  function buildCritiques() {
    $('#critiques-list').innerHTML = CRITIQUES.map((c) => `<div class="critique-row" data-critique-item="${c.id}">
      <div class="cr-text">${esc(c.text)}</div>
      <select class="answer-input" data-critique-select="${c.id}" aria-label="Réponse du projet pour : ${esc(c.text)}">${optionsHtml(CRITIQUE_OPTIONS, state.critiques.answers[c.id] || '')}</select>
      <div class="ai-feedback" hidden></div>
    </div>`).join('');
  }

  function paintCritiques() {
    let correct = 0;
    CRITIQUES.forEach((c) => {
      const item = $(`[data-critique-item="${c.id}"]`);
      if (!item) return;
      const sel = $('select', item);
      const val = state.critiques.answers[c.id] || '';
      sel.value = val;
      const fb = $('.ai-feedback', item);
      sel.classList.remove('is-correct', 'is-wrong');
      fb.hidden = true; fb.className = 'ai-feedback'; fb.textContent = '';
      if (!state.critiques.checked) return;
      const ok = val === c.answer;
      if (ok) correct += 1;
      sel.classList.add(ok ? 'is-correct' : 'is-wrong');
      fb.hidden = false;
      fb.classList.add(ok ? 'ok' : 'ko');
      const expected = CRITIQUE_OPTIONS.find((o) => o.value === c.answer).label;
      fb.textContent = (ok ? 'Exact. ' : `Attendu : ${expected}. `) + c.why;
    });
    const result = $('#critiques-result');
    if (!state.critiques.checked) { result.hidden = true; result.innerHTML = ''; return; }
    const total = CRITIQUES.length;
    const ok = correct === total;
    result.hidden = false;
    result.className = 'analyse-result ' + (ok ? 'ok' : 'warn');
    result.innerHTML = `<strong>${correct} / ${total}.</strong> ` + (ok
      ? 'Tu as compris ce que le projet prévoit… et ce qu’il ne dit pas : les terres agricoles, la circulation et la stabilité des emplois saisonniers restent des points de tension.'
      : 'Les trois critiques sans réponse chiffrée dans le dossier (terres agricoles, circulation, emplois saisonniers) restent des points de tension : ton avis doit les prendre en compte.');
  }

  $('#critiques-list').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-critique-select]');
    if (!sel) return;
    state.critiques.answers[sel.dataset.critiqueSelect] = sel.value;
    persist();
    paintCritiques();
  });

  $('#btn-check-critiques').addEventListener('click', () => {
    const missing = CRITIQUES.filter((c) => !state.critiques.answers[c.id]).length;
    if (missing) { toast(`Il reste ${missing} critique${missing > 1 ? 's' : ''} sans réponse.`, 'warn'); return; }
    state.critiques.checked = true;
    persist();
    paintCritiques();
    const correct = CRITIQUES.filter((c) => state.critiques.answers[c.id] === c.answer).length;
    toast(correct === CRITIQUES.length ? 'Toutes les réponses sont justes !' : `${correct} / ${CRITIQUES.length} : lis les corrections.`, correct === CRITIQUES.length ? 'ok' : 'warn');
  });

  /* ============================================================
     BILAN — NOTES
     ============================================================ */
  let bilanTimer = null;
  const BILAN_FIELDS = { 'bilan-atouts': 'atouts', 'bilan-limites': 'limites', 'bilan-acteurs': 'acteurs' };
  Object.keys(BILAN_FIELDS).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = state.bilan[BILAN_FIELDS[id]] || '';
    el.addEventListener('input', () => {
      state.bilan[BILAN_FIELDS[id]] = el.value;
      clearTimeout(bilanTimer);
      bilanTimer = setTimeout(persist, 280);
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
    const found = countFigures();
    const foundIds = new Set(found.map((f) => f.id));
    const count = found.length;
    $('#figure-counter').innerHTML = `<span class="fc-label">Chiffres repérés : ${count} / 3 minimum</span>` +
      FIGURES.map((f) => `<span class="figure-chip${foundIds.has(f.id) ? ' is-found' : ''}">${esc(f.label)}</span>`).join('');
    const st = $('#save-state-a');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? `Avis enregistré · ${count} chiffres mobilisés` : `Avis enregistré · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
      st.classList.toggle('is-saved', count >= 3);
    } else {
      st.textContent = 'Enregistrement automatique sur cet appareil';
      st.classList.remove('is-saved');
    }
  }

  let writingTimer = null;
  $('#conclusion-text').addEventListener('input', (e) => {
    state.conclusion = e.target.value;
    clearTimeout(writingTimer);
    writingTimer = setTimeout(() => { persist(); updateWriting(); }, 280);
  });

  $('#btn-save-conclusion').addEventListener('click', () => {
    persist();
    updateWriting();
    const count = countFigures().length;
    if (state.conclusion.trim().length < 40) { toast('Développe un peu ton avis : au moins quelques phrases argumentées.', 'warn'); return; }
    if (count < 3) { toast(`Avis enregistré, mais il manque ${3 - count} chiffre${3 - count > 1 ? 's' : ''} pour respecter la consigne.`, 'warn'); return; }
    toast(`Avis enregistré avec ${count} chiffres. Bien joué !`, 'ok');
  });

  /* ============================================================
     RAIL D’ÉTAPES
     ============================================================ */
  const railSteps = $$('[data-rail]');
  function updateRail() {
    const ids = ['mission', 'dossier', 'analyse', 'bilan', 'conclusion'];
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
  updateRail();
  if (window.ParcSync) window.ParcSync.bindActivity('a', buildSyncPayload);
  scheduleSync();

  window.addEventListener('beforeunload', persist);
})();
