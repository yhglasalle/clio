/* ============================================================
   Débat élève — rôles, préparation et vote
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const V = window.ParcVote;
  const Data = window.ParcData;
  const { $, $$, esc, load, save, toast, clamp } = U;

  const KEY = 'debat';
  const PREP_SECONDS = 300;
  const CHOICE_LABELS = { oui: 'OUI', non: 'NON', abstention: 'SANS AVIS' };

  const defaultState = { roleId: null, notes: {}, voted: { code: '', choice: '', sentAt: 0 } };
  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.notes = state.notes && typeof state.notes === 'object' ? state.notes : {};
  state.voted = Object.assign({ code: '', choice: '', sentAt: 0 }, stored.voted || {});
  if (!Data.roles.some((r) => r.id === state.roleId)) state.roleId = null;
  if (!CHOICE_LABELS[state.voted.choice]) { state.voted.choice = ''; state.voted.code = ''; state.voted.sentAt = 0; }

  function persist() { save(KEY, state); scheduleSync(); }
  const roleById = (id) => Data.roles.find((r) => r.id === id) || null;

  function buildSyncPayload() {
    const role = roleById(state.roleId);
    const note = state.roleId ? (state.notes[state.roleId] || {}) : {};
    const choice = state.voted.choice ? (CHOICE_LABELS[state.voted.choice] || state.voted.choice) : 'Pas encore voté';
    return {
      activity: 'debat',
      title: 'Débat — Faut-il continuer à agrandir le parc ?',
      summary: `Rôle : ${role ? role.name : 'non choisi'} · Argument : ${note.arg ? 'rédigé' : '—'} · Chiffre/question : ${note.question ? 'rédigé' : '—'} · Vote : ${choice}`,
      sections: [
        { title: 'Rôle', items: [{ label: 'Rôle attribué', value: role ? `${role.name} — ${role.stance}` : 'Non choisi' }] },
        { title: 'Fiche de préparation', items: [
          { label: 'Argument principal', value: note.arg || '—' },
          { label: 'Chiffre à citer et question à poser', value: note.question || '—' }
        ] },
        { title: 'Vote', items: [{ label: 'Vote de l’élève', value: choice }] }
      ]
    };
  }

  function scheduleSync() {
    if (!window.ParcSync) return;
    try { window.ParcSync.publish('debat', buildSyncPayload()); } catch (e) {}
  }

  /* ---------- Rôle ---------- */
  const roleGrid = $('#role-grid');
  roleGrid.innerHTML = Data.roles.map((r) => `<button type="button" class="role-pick tone-${r.tone}" data-role="${r.id}">
    <span class="rp-mono" aria-hidden="true">${esc(r.initials)}</span>
    <span><strong>${esc(r.name)}</strong><small>${esc(r.short)}</small></span>
  </button>`).join('');

  function renderRole() {
    const role = roleById(state.roleId);
    const empty = $('#role-empty');
    const doc = $('#role-doc');
    const choice = $('#role-choice');
    const chosen = $('#role-chosen');
    if (!role) {
      empty.hidden = false;
      doc.hidden = true;
      choice.hidden = false;
      chosen.hidden = true;
      return;
    }
    empty.hidden = true;
    doc.hidden = false;
    choice.hidden = true;
    chosen.hidden = false;
    $('#role-chosen-name').textContent = role.name;
    $('#role-chosen-name').className = 'tone-' + role.tone;
    const note = state.notes[role.id] || {};
    doc.className = 'card role-doc tone-' + role.tone;
    doc.innerHTML = `
      <header class="role-doc-head">
        <span class="rp-mono" aria-hidden="true">${esc(role.initials)}</span>
        <div>
          <h2>${esc(role.name)}</h2>
          <span class="role-stance">${esc(role.stance)}</span>
        </div>
      </header>
      <p class="role-text">${esc(role.doc)}</p>
      <div class="role-figures">
        ${role.figures.map((f) => `<div class="role-figure"><strong>${esc(f.value)}</strong><span>${esc(f.label)}</span></div>`).join('')}
      </div>
      <p class="role-source"><strong>Source :</strong> ${esc(role.source)}</p>
      <div class="role-notes">
        <h3>Ma fiche de préparation</h3>
        <p>Note tes arguments avec tes propres mots. Ils restent sur cet appareil.</p>
        <textarea class="answer-area" id="note-arg" placeholder="Mon argument principal : …">${esc(note.arg || '')}</textarea>
        <textarea class="answer-area" id="note-q" style="min-height:72px;margin-top:8px" placeholder="Un chiffre à citer et une question à poser à un autre rôle : …">${esc(note.question || '')}</textarea>
      </div>`;
    bindNoteInputs(role.id);
  }

  function bindNoteInputs(roleId) {
    const arg = $('#note-arg');
    const q = $('#note-q');
    const saveNote = () => {
      state.notes[roleId] = { arg: arg.value, question: q.value };
      persist();
    };
    if (arg) arg.addEventListener('input', saveNote);
    if (q) q.addEventListener('input', saveNote);
  }

  let drawing = false;
  function drawRole() {
    if (drawing) return;
    drawing = true;
    const rolling = $('#draw-rolling');
    const buttons = $$('#role-grid [data-role], #btn-draw, #btn-draw-2');
    buttons.forEach((b) => { b.disabled = true; });
    let i = 0;
    const names = U.shuffle(Data.roles).map((r) => r.name);
    const spin = setInterval(() => {
      rolling.textContent = names[i % names.length];
      i += 1;
    }, 85);
    setTimeout(() => {
      clearInterval(spin);
      const role = Data.roles[Math.floor(Math.random() * Data.roles.length)];
      rolling.textContent = role.name;
      drawing = false;
      buttons.forEach((b) => { b.disabled = false; });
      chooseRole(role.id);
      setTimeout(() => { if (rolling.textContent === role.name) rolling.textContent = ''; }, 1600);
    }, 920);
  }

  function chooseRole(id) {
    if (!roleById(id)) return;
    state.roleId = id;
    persist();
    renderRole();
    if (window.innerWidth <= 1020) {
      setTimeout(() => {
        const doc = $('#role-doc');
        if (doc && !doc.hidden) doc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 70);
    }
  }

  roleGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-role]');
    if (!btn || btn.disabled) return;
    chooseRole(btn.dataset.role);
  });
  $('#btn-draw').addEventListener('click', drawRole);
  $('#btn-draw-2').addEventListener('click', drawRole);
  $('#btn-change-role').addEventListener('click', () => {
    state.roleId = null;
    persist();
    renderRole();
    const choice = $('#role-choice');
    if (choice) choice.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ---------- URL : rôle imposé ou code de vote ---------- */
  const params = new URLSearchParams(location.search);
  const roleParam = params.get('role');
  if (roleParam && roleById(roleParam)) {
    state.roleId = roleParam;
    persist();
  }

  /* ---------- Minuteur de préparation ---------- */
  const timerEl = $('#prep-timer');
  const timerSub = $('#prep-timer-sub');
  const toggleBtn = $('#prep-toggle');
  const DEFAULT_SUB = 'Lis ton rôle, choisis deux arguments et prépare tes trois chiffres.';

  function paintTimer(info) {
    timerEl.textContent = U.formatClock(info.remaining);
    timerEl.classList.toggle('is-done', info.done);
    if (info.done) {
      timerSub.textContent = 'Temps écoulé ! Passe à la prise de parole.';
      toggleBtn.textContent = 'Relancer';
    } else if (info.running) {
      timerSub.textContent = 'Prépare tes arguments : tu as trois chiffres à utiliser.';
      toggleBtn.textContent = 'Pause';
    } else {
      timerSub.textContent = info.remaining < info.total ? 'Minuteur en pause.' : DEFAULT_SUB;
      toggleBtn.textContent = info.remaining < info.total ? 'Reprendre' : 'Démarrer';
    }
  }

  const timer = window.ParcTimer({
    seconds: PREP_SECONDS,
    onTick: paintTimer,
    onDone: () => {
      U.beep(2, 720);
      toast('Temps de préparation écoulé !', 'warn');
    }
  });
  toggleBtn.addEventListener('click', () => timer.toggle());
  $('#prep-reset').addEventListener('click', () => { timer.reset(PREP_SECONDS); toast('Minuteur réinitialisé à 5 minutes.'); });

  /* ---------- Vote ---------- */
  const codeInput = $('#vote-code');
  const voteBtns = $$('[data-vote-choice]');
  const voteStatus = $('#vote-status');
  let votePending = false;
  let voteError = '';

  const urlCode = V.cleanCode(params.get('vote') || params.get('code') || '');
  if (urlCode) codeInput.value = urlCode;
  else if (state.voted.code) codeInput.value = state.voted.code;
  codeInput.value = V.cleanCode(codeInput.value);

  function currentCode() { return V.cleanCode(codeInput.value); }

  function paintVote() {
    const code = currentCode();
    const ready = code.length === 4;
    const recorded = ready && state.voted.code === code && state.voted.choice;
    voteBtns.forEach((btn) => {
      btn.disabled = !ready;
      btn.classList.toggle('is-on', !!recorded && state.voted.choice === btn.dataset.voteChoice);
    });
    if (votePending) {
      voteStatus.className = 'vote-status warn';
      voteStatus.textContent = 'Envoi du vote…';
      return;
    }
    if (voteError) {
      voteStatus.className = 'vote-status ko';
      voteStatus.textContent = voteError;
      return;
    }
    if (recorded) {
      voteStatus.className = 'vote-status ok';
      voteStatus.textContent = `Vote enregistré : ${CHOICE_LABELS[state.voted.choice]}. Tu peux changer d’avis tant que le vote est ouvert.`;
      return;
    }
    if (!ready) {
      voteStatus.className = 'vote-status';
      voteStatus.textContent = code.length ? 'Saisis les 4 caractères du code affiché au tableau.' : 'Vote anonyme, sur cet appareil.';
      return;
    }
    voteStatus.className = 'vote-status';
    voteStatus.textContent = 'Code valide : choisis OUI, NON ou SANS AVIS.';
  }

  codeInput.addEventListener('input', () => {
    codeInput.value = V.cleanCode(codeInput.value);
    voteError = '';
    paintVote();
  });

  voteBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = currentCode();
      if (code.length !== 4) { toast('Saisis d’abord le code affiché au tableau.', 'warn'); return; }
      if (votePending) return;
      const choice = btn.dataset.voteChoice;
      votePending = true;
      voteError = '';
      state.voted = { code, choice, sentAt: Date.now() };
      persist();
      paintVote();
      V.cast(code, choice, (res) => {
        votePending = false;
        if (res && res.ok) {
          state.voted.sentAt = res.at || Date.now();
          persist();
          paintVote();
          toast('Vote enregistré !', 'ok');
        } else {
          state.voted = { code: '', choice: '', sentAt: 0 };
          persist();
          voteError = res && res.error === 'code'
            ? 'Code invalide : vérifie les 4 caractères affichés au tableau.'
            : 'Connexion impossible pour le moment. Lève la main : le professeur comptera ton vote à main levée.';
          paintVote();
        }
      });
    });
  });

  /* ---------- Démarrage ---------- */
  renderRole();
  paintVote();
  if (window.ParcSync) window.ParcSync.bindActivity('debat', buildSyncPayload);
  scheduleSync();
  window.addEventListener('beforeunload', persist);
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
