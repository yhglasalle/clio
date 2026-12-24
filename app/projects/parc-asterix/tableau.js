/* ============================================================
   Tableau d'exposition des faits — minuteur, phases et rôles
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const Data = window.ParcData;
  const { $, $$, esc, toast, formatClock, beep } = U;

  /* ============================================================
     PHASES
     ============================================================ */
  const PHASES = [
    {
      id: 'prep', tab: 'Préparation', title: 'Préparation', minutes: 5, seconds: 300,
      sub: "Chacun lit son rôle, repère les faits et les chiffres, et note son passage.",
      detailTitle: 'Chaque groupe prépare son rôle (5 min)',
      detail: "Les élèves ouvrent l'onglet Exposition des faits et tirent un rôle (ou le professeur le leur attribue). Consigne : lire le document, repérer les faits et les trois chiffres, puis noter ce que l'élève désigné dira. Le professeur tire au sort un élève par groupe pour venir exposer.",
      strip: true
    },
    {
      id: 'expose', tab: 'Exposition des rôles', title: 'Exposition des rôles', minutes: 18, seconds: 1080,
      sub: 'Chaque élève désigné expose les faits et les arguments de son rôle avec au moins un chiffre.',
      detailTitle: 'Les rôles exposent leurs faits (18 min)',
      detail: "Ordre conseillé : directeur du parc, maire de Plailly, employé saisonnier, agriculteur voisin, visiteur francilien, militant environnemental. Chaque élève désigné présente en 2 à 3 minutes : qui il est, deux ou trois faits précis avec un chiffre, ce qu'il défend ou ce qu'il craint, et l'idée que la classe doit retenir. Les autres élèves prennent des notes : il n'y a pas de débat.",
      strip: true
    },
    {
      id: 'synthese', tab: 'Synthèse commune', title: 'Synthèse commune', minutes: 5, seconds: 300,
      sub: 'La classe relève les faits communs et les tensions, puis complète la réponse commune.',
      detailTitle: 'Construire la synthèse (5 min)',
      detail: "Le professeur interroge la classe : quels faits reviennent dans tous les rôles ? Où sont les tensions (emplois, terres agricoles, circulation, météo) ? Quels chiffres permettent de répondre à la question « Comment expliquer l'essor du Parc Astérix et évaluer son projet 2030 ? ». Les élèves complètent la réponse commune au tableau.",
      strip: false
    }
  ];

  let phaseIndex = 0;
  let soundOn = true;

  const phasesEl = $('#board-phases');
  phasesEl.innerHTML = PHASES.map((p, i) => `<button type="button" class="board-phase" data-phase="${i}">
    <b><i>${i + 1}</i> ${p.minutes} min</b><strong>${esc(p.tab)}</strong>
  </button>`).join('');

  const timerEl = $('#board-timer');
  const timerSub = $('#board-timer-sub');
  const toggleBtn = $('#btn-timer-toggle');
  const prevBtn = $('#btn-phase-prev');
  const nextBtn = $('#btn-phase-next');

  function paintTimer(info) {
    const p = PHASES[phaseIndex];
    timerEl.textContent = formatClock(info.remaining);
    timerEl.classList.toggle('is-warn', !info.done && info.remaining <= 30 && info.remaining > 0);
    timerEl.classList.toggle('is-done', info.done);
    if (info.done) {
      timerSub.textContent = 'Temps écoulé ! Passe à la suite ou relance la phase.';
      toggleBtn.textContent = 'Relancer';
    } else if (info.running) {
      timerSub.textContent = p.sub;
      toggleBtn.textContent = 'Pause';
    } else {
      timerSub.textContent = info.remaining < info.total ? 'Minuteur en pause.' : 'Prêt à lancer le minuteur.';
      toggleBtn.textContent = info.remaining < info.total ? 'Reprendre' : 'Démarrer';
    }
  }

  const timer = window.ParcTimer({
    seconds: PHASES[0].seconds,
    onTick: paintTimer,
    onDone: () => {
      if (soundOn) beep(3, 720);
      toast('Temps écoulé pour cette phase !', 'warn');
    }
  });

  function renderPhase() {
    const p = PHASES[phaseIndex];
    $$('.board-phase', phasesEl).forEach((el, i) => {
      el.classList.toggle('is-current', i === phaseIndex);
      el.classList.toggle('is-done', i < phaseIndex);
      el.setAttribute('aria-current', i === phaseIndex ? 'step' : 'false');
    });
    $('#board-phase-label').textContent = `Phase ${phaseIndex + 1} sur ${PHASES.length} · ${p.minutes} min`;
    $('#board-phase-title').textContent = p.title;
    prevBtn.disabled = phaseIndex === 0;
    nextBtn.disabled = phaseIndex === PHASES.length - 1;
    nextBtn.textContent = phaseIndex === PHASES.length - 1 ? 'Dernière phase' : 'Phase suivante →';
    const detail = $('#board-detail');
    detail.innerHTML = `<h3>${esc(p.detailTitle)}</h3><p>${esc(p.detail)}</p>` +
      (p.strip ? `<div class="board-role-strip">${Data.roles.map((r) => `<span>${esc(r.name)}</span>`).join('')}</div>` : '');
  }

  function setPhase(index, announce) {
    phaseIndex = Math.max(0, Math.min(PHASES.length - 1, index));
    timer.reset(PHASES[phaseIndex].seconds);
    renderPhase();
    if (announce) toast(`Phase ${phaseIndex + 1} : ${PHASES[phaseIndex].tab} (${PHASES[phaseIndex].minutes} min)`);
  }

  phasesEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-phase]');
    if (!btn) return;
    setPhase(Number(btn.dataset.phase), false);
  });
  toggleBtn.addEventListener('click', () => timer.toggle());
  $('#btn-timer-reset').addEventListener('click', () => { timer.reset(PHASES[phaseIndex].seconds); toast('Minuteur de la phase réinitialisé.'); });
  prevBtn.addEventListener('click', () => setPhase(phaseIndex - 1, true));
  nextBtn.addEventListener('click', () => setPhase(phaseIndex + 1, true));

  /* ============================================================
     RÔLES
     ============================================================ */
  const ROLE_KEY = 'clio_parc_board_roles_done';
  function readDone() {
    try { const v = JSON.parse(sessionStorage.getItem(ROLE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function writeDone(v) { try { sessionStorage.setItem(ROLE_KEY, JSON.stringify(v)); } catch (e) {} }
  let doneRoles = readDone();

  function renderRoles() {
    const mount = $('#board-roles');
    if (!mount) return;
    mount.innerHTML = Data.roles.map((r) => {
      const done = !!doneRoles[r.id];
      return `<article class="board-role tone-${r.tone}${done ? ' is-done' : ''}">
        <div class="br-head">
          <span class="br-mono" aria-hidden="true">${esc(r.initials)}</span>
          <div><strong>${esc(r.name)}</strong><small>${esc(r.stance)}</small></div>
        </div>
        <div class="br-figs">${r.figures.map((f) => `<span><b>${esc(f.value)}</b> ${esc(f.label)}</span>`).join('')}</div>
        <button type="button" class="btn btn-sm ${done ? 'btn-ghost' : 'btn-primary'}" data-role-done="${esc(r.id)}">${done ? 'Passage terminé ✓' : 'Marquer le passage terminé'}</button>
      </article>`;
    }).join('');
  }

  const rolesMount = $('#board-roles');
  if (rolesMount) {
    rolesMount.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-role-done]');
      if (!btn) return;
      const id = btn.dataset.roleDone;
      doneRoles[id] = !doneRoles[id];
      if (!doneRoles[id]) delete doneRoles[id];
      writeDone(doneRoles);
      renderRoles();
    });
  }

  /* ============================================================
     SON, PLEIN ÉCRAN, RACCOURCIS
     ============================================================ */
  $('#btn-sound').addEventListener('click', (e) => {
    soundOn = !soundOn;
    e.currentTarget.textContent = soundOn ? 'Son : activé' : 'Son : désactivé';
    e.currentTarget.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  });

  $('#btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
      if (p && p.catch) p.catch(() => toast("Le plein écran n'est pas disponible sur ce navigateur.", 'warn'));
    } else if (document.exitFullscreen) document.exitFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    $('#btn-fullscreen').textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); timer.toggle(); }
    else if (e.key === 'ArrowRight' && phaseIndex < PHASES.length - 1) { e.preventDefault(); setPhase(phaseIndex + 1, true); }
    else if (e.key === 'ArrowLeft' && phaseIndex > 0) { e.preventDefault(); setPhase(phaseIndex - 1, true); }
  });

  /* ============================================================
     DÉMARRAGE
     ============================================================ */
  renderPhase();
  renderRoles();
  paintTimer({ remaining: PHASES[0].seconds, total: PHASES[0].seconds, running: false, done: false });
})();
