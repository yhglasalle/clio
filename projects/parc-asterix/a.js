/* ============================================================
   Activité A — Directeur du parc
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const { $, $$, esc, load, save, remove, clamp, fmt, fmtInt, toast, findFigures, normalizeText } = U;

  const KEY = 'a';
  const BUDGET = 100;
  const GOAL_DAYS = 270;
  const BASE_DAYS = 208;
  const BASE_VISITORS = 2.95;
  const BASE_JOBS = 2930; // 430 permanents + 2 500 saisonniers (2025)

  const PROJECTS = [
    {
      id: 'frisson',
      short: 'Sensations',
      title: 'Nouvelle attraction à sensations',
      cost: 40,
      desc: 'Un grand coaster pour attirer les amateurs de frissons et faire parler du parc.',
      effects: { visitors: 9, jobs: 5, days: 2, local: 3, noise: 2, land: 2 }
    },
    {
      id: 'familial',
      short: 'Famille couvert',
      title: 'Attraction familiale couverte',
      cost: 35,
      desc: 'Un manège à l’abri de la pluie et de la chaleur : il fonctionne par tous les temps.',
      effects: { visitors: 6, jobs: 4, days: 8, local: 3, noise: 0, land: 2 }
    },
    {
      id: 'hotel',
      short: 'Hôtel',
      title: 'Nouvel hôtel',
      cost: 35,
      desc: 'Des chambres sur place pour prolonger les séjours et développer le tourisme familial.',
      effects: { visitors: 7, jobs: 7, days: 5, local: 5, noise: 1, land: 4 }
    },
    {
      id: 'saisons',
      short: 'Saisons',
      title: 'Saisons Halloween / Noël renforcées',
      cost: 25,
      desc: 'Des événements pour remplir l’arrière-saison et ouvrir plus de jours dans l’année.',
      effects: { visitors: 5, jobs: 5, days: 16, local: 4, noise: 2, land: 0 }
    },
    {
      id: 'commerces',
      short: 'Restos & boutiques',
      title: 'Restaurants et boutiques',
      cost: 20,
      desc: 'De quoi mieux accueillir, faire rester les visiteurs et acheter local.',
      effects: { visitors: 3, jobs: 4, days: 2, local: 3, noise: 0, land: 1 }
    },
    {
      id: 'acces',
      short: 'Accès',
      title: 'Accès et transports : navettes, parking',
      cost: 25,
      desc: 'Des navettes et des places de parking pour faciliter l’arrivée depuis l’A1.',
      effects: { visitors: 4, jobs: 2, days: 1, local: 2, noise: 1, land: 3 }
    }
  ];

  const QCM = [
    {
      id: 'q1', q: 'En 2016, combien de visiteurs le parc accueillait-il ?',
      opts: ['1,7 million', '2,84 millions', '2,95 millions'], correct: 0,
      why: 'Le manuel de 2016 indique 1,7 million de visiteurs. En 2025, le parc atteint 2,95 millions.'
    },
    {
      id: 'q2', q: 'En 2025, quelle est la place du Parc Astérix en France ?',
      opts: ['1er parc le plus visité', '2e parc le plus visité, après Disneyland Paris', '10e parc le plus visité'], correct: 1,
      why: 'Avec 2,95 millions de visiteurs, c’est le 2e parc le plus visité de France, derrière Disneyland Paris.'
    },
    {
      id: 'q3', q: 'Quelle nouveauté a ouvert le 18 août 2025 ?',
      opts: ['Toutatis', 'Cétautomatix', 'La Tour de Numérobis'], correct: 1,
      why: 'Cétautomatix est un coaster familial tournoyant ouvert le 18 août 2025 (420 m, 45 km/h, 14 m de haut).'
    },
    {
      id: 'q4', q: 'Combien la Compagnie des Alpes investit-elle d’ici 2030 ?',
      opts: ['73 M€', '250 M€', '2,95 M€'], correct: 1,
      why: 'Le plan d’investissement de la Compagnie des Alpes atteint 250 millions d’euros d’ici 2030.'
    },
    {
      id: 'q5', q: 'Pourquoi le parc développe-t-il des espaces couverts ?',
      opts: ['Pour moins dépendre de la météo', 'Pour supprimer les hôtels', 'Pour réduire le nombre de visiteurs'], correct: 0,
      why: 'Deux tiers de la capacité supplémentaire seront en intérieur : le parc veut moins dépendre de la pluie et des fortes chaleurs.'
    },
    {
      id: 'q6', q: 'Quel est l’objectif de jours d’ouverture ?',
      opts: ['208 jours par an', '270 jours par an', '300 jours par an'], correct: 1,
      why: 'Le parc veut ouvrir 270 jours par an, contre 208 en 2025, notamment grâce aux saisons événementielles.'
    }
  ];

  const EVENT_META = {
    meteo: {
      title: 'Été 2026 : pluie et fraîcheur',
      text: 'Un été pourri s’abat sur le parc. Les attractions extérieures font moins recette et les visiteurs reportent leur sortie. Une attraction couverte limite les dégâts ; sans elle, la fréquentation et les jours d’ouverture chutent.'
    },
    halloween: {
      title: 'Halloween 2026 : fréquentation record',
      text: 'Peur sur le Parc attire les foules. Si tu as renforcé les saisons événementielles, la fréquentation et les jours d’ouverture bondissent ; l’hôtel prolonge les séjours. Sinon, le parc profite seulement d’un léger surplus.'
    }
  };

  const FIGURES = [
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'invest', label: '250 M€ d’investissement', test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?|millions?\s*d['’]euros?)/.test(t) },
    { id: 'j270', label: '270 jours d’ouverture visés', test: (t) => /270\s*jours?/.test(t) },
    { id: 'j208', label: '208 jours d’ouverture (2025)', test: (t) => /208\s*jours?/.test(t) },
    { id: 'perm', label: '430 salariés permanents', test: (t) => /430\s*(salari[ée]s?\s*)?permanents?/.test(t) || /430\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'hotels', label: '3 hôtels', test: (t) => /3\s*h[ôo]tels?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent)/.test(t) && /(capacit|int[ée]rieur|couvert)/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'cetaut', label: 'Cétautomatix (420 m, 45 km/h)', test: (t) => /c[ée]tautomatix/.test(t) },
    { id: 'toutatis', label: 'Toutatis (107 km/h)', test: (t) => /toutatis/.test(t) }
  ];

  const defaultState = {
    selected: [],
    event: null,
    stage: 'invest',
    qcm: { answers: {}, checked: false },
    bilan: { top: '', risk: '', who: '' },
    conclusion: ''
  };

  let state = Object.assign({}, defaultState, load(KEY, {}));
  state.selected = Array.isArray(state.selected) ? state.selected.filter((id) => PROJECTS.some((p) => p.id === id)).slice(0, 3) : [];
  state.event = state.event === 'meteo' || state.event === 'halloween' ? state.event : null;
  state.qcm = Object.assign({ answers: {}, checked: false }, state.qcm || {});
  state.bilan = Object.assign({ top: '', risk: '', who: '' }, state.bilan || {});
  if (state.stage !== 'bilan' || state.selected.length !== 3) state.stage = 'invest';

  let saveTimer = null;
  function persist() { save(KEY, state); }

  const byId = (id) => PROJECTS.find((p) => p.id === id);
  const selectedProjects = () => state.selected.map(byId).filter(Boolean);

  /* ---------- Calculs de simulation ---------- */
  function eventDelta(type, ids) {
    const has = (id) => ids.includes(id);
    if (type === 'meteo') {
      const covered = has('familial');
      let visitors = covered ? -2 : -9;
      if (!covered && has('frisson')) visitors -= 2;
      return {
        visitors,
        jobs: covered ? -1 : -3,
        days: covered ? -1 : -7,
        territory: 0
      };
    }
    if (type === 'halloween') {
      return {
        visitors: 2 + (has('saisons') ? 5 : 0) + (has('hotel') ? 2 : 0) + (has('commerces') ? 1 : 0),
        days: 1 + (has('saisons') ? 5 : 0) + (has('hotel') ? 1 : 0),
        jobs: 1 + (has('saisons') ? 2 : 0) + (has('hotel') ? 1 : 0),
        territory: (has('saisons') ? 2 : 0) + (has('hotel') ? 1 : 0)
      };
    }
    return { visitors: 0, jobs: 0, days: 0, territory: 0 };
  }

  function compute() {
    const ids = state.selected;
    const chosen = selectedProjects();
    const sum = { visitors: 0, jobs: 0, days: 0, local: 0, noise: 0, land: 0 };
    chosen.forEach((p) => {
      sum.visitors += p.effects.visitors;
      sum.jobs += p.effects.jobs;
      sum.days += p.effects.days;
      sum.local += p.effects.local;
      sum.noise += p.effects.noise;
      sum.land += p.effects.land;
    });
    const ev = eventDelta(state.event, ids);
    const spent = chosen.reduce((acc, p) => acc + p.cost, 0);
    const visitorsIndex = clamp(50 + sum.visitors + ev.visitors, 0, 100);
    const visitorsM = BASE_VISITORS + (visitorsIndex - 50) * 0.02;
    const jobsIndex = clamp(50 + sum.jobs + ev.jobs, 0, 100);
    const jobsEstimate = Math.round((BASE_JOBS + (jobsIndex - 50) * 25) / 10) * 10;
    const days = clamp(BASE_DAYS + sum.days + ev.days, 180, GOAL_DAYS);
    const territoryDelta = sum.local - sum.noise - sum.land + (ev.territory || 0);
    const territory = clamp(50 + territoryDelta, 0, 100);
    return {
      chosen, spent, remaining: BUDGET - spent, sum, ev,
      visitorsIndex, visitorsM, jobsIndex, jobsEstimate, days, territory, territoryDelta
    };
  }

  /* ---------- Rendu des projets ---------- */
  const projectsEl = $('#projects');
  function territoryNet(p) { return p.effects.local - p.effects.noise - p.effects.land; }
  function signed(n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; }

  function renderProjects() {
    const c = compute();
    projectsEl.innerHTML = PROJECTS.map((p) => {
      const selected = state.selected.includes(p.id);
      const full = !selected && state.selected.length >= 3;
      const tooExpensive = !selected && c.spent + p.cost > BUDGET;
      const locked = full || tooExpensive;
      const net = territoryNet(p);
      const disabled = locked;
      let hint = '';
      if (tooExpensive) hint = 'Budget insuffisant';
      else if (full) hint = '3 projets déjà choisis';
      const aria = `${p.title}, ${p.cost} sesterces. Visiteurs ${signed(p.effects.visitors)}, emplois ${signed(p.effects.jobs)}, jours ${signed(p.effects.days)}, territoire ${signed(net)}.${selected ? ' Sélectionné.' : ''}`;
      return `<button type="button" class="choice-card${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}" data-project="${p.id}" aria-pressed="${selected}" aria-label="${esc(aria)}"${disabled ? ' disabled' : ''}>
        <span class="choice-check" aria-hidden="true">✓</span>
        <div class="choice-top"><span class="choice-title">${esc(p.title)}</span></div>
        <div class="row" style="gap:6px">
          <span class="choice-cost">${p.cost} sesterces</span>
          ${hint ? `<span class="choice-hint">${esc(hint)}</span>` : ''}
        </div>
        <span class="choice-desc">${esc(p.desc)}</span>
        <div class="choice-effects">
          <span class="effect pos">Visiteurs ${signed(p.effects.visitors)}</span>
          <span class="effect pos">Emplois ${signed(p.effects.jobs)}</span>
          <span class="effect pos">Jours ${signed(p.effects.days)}</span>
          <span class="effect ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}">Territoire ${signed(net)}</span>
        </div>
      </button>`;
    }).join('');
  }

  /* ---------- Rendu du cockpit ---------- */
  function eventIllustration(type) {
    if (type === 'meteo') {
      return `<svg viewBox="0 0 64 64" width="42" height="42" aria-hidden="true"><path d="M18 41h28a10 10 0 0 0 1-19.9A15 15 0 0 0 18.6 24 8.5 8.5 0 0 0 18 41z" fill="#2C6D8C"/><path d="M23 46l-3 9M33 46l-3 9M43 46l-3 9" stroke="#2C6D8C" stroke-width="3.5" stroke-linecap="round"/></svg>`;
    }
    return `<svg viewBox="0 0 64 64" width="42" height="42" aria-hidden="true"><circle cx="32" cy="32" r="20" fill="#CF6028"/><path d="M32 15c7 9 8 15 0 23-8-8-7-14 0-23z" fill="#F3C76B"/><path d="M21 34c6 1 10 4 11 10M43 34c-6 1-10 4-11 10" stroke="#173F35" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`;
  }

  function eventEffectChips(type, ids) {
    const ev = eventDelta(type, ids);
    if (!ev.visitors && !ev.jobs && !ev.days && !ev.territory) return '';
    const chips = [];
    chips.push(`<span class="effect ${ev.visitors >= 0 ? 'pos' : 'neg'}">Visiteurs ${signed(ev.visitors)}</span>`);
    chips.push(`<span class="effect ${ev.jobs >= 0 ? 'pos' : 'neg'}">Emplois ${signed(ev.jobs)}</span>`);
    chips.push(`<span class="effect ${ev.days >= 0 ? 'pos' : 'neg'}">Jours ${signed(ev.days)}</span>`);
    if (ev.territory) chips.push(`<span class="effect ${ev.territory >= 0 ? 'pos' : 'neg'}">Territoire ${signed(ev.territory)}</span>`);
    return chips.join('');
  }

  function renderEventCard() {
    const slot = $('#event-slot');
    if (!state.event) { slot.innerHTML = ''; return; }
    const meta = EVENT_META[state.event];
    slot.innerHTML = `<div class="event-card">
      <div class="event-kicker"><span aria-hidden="true">${state.event === 'meteo' ? '☂' : '★'}</span> Événement en cours</div>
      <h3>${esc(meta.title)}</h3>
      <p>${esc(meta.text)}</p>
      <div class="event-effect">${eventEffectChips(state.event, state.selected)}</div>
    </div>`;
  }

  function renderCockpit() {
    const c = compute();
    $('#budget-left').textContent = fmtInt(c.remaining);
    $('#budget-spent').textContent = fmtInt(c.spent);
    const pct = clamp((c.spent / BUDGET) * 100, 0, 100);
    const fill = $('#budget-fill');
    fill.style.width = pct + '%';
    fill.classList.toggle('is-over', c.spent > BUDGET);
    $('#budget-state').textContent = c.chosen.length + (c.chosen.length > 1 ? ' projets choisis' : ' projet choisi');

    const slots = $('#slots');
    const slotsHtml = [];
    for (let i = 0; i < 3; i += 1) {
      const p = c.chosen[i];
      slotsHtml.push(`<span class="slot${p ? ' is-filled' : ''}">${p ? esc(p.short) : 'Libre'}</span>`);
    }
    slots.innerHTML = slotsHtml.join('');

    $('#g-visitors-val').textContent = fmt(c.visitorsM, 2).replace(',00', '') + ' M';
    $('#g-visitors-fill').style.width = c.visitorsIndex + '%';
    $('#g-visitors-sub').textContent = `Simulation · indice ${Math.round(c.visitorsIndex)}/100 · base 2,95 M en 2025`;

    $('#g-jobs-val').textContent = String(Math.round(c.jobsIndex));
    $('#g-jobs-fill').style.width = c.jobsIndex + '%';
    const jobsDelta = Math.round(c.jobsIndex - 50);
    $('#g-jobs-sub').textContent = `Indice /100 (${signed(jobsDelta)} pts) · ${fmtInt(c.jobsEstimate)} emplois estimés`;

    $('#g-days-val').textContent = c.days + ' j';
    $('#g-days-fill').style.width = clamp((c.days / GOAL_DAYS) * 100, 0, 100) + '%';
    $('#g-days-sub').textContent = `Objectif : 270 jours · ${c.days >= GOAL_DAYS ? 'objectif atteint' : (GOAL_DAYS - c.days) + ' jours restants'}`;

    const tGauge = $('#g-territory');
    tGauge.classList.toggle('is-negative', c.territoryDelta < 0);
    $('#g-territory-val').textContent = signed(c.territoryDelta);
    $('#g-territory-fill').style.width = c.territory + '%';
    const tLabel = c.territoryDelta > 0 ? 'plutôt positif' : c.territoryDelta < 0 ? 'plutôt négatif' : 'équilibre';
    $('#g-territory-sub').textContent = `Indice ${Math.round(c.territory)}/100 · ${tLabel}`;
    $('#m-local').textContent = signed(c.sum.local);
    $('#m-noise').textContent = signed(c.sum.noise);
    $('#m-noise').classList.toggle('neg', c.sum.noise > 0);
    $('#m-land').textContent = c.sum.land ? '−' + c.sum.land : '−0';
    $('#m-land').classList.toggle('neg', c.sum.land > 0);

    const validate = $('#btn-validate');
    const ready = state.selected.length === 3 && c.spent <= BUDGET;
    validate.disabled = !ready;
    const msg = $('#cockpit-msg');
    if (state.selected.length < 2 && !state.event) {
      msg.textContent = `Choisis ${2 - state.selected.length} projet${2 - state.selected.length > 1 ? 's' : ''} pour démarrer : un événement surprise va changer la donne.`;
    } else if (!state.event) {
      msg.textContent = 'Un événement surprise arrive…';
    } else if (state.selected.length < 3) {
      msg.textContent = 'Adapte-toi : choisis ton 3e projet (ou remplace un choix).';
    } else if (ready) {
      msg.textContent = 'Prêt ! Valide tes 3 choix pour découvrir le bilan.';
    } else {
      msg.textContent = 'Budget dépassé : retire un projet.';
    }
  }

  function renderGame() {
    renderProjects();
    renderCockpit();
    renderEventCard();
  }

  /* ---------- Événement surprise ---------- */
  function openEventModal(type) {
    const meta = EVENT_META[type];
    $('#event-modal-icon').innerHTML = eventIllustration(type);
    $('#event-modal-title').textContent = meta.title;
    $('#event-modal-text').textContent = meta.text;
    $('#event-modal-effects').innerHTML = eventEffectChips(type, state.selected);
    const modal = $('#event-modal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const b = $('#btn-event-close'); if (b) b.focus(); }, 30);
  }

  function closeEventModal() {
    $('#event-modal').hidden = true;
    document.body.style.overflow = '';
  }

  function triggerEvent() {
    if (state.event) return;
    state.event = Math.random() < 0.5 ? 'meteo' : 'halloween';
    persist();
    renderGame();
    openEventModal(state.event);
  }

  /* ---------- Actions du jeu ---------- */
  let eventPending = false;
  projectsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-project]');
    if (!btn || btn.disabled || eventPending) return;
    const id = btn.dataset.project;
    const p = byId(id);
    if (!p) return;
    const c = compute();
    const idx = state.selected.indexOf(id);
    if (idx >= 0) {
      state.selected.splice(idx, 1);
      persist();
      renderGame();
      return;
    }
    if (state.selected.length >= 3) { toast('Tu as déjà 3 projets : retire-en un pour le remplacer.', 'warn'); return; }
    if (c.spent + p.cost > BUDGET) { toast(`Budget insuffisant : il te reste ${c.remaining} sesterces.`, 'warn'); return; }
    state.selected.push(id);
    persist();
    renderGame();
    if (state.selected.length === 2 && !state.event && !eventPending) {
      eventPending = true;
      setTimeout(() => {
        eventPending = false;
        if (!state.event) triggerEvent();
      }, 320);
    }
  });

  $('#btn-event-close').addEventListener('click', closeEventModal);
  $('#event-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeEventModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#event-modal').hidden) closeEventModal(); });

  $('#btn-validate').addEventListener('click', () => {
    const c = compute();
    if (state.selected.length !== 3 || c.spent > BUDGET) return;
    state.stage = 'bilan';
    if (!state.bilan.top || !state.selected.includes(state.bilan.top)) state.bilan.top = '';
    persist();
    revealBilan();
    const sec = $('#bilan');
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Bilan prêt : tes 3 choix sont validés.', 'ok');
  });

  $('#btn-edit-choices').addEventListener('click', () => {
    state.stage = 'invest';
    persist();
    $('#bilan').hidden = true;
    $('#conclusion').hidden = true;
    $('#jeu').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#btn-reset-game').addEventListener('click', () => {
    if (!window.confirm('Recommencer le jeu d’investissement ? Tes choix et le bilan seront effacés (tes réponses aux documents sont conservées).')) return;
    state.selected = [];
    state.event = null;
    state.stage = 'invest';
    state.bilan.top = '';
    persist();
    $('#bilan').hidden = true;
    $('#conclusion').hidden = true;
    closeEventModal();
    renderGame();
    $('#jeu').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Nouvelle partie : choisis tes 2 premiers projets.');
  });

  /* ---------- QCM ---------- */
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
      $$('.opt', item).forEach((lab) => {
        const input = $('input', lab);
        lab.classList.toggle('is-picked', input.checked);
      });
      const fb = $('.q-feedback', item);
      fb.hidden = true;
      fb.className = 'q-feedback';
      fb.textContent = '';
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
    let msg = 'Relis les documents, puis corrige tes réponses et revérifie.';
    if (correct === total) msg = 'Parfait : tu as tous les repères pour diriger le parc.';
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

  /* ---------- Bilan ---------- */
  function topProjectIds() {
    const chosen = selectedProjects();
    if (!chosen.length) return [];
    const has = (id) => state.selected.includes(id);
    const eff = chosen.map((p) => {
      let v = p.effects.visitors;
      if (state.event === 'halloween') {
        if (p.id === 'saisons') v += 5;
        if (p.id === 'hotel') v += 2;
        if (p.id === 'commerces') v += 1;
      }
      if (state.event === 'meteo' && p.id === 'frisson' && !has('familial')) v -= 2;
      return { id: p.id, title: p.title, v };
    });
    const max = Math.max.apply(null, eff.map((x) => x.v));
    return eff.filter((x) => x.v === max).map((x) => x.id);
  }

  function renderBilanSelect() {
    const sel = $('#bilan-top');
    const chosen = selectedProjects();
    if (!state.selected.includes(state.bilan.top)) state.bilan.top = '';
    sel.innerHTML = '<option value="">— Choisis un projet —</option>' + chosen.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('');
    sel.value = state.bilan.top || '';
  }

  function renderBilan() {
    const c = compute();
    const evName = state.event === 'meteo' ? 'Été pourri' : 'Halloween record';
    const evSub = state.event === 'meteo' ? 'Pluie et fraîcheur : le couvert a-t-il protégé le parc ?' : 'Peur sur le Parc : les saisons et l’hôtel ont-ils fait la différence ?';
    const diff = c.visitorsM - BASE_VISITORS;
    const diffTxt = (diff >= 0 ? '+' : '−') + fmt(Math.abs(diff), 2) + ' M par rapport à 2025';
    $('#summary-grid').innerHTML = `
      <div class="summary-stat is-accent">
        <div class="ss-label">Visiteurs estimés</div>
        <div class="ss-value">${fmt(c.visitorsM, 2)} <small>M</small></div>
        <div class="ss-sub">Simulation · ${diffTxt} (base réelle : 2,95 M en 2025)</div>
      </div>
      <div class="summary-stat">
        <div class="ss-label">Emplois estimés</div>
        <div class="ss-value">≈ ${fmtInt(c.jobsEstimate)}</div>
        <div class="ss-sub">Simulation · base 430 permanents + 2 500 saisonniers en 2025</div>
      </div>
      <div class="summary-stat">
        <div class="ss-label">Jours d’ouverture</div>
        <div class="ss-value">${c.days} <small>jours</small></div>
        <div class="ss-sub">Simulation · objectif 270 jours · 208 jours en 2025</div>
      </div>
      <div class="summary-stat">
        <div class="ss-label">Événement traversé</div>
        <div class="ss-value" style="font-size:25px;line-height:1.08">${evName}</div>
        <div class="ss-sub">${esc(evSub)}</div>
      </div>`;

    renderBilanSelect();
    $('#bilan-risk').value = state.bilan.risk || '';
    $('#bilan-who').value = state.bilan.who || '';
    $('#top-feedback').hidden = true;

    const chosen = c.chosen;
    const maxVisitors = Math.max.apply(null, chosen.map((p) => p.effects.visitors));
    const best = chosen.filter((p) => p.effects.visitors === maxVisitors).map((p) => p.title);
    const hasCovered = state.selected.includes('familial');
    const hasSeasons = state.selected.includes('saisons');
    const lessons = [];
    lessons.push('Un parc d’attractions est un <strong>espace productif de services</strong> : il vend des sensations, des spectacles, des nuitées et des souvenirs.');
    lessons.push('Pour grandir, il <strong>investit</strong> (250 M€ d’ici 2030 dans le projet réel), <strong>renouvelle ses attractions</strong> et <strong>allonge ses jours d’ouverture</strong> (208 en 2025, 270 visés).');
    if (state.event === 'meteo') {
      lessons.push(hasCovered
        ? 'Avec une attraction couverte, l’été pourri a été en partie absorbé. Le couvert réduit la dépendance à la météo.'
        : 'Sans attraction couverte, l’été pourri a fait chuter la fréquentation et les jours d’ouverture : le parc dépend fortement de la météo.');
    } else {
      lessons.push(hasSeasons
        ? 'Le record d’Halloween montre l’intérêt des saisons événementielles : elles remplissent l’arrière-saison et allongent l’année d’ouverture.'
        : 'Sans saison événementielle renforcée, le record d’Halloween n’a profité au parc que faiblement.');
    }
    lessons.push('La croissance a des limites : <strong>terres agricoles</strong> consommées, <strong>nuisances</strong> et circulation, dépendance aux visiteurs et à la météo. Ton choix « ' + esc(best[0]) + ' » a été le plus fort pour les visiteurs (+' + maxVisitors + ' pts).');
    $('#lesson-list').innerHTML = lessons.map((l) => `<p>${l}</p>`).join('');
  }

  function revealBilan() {
    const c = compute();
    if (state.selected.length !== 3 || c.spent > BUDGET) { state.stage = 'invest'; persist(); return; }
    $('#bilan').hidden = false;
    $('#conclusion').hidden = false;
    renderBilan();
    updateWriting();
    updateRail();
  }

  $('#bilan-top').addEventListener('change', (e) => {
    state.bilan.top = e.target.value;
    persist();
    $('#top-feedback').hidden = true;
  });

  $('#btn-check-top').addEventListener('click', () => {
    const chosenId = state.bilan.top;
    const fb = $('#top-feedback');
    if (!chosenId) { toast('Choisis d’abord un projet dans la liste.', 'warn'); return; }
    const topIds = topProjectIds();
    const p = byId(chosenId);
    fb.hidden = false;
    if (topIds.includes(chosenId)) {
      fb.className = 'bilan-feedback ok';
      const names = topIds.map((id) => byId(id).title).join(' et ');
      fb.textContent = topIds.length > 1
        ? `Exact : dans cette simulation, « ${names} » arrivent à égalité en tête pour les visiteurs.`
        : `Exact : dans cette simulation, c’est « ${names} » qui a le plus fait grandir la fréquentation (+${p.effects.visitors} pts, et davantage avec les effets de l’événement).`;
    } else {
      const names = topIds.map((id) => byId(id).title).join(' ou ');
      fb.className = 'bilan-feedback ko';
      fb.textContent = `Pas tout à fait. Regarde l’effet « Visiteurs » de chaque projet et l’effet de l’événement : ici, c’est « ${names} » qui arrive en tête.`;
    }
  });

  let bilanSaveTimer = null;
  function saveBilanSoon() {
    clearTimeout(bilanSaveTimer);
    bilanSaveTimer = setTimeout(persist, 350);
  }
  $('#bilan-risk').addEventListener('input', (e) => { state.bilan.risk = e.target.value; saveBilanSoon(); });
  $('#bilan-who').addEventListener('input', (e) => { state.bilan.who = e.target.value; saveBilanSoon(); });

  /* ---------- Conclusion ---------- */
  function countFigures() {
    const text = normalizeText($('#conclusion-text').value);
    const found = findFigures(text, FIGURES);
    return found;
  }

  function updateWriting() {
    const ta = $('#conclusion-text');
    if (ta.value !== state.conclusion) ta.value = state.conclusion || '';
    const found = countFigures();
    const foundIds = new Set(found.map((f) => f.id));
    const count = found.length;
    const counter = $('#figure-counter');
    counter.innerHTML = `<span class="fc-label">Chiffres repérés : ${count} / 3 minimum</span>` +
      FIGURES.map((f) => `<span class="figure-chip${foundIds.has(f.id) ? ' is-found' : ''}">${esc(f.label)}</span>`).join('');
    const st = $('#save-state-a');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? `Conclusion enregistrée · ${count} chiffres mobilisés` : `Conclusion enregistrée · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
      st.classList.toggle('is-saved', count >= 3);
    } else {
      st.textContent = 'Enregistrement automatique sur cet appareil';
      st.classList.remove('is-saved');
    }
  }

  let writingTimer = null;
  function saveWritingSoon() {
    clearTimeout(writingTimer);
    writingTimer = setTimeout(() => { persist(); updateWriting(); }, 280);
  }

  $('#conclusion-text').addEventListener('input', (e) => {
    state.conclusion = e.target.value;
    saveWritingSoon();
  });

  $('#btn-save-conclusion').addEventListener('click', () => {
    persist();
    updateWriting();
    const count = countFigures().length;
    if (state.conclusion.trim().length < 30) { toast('Développe un peu ta réponse : au moins une phrase complète.', 'warn'); return; }
    if (count < 3) { toast(`Conclusion enregistrée, mais il manque ${3 - count} chiffre${3 - count > 1 ? 's' : ''} pour respecter la consigne.`, 'warn'); return; }
    toast(`Conclusion enregistrée avec ${count} chiffres. Bien joué !`, 'ok');
  });

  $('#btn-print-a').addEventListener('click', () => window.print());

  /* ---------- Rail d'étapes ---------- */
  const railSteps = $$('[data-rail]');
  function updateRail() {
    const sections = ['mission', 'docs', 'jeu', 'bilan', 'conclusion'].map((id) => document.getElementById(id)).filter((el) => el && !el.hidden);
    let current = 'mission';
    const y = window.scrollY + 150;
    sections.forEach((sec) => { if (sec.offsetTop <= y) current = sec.id; });
    let passed = false;
    railSteps.forEach((a) => {
      const id = a.dataset.rail;
      const exists = sections.some((s) => s.id === id);
      a.classList.toggle('is-current', id === current);
      a.classList.toggle('is-done', exists && !passed && id !== current);
      if (id === current) passed = true;
    });
  }
  let raf = null;
  window.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = null; updateRail(); });
  }, { passive: true });

  /* ---------- Initialisation ---------- */
  buildQcm();
  paintQcm();
  renderGame();
  if (state.stage === 'bilan') revealBilan(); else updateRail();
  updateWriting();

  window.addEventListener('beforeunload', persist);
})();
