/* ============================================================
   Exposition des faits — rôles, documents et préparation
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const Data = window.ParcData;
  const { $, $$, esc, load, save, toast } = U;

  const KEY = 'debat';
  const PREP_SECONDS = 300;

  const defaultState = { roleId: null, notes: {} };
  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.notes = state.notes && typeof state.notes === 'object' ? state.notes : {};
  if (!Data.roles.some((r) => r.id === state.roleId)) state.roleId = null;
  delete state.voted;

  function persist() { save(KEY, state); scheduleSync(); }
  const roleById = (id) => Data.roles.find((r) => r.id === id) || null;

  function buildSyncPayload() {
    const role = roleById(state.roleId);
    const note = state.roleId ? (state.notes[state.roleId] || {}) : {};
    return {
      activity: 'debat',
      title: 'Exposition des faits — Les acteurs du Parc Astérix',
      summary: `Rôle : ${role ? role.name : 'non choisi'} · Faits et arguments : ${note.arg ? 'rédigés' : '—'} · Chiffre clé : ${note.question ? 'rédigé' : '—'}`,
      sections: [
        { title: 'Rôle', items: [{ label: 'Rôle attribué', value: role ? `${role.name} — ${role.stance}` : 'Non choisi' }] },
        { title: 'Fiche de préparation', items: [
          { label: 'Faits et arguments à exposer', value: note.arg || '—' },
          { label: 'Chiffre clé et idée à retenir', value: note.question || '—' }
        ] }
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
    const facts = Array.isArray(role.facts) ? role.facts : [];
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
      ${facts.length ? `<div class="role-facts"><h3>Les faits à exposer</h3><ul>${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
      <div class="role-figures">
        ${role.figures.map((f) => `<div class="role-figure"><strong>${esc(f.value)}</strong><span>${esc(f.label)}</span></div>`).join('')}
      </div>
      <p class="role-source"><strong>Source :</strong> ${esc(role.source)}</p>
      <div class="role-notes">
        <h3>Ma fiche de préparation</h3>
        <p>Note les faits et les arguments que tu vas exposer avec tes propres mots. Ils restent sur cet appareil.</p>
        <textarea class="answer-area" id="note-arg" placeholder="Les faits et arguments que je vais exposer : …">${esc(note.arg || '')}</textarea>
        <textarea class="answer-area" id="note-q" style="min-height:72px;margin-top:8px" placeholder="Le chiffre clé et l'idée que je veux que la classe retienne : …">${esc(note.question || '')}</textarea>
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

  /* ---------- URL : rôle imposé ---------- */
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
  const DEFAULT_SUB = 'Lis ton rôle, repère les faits et les chiffres que tu vas exposer.';

  function paintTimer(info) {
    timerEl.textContent = U.formatClock(info.remaining);
    timerEl.classList.toggle('is-done', info.done);
    if (info.done) {
      timerSub.textContent = "Temps écoulé ! Passe à l'exposition des faits.";
      toggleBtn.textContent = 'Relancer';
    } else if (info.running) {
      timerSub.textContent = 'Prépare ton passage : appuie-toi sur les faits et les chiffres de ton rôle.';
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
      toast("Temps de préparation écoulé !", 'warn');
    }
  });
  toggleBtn.addEventListener('click', () => timer.toggle());
  $('#prep-reset').addEventListener('click', () => { timer.reset(PREP_SECONDS); toast('Minuteur réinitialisé à 5 minutes.'); });

  /* ---------- Démarrage ---------- */
  renderRole();
  if (window.ParcSync) window.ParcSync.bindActivity('debat', buildSyncPayload);
  scheduleSync();
  window.addEventListener('beforeunload', persist);
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
