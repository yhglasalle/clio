/* ============================================================
   Tableau de débat — minuteur, phases, vote en direct
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const V = window.ParcVote;
  const Data = window.ParcData;
  const { $, $$, esc, toast, formatClock, beep } = U;

  /* ============================================================
     PHASES
     ============================================================ */
  const PHASES = [
    {
      id: 'prep', tab: 'Préparation', title: 'Préparation', minutes: 5, seconds: 300,
      sub: 'Chacun lit son rôle, choisit deux arguments et repère ses trois chiffres.',
      detailTitle: 'Chacun prépare ses arguments (5 min)',
      detail: 'Les élèves ouvrent leur lien Débat et tirent un rôle (ou le professeur le leur attribue). Consigne : lire le document, noter un argument principal et un chiffre précis à utiliser. Les six rôles sont répartis dans la classe.',
      strip: true
    },
    {
      id: 'expose', tab: 'Exposé des rôles', title: 'Exposé des rôles', minutes: 8, seconds: 480,
      sub: 'Chaque rôle expose sa position en 1 minute maximum, avec un chiffre à l’appui.',
      detailTitle: 'Chaque rôle expose sa position (8 min)',
      detail: 'Ordre conseillé : directeur du parc, maire de Plailly, employé saisonnier, agriculteur voisin, visiteur francilien, militant environnemental. Chaque groupe a environ 1 minute pour donner son idée principale et un chiffre. Les autres prennent des notes.',
      strip: true
    },
    {
      id: 'confrontation', tab: 'Confrontation', title: 'Confrontation', minutes: 12, seconds: 720,
      sub: 'Répondre aux arguments des autres, nuancer, proposer des compromis.',
      detailTitle: 'Confronter les arguments (12 min)',
      detail: 'Le professeur distribue la parole. Relances possibles : « Le parc crée des emplois : cela suffit-il à justifier l’artificialisation ? » ; « Que répond le maire à l’agriculteur ? » ; « Le directeur peut-il financer les transports ? » ; « Sans espaces couverts, que se passe-t-il l’été ? ». Exiger au moins un chiffre par réponse.',
      strip: false
    },
    {
      id: 'vote', tab: 'Vote', title: 'Vote et résultat', minutes: 5, seconds: 300,
      sub: 'La classe vote, puis le professeur révèle le résultat au tableau.',
      detailTitle: 'Voter et afficher le résultat (5 min)',
      detail: 'Deux façons de voter : sur les appareils élèves avec le code de vote et le QR affichés à droite, ou à main levée avec les compteurs manuels. Le dépouillement reste masqué jusqu’à ce que le professeur révèle le résultat. Un élève peut expliquer son vote avant le dépouillement.',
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
     VOTE
     ============================================================ */
  const CHOICES = ['oui', 'non', 'abstention'];
  const CODE_KEY = 'clio_parc_board_code';
  const MANUAL_PREFIX = 'clio_parc_board_manual_';
  const LABELS = { oui: 'OUI', non: 'NON', abstention: 'SANS AVIS' };

  function sessionGet(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
  function sessionSet(key, value) { try { sessionStorage.setItem(key, value); } catch (e) {} }

  let code = V.cleanCode(sessionGet(CODE_KEY) || '');
  if (!/^[A-Z0-9]{4}$/.test(code)) code = V.randomCode();
  sessionSet(CODE_KEY, code);

  function newManual() { return { oui: 0, non: 0, abstention: 0 }; }
  function loadManual(c) {
    try {
      const raw = JSON.parse(sessionGet(MANUAL_PREFIX + c) || 'null');
      if (raw && typeof raw === 'object') {
        return { oui: Math.max(0, Number(raw.oui) || 0), non: Math.max(0, Number(raw.non) || 0), abstention: Math.max(0, Number(raw.abstention) || 0) };
      }
    } catch (e) {}
    return newManual();
  }
  function saveManual() { sessionSet(MANUAL_PREFIX + code, JSON.stringify(manual)); }

  let manual = loadManual(code);
  let liveVotes = {};
  let liveStatus = 'connecting';
  let liveConnected = 0;
  let revealed = false;
  let conn = null;

  function studentUrl(c) {
    const base = location.protocol === 'file:'
      ? 'https://yhglasalle.github.io/clio/projects/parc-asterix/debat.html'
      : location.href.split('#')[0].split('?')[0].replace(/tableau\.html$/i, 'debat.html');
    return base + '?vote=' + c;
  }

  function makeQr() {
    const el = $('#vote-qr');
    if (!el) return;
    el.innerHTML = '';
    if (typeof window.QRCode === 'undefined') { el.textContent = 'QR'; return; }
    try {
      new window.QRCode(el, {
        text: studentUrl(code),
        width: 132,
        height: 132,
        colorDark: '#0E1B17',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel ? window.QRCode.CorrectLevel.M : 0
      });
    } catch (e) { el.textContent = 'QR'; }
  }

  function counts() {
    const live = newManual();
    Object.keys(liveVotes).forEach((id) => {
      const choice = liveVotes[id] && liveVotes[id].choice;
      if (CHOICES.includes(choice)) live[choice] += 1;
    });
    const total = {};
    CHOICES.forEach((c) => { total[c] = manual[c] + live[c]; });
    const sum = (obj) => CHOICES.reduce((acc, c) => acc + obj[c], 0);
    return { manual, live, total, manualAll: sum(manual), liveAll: sum(live), all: sum(total) };
  }

  function pct(count, all) { return all > 0 ? Math.round((count / all) * 1000) / 10 : 0; }

  function verdictFor(total, all) {
    const o = total.oui, n = total.non, a = total.abstention;
    if (all === 0) return 'Aucun vote exprimé.';
    if (a > o && a > n) return 'Les « sans avis » sont les plus nombreux : la classe ne tranche pas.';
    if (o > n) return 'Majorité OUI : la classe est favorable à l’agrandissement du parc.';
    if (n > o) return 'Majorité NON : la classe refuse l’agrandissement du parc.';
    return 'OUI et NON à égalité : aucune majorité ne se dégage.';
  }

  function paintOverlay() {
    const c = counts();
    const all = c.all;
    $('#result-bars').innerHTML = CHOICES.map((choice) => {
      const n = c.total[choice];
      const p = pct(n, all);
      return `<div class="result-row" data-choice="${choice}">
        <div class="rr-label">${LABELS[choice]}</div>
        <div class="rr-track"><div class="rr-fill" style="width:${p}%"></div></div>
        <div class="rr-num">${n}<small>${p.toLocaleString('fr-FR')} %</small></div>
      </div>`;
    }).join('');
    $('#result-verdict').textContent = verdictFor(c.total, all);
    $('#result-total').textContent = `${all} vote${all > 1 ? 's' : ''} exprimé${all > 1 ? 's' : ''} : ${c.total.oui} OUI, ${c.total.non} NON, ${c.total.abstention} sans avis.`;
  }

  function paintVotes() {
    const c = counts();
    const all = c.all;
    $('#vote-code').textContent = code;
    $('#vote-total').textContent = all;
    $('#vote-detail').textContent = `${c.manualAll} à main levée · ${c.liveAll} sur les appareils`;
    $('#manual-oui').textContent = manual.oui;
    $('#manual-non').textContent = manual.non;
    $('#manual-abstention').textContent = manual.abstention;

    CHOICES.forEach((choice) => {
      const n = c.total[choice];
      const p = all > 0 ? pct(n, all) : 0;
      const fill = $(`[data-fill="${choice}"]`);
      const num = $(`[data-num="${choice}"]`);
      if (fill) fill.style.width = p + '%';
      if (num) num.textContent = n;
    });

    const bars = $('#vote-bars');
    bars.classList.toggle('is-hidden', !revealed);
    bars.setAttribute('aria-hidden', revealed ? 'false' : 'true');
    $('#vote-hidden-msg').hidden = revealed;
    const revealBtn = $('#btn-reveal');
    revealBtn.textContent = revealed ? 'Masquer le résultat' : 'Révéler le résultat au tableau';
    revealBtn.disabled = all === 0 && !revealed;

    const connEl = $('#vote-conn');
    connEl.className = 'board-conn';
    if (liveStatus === 'online') {
      connEl.classList.add('is-on');
      connEl.textContent = 'Votes en direct connectés' + (liveConnected > 1 ? ` (${liveConnected} serveurs)` : '');
    } else if (liveStatus === 'offline') {
      connEl.classList.add('is-off');
      connEl.textContent = 'Votes en direct indisponibles : vote à main levée possible';
    } else {
      connEl.textContent = 'Connexion aux votes en direct…';
    }

    if (revealed && !$('#result-overlay').hidden) paintOverlay();
  }

  function connectVotes() {
    if (conn && conn.stop) { try { conn.stop(); } catch (e) {} }
    liveVotes = {};
    liveStatus = 'connecting';
    liveConnected = 0;
    conn = V.connectTeacher(code, (data) => {
      liveVotes = data.votes || {};
      liveStatus = data.status || 'connecting';
      liveConnected = data.connected || 0;
      paintVotes();
    });
  }

  function openOverlay() {
    const overlay = $('#result-overlay');
    paintOverlay();
    overlay.hidden = false;
    const btn = $('#btn-result-close');
    if (btn) btn.focus();
  }

  function closeOverlay() {
    $('#result-overlay').hidden = true;
    const btn = $('#btn-reveal');
    if (btn) btn.focus();
  }

  $('#btn-reveal').addEventListener('click', () => {
    const c = counts();
    if (!revealed) {
      if (c.all === 0) { toast('Aucun vote enregistré pour le moment.', 'warn'); return; }
      revealed = true;
      paintVotes();
      openOverlay();
    } else {
      revealed = false;
      $('#result-overlay').hidden = true;
      paintVotes();
    }
  });
  $('#btn-result-close').addEventListener('click', closeOverlay);
  $('#result-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeOverlay(); });

  $('.board-manual').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-manual]');
    if (!btn) return;
    const raw = btn.dataset.manual || '';
    const sign = raw.charAt(0), choice = raw.slice(1);
    if (!CHOICES.includes(choice)) return;
    manual[choice] = Math.max(0, manual[choice] + (sign === '+' ? 1 : -1));
    saveManual();
    paintVotes();
  });
  $('#btn-manual-reset').addEventListener('click', () => {
    manual = newManual();
    saveManual();
    paintVotes();
    toast('Compteurs à main levée remis à zéro.');
  });

  $('#btn-new-code').addEventListener('click', () => {
    const c = counts();
    if (c.all > 0 && !window.confirm('Ouvrir une nouvelle séance de vote ? Le code et les votes affichés seront effacés.')) return;
    code = V.randomCode();
    sessionSet(CODE_KEY, code);
    manual = newManual();
    saveManual();
    liveVotes = {};
    revealed = false;
    $('#result-overlay').hidden = true;
    makeQr();
    connectVotes();
    paintVotes();
    toast(`Nouveau code de vote : ${code}`);
  });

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
      if (p && p.catch) p.catch(() => toast('Le plein écran n’est pas disponible sur ce navigateur.', 'warn'));
    } else if (document.exitFullscreen) document.exitFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    $('#btn-fullscreen').textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#result-overlay').hidden) { closeOverlay(); return; }
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); timer.toggle(); }
    else if (e.key === 'ArrowRight' && phaseIndex < PHASES.length - 1) { e.preventDefault(); setPhase(phaseIndex + 1, true); }
    else if (e.key === 'ArrowLeft' && phaseIndex > 0) { e.preventDefault(); setPhase(phaseIndex - 1, true); }
  });

  window.addEventListener('pagehide', () => { if (conn && conn.stop) { try { conn.stop(); } catch (e) {} } });

  /* ============================================================
     DÉMARRAGE
     ============================================================ */
  renderPhase();
  makeQr();
  paintVotes();
  connectVotes();
})();
