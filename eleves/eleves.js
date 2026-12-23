/* ============================================================
   Clio — espace élèves
   Un lien par niveau, les expériences publiées par le professeur.
   ============================================================ */
(() => {
  'use strict';

  const D = window.KleoData;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const LEVELS = [
    { id: '6e', label: '6e', kicker: 'Classe de', line: 'Entrer dans l’histoire et la géographie par les enquêtes, les cartes et les documents.' },
    { id: '5e', label: '5e', kicker: 'Classe de', line: 'Les expériences de cinquième, au fil des thèmes du programme.' },
    { id: '3e', label: '3e', kicker: 'Classe de', line: 'Les expériences de troisième, pour réviser, comparer et argumenter.' }
  ];

  const CLASSES = [
    { id: '6e-a', level: '6e', label: '6e A' },
    { id: '6e-b', level: '6e', label: '6e B' },
    { id: '5e-a', level: '5e', label: '5e A' },
    { id: '5e-b', level: '5e', label: '5e B' },
    { id: '3e-a', level: '3e', label: '3e A' },
    { id: '3e-b', level: '3e', label: '3e B' }
  ];

  const state = {
    manifest: null,
    ready: false,
    lastKey: ''
  };

  function classById(id) {
    return CLASSES.find((cls) => cls.id === id) || null;
  }

  function manifestLevel(id) {
    return state.manifest?.levels?.[id] || state.manifest?.levels?.[String(id).split('-')[0]] || null;
  }

  function levelById(id) {
    const cls = classById(id);
    if (cls) {
      const base = LEVELS.find((level) => level.id === cls.level);
      if (!base) return null;
      return { ...base, id: cls.id, level: cls.level, label: manifestLevel(cls.id)?.label || cls.label, kicker: 'Classe de ' + cls.level };
    }
    const base = LEVELS.find((level) => level.id === id);
    return base ? { ...base, level: base.id } : null;
  }

  function levelOpen(id) {
    return manifestLevel(id)?.open !== false;
  }

  function experienceVisible(id) {
    return state.manifest?.experiences?.[id]?.visible !== false;
  }

  function projectOpen(id) {
    if (!window.KleoLive || !KleoLive.projectState) return true;
    const st = KleoLive.projectState(id);
    return !st || st.open !== false;
  }

  function projectUrl(project) {
    let url;
    if (/^https?:\/\//i.test(project.url)) url = project.url;
    else {
      try { url = new URL('../' + project.url, location.href).href; } catch (e) { return project.url; }
    }
    try {
      const hash = location.hash || '';
      const hashQuery = hash.indexOf('?') >= 0 ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)).get('classe') : null;
      const code = new URLSearchParams(location.search).get('classe') || hashQuery;
      if (code && /^[A-Za-z0-9-]{4,16}$/.test(code)) {
        const u = new URL(url);
        u.searchParams.set('classe', code);
        return u.href;
      }
    } catch (e) {}
    return url;
  }

  /* Les activités en mode test restent dans la bibliothèque du professeur et
     n’apparaissent jamais dans l’espace élèves. Le mode test vient du panneau
     (manifeste publié) ou, à défaut, de `test: true` dans data.js. */
  function isTestProject(project) {
    return !!(project && project.test === true);
  }

  function isProjectInTest(project, manifest) {
    if (!project) return false;
    const m = manifest || state.manifest;
    const ex = m && m.experiences ? m.experiences[project.id] : null;
    if (ex && typeof ex.test === 'boolean') return ex.test;
    return isTestProject(project);
  }

  function allProjectsFor(levelId) {
    return (D.PROJECTS || []).filter((project) => project.level === levelId && !isProjectInTest(project) && experienceVisible(project.id));
  }

  function projectsFor(levelId) {
    return allProjectsFor(levelId).filter((project) => projectOpen(project.id));
  }

  function subjectLabel(project) {
    return (D.SUBJECTS[project.subject] || D.SUBJECTS.histoire).label;
  }

  function updateSync() {
    const el = $('#sync-state');
    if (!el) return;
    if (state.manifest) {
      el.innerHTML = '<span class="dot is-on"></span>À jour';
      el.classList.add('is-live');
    } else if (state.ready) {
      el.innerHTML = '<span class="dot"></span>Contenu local';
      el.classList.remove('is-live');
    } else {
      el.innerHTML = '<span class="dot"></span>Connexion…';
      el.classList.remove('is-live');
    }
  }

  function setActiveLevel(levelId) {
    const baseLevel = String(levelId || '').split('-')[0];
    $$('.level-nav a').forEach((link) => {
      const active = link.dataset.levelLink === baseLevel;
      link.classList.toggle('is-on', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function levelCard(level) {
    const open = levelOpen(level.id);
    const list = projectsFor(level.level);
    const count = list.length;
    const label = count === 0 ? 'Aucune expérience' : `${count} expérience${count > 1 ? 's' : ''}`;
    return `<a class="level-card level-${esc(level.level)}${open ? '' : ' is-closed'}" href="#/${esc(level.id)}">
      <span class="level-card-top">
        <span class="level-label">${esc(level.kicker)}</span>
        <span class="level-status ${open ? 'is-open' : 'is-closed'}"><span class="status-dot"></span>${open ? 'Lien ouvert' : 'Lien fermé'}</span>
      </span>
      <span class="level-name">${esc(level.label)}</span>
      <span class="level-line">${esc(level.line)}</span>
      <span class="level-foot"><span>${label}</span><span class="level-arrow" aria-hidden="true">→</span></span>
    </a>`;
  }

  function renderHome() {
    document.body.classList.remove('is-level-view');
    $('#home-hero').hidden = false;
    $('#level-view').hidden = true;
    const mount = $('#home-levels');
    if (mount) mount.innerHTML = CLASSES.map((cls) => levelCard(levelById(cls.id))).join('');
    setActiveLevel(null);
  }

  function projectCard(project) {
    const open = projectOpen(project.id);
    const href = projectUrl(project);
    const subject = subjectLabel(project);
    const subLinks = open && Array.isArray(project.qrLinks) ? project.qrLinks.filter((item) => item && item.url) : [];
    const cover = `<span class="exp-cover${open ? '' : ' is-closed'}">
      <img src="../${esc(project.cover)}" alt="Aperçu de ${esc(project.title)}" loading="lazy">
      <span class="exp-level">${esc(project.level)} · ${esc(subject)}</span>
      ${open ? '<span class="exp-play" aria-hidden="true">→</span>' : '<span class="exp-closed">Fermée</span>'}
    </span>`;
    return `<article class="exp-card${open ? '' : ' is-closed'}">
      ${open ? `<a class="exp-cover-link" href="${esc(href)}" aria-label="Ouvrir ${esc(project.title)}">${cover}</a>` : cover}
      <div class="exp-body">
        <p class="exp-kicker">${esc(subject)} · ${esc(project.level)} · ${Number(project.duration) || 0} min</p>
        <h2>${esc(project.title)}</h2>
        <p class="exp-sub">${esc(project.subtitle)}</p>
        <p class="exp-desc">${esc(project.description)}</p>
        <div class="exp-tags">${(project.tags || []).map((tag) => `<span>${esc(tag)}</span>`).join('')}</div>
        ${subLinks.length ? `<div class="exp-sub-links">
          <span class="exp-sub-label">Accès direct :</span>
          ${subLinks.map((item) => `<a class="btn btn-ghost btn-sm" href="${esc(projectUrl({ ...project, url: item.url }))}">${esc(item.shortLabel || item.label)}</a>`).join('')}
        </div>` : ''}
        <div class="exp-foot">
          ${open
            ? `<a class="btn btn-primary" href="${esc(href)}">Ouvrir l’expérience <span aria-hidden="true">→</span></a>`
            : '<span class="exp-closed-note">Fermée par le professeur</span>'}
          <span class="exp-meta">${Number(project.questions) || 0} questions</span>
        </div>
      </div>
    </article>`;
  }

  function renderLevel(levelId) {
    const level = levelById(levelId);
    if (!level) { renderHome(); return; }
    document.body.classList.add('is-level-view');
    $('#home-hero').hidden = true;
    const mount = $('#level-view');
    mount.hidden = false;
    setActiveLevel(level.id);

    if (!levelOpen(level.id)) {
      mount.innerHTML = `<section class="closed-level">
        <div class="closed-lock" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><rect x="6" y="14" width="20" height="14" rx="3" stroke="currentColor" stroke-width="2"/><path d="M11 14v-3a5 5 0 0 1 10 0v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="21" r="2" fill="currentColor"/></svg></div>
        <p class="eyebrow">Classe de ${esc(level.label)}</p>
        <h1>Ce lien est fermé.</h1>
        <p>Le professeur a fermé l’accès à ce niveau pour le moment. Reviens un peu plus tard : le lien s’ouvrira à nouveau.</p>
        <div class="closed-actions">
          <button type="button" class="btn btn-primary" data-retry>Réessayer</button>
        </div>
      </section>`;
      return;
    }

    const all = allProjectsFor(level.level);
    const list = all.filter((project) => projectOpen(project.id));
    const cards = list.length
      ? `<div class="exp-grid">${list.map(projectCard).join('')}</div>`
      : `<div class="empty-level">
          <span class="empty-mark" aria-hidden="true">${esc(level.label)}</span>
          <h2>${all.length ? 'Les expériences sont fermées.' : 'Aucune expérience pour l’instant.'}</h2>
          <p>${all.length
            ? 'Le professeur a fermé les expériences de cette classe pour le moment. Reviens un peu plus tard.'
            : `Les prochaines activités de ${esc(level.label)} viendront se ranger ici. Reviens bientôt.`}</p>
        </div>`;

    mount.innerHTML = `<header class="level-head">
      <p class="eyebrow">${esc(level.kicker)} ${esc(level.label)}</p>
      <div class="level-title-row">
        <h1>Classe de <em>${esc(level.label)}</em></h1>
        <span class="level-count">${list.length} expérience${list.length > 1 ? 's' : ''}</span>
      </div>
      <p class="level-intro">${esc(level.line)}</p>
    </header>${cards}`;
  }

  function render() {
    const raw = location.hash.replace(/^#\/?/, '');
    const level = levelById(raw);
    if (level) renderLevel(level.id);
    else renderHome();
    updateSync();
  }

  function sync() {
    const manifest = window.KleoLive?.studentsState ? KleoLive.studentsState() : null;
    const gates = (D.PROJECTS || []).filter((project) => !isProjectInTest(project, manifest)).map((project) => {
      const st = window.KleoLive?.projectState ? KleoLive.projectState(project.id) : null;
      return [project.id, st ? st.open : null];
    });
    const key = JSON.stringify({ manifest, gates });
    if (key === state.lastKey) return;
    state.lastKey = key;
    state.manifest = manifest || null;
    state.ready = true;
    render();
  }

  function init() {
    render();
    if (window.KleoLive) {
      if (KleoLive.onGate) KleoLive.onGate(sync);
      if (KleoLive.onStudents) KleoLive.onStudents(sync);
    }
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-retry]')) location.reload();
    });
    setTimeout(() => {
      if (!state.manifest) {
        state.ready = true;
        updateSync();
      }
    }, 2800);
  }

  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
