/* ============================================================
   Clio v2 — application
   Bibliothèque, éditeur, mode séance, partage.
   ============================================================ */
(() => {
  'use strict';

  const D = window.KleoData;
  const S = window.KleoSlides;
  const E = window.KleoEditor;

  /* Mode bibliothèque : on ne garde que les expériences interactives.
     L'atelier (import, génération, éditeur, séances) reste dans le code
     mais n'est plus accessible depuis l'interface. Passer à false pour
     le réafficher. */
  const LIBRARY_ONLY = true;
  const LIBRARY_LEVELS = ['6e', '5e', '4e', '3e'];
  const LIBRARY_SUBJECTS = [
    { id: 'histoire', label: 'Histoire', icon: 'i-column', art: 'assets/histoire-pyramides.svg?v=20261210d', line: 'Enquêtes, contrôles et parcours sur les périodes du programme.' },
    { id: 'geo', label: 'Géographie', icon: 'i-planet', art: 'assets/geo-hemisphere.svg?v=20261210d', line: 'Territoires, cartes et enjeux du monde d’aujourd’hui.' },
    { id: 'emc', label: 'EMC', icon: 'i-users', art: 'assets/emc-justice.svg?v=20261210d', line: 'Débats, rôles et décisions pour vivre ensemble.' }
  ];
  /* Activité en cours de création : `test: true` dans data.js.
     Elle apparaît dans l’onglet « Test » de la bibliothèque et dans le
     panneau professeur, mais jamais dans l’espace élèves. */
  function isTestProject(project) { return !!(project && project.test === true); }

  /* Mode test effectif : le curseur Test du panneau (manifeste de l'espace
     élèves) prime sur le `test: true` par défaut de data.js. */
  function isProjectInTest(project) {
    if (!project) return false;
    const current = studentDraft || ((window.KleoLive && KleoLive.studentsState) ? KleoLive.studentsState() : null);
    const ex = current && current.experiences ? current.experiences[project.id] : null;
    if (ex && typeof ex.test === 'boolean') return ex.test;
    return isTestProject(project);
  }

  const STUDENT_LEVELS = [
    { id: '6e', label: '6e' },
    { id: '5e', label: '5e' },
    { id: '3e', label: '3e' }
  ];
  const STUDENT_CLASSES = [
    { id: '6e-a', level: '6e', label: '6e A' },
    { id: '6e-b', level: '6e', label: '6e B' },
    { id: '5e-a', level: '5e', label: '5e A' },
    { id: '5e-b', level: '5e', label: '5e B' },
    { id: '3e-a', level: '3e', label: '3e A' },
    { id: '3e-b', level: '3e', label: '3e B' },
    { id: '3e-d', level: '3e', label: '3e D' }
  ];
  const subjectFilters = { histoire: 'all', geo: 'all' };
  const PROJECT_URL_VERSION = '20261206b';
  const SESSIONS_DB = 'https://sync-3626f-default-rtdb.europe-west1.firebasedatabase.app/enquete-regimes-totalitaires/sessions';
  const SESSION_KEY = 'clio_enquete_sessions';
  const SESSION_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function sessionCodes() {
    try {
      const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (e) {
      return {};
    }
  }

  function saveSessionCode(projectId, code) {
    const codes = sessionCodes();
    codes[projectId] = code;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(codes)); } catch (e) {}
  }

  function randomSessionCode() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, (b) => SESSION_ALPHABET[b % SESSION_ALPHABET.length]);
    return chars.slice(0, 4).join('') + '-' + chars.slice(4).join('');
  }

  function projectUrlFor(project, extra, rawUrl) {
    try {
      const target = rawUrl || project.url;
      const url = new URL(target, location.href);
      url.searchParams.set('v', PROJECT_URL_VERSION);
      Object.entries(extra || {}).forEach(([key, value]) => url.searchParams.set(key, value));
      return url.toString();
    } catch (e) {
      return rawUrl || project.url;
    }
  }

  /* Sous-activités QR d'un projet (ex. Parc Astérix : A, B, débat). */
  function projectQrLink(project, linkId) {
    if (!project || !linkId || !Array.isArray(project.qrLinks)) return null;
    return project.qrLinks.find((item) => item && item.id === linkId && item.url) || null;
  }

  function appBase() {
    const base = (window.KleoLive && window.KleoLive.APP_URL) || location.href;
    return String(base).split('#')[0].replace(/\?.*$/, '');
  }

  /* Lien élève : passe par Clio pour que la fermeture bloque aussi le lien.
     Un identifiant de sous-activité peut être ajouté : proj_asterix~a */
  function studentProjectLink(project, linkId) {
    const key = project.id + (linkId ? '~' + linkId : '');
    return appBase() + '#/ouvrir/' + encodeURIComponent(key);
  }

  function studentProjectSessionLink(project, code) {
    return appBase() + '?classe=' + encodeURIComponent(code) + '#/ouvrir/' + encodeURIComponent(project.id);
  }

  function projectAccessLink(project) {
    return teacherAuthed() ? projectUrlFor(project) : studentProjectLink(project);
  }

  function projectSessionCode(project) {
    let fromUrl = '';
    try { fromUrl = new URLSearchParams(location.search).get('classe') || ''; } catch (e) {}
    return fromUrl || sessionCodes()[project.id] || '';
  }

  function openStudentProject(id, attempt = 0) {
    const rawId = String(id || '');
    const cut = rawId.indexOf('~');
    const projectId = cut >= 0 ? rawId.slice(0, cut) : rawId;
    const linkId = cut >= 0 ? rawId.slice(cut + 1) : '';
    const project = (D.PROJECTS || []).find((p) => p.id === projectId);
    if (!project) { showScreen('library'); return; }
    if (isProjectInTest(project) && !teacherAuthed()) {
      /* Une activité en test n’est pas ouverte aux élèves : on les renvoie
         vers leur espace, où elle n’apparaît pas. */
      const level = ['6e', '5e', '3e'].includes(String(project.level || '')) ? '#/' + project.level : '';
      location.replace('eleves/index.html' + level);
      return;
    }
    const sub = projectQrLink(project, linkId);
    const code = projectSessionCode(project);
    const target = projectUrlFor(project, code ? { classe: code } : {}, sub ? sub.url : null);
    if (teacherAuthed()) { location.href = target; return; }
    if (!projectIsOpen(project.id)) {
      if (window.KleoLive) KleoLive.showClosed('Expérience fermée', 'Le professeur a fermé cette expérience. Reviens quand elle sera rouverte.');
      return;
    }
    const g = window.KleoLive ? KleoLive.gateState() : { known: true, open: true };
    if (g.known && !g.open) {
      if (window.KleoLive) KleoLive.showClosed('Séance fermée', "L'accès de la classe est fermé pour le moment.");
      return;
    }
    if (!g.known) {
      if (attempt >= 4) {
        if (window.KleoLive) KleoLive.showClosed('Connexion impossible', 'Vérifie le réseau puis réessaie.');
        return;
      }
      showScreen('library');
      setTimeout(() => openStudentProject(id, attempt + 1), 1400);
      return;
    }
    location.href = target;
  }

  function studentSessionLink(project, code) {
    return projectUrlFor(project, { classe: code });
  }

  async function createSessionCode(project) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = randomSessionCode();
      const response = await fetch(SESSIONS_DB + '/' + code + '/meta.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ createdAt: Date.now(), app: 'clio' })
      });
      if (response.ok) {
        if (window.KleoCorrection) await KleoCorrection.registerSession(project, code);
        return code;
      }
    }
    throw new Error('session');
  }
  const SETTINGS_KEY = 'clio_settings';
  const DEFAULT_SETTINGS = { textSize: 'normal', descriptions: true, compact: false };
  let settings = { ...DEFAULT_SETTINGS };
  let studentDraft = null;
  let studentBusy = false;

  function absoluteUrl(url) {
    if (!url) return '';
    try {
      const parsed = new URL(url, location.href);
      if (/^https?:\/\//i.test(String(url)) && !parsed.searchParams.has('v')) {
        parsed.searchParams.set('v', PROJECT_URL_VERSION);
      }
      return parsed.href;
    } catch (e) {
      return url;
    }
  }

  function studentLevelUrl(level) {
    try { return new URL('eleves/?v=20261203b#/' + level, location.href).href; } catch (e) { return 'eleves/?v=20261203b#/' + level; }
  }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      settings = { ...DEFAULT_SETTINGS, ...raw };
      if (!['normal', 'large', 'xl'].includes(settings.textSize)) settings.textSize = 'normal';
    } catch (e) {
      settings = { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  function applySettings() {
    const sizes = { normal: '', large: '110%', xl: '120%' };
    document.documentElement.style.fontSize = sizes[settings.textSize] || '';
    document.body.classList.toggle('hide-descriptions', settings.descriptions === false);
    document.body.classList.toggle('compact-cards', settings.compact === true);
  }

  function renderSettings() {
    const size = document.getElementById('setTextSize');
    const descriptions = document.getElementById('setDescriptions');
    const compact = document.getElementById('setCompact');
    if (size) size.value = settings.textSize;
    if (descriptions) descriptions.checked = settings.descriptions !== false;
    if (compact) compact.checked = settings.compact === true;
  }

  function bindSettings() {
    const size = document.getElementById('setTextSize');
    if (size) {
      size.addEventListener('change', () => {
        settings.textSize = size.value;
        applySettings();
        saveSettings();
      });
    }
    const descriptions = document.getElementById('setDescriptions');
    if (descriptions) {
      descriptions.addEventListener('change', () => {
        settings.descriptions = descriptions.checked;
        applySettings();
        saveSettings();
        renderProjects();
      });
    }
    const compact = document.getElementById('setCompact');
    if (compact) {
      compact.addEventListener('change', () => {
        settings.compact = compact.checked;
        applySettings();
        saveSettings();
      });
    }
    const resetTexts = document.getElementById('setResetTexts');
    if (resetTexts) {
      resetTexts.addEventListener('click', () => {
        textOverrides = {};
        saveTextOverrides();
        if (window.KleoLive) KleoLive.publishTexts({}, (err) => {
          if (err) toast('Connexion impossible.');
        });
        renderProjects();
        toast('Textes d’origine rétablis.');
      });
    }
    const resetPrefs = document.getElementById('setResetPrefs');
    if (resetPrefs) {
      resetPrefs.addEventListener('click', () => {
        settings = { ...DEFAULT_SETTINGS };
        applySettings();
        saveSettings();
        renderSettings();
        renderProjects();
        toast('Réglages par défaut.');
      });
    }
  }
  let editTexts = false;
  let editTextsFor = null;
  let afterLogin = null;

  /* Crayon d'une carte : ouvre l'édition des textes de l'activité. */
  function openProjectEdit(projectId) {
    const project = (D.PROJECTS || []).find((p) => p.id === projectId);
    if (!project) return;
    if (project.inAppEditor) {
      window.open(projectUrlFor(project, { clioedit: 1 }), '_blank', 'noopener');
      return;
    }
    if (project.editUrl) {
      window.open(project.editUrl, '_blank', 'noopener');
      return;
    }
    if (state.screen !== 'library') go('library');
    openModal('project-texts', projectId);
  }
  let textOverrides = {};
  let lastTextsJson = '';
  let textsTimer = null;
  const TEXTS_KEY = 'clio_text_overrides';
  function cleanTextOverrides(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.entries(raw).slice(0, 400).forEach(([k, v]) => {
      if (/^[A-Za-z0-9_-]{1,64}:[A-Za-z0-9_.-]{1,80}$/.test(k) && typeof v === 'string') out[k] = v.slice(0, 4000);
    });
    return out;
  }
  function loadTextOverrides() {
    try {
      textOverrides = cleanTextOverrides(JSON.parse(localStorage.getItem(TEXTS_KEY) || '{}'));
    } catch (e) { textOverrides = {}; }
  }
  function saveTextOverrides() {
    try {
      if (Object.keys(textOverrides).length) localStorage.setItem(TEXTS_KEY, JSON.stringify(textOverrides));
      else localStorage.removeItem(TEXTS_KEY);
    } catch (e) {}
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = S.esc;
  const pad = S.pad;

  const state = {
    sessions: D.loadSessions(),
    currentId: null,
    pageIndex: 0,
    tab: 'content',
    screen: 'library',
    viewer: false,
    viewerPage: 0,
    viewerReturn: 'library',
    quizStates: {},
    libraryFilter: 'all',
    importFiles: [],
    importOpts: { subject: 'histoire', level: '4e', duration: 55, title: '', template: 'decouverte' },
    genTimers: [],
    timer: null,
    seconds: 0,
    saveTimer: null
  };
  state.currentId = state.sessions[0] ? state.sessions[0].id : null;

  const session = () => state.sessions.find((s) => s.id === state.currentId) || state.sessions[0] || null;
  const page = () => { const s = session(); return s ? s.pages[Math.min(state.pageIndex, s.pages.length - 1)] : null; };

  /* ------------------------------------------------------------
     Petits utilitaires
     ------------------------------------------------------------ */
  function relDate(iso) {
    const d = new Date(iso || Date.now());
    const diff = (Date.now() - d.getTime()) / 60000;
    if (diff < 1) return 'à l’instant';
    if (diff < 60) return `il y a ${Math.floor(diff)} min`;
    if (diff < 1440) return `il y a ${Math.floor(diff / 60)} h`;
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'seance';

  let toastTimer;
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2800);
  }
  window.KleoToast = toast;

  function setSaveState(text, ok = true) {
    const el = $('#save-state');
    if (!el) return;
    el.innerHTML = `<svg class="ico"><use href="#${ok ? 'i-check' : 'i-clock'}"/></svg>${text}`;
    el.classList.toggle('is-saving', !ok);
  }

  function save(immediate = false) {
    const s = session();
    if (s) s.updatedAt = new Date().toISOString();
    setSaveState('Enregistrement…', false);
    clearTimeout(state.saveTimer);
    const commit = () => {
      const ok = D.saveSessions(state.sessions);
      setSaveState(ok ? 'Enregistré' : 'Stockage saturé', ok);
      if (!ok) toast('Le stockage local est plein. Exportez la séance pour la conserver.');
    };
    if (immediate) commit();
    else state.saveTimer = setTimeout(commit, 220);
  }

  /* ------------------------------------------------------------
     Bibliothèque
     ------------------------------------------------------------ */
  function coverClass(s) { return (D.SUBJECTS[s.subject] || D.SUBJECTS.histoire).className; }
  function subjectLabel(s) { return (D.SUBJECTS[s.subject] || D.SUBJECTS.histoire).label; }
  const questions = (s) => s.pages.filter((p) => p.kind === 'quiz').reduce((n, p) => n + (p.data.questions || []).length, 0);
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  function sessionCard(s, compact = false) {
    const statusBadge = s.status === 'Prête' ? 'badge-ready' : 'badge-draft';
    if (compact) {
      return `<button class="resume-card" data-open-session="${s.id}">
        <span class="resume-cover cover ${coverClass(s)}"><span class="cover-ghost">${esc(s.coverWord || s.level)}</span></span>
        <span class="resume-body">
          <span class="badge-row"><span class="badge badge-terre">${esc(subjectLabel(s))} · ${esc(s.level)}</span><span class="badge ${statusBadge}">${esc(s.status || 'Brouillon')}</span></span>
          <strong>${esc(s.title)}</strong>
          <span class="meta">${s.pages.length} pages · ${relDate(s.updatedAt)}</span>
          <span class="meta tiny">${plural(questions(s), 'question', 'questions')} de quiz · ${esc(s.theme || 'Sans thème')}</span>
        </span>
        <span class="resume-go"><svg class="ico"><use href="#i-arrow-right"/></svg></span>
      </button>`;
    }
    return `<article class="session-card" data-session-card="${s.id}" data-subject="${esc(s.subject)}">
      <button class="card-main" data-open-session="${s.id}">
        <span class="cover ${coverClass(s)}">
          <span class="cover-kicker">${esc(subjectLabel(s))} · ${esc(s.level)}</span>
          <span class="cover-ghost">${esc(s.coverWord || s.level)}</span>
          <span class="cover-year">${esc(s.theme || `${s.pages.length} pages`)}</span>
        </span>
        <span class="session-body">
          <strong>${esc(s.title)}</strong>
          <span class="meta">${s.pages.length} pages · ${plural(questions(s), 'question', 'questions')}</span>
          <span class="session-foot"><span class="badge ${statusBadge}">${esc(s.status || 'Brouillon')}</span><span class="meta tiny">${relDate(s.updatedAt)}</span></span>
        </span>
      </button>
      <div class="card-actions">
        <button class="card-act" data-play="${s.id}" aria-label="Lancer la séance"><svg class="ico"><use href="#i-play"/></svg></button>
        <button class="card-act" data-menu="${s.id}" aria-label="Options de la séance"><svg class="ico"><use href="#i-more"/></svg></button>
      </div>
    </article>`;
  }

  function toolButtons(project) {
    const list = Array.isArray(project.tools) ? project.tools : [];
    if (!list.length) return '';
    return '<div class="project-tools">' + list.map((tool) => {
      if (tool === 'journal') {
        return `<a class="btn btn-ghost btn-sm tool-link" href="#/journal/${esc(project.id)}"><svg class="ico"><use href="#i-news"/></svg>Créer un journal</a>`;
      }
      if (tool === 'carte') {
        return `<a class="btn btn-ghost btn-sm tool-link" href="#/carte/${esc(project.id)}"><svg class="ico"><use href="#i-map"/></svg>Créer une carte</a>`;
      }
      return '';
    }).join('') + '</div>';
  }

  function projectCard(rawProject) {
    const p = LIBRARY_ONLY ? projectView(rawProject) : rawProject;
    const test = isProjectInTest(rawProject);
    const subject = (D.SUBJECTS[p.subject] || D.SUBJECTS.histoire).label;
    const coverInner = `
        <img src="${esc(p.cover)}" alt="Aperçu de ${esc(p.title)}" loading="lazy">
        <span class="project-badge${test ? ' is-test' : ''}">${test ? 'Activité en test' : 'Expérience interactive'}</span>
        <span class="project-play"><svg class="ico"><use href="#i-play"/></svg></span>`;
    const body = `
      <div class="badge-row">
        <span class="badge badge-terre">${esc(subject)} · ${esc(p.level)}</span>
        <span class="badge">${p.duration} min</span>
        ${test ? '<span class="badge badge-test">Test · invisible élèves</span>' : ''}
      </div>
      ${tfField(p, 'title', p.title, 'h3')}
      ${tfField(p, 'subtitle', p.subtitle, 'p', 'project-sub')}
      ${tfField(p, 'description', p.description, 'p', 'project-desc')}
      ${tfTags(p, p.tags)}`;
    if (LIBRARY_ONLY) {
      if (!projectIsOpen(p.id)) {
        const editingClosed = editTextsFor === p.id;
        return `<article class="project-card project-card-link is-closed${test ? ' is-test' : ''}${editingClosed ? ' is-editing-card' : ''}">
          <div class="project-cover">${coverInner}<span class="project-closed">Fermée</span></div>
          ${teacherAuthed() ? `<button type="button" class="card-edit${editingClosed ? ' is-on' : ''}" data-edit-project="${esc(p.id)}" aria-label="Modifier les textes de l’activité" title="Modifier les textes de l’activité"><svg class="ico"><use href="#${editingClosed ? 'i-check' : 'i-pen'}"/></svg></button>` : ''}
          <div class="project-body">
            ${body}
            ${toolButtons(p)}
            <div class="project-actions">
              <span class="badge is-closed">Fermée par le professeur</span>
            </div>
          </div>
        </article>`;
      }
      const editingThis = editTextsFor === p.id;
      return `<article class="project-card project-card-link${test ? ' is-test' : ''}${editingThis ? ' is-editing-card' : ''}">
        <a class="project-cover" href="${esc(projectAccessLink(p))}" aria-label="Ouvrir ${esc(p.title)}">${coverInner}</a>
        ${teacherAuthed() ? `<button type="button" class="card-edit${editingThis ? ' is-on' : ''}" data-edit-project="${esc(p.id)}" aria-label="${editingThis ? 'Terminer la modification' : 'Modifier les textes de l’activité'}" title="${editingThis ? 'Terminer' : 'Modifier les textes de l’activité'}"><svg class="ico"><use href="#${editingThis ? 'i-check' : 'i-pen'}"/></svg></button>` : ''}
        <div class="project-body">
          ${body}
          ${toolButtons(p)}
          <div class="project-actions">
            <a class="btn btn-primary btn-sm" href="${esc(projectAccessLink(p))}">${test ? 'Ouvrir l’aperçu' : 'Ouvrir l’expérience'}<svg class="ico"><use href="#i-arrow-right"/></svg></a>
          </div>
        </div>
      </article>`;
    }
    return `<article class="project-card">
      <button class="project-cover" data-project-open="${p.id}" aria-label="Ouvrir la fiche ${esc(p.title)}">${coverInner}</button>
      <div class="project-body">
        ${body}
        <div class="project-actions">
          <button class="btn btn-ghost btn-sm" data-project-open="${p.id}"><svg class="ico"><use href="#i-layers"/></svg>Fiche et structure</button>
          <button class="btn btn-primary btn-sm" data-project-launch="${p.id}">Lancer l’enquête<svg class="ico"><use href="#i-arrow-right"/></svg></button>
        </div>
      </div>
    </article>`;
  }

  function projectView(project) {
    const read = (field, fallback) => {
      const value = textOverrides[project.id + ':' + field];
      return typeof value === 'string' && value.trim() ? value : (fallback == null ? '' : fallback);
    };
    const tagsRaw = read('tags', (project.tags || []).join(' · '));
    const tags = String(tagsRaw).split(/\s*[·,]\s*/).map((t) => t.trim()).filter(Boolean);
    const phases = (project.phases || []).map((ph, i) => ({
      title: read('phases.' + i + '.title', ph.title),
      detail: read('phases.' + i + '.detail', ph.detail)
    }));
    return {
      ...project,
      title: read('title', project.title),
      subtitle: read('subtitle', project.subtitle),
      description: read('description', project.description),
      tags,
      phases,
      credit: read('credit', project.credit),
      level: read('level', project.level)
    };
  }

  function tfEditing(project) { return editTexts || editTextsFor === project.id; }

  function tfActions(key) {
    return `<span class="tf-actions">
      <button type="button" class="tf-pen" data-tf-edit="${esc(key)}" aria-label="Modifier ce texte" title="Modifier"><svg class="ico"><use href="#i-pen"/></svg></button>
      <button type="button" class="tf-ok" data-tf-ok="${esc(key)}" hidden aria-label="Enregistrer" title="Enregistrer"><svg class="ico"><use href="#i-check"/></svg></button>
      <button type="button" class="tf-cancel" data-tf-cancel="${esc(key)}" hidden aria-label="Annuler" title="Annuler"><svg class="ico"><use href="#i-close"/></svg></button>
    </span>`;
  }

  function tfField(project, field, value, tag = 'span', cls = '', attrs = '') {
    const key = project.id + ':' + field;
    if (!tfEditing(project)) return `<${tag} class="${cls}"${attrs}>${esc(value)}</${tag}>`;
    return `<${tag} class="tf-editable ${cls}"${attrs} data-tf-field="${esc(key)}">
      <span class="tf-text">${esc(value)}</span>${tfActions(key)}
    </${tag}>`;
  }

  function tfTags(project, tags) {
    const key = project.id + ':tags';
    if (!tfEditing(project)) return `<div class="project-tags">${(tags || []).map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
    return `<div class="project-tags tf-editable" data-tf-field="${esc(key)}">
      <span class="tf-text">${esc((tags || []).join(' · '))}</span>${tfActions(key)}
    </div>`;
  }

  function startTfEdit(holder) {
    if (!holder) return;
    const text = holder.querySelector('.tf-text');
    if (!text) return;
    holder.dataset.original = text.textContent;
    holder.classList.add('is-editing');
    text.setAttribute('contenteditable', 'true');
    text.setAttribute('spellcheck', 'false');
    text.focus();
    const range = document.createRange();
    range.selectNodeContents(text);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    holder.querySelector('.tf-pen')?.setAttribute('hidden', '');
    holder.querySelector('.tf-ok')?.removeAttribute('hidden');
    holder.querySelector('.tf-cancel')?.removeAttribute('hidden');
  }

  function commitTfEdit(holder, key, save) {
    if (!holder) return;
    const text = holder.querySelector('.tf-text');
    if (!text) return;
    const value = text.textContent.replace(/\s+/g, ' ').trim();
    text.removeAttribute('contenteditable');
    holder.classList.remove('is-editing');
    holder.querySelector('.tf-pen')?.removeAttribute('hidden');
    holder.querySelector('.tf-ok')?.setAttribute('hidden', '');
    holder.querySelector('.tf-cancel')?.setAttribute('hidden', '');
    if (!save) { text.textContent = holder.dataset.original || ''; return; }
    saveTextField(key, value);
  }

  function saveTextField(key, value) {
    const split = key.indexOf(':');
    const id = key.slice(0, split);
    const field = key.slice(split + 1);
    const project = (D.PROJECTS || []).find((x) => x.id === id);
    if (!project) return;
    const base = projectBaseText(project, field).replace(/\s+/g, ' ').trim();
    if (value && value !== base) textOverrides[key] = value;
    else delete textOverrides[key];
    saveTextOverrides();
    scheduleTextsPublish();
    renderProjects();
    if (document.querySelector('#modal-root .modal-project')) openModal('project', id);
    toast('Texte mis à jour.');
  }

  function projectBaseText(project, field) {
    if (field === 'tags') return (project.tags || []).join(' · ');
    if (field.startsWith('phases.')) {
      const [, i, key] = field.split('.');
      return (project.phases || [])[Number(i)]?.[key] || '';
    }
    return project[field] == null ? '' : String(project[field]);
  }

  function editAttr(project, field) {
    if (!editTexts && editTextsFor !== project.id) return '';
    return ' contenteditable="true" spellcheck="false" data-text="' + esc(project.id) + ':' + field + '"';
  }

  function levelTiles(list, subjectId, testCount = 0) {
    const filter = subjectFilters[subjectId] || 'all';
    const tiles = [
      { id: 'all', label: 'Toutes les classes', count: list.length, unit: 'expérience' },
      ...LIBRARY_LEVELS.map((level) => ({ id: level, label: level, count: list.filter((p) => p.level === level).length, unit: 'expérience' })),
      { id: 'test', label: 'Test', icon: 'i-test', count: testCount || 0, unit: 'activité', test: true }
    ];
    return tiles
      .map(
        (tile) => `<button type="button" class="level-folder${tile.test ? ' is-test' : ''}${filter === tile.id ? ' is-on' : ''}" data-level="${esc(tile.id)}" data-subject="${esc(subjectId)}"${tile.test ? ' title="Activités en cours de création, invisibles dans l’espace élèves"' : ''}>
          <svg class="ico"><use href="#${tile.icon || 'i-folder'}"/></svg>
          <span><strong>${esc(tile.label)}</strong><small>${tile.count} ${tile.unit}${tile.count > 1 ? 's' : ''}${tile.test ? ' en test' : ''}</small></span>
        </button>`
      )
      .join('');
  }

  function renderLibrarySections() {
    const mount = $('#subject-sections');
    if (!mount) return;
    const all = D.PROJECTS || [];
    const testProjects = all.filter(isProjectInTest);
    const published = all.filter((project) => !isProjectInTest(project));
    const blocks = LIBRARY_SUBJECTS.map((subject) => {
      const list = published.filter((project) => (project.subject || 'histoire') === subject.id);
      const tests = testProjects.filter((project) => (project.subject || 'histoire') === subject.id);
      const filter = subjectFilters[subject.id] || 'all';
      const visible = filter === 'test' ? tests : filter === 'all' ? list : list.filter((project) => project.level === filter);
      const empty = filter === 'test'
        ? `<div class="empty-grid"><div class="empty-card empty-test"><span class="empty-icon"><svg class="ico"><use href="#i-test"/></svg></span>
             <h3>Aucune activité en test</h3>
             <p>Les activités en cours de création se rangent dans cet onglet : les élèves ne les voient pas. Active le petit curseur <strong>Test</strong> d’une activité dans <strong>Clio &gt; Panneau &gt; Espace élèves</strong> (ou ajoute <code>test: true</code> dans sa fiche) pour la mettre en test.</p>
           </div></div>`
        : `<div class="empty-grid"><div class="empty-card"><span class="empty-icon"><svg class="ico"><use href="#${subject.icon}"/></svg></span>
             <h3>Rien encore${filter === 'all' ? '' : ' en ' + esc(filter)}.</h3>
             <p>Les prochaines expériences de cette matière viendront se ranger ici.</p>
           </div></div>`;
      const cards = visible.length
        ? (filter === 'test' ? `<div class="test-mode-note"><span class="test-mode-pill">Test</span><p><strong>Activités en test.</strong> Visibles seulement par toi : elles n’apparaissent pas dans l’espace élèves. Pour en publier une, désactive son petit curseur <strong>Test</strong> dans <strong>Clio &gt; Panneau &gt; Espace élèves</strong> (ou retire <code>test: true</code> de sa fiche dans <code>app/data.js</code>).</p></div>` : '') + visible.map(projectCard).join('')
        : empty;
      const countLabel = `${list.length} expérience${list.length > 1 ? 's' : ''}${tests.length ? ` · ${tests.length} en test` : ''}`;
      return `<section class="subject-block subject-${subject.id}">
        <img class="subject-art" src="${subject.art}" alt="" aria-hidden="true">
        <header class="subject-head">
          <span class="subject-icon" aria-hidden="true"><svg class="ico"><use href="#${subject.icon}"/></svg></span>
          <div class="subject-copy">
            <h2>${esc(subject.label)}</h2>
            <p>${esc(subject.line)}</p>
          </div>
          <span class="subject-count">${esc(countLabel)}</span>
        </header>
        <div class="level-folders">${levelTiles(list, subject.id, tests.length)}</div>
        <div class="project-grid${filter === 'test' ? ' is-test' : ''}">${cards}</div>
      </section>`;
    });
    mount.innerHTML = blocks.join('');
  }

  function renderProjects() {
    const all = D.PROJECTS || [];
    const editing = editTexts || editTextsFor;
    const editBtn = $('#editTextsBtn');
    if (editBtn) {
      editBtn.innerHTML = editing
        ? '<svg class="ico"><use href="#i-check"/></svg>Terminer'
        : '<svg class="ico"><use href="#i-text"/></svg>Modifier les textes';
      editBtn.classList.toggle('is-on', !!editing);
    }
    const editBar = $('#text-edit-bar');
    if (editBar) {
      editBar.innerHTML = editing
        ? `<div class="text-edit-bar">
             <span><strong>Édition des textes</strong> · clique sur le petit crayon à côté d’un texte pour le modifier. Le fonctionnement et la structure des activités ne sont pas touchés.</span>
             <div class="text-edit-actions">
               <button type="button" class="btn btn-ghost btn-sm" data-text-reset><svg class="ico"><use href="#i-close"/></svg>Rétablir les textes d’origine</button>
               <button type="button" class="btn btn-primary btn-sm" data-text-done><svg class="ico"><use href="#i-check"/></svg>Terminer</button>
             </div>
           </div>`
        : '';
    }
    const section = $('#projects-section');
    if (section) section.style.display = all.length ? '' : 'none';
    if (LIBRARY_ONLY) {
      renderLibrarySections();
    } else {
      const grid = $('#project-grid');
      if (grid) grid.innerHTML = all.map(projectCard).join('');
    }
    const count = $('#project-count');
    if (count) {
      count.textContent = LIBRARY_ONLY
        ? 'Choisis une matière, une classe, puis une expérience.'
        : all.length
          ? `${plural(all.length, 'projet', 'projets')} prêt${all.length > 1 ? 's' : ''} à lancer, à côté de vos séances.`
          : 'Des enquêtes prêtes à lancer.';
    }
    const heading = section ? section.querySelector('.section-head h2') : null;
    if (heading) heading.textContent = LIBRARY_ONLY ? 'Mes expériences' : 'Projets interactifs';
    const badge = section ? section.querySelector('.badge-ready') : null;
    if (badge && LIBRARY_ONLY) badge.textContent = 'Bibliothèque';
  }

  function renderLibrary() {
    const sorted = state.sessions.slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    renderProjects();
    if (LIBRARY_ONLY) {
      document.body.classList.add('library-only');
      return;
    }
    const resumeSection = $('#resume-section');
    if (resumeSection) resumeSection.style.display = state.sessions.length >= 2 ? '' : 'none';
    const resume = sorted.slice(0, 2);
    $('#resume-grid').innerHTML = resume.length
      ? resume.map((s) => sessionCard(s, true)).join('')
      : `<button class="resume-empty" data-go="import"><svg class="ico"><use href="#i-plus"/></svg><span><strong>Créez votre première séance</strong><small>Un titre suffit pour commencer.</small></span></button>`;

    const count = state.sessions.length;
    const drafts = state.sessions.filter((s) => (s.status || 'Brouillon') !== 'Prête').length;
    const libCount = $('#lib-count');
    if (libCount) libCount.textContent = `${count} séance${count > 1 ? 's' : ''} · ${drafts} brouillon${drafts > 1 ? 's' : ''}`;

    if (!count) {
      $('#session-grid').innerHTML = `<div class="empty-grid">
        <div class="empty-card"><span class="empty-icon"><svg class="ico"><use href="#i-spark"/></svg></span>
          <h3>Votre atelier est vide.</h3><p>Créez une séance, ajoutez un quiz, une frise, des cartes. Tout est enregistré sur cet appareil.</p>
          <button class="btn btn-primary" data-go="import"><svg class="ico"><use href="#i-plus"/></svg>Nouvelle séance</button>
        </div></div>`;
      return;
    }
    $('#session-grid').innerHTML = sorted.map((s) => sessionCard(s)).join('') + `<button class="session-card create-card" data-go="import">
      <span class="create-inner"><span class="create-plus"><svg class="ico"><use href="#i-plus"/></svg></span><strong>Nouvelle séance</strong><small>Partir d’un titre ou de documents</small></span>
    </button>`;
    applyLibraryFilter();
  }

  function applyLibraryFilter() {
    const q = ($('.search input')?.value || '').trim().toLowerCase();
    const filter = state.libraryFilter;
    $$('[data-session-card]').forEach((card) => {
      const text = card.textContent.toLowerCase();
      const subj = card.dataset.subject;
      const okSearch = !q || text.includes(q);
      const okFilter = filter === 'all' || subj === filter;
      card.style.display = okSearch && okFilter ? '' : 'none';
    });
  }

  /* ------------------------------------------------------------
     Import
     ------------------------------------------------------------ */
  function renderFiles() {
    const list = $('#file-list');
    if (!list) return;
    if (!state.importFiles.length) {
      list.innerHTML = `<li class="file-empty"><span class="file-icon doc"><svg class="ico"><use href="#i-folder"/></svg></span><span><strong>Aucun document joint</strong><small>Vous pouvez créer la séance maintenant et ajouter vos documents plus tard.</small></span></li>`;
      return;
    }
    list.innerHTML = state.importFiles.map((f, i) => `<li class="file-item">
      <span class="file-icon ${f.type}"><svg class="ico"><use href="#i-${f.type === 'img' ? 'image' : f.type === 'link' ? 'link' : 'doc'}"/></svg></span>
      <span style="flex:1;min-width:0"><span class="file-name">${esc(f.name)}</span><span class="file-meta">${esc(f.meta)}</span></span>
      <span class="file-ok"><svg class="ico"><use href="#i-check"/></svg></span>
      <button class="file-remove" data-remove-file="${i}" aria-label="Retirer ${esc(f.name)}"><svg class="ico"><use href="#i-close"/></svg></button>
    </li>`).join('');
  }

  function addImportFiles(files) {
    Array.from(files || []).forEach((f) => {
      const ext = f.name.split('.').pop().toLowerCase();
      const type = ['jpg', 'jpeg', 'png', 'heic', 'webp'].includes(ext) ? 'img' : ext === 'pdf' ? 'pdf' : 'doc';
      const size = f.size ? (f.size > 1e6 ? (f.size / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(f.size / 1024)) + ' Ko') : '—';
      state.importFiles.push({ name: f.name, meta: `${size} · joint`, type, size: f.size || 0 });
    });
    renderFiles();
  }

  function renderTemplates() {
    const host = $('#template-grid');
    if (!host) return;
    host.innerHTML = Object.entries(D.TEMPLATES).filter(([k]) => k !== 'blank').map(([k, t]) => `
      <button class="template-option ${state.importOpts.template === k ? 'is-on' : ''}" data-template="${k}" aria-pressed="${state.importOpts.template === k}">
        <span class="template-check"><svg class="ico"><use href="#i-check"/></svg></span>
        <span><strong>${esc(t.label)}</strong><small>${esc(t.description)}</small></span>
      </button>`).join('');
  }

  function updateEstimate() {
    const t = D.TEMPLATES[state.importOpts.template] || D.TEMPLATES.decouverte;
    const includeQuiz = !$('#opt-quiz') || $('#opt-quiz').checked;
    const hasQuiz = t.pages.includes('quiz');
    const count = t.pages.length + (includeQuiz && !hasQuiz ? 1 : 0) - (!includeQuiz && hasQuiz ? 1 : 0);
    const q = includeQuiz ? '1 quiz' : 'sans quiz';
    const title = $('#estimate-title');
    const sub = $('#estimate-sub');
    if (title) title.textContent = `≈ ${count} page${count > 1 ? 's' : ''} · ${q}`;
    if (sub) sub.textContent = `structure ${t.label}`;
  }

  function fillImportForm() {
    const t = $('#session-title');
    if (t) t.value = state.importOpts.title;
    const level = $('#level');
    if (level) level.value = state.importOpts.level;
    $$('[data-seg="subject"] button').forEach((b) => b.classList.toggle('is-on', b.dataset.value === state.importOpts.subject));
    $$('[data-seg="duration"] button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.value) === Number(state.importOpts.duration)));
    renderTemplates();
    updateEstimate();
  }

  function createFromImport(blank = false) {
    const template = blank ? 'blank' : state.importOpts.template;
    const opts = {
      title: ($('#session-title')?.value || '').trim() || 'Nouvelle séance',
      subject: state.importOpts.subject,
      level: state.importOpts.level,
      duration: state.importOpts.duration,
      template,
      attachments: blank ? [] : state.importFiles.map((f) => f.name)
    };
    const s = D.createSession(opts);
    s.coverWord = opts.level.toUpperCase();
    if (!blank) {
      const includeQuiz = !$('#opt-quiz') || $('#opt-quiz').checked;
      let quiz = s.pages.find((p) => p.kind === 'quiz');
      if (!includeQuiz && quiz) s.pages = s.pages.filter((p) => p.kind !== 'quiz');
      if (includeQuiz && !quiz) {
        quiz = D.createPage('quiz');
        const synth = s.pages.findIndex((p) => p.kind === 'synthesis');
        s.pages.splice(synth >= 0 ? synth : s.pages.length, 0, quiz);
      }
      if (includeQuiz && quiz) {
        quiz.data.questions = [{
          q: 'Quelle question voulez-vous poser ?',
          options: ['La bonne réponse', 'Une autre réponse', 'Une troisième réponse'],
          correct: 0,
          good: 'Bonne réponse !',
          bad: 'Ce n’est pas la bonne réponse.'
        }];
      }
      s.attachments = opts.attachments;
    }
    state.sessions.push(s);
    state.currentId = s.id;
    state.pageIndex = 0;
    state.importFiles = [];
    state.importOpts.title = '';
    save(true);
    if (blank) {
      go('editor');
      toast('Séance créée. Ajoutez vos pages et vos questions.');
    } else {
      go('generate');
      startGeneration(s);
    }
  }

  function startGeneration(newSession) {
    clearGeneration();
    state.currentId = newSession.id;
    state.pageIndex = 0;
    const sub = $('#gen-sub');
    if (sub) sub.textContent = `${subjectLabel(newSession)} · ${newSession.level} · ${newSession.duration} min · ${newSession.attachments.length} document(s)`;
    const steps = $$('#gen-steps li');
    steps.forEach((li) => li.classList.remove('is-done', 'is-active'));
    $('#gen-bar').style.width = '4%';
    $('#gen-note').textContent = 'Vous pourrez tout modifier ensuite.';
    const delays = [250, 700, 1150, 1600, 2050];
    const widths = [18, 38, 60, 82, 100];
    delays.forEach((d, k) => {
      state.genTimers.push(setTimeout(() => {
        steps.forEach((li, j) => { li.classList.toggle('is-done', j < k); li.classList.toggle('is-active', j === k); });
        if (k === delays.length - 1) steps.forEach((li) => { li.classList.add('is-done'); li.classList.remove('is-active'); });
        $('#gen-bar').style.width = widths[k] + '%';
        if (k === delays.length - 1) {
          $('#gen-note').textContent = 'Séance prête. Ouverture de l’éditeur…';
          state.genTimers.push(setTimeout(() => go('editor'), 420));
        }
      }, d));
    });
  }

  function clearGeneration() {
    state.genTimers.forEach(clearTimeout);
    state.genTimers = [];
  }

  /* ------------------------------------------------------------
     Éditeur
     ------------------------------------------------------------ */
  function renderPageList() {
    const s = session();
    if (!s) return;
    $('#page-list').innerHTML = E.pageList(s, state.pageIndex);
    const active = $('#page-list .page-item.is-on');
    const host = $('#page-list').closest('.editor-pages');
    if (active && host && window.innerWidth <= 1180) {
      host.scrollTo({ left: Math.max(0, active.offsetLeft - 24), behavior: 'smooth' });
    }
    const planMeta = $('#plan-meta');
    if (planMeta) planMeta.textContent = `${s.pages.length} page${s.pages.length > 1 ? 's' : ''} · ${s.pages.reduce((n, p) => n + (Number(p.minutes) || 0), 0)} min`;
  }

  function renderCanvas() {
    const s = session();
    const p = page();
    if (!s || !p) return;
    const canvas = $('#canvas-slide');
    if (!canvas) return;
    canvas.innerHTML = S.renderSlide(p, Math.min(state.pageIndex, s.pages.length - 1), s);
    const label = $('#canvas-label');
    if (label) label.textContent = `Page ${state.pageIndex + 1} · ${p.name}`;
  }

  function renderInspector() {
    const s = session();
    const p = page();
    const host = $('#inspector');
    if (!s || !p || !host) return;
    const sc = host.scrollTop;
    host.innerHTML = E.inspector(p, s, state.tab);
    host.scrollTop = sc;
  }

  function renderEditor(full = true) {
    const s = session();
    if (!s) return;
    state.pageIndex = Math.max(0, Math.min(state.pageIndex, s.pages.length - 1));
    $('#editor-title').textContent = s.title;
    $('#editor-crumb').textContent = `Bibliothèque / ${subjectLabel(s)} ${s.level}`;
    const st = $('#editor-status');
    st.textContent = s.status || 'Brouillon';
    st.className = `badge ${s.status === 'Prête' ? 'badge-ready' : 'badge-draft'}`;
    renderPageList();
    renderCanvas();
    if (full) renderInspector();
  }

  function selectPage(i) {
    const s = session();
    if (!s) return;
    state.pageIndex = Math.max(0, Math.min(i, s.pages.length - 1));
    state.tab = 'content';
    renderEditor(true);
    $('#canvas-frame')?.scrollTo?.({ top: 0 });
  }

  function refreshAfterEdit() {
    renderCanvas();
    renderPageList();
    save();
  }

  function setPath(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (o[keys[i]] == null || typeof o[keys[i]] !== 'object') o[keys[i]] = {};
      o = o[keys[i]];
    }
    o[keys[keys.length - 1]] = value;
  }

  function splitValue(raw, mode) {
    if (mode === 'lines') return raw.split('\n').map((v) => v.trim()).filter(Boolean);
    if (mode === 'csv') return raw.split(',').map((v) => v.trim()).filter(Boolean);
    return raw;
  }

  /* ------------------------------------------------------------
     Panneau d'accès professeur
     ------------------------------------------------------------ */
  function updateProfGate(g) {
    const pill = $('#prof-gate-pill');
    const btn = $('#prof-gate-btn');
    const note = $('#prof-gate-note');
    if (!pill || !btn) return;
    const open = !g.known ? true : g.open;
    pill.textContent = !g.known ? 'Connexion…' : open ? 'Accès ouvert' : 'Accès fermé';
    pill.className = 'badge ' + (open ? 'is-open' : 'is-closed');
    btn.textContent = open ? 'Fermer l’accès' : 'Ouvrir l’accès';
    btn.className = 'btn btn-lg ' + (open ? 'btn-danger' : 'btn-primary');
    if (note) {
      note.textContent = g.updatedAt
        ? `Dernier changement : ${new Date(g.updatedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`
        : 'Le changement s’applique en quelques secondes.';
    }
  }

  function showPublishedQr(s) {
    const zone = $('#prof-qr-zone');
    const qr = $('#prof-qr');
    const codeEl = $('#prof-code-value');
    if (!zone || !qr) return;
    if (!s || !s.liveCode) { zone.hidden = true; return; }
    zone.hidden = false;
    if (codeEl) codeEl.textContent = s.liveCode;
    KleoLive.makeQR(qr, KleoLive.joinURL(s.liveCode));
    const copy = $('#prof-copy');
    if (copy) copy.dataset.link = KleoLive.joinURL(s.liveCode);
  }

  function renderProf() {
    const login = $('#prof-login');
    const dash = $('#prof-dashboard');
    if (!login || !dash) return;
    const authed = !!(window.ClioAuth && ClioAuth.teacherAuthed());
    login.hidden = authed;
    dash.hidden = !authed;
    if (!authed) return;

    updateProfGate(KleoLive.gateState());
    if (!KleoLive.gateState().known) {
      KleoLive.publishGate(true, (err) => {
        if (!err) updateProfGate(KleoLive.gateState());
      });
    }
    const classQr = $('#prof-class-qr');
    if (classQr) KleoLive.makeQR(classQr, appBase() + '#/classe', 170);
    renderProfProjects();
    renderStudentPanel();
  }

  function projectIsOpen(projectId) {
    if (!window.KleoLive) return true;
    const st = KleoLive.projectState(projectId);
    if (!st) return true;
    return st.open !== false;
  }

  let parcDebatGate = { open: false, known: false, status: 'connecting' };
  let parcDebatWatching = false;

  function updateParcDebatUi() {
    $$('[data-prof-parc-gate]').forEach((el) => {
      const open = !!parcDebatGate.open;
      el.classList.toggle('is-open', open);
      const badge = el.querySelector('[data-parc-gate-badge]');
      if (badge) {
        badge.textContent = open ? 'Débat ouvert' : 'Débat verrouillé';
        badge.className = 'badge ' + (open ? 'is-open' : 'is-closed');
      }
      const btn = el.querySelector('[data-parc-debat-toggle]');
      if (btn && !btn.dataset.busy) {
        btn.textContent = open ? 'Verrouiller le débat' : 'Ouvrir le débat';
        btn.classList.toggle('btn-primary', !open);
        btn.classList.toggle('btn-ghost', open);
      }
      const hint = el.querySelector('[data-parc-gate-hint]');
      if (hint) {
        hint.textContent = open
          ? 'Les élèves peuvent ouvrir l’onglet Débat. Pense à le verrouiller après le débat.'
          : (parcDebatGate.known ? 'Les élèves voient l’onglet Débat verrouillé.' : 'Lecture de l’état du débat…');
      }
    });
  }

  function ensureParcDebatWatch() {
    if (parcDebatWatching || !window.ParcGate) return;
    parcDebatWatching = true;
    window.ParcGate.watch((st) => {
      parcDebatGate = st;
      updateParcDebatUi();
    });
  }

  function renderProfProjects() {
    const mount = $('#prof-projects');
    if (!mount) return;
    ensureParcDebatWatch();
    const projects = D.PROJECTS || [];
    mount.innerHTML = projects
      .map((raw) => {
        const p = projectView(raw);
        const test = isProjectInTest(raw);
        const open = projectIsOpen(p.id);
        const qrLinks = Array.isArray(p.qrLinks) ? p.qrLinks.filter((item) => item && item.id && item.url) : [];
        const teacherLinks = Array.isArray(p.teacherLinks) ? p.teacherLinks.filter((item) => item && item.url) : [];
        const qrCards = qrLinks.map((item) => `<article class="prof-qr-item">
            <div class="prof-qr-top">
              <div class="qr-box" id="prof-qr-${esc(p.id)}-${esc(item.id)}"></div>
              <div class="prof-qr-item-body">
                <span class="prof-qr-tag">${esc(item.detail || 'Activité élève')}</span>
                <strong>${esc(item.label)}</strong>
                <p class="prof-link">${esc(absoluteUrl(item.url))}</p>
              </div>
            </div>
            <div class="prof-exp-actions">
              <button class="btn btn-primary btn-sm" data-prof-qr="${esc(p.id)}" data-prof-link="${esc(item.id)}"><svg class="ico"><use href="#i-expand"/></svg>QR en grand</button>
              <button class="btn btn-ghost btn-sm" data-prof-copy="${esc(p.id)}" data-prof-link="${esc(item.id)}">Copier le lien</button>
              <button class="btn btn-ghost btn-sm" data-prof-open="${esc(p.id)}" data-prof-link="${esc(item.id)}">Ouvrir</button>
            </div>
          </article>`).join('');
        const extraResources = teacherLinks.length ? `<div class="prof-resources">
            <span class="prof-resources-label">Ressources professeur</span>
            ${teacherLinks.map((item) => `<a class="btn btn-ghost btn-sm" href="${esc(absoluteUrl(item.url))}" target="_blank" rel="noopener">${esc(item.label)}</a>`).join('')}
          </div>` : '';
        return `<article class="panel prof-card prof-exp${test ? ' is-test' : ''}">
          <div class="prof-card-head">
            <div><span class="badge badge-terre">${esc(p.level)} · ${esc(p.duration)} min</span><h2>${esc(p.title)}</h2></div>
            <div class="prof-head-badges">
              ${test ? '<span class="badge badge-test">Test · invisible élèves</span>' : ''}
              <span class="badge ${open ? 'is-open' : 'is-closed'}">${open ? 'Ouverte' : 'Fermée'}</span>
            </div>
          </div>
          ${qrLinks.length ? `<div class="prof-qr-links">
            <p class="meta">${test
              ? `<strong>Aperçu en test${qrLinks.length ? ` (${qrLinks.length} QR)` : ''}.</strong> Cette activité est en cours de création : elle n’apparaît pas dans l’espace élèves.`
              : `<strong>QR codes à scanner par les élèves (${qrLinks.length}).</strong> Chaque QR ouvre directement son activité ; l’onglet Débat qu’elle contient reste verrouillé jusqu’à ce que tu l’ouvres dans la section « Espace élèves »${p.debatGate ? ' (bouton « Ouvrir le débat »)' : ''}.`}</p>
            <div class="prof-qr-grid">${qrCards}</div>
          </div>` : ''}
          <div class="prof-exp-body${qrLinks.length ? ' prof-exp-body-compact' : ''}">
            <div class="qr-box" id="prof-qr-${esc(p.id)}"></div>
            <div class="prof-exp-info">
              <p class="meta">${esc(p.subtitle)}${test ? ' · Activité en test (invisible dans l’espace élèves)' : (qrLinks.length ? ' · QR du parcours complet (accueil des deux activités)' : '')}</p>
              <p class="prof-link">${esc(absoluteUrl(p.url))}</p>
              <div class="prof-exp-actions">
                <button class="btn btn-primary btn-sm" data-prof-qr="${esc(p.id)}"><svg class="ico"><use href="#i-expand"/></svg>QR en grand</button>
                <button class="btn btn-ghost btn-sm" data-prof-copy="${esc(p.id)}">Copier le lien</button>
                <button class="btn btn-ghost btn-sm" data-prof-open="${esc(p.id)}">Ouvrir</button>
                <button class="btn btn-ghost btn-sm" data-project-texts="${esc(p.id)}"><svg class="ico"><use href="#i-text"/></svg>Textes de la fiche</button>
                ${p.inAppEditor || p.editUrl ? `<button class="btn btn-ghost btn-sm" data-edit-activity="${esc(p.id)}"><svg class="ico"><use href="#i-pen"/></svg>Textes de l’activité</button>` : ''}
                <button class="btn btn-${open ? 'ghost' : 'primary'} btn-sm" data-prof-toggle="${esc(p.id)}">${open ? 'Fermer cette expérience' : 'Rouvrir cette expérience'}</button>
              </div>
              ${extraResources}
              ${p.session ? sessionBlock(p) : ''}
            </div>
          </div>
        </article>`;
      })
      .join('');
    projects.forEach((p) => {
      const box = document.getElementById('prof-qr-' + p.id);
      if (box) KleoLive.makeQR(box, absoluteUrl(p.url), 180);
      (Array.isArray(p.qrLinks) ? p.qrLinks : []).forEach((item) => {
        if (!item || !item.id || !item.url) return;
        const subBox = document.getElementById('prof-qr-' + p.id + '-' + item.id);
        if (subBox) KleoLive.makeQR(subBox, studentProjectLink(p, item.id), 190);
      });
      if (p.session) {
        const code = sessionCodes()[p.id];
        const sessionQr = document.getElementById('prof-session-qr-' + p.id);
        if (code && sessionQr) KleoLive.makeQR(sessionQr, studentSessionLink(p, code), 160);
      }
    });
    updateParcDebatUi();
  }

  function studentManifest() {
    const current = studentDraft || ((window.KleoLive && KleoLive.studentsState) ? KleoLive.studentsState() : null);
    const levels = {};
    STUDENT_CLASSES.forEach((cls) => {
      const cur = current?.levels?.[cls.id] || current?.levels?.[cls.level];
      levels[cls.id] = { open: cur?.open !== false, label: cur?.label || cls.label };
    });
    const experiences = {};
    (D.PROJECTS || []).forEach((project) => {
      const ex = current?.experiences?.[project.id];
      const visible = ex?.visible !== false;
      const test = ex && typeof ex.test === 'boolean' ? ex.test : isTestProject(project);
      experiences[project.id] = { visible, test };
    });
    return { levels, experiences };
  }

  function publishStudentManifest(manifest, successMessage, failureMessage) {
    if (!window.KleoLive || !KleoLive.publishStudents) { toast('Publication indisponible.'); return; }
    if (studentBusy) return;
    studentBusy = true;
    studentDraft = manifest;
    renderStudentPanel();
    KleoLive.publishStudents(manifest, (err) => {
      studentBusy = false;
      studentDraft = null;
      if (err) { toast(failureMessage || 'Publication impossible. Vérifie la connexion.'); renderStudentPanel(); return; }
      toast(successMessage || 'Espace élèves mis à jour.');
      renderStudentPanel();
    });
  }

  function renderStudentPanel() {
    const mount = $('#student-admin');
    if (!mount) return;
    ensureParcDebatWatch();
    const allProjects = D.PROJECTS || [];
    const manifest = studentManifest();
    const projects = allProjects.filter((project) => manifest.experiences[project.id]?.test !== true);
    const testProjects = allProjects.filter((project) => manifest.experiences[project.id]?.test === true);
    const gateProjects = allProjects.filter((project) => project.debatGate);

    const levelCards = STUDENT_CLASSES.map((cls) => {
      const info = manifest.levels[cls.id] || { open: true, label: cls.label };
      const open = info.open !== false;
      const list = projects.filter((project) => project.level === cls.level);
      const visible = list.filter((project) => manifest.experiences[project.id]?.visible !== false).length;
      const url = studentLevelUrl(cls.id);
      return `<article class="student-level${open ? '' : ' is-closed'}">
        <div class="student-level-top">
          <input class="student-class-input" data-student-class-label="${esc(cls.id)}" value="${esc(info.label || cls.label)}" aria-label="Nom de la classe" spellcheck="false">
          <span class="badge ${open ? 'is-open' : 'is-closed'}">${open ? 'Lien ouvert' : 'Lien fermé'}</span>
        </div>
        <p class="student-level-count">${esc(cls.level)} · ${visible} expérience${visible > 1 ? 's' : ''} visible${visible > 1 ? 's' : ''}${list.length ? ` sur ${list.length}` : ''}</p>
        <p class="student-link">${esc(url)}</p>
        <div class="student-level-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-student-copy="${esc(cls.id)}"${studentBusy ? ' disabled' : ''}>Copier</button>
          <button type="button" class="btn btn-ghost btn-sm" data-student-qr="${esc(cls.id)}"${studentBusy ? ' disabled' : ''}>QR</button>
          <button type="button" class="btn btn-ghost btn-sm" data-student-open="${esc(cls.id)}"${studentBusy ? ' disabled' : ''}>Ouvrir</button>
          <button type="button" class="btn ${open ? 'btn-ghost' : 'btn-primary'} btn-sm" data-student-level-toggle="${esc(cls.id)}"${studentBusy ? ' disabled' : ''}>${open ? 'Fermer le lien' : 'Ouvrir le lien'}</button>
        </div>
      </article>`;
    }).join('');

    const expRows = allProjects.map((project) => {
      const visible = manifest.experiences[project.id]?.visible !== false;
      const inTest = manifest.experiences[project.id]?.test === true;
      const subject = (D.SUBJECTS[project.subject] || D.SUBJECTS.histoire).label;
      return `<div class="student-exp-row${visible && !inTest ? '' : ' is-hidden'}${inTest ? ' is-testmode' : ''}">
        <div class="student-exp-main">
          <strong>${esc(project.title)}</strong>
          <span>${esc(subject)} · ${esc(project.level)} · ${Number(project.duration) || 0} min${inTest ? ' · <strong class="student-test-flag">en test</strong>' : ''}</span>
        </div>
        <div class="student-exp-switches">
          <button type="button" class="student-switch${visible ? ' is-on' : ''}" data-student-exp-toggle="${esc(project.id)}" aria-pressed="${visible}" title="Afficher ou masquer dans l’espace élèves"${studentBusy || inTest ? ' disabled' : ''}>
            <span class="student-switch-track" aria-hidden="true"><span></span></span>
            <span>${visible ? 'Visible' : 'Masquée'}</span>
          </button>
          <button type="button" class="student-switch student-test-switch${inTest ? ' is-on' : ''}" data-student-exp-test="${esc(project.id)}" aria-pressed="${inTest}" aria-label="Mode test de ${esc(project.title)}" title="Mode test : l’activité n’apparaît pas pour les élèves"${studentBusy ? ' disabled' : ''}>
            <span class="student-switch-track" aria-hidden="true"><span></span></span>
            <span>Test</span>
          </button>
        </div>
      </div>`;
    }).join('');

    const debatRows = gateProjects.map(() => `<div class="student-debat-row" data-prof-parc-gate>
        <div class="student-exp-main">
          <strong>Débat — Faut-il continuer à agrandir le parc ?</strong>
          <span>Sujet commun aux activités A et B · ouvrir ou verrouiller l’onglet Débat des élèves</span>
          <span class="student-debat-hint" data-parc-gate-hint>${parcDebatGate.open ? 'Les élèves peuvent ouvrir l’onglet Débat. Pense à le verrouiller après le débat.' : (parcDebatGate.known ? 'Les élèves voient l’onglet Débat verrouillé.' : 'Lecture de l’état du débat…')}</span>
        </div>
        <div class="student-debat-actions">
          <span class="badge ${parcDebatGate.open ? 'is-open' : 'is-closed'}" data-parc-gate-badge>${parcDebatGate.open ? 'Débat ouvert' : 'Débat verrouillé'}</span>
          <button type="button" class="btn ${parcDebatGate.open ? 'btn-ghost' : 'btn-primary'} btn-sm" data-parc-debat-toggle>${parcDebatGate.open ? 'Verrouiller le débat' : 'Ouvrir le débat'}</button>
        </div>
      </div>`).join('');

    mount.innerHTML = `<section class="panel student-admin">
      <div class="prof-card-head">
        <div><span class="badge badge-terre">Espace élèves</span><h2>Liens et disponibilité</h2></div>
        <span class="badge is-open">Publication directe</span>
      </div>
      <p class="meta">Un lien unique par niveau. Ouvre ou ferme chaque lien, puis choisis les expériences que les élèves voient dans leur espace. Le petit curseur <strong>Test</strong>, à côté de chaque activité, la met en mode test : elle reste dans ta bibliothèque mais n’apparaît plus pour les élèves.</p>
      <div class="student-level-grid">${levelCards}</div>
      ${debatRows ? `<div class="student-debat-box">${debatRows}</div>` : ''}
      <div class="student-exp-head">
        <h3>Expériences visibles</h3>
        <span class="meta">${projects.filter((project) => manifest.experiences[project.id]?.visible !== false).length} sur ${projects.length}</span>
      </div>
      <div class="student-exp-list">${expRows || '<p class="meta">Aucune expérience dans la bibliothèque.</p>'}</div>
      ${testProjects.length ? `<p class="meta student-test-note"><span class="badge badge-test">Test</span> ${testProjects.length} activité${testProjects.length > 1 ? 's' : ''} en test ${testProjects.length > 1 ? 'n’apparaissent pas' : 'n’apparaît pas'} dans l’espace élèves : ${testProjects.map((project) => esc(project.title)).join(', ')}.</p>` : ''}
      <p class="meta tiny">Les changements sont publiés en quelques secondes. Le lien élève reste une commodité de classe : il ne protège pas des données sensibles.</p>
    </section>`;
    updateParcDebatUi();

    $$('[data-student-class-label]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const manifest = studentManifest();
        const id = inp.dataset.studentClassLabel;
        if (!manifest.levels[id]) return;
        manifest.levels[id].label = inp.value.trim() || id;
        publishStudentManifest(manifest, 'Nom de classe enregistré.', 'Publication impossible. Vérifie la connexion.');
      });
    });
  }

  function sessionBlock(project) {
    const code = sessionCodes()[project.id];
    if (!code) {
      return '<div class="prof-session">'
        + '<p class="meta">Aucune session ouverte. Crée un code : les binômes l\'utilisent pour envoyer leur copie.</p>'
        + '<button class="btn btn-primary btn-sm" data-create-session="' + esc(project.id) + '">Créer un code de session</button>'
        + '<button class="btn btn-ghost btn-sm" data-open-bareme="' + esc(project.id) + '">Barème</button>'
        + '</div>';
    }
    return '<div class="prof-session">'
      + '<p class="meta">Code de session <strong class="prof-session-code">' + esc(code) + '</strong></p>'
      + '<div class="qr-box" id="prof-session-qr-' + esc(project.id) + '"></div>'
      + '<div class="prof-exp-actions">'
      + '<button class="btn btn-ghost btn-sm" data-copy-session="' + esc(project.id) + '">Copier le lien élèves</button>'
      + '<button class="btn btn-primary btn-sm" data-open-teacher="' + esc(project.id) + '">Corriger les copies</button>'
      + '<button class="btn btn-ghost btn-sm" data-open-bareme="' + esc(project.id) + '">Barème</button>'
      + '<button class="btn btn-ghost btn-sm" data-new-session="' + esc(project.id) + '">Nouveau code</button>'
      + '</div>'
      + '<p class="meta tiny">Les élèves ouvrent le lien ou tapent le code dans « Envoyer au professeur ». Les copies arrivent dans Correction.</p>'
      + '</div>';
  }

  function openQrScreen(text, title) {
    const screen = $('#qr-screen');
    const box = $('#qr-screen-box');
    if (!screen || !box) return;
    const titleEl = $('#qr-screen-title');
    const codeEl = $('#qr-screen-code');
    if (titleEl) titleEl.textContent = title || 'Scanner pour ouvrir';
    if (codeEl) codeEl.textContent = text;
    box.innerHTML = '';
    KleoLive.makeQR(box, text, 520);
    screen.hidden = false;
    document.body.classList.add('qr-open');
  }

  function closeQrScreen() {
    const screen = $('#qr-screen');
    if (!screen) return;
    screen.hidden = true;
    document.body.classList.remove('qr-open');
  }

  /* ------------------------------------------------------------
     Mode séance
     ------------------------------------------------------------ */
  function openViewer(start = 0) {
    const s = session();
    if (!s) { toast('Créez d’abord une séance.'); return; }
    state.viewer = true;
    state.viewerReturn = state.screen === 'editor' ? 'editor' : 'library';
    state.quizStates = {};
    $('#screen-viewer').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#v-title').textContent = s.title;
    $('#v-sub').textContent = `${subjectLabel(s)} · ${s.level}`;
    $('#summary-meta').textContent = `${s.duration} min · ${s.pages.length} pages`;
    $('#deck').innerHTML = s.pages.map((p, i) => `<div class="slide-frame" data-frame="${i}">${S.renderSlide(p, i, s)}</div>`).join('');
    $('#v-dots').innerHTML = s.pages.map((p, i) => `<button data-dot="${i}" aria-label="Aller à la page ${i + 1} : ${esc(p.name)}"></button>`).join('');
    $('#summary-list').innerHTML = s.pages.map((p, i) => `<li><button class="summary-item" data-page-goto="${i}"><span class="n">${pad(i + 1)}</span><span class="t">${esc(p.name)}</span><span class="d">${Number(p.minutes) || 0} min</span></button></li>`).join('');
    s.pages.forEach((p) => { if (p.kind === 'quiz') paintQuiz(p); });
    setViewerPage(start);
    if (location.hash !== '#/viewer/' + start) location.hash = '#/viewer/' + start;
  }

  function closeViewer() {
    if (!state.viewer) return;
    state.viewer = false;
    $('#screen-viewer').hidden = true;
    document.body.style.overflow = '';
    closeDrawer();
    const target = '#/' + state.viewerReturn;
    if (location.hash !== target) location.hash = target;
    else showScreen(state.viewerReturn);
  }

  function viewerSession() { return session(); }

  function setViewerPage(index) {
    const s = viewerSession();
    if (!s) return;
    const i = Math.max(0, Math.min(Number(index) || 0, s.pages.length - 1));
    state.viewerPage = i;
    $$('#deck .slide-frame').forEach((f, k) => f.classList.toggle('is-active', k === i));
    $$('#v-dots button').forEach((b, k) => {
      b.classList.toggle('is-on', k === i);
      b.setAttribute('aria-current', k === i ? 'page' : 'false');
    });
    $$('.summary-item').forEach((b, k) => b.classList.toggle('is-on', k === i));
    $('#v-count').textContent = `${pad(i + 1)} / ${pad(s.pages.length)}`;
    $('#v-bar').style.width = `${((i + 1) / s.pages.length) * 100}%`;
    const p = s.pages[i];
    const n = $('#notes-content');
    if (n) n.innerHTML = `<h3>${pad(i + 1)} · ${esc(p.name)}</h3><p>${esc(p.note || 'Aucune note pour cette page. Ajoutez-en dans l’onglet « Page » de l’éditeur.')}</p><p class="meta tiny">Durée conseillée : ${Number(p.minutes) || 0} min</p>`;
    const active = $('#deck .slide-frame.is-active');
    if (active) active.scrollTop = 0;
  }

  function step(delta) {
    const s = viewerSession();
    if (!s) return;
    const next = state.viewerPage + delta;
    if (next < 0 || next >= s.pages.length) return;
    setViewerPage(next);
    history.replaceState(null, '', '#/viewer/' + next);
  }

  function paintQuiz(p) {
    const s = viewerSession();
    const qs = state.quizStates[p.id] || { index: 0, answers: {}, done: false };
    state.quizStates[p.id] = qs;
    const areas = $$(`[data-quiz-area][data-page-id="${p.id}"]`);
    areas.forEach((area) => { area.innerHTML = S.quizHTML(p, qs); });
  }

  /* ------------------------------------------------------------
     Modales
     ------------------------------------------------------------ */
  function download(name, content, type = 'application/json') {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function shareURL(s) {
    return `${location.href.split('#')[0]}#/partage/${D.encodeSession(s)}`;
  }

  function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
    return Promise.resolve();
  }

  function openModal(kind, payload) {
    const root = $('#modal-root');
    if (kind === 'publish') {
      const s = session();
      if (!s) return;
      const link = shareURL(s);
      const tooLong = link.length > 12000;
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
          <div class="modal-head"><div><h2 id="m-title">Partager la séance</h2><p>Un lien, un fichier : la séance s’ouvre sans compte.</p></div>
          <button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button></div>
          <div class="modal-body">
            <div class="share-link"><span id="share-link-text">${esc(link)}</span><button class="btn btn-soft btn-sm" data-copy-link>Copier</button></div>
            <div class="share-row">
              <div class="share-art"><svg class="ico"><use href="#i-share"/></svg></div>
              <div><strong>Lien autonome</strong><p>La séance entière est encodée dans le lien. Idéal pour envoyer par mail ou déposer dans l’ENT.</p></div>
            </div>
            ${tooLong ? `<p class="form-warn">Ce lien est long. Préférez le fichier .json pour un partage fiable.</p>` : ''}
            <div class="share-row">
              <div class="share-art"><svg class="ico"><use href="#i-qr"/></svg></div>
              <div><strong>QR pour la classe</strong><p>Publiez la séance depuis le panneau d’accès pour obtenir un QR court à scanner.</p></div>
              <button class="btn btn-soft btn-sm" data-go-prof>Ouvrir</button>
            </div>
            <div class="share-options">
              <div class="share-opt"><div><span>Fichier de la séance</span><small>Réimportable dans HG-EMC SANCHEZ</small></div><button class="btn btn-soft btn-sm" data-export-json><svg class="ico"><use href="#i-download"/></svg>JSON</button></div>
              <div class="share-opt"><div><span>Tester le lien</span><small>Ouvre le lien dans un nouvel onglet</small></div><button class="btn btn-soft btn-sm" data-open-share>Ouvrir</button></div>
              <div class="share-opt"><div><span>Nom de la séance</span><small>${esc(s.title)}</small></div><span class="badge badge-soft">${s.pages.length} pages</span></div>
            </div>
          </div>
          <div class="modal-foot"><button class="btn btn-primary" data-close-modal>Terminé</button></div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'zoom-doc') {
      const viewed = state.viewer ? viewerSession().pages[state.viewerPage] : page();
      const d = viewed && viewed.kind === 'document' ? viewed.data : {};
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal modal-doc" role="dialog" aria-modal="true" aria-labelledby="m-doc">
          <div class="modal-head"><div><h2 id="m-doc">${esc(d.stamp || 'Document')}</h2><p>${esc(d.source || '')}</p></div><button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button></div>
          <div class="modal-body"><div class="doc-zoom"><span class="doc-stamp">${esc(d.stamp || 'Document')}</span><blockquote>${esc(d.quote || '')}</blockquote><p class="doc-src">${esc(d.source || '')}</p></div></div>
          <div class="modal-foot"><button class="btn btn-primary" data-close-modal>J’ai lu</button></div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'add-page') {
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-add">
          <div class="modal-head"><div><h2 id="m-add">Ajouter une page</h2><p>Choisissez ce que la page doit faire apprendre.</p></div><button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button></div>
          <div class="modal-body"><div class="block-grid">${E.addPageGrid()}</div></div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'session') {
      const s = session();
      if (!s) return;
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-session">
          <div class="modal-head"><div><h2 id="m-session">Réglages de la séance</h2><p>Le titre et le cadrage général.</p></div><button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button></div>
          <div class="modal-body">
            <label class="efield"><span>Titre</span><input class="einput" data-session-field="title" value="${esc(s.title)}"></label>
            <div class="efields">
              <label class="efield half"><span>Matière</span><select class="einput" data-session-field="subject">${Object.entries(D.SUBJECTS).map(([k, v]) => `<option value="${k}" ${s.subject === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
              <label class="efield half"><span>Niveau</span><input class="einput" data-session-field="level" value="${esc(s.level)}"></label>
            </div>
            <div class="efields">
              <label class="efield half"><span>Durée (min)</span><input class="einput" type="number" min="5" max="300" data-session-field="duration" value="${Number(s.duration) || 55}"></label>
              <label class="efield half"><span>Motif de couverture</span><input class="einput" data-session-field="coverWord" value="${esc(s.coverWord || '')}" placeholder="1789, 4E, VOTE…"></label>
            </div>
            <label class="efield"><span>Thème</span><input class="einput" data-session-field="theme" value="${esc(s.theme || '')}" placeholder="Le XVIIIe siècle, Lumières et révolutions"></label>
            <label class="efield"><span>Statut</span><select class="einput" data-session-field="status"><option ${s.status !== 'Prête' ? 'selected' : ''}>Brouillon</option><option ${s.status === 'Prête' ? 'selected' : ''}>Prête</option></select></label>
          </div>
          <div class="modal-foot"><button class="btn btn-ghost" data-close-modal>Annuler</button><button class="btn btn-primary" data-save-session>Enregistrer</button></div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'project') {
      const pr = (D.PROJECTS || []).find((x) => x.id === payload);
      if (!pr) return;
      const pv = projectView(pr);
      const subject = (D.SUBJECTS[pr.subject] || D.SUBJECTS.histoire).label;
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal modal-project" role="dialog" aria-modal="true" aria-labelledby="m-project">
          <button class="icon-btn project-close" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button>
          <div class="project-hero">
            <img src="${esc(pv.cover)}" alt="Aperçu de ${esc(pv.title)}">
            <div class="project-hero-text">
              <span class="project-hero-kicker">Projet interactif · ${esc(subject)} · ${esc(pr.level)}</span>
              ${tfField(pr, 'title', pv.title, 'h2', '', ' id="m-project"')}
              ${tfField(pr, 'subtitle', pv.subtitle, 'p')}
            </div>
          </div>
          <div class="modal-body">
            ${tfField(pr, 'description', pv.description, 'p', 'project-long')}
            <div class="project-facts">
              <span><strong>${pr.questions}</strong><small>questions</small></span>
              <span><strong>${pr.acts}</strong><small>actes</small></span>
              <span><strong>${pr.duration} min</strong><small>en classe</small></span>
              <span>${tfField(pr, 'level', pv.level, 'strong')}<small>niveau</small></span>
            </div>
            <div class="project-structure">
              <h3>Structure de l’enquête</h3>
              <ol>${(pv.phases || []).map((ph, i) => `<li>${tfField(pr, 'phases.' + i + '.title', ph.title, 'strong')}${tfField(pr, 'phases.' + i + '.detail', ph.detail, 'span')}</li>`).join('')}</ol>
            </div>
            ${tfTags(pr, pv.tags)}
            ${tfField(pr, 'credit', pv.credit, 'p', 'project-credit')}
          </div>
          <div class="modal-foot project-foot">
            <button class="btn btn-ghost" data-project-texts="${pr.id}"><svg class="ico"><use href="#i-text"/></svg>Modifier les textes</button>
            <button class="btn btn-ghost" data-project-teacher="${pr.id}"><svg class="ico"><use href="#i-users"/></svg>Tableau de bord prof</button>
            <button class="btn btn-primary" data-project-launch="${pr.id}"><svg class="ico"><use href="#i-play"/></svg>Lancer l’enquête</button>
          </div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'project-texts') {
      const pr = (D.PROJECTS || []).find((x) => x.id === payload);
      if (!pr) return;
      const pv = projectView(pr);
      const fields = [
        ['title', 'Titre', pv.title, 'input'],
        ['subtitle', 'Sous-titre', pv.subtitle, 'input'],
        ['description', 'Description / consignes', pv.description, 'textarea'],
        ['tags', 'Étiquettes (séparées par ·)', (pv.tags || []).join(' · '), 'input'],
        ['credit', 'Crédit / source', pv.credit || '', 'input'],
        ['level', 'Niveau', pv.level || '', 'input']
      ];
      const fieldHTML = ([key, label, value, type]) => `<label class="efield"><span>${label}</span>${type === 'textarea'
        ? `<textarea class="einput" rows="3" data-texts-field="${key}">${esc(value)}</textarea>`
        : `<input class="einput" data-texts-field="${key}" value="${esc(value)}">`}</label>`;
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal modal-texts" role="dialog" aria-modal="true" aria-labelledby="m-texts">
          <div class="modal-head">
            <div><h2 id="m-texts">Textes · ${esc(pr.title)}</h2>
            <p>Modifie tous les textes de la fiche. Les images (couvertures) ne sont pas concernées, et l’activité elle-même n’est pas modifiée.</p></div>
            <button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button>
          </div>
          <div class="modal-body">
            <div class="texts-fields" data-texts-fields data-project="${esc(pr.id)}">
              ${fields.map(fieldHTML).join('')}
            </div>
            ${(pr.phases || []).length ? `<div class="texts-phases">
              <h3>Structure de l’enquête</h3>
              ${(pr.phases || []).map((ph, i) => `<div class="efields">
                <label class="efield half"><span>Étape ${i + 1}</span><input class="einput" data-texts-field="phases.${i}.title" value="${esc(pv.phases[i]?.title || '')}"></label>
                <label class="efield half"><span>Détail</span><input class="einput" data-texts-field="phases.${i}.detail" value="${esc(pv.phases[i]?.detail || '')}"></label>
              </div>`).join('')}
            </div>` : ''}
          </div>
          <div class="modal-foot">
            <button class="btn btn-ghost" data-texts-reset="${esc(pr.id)}">Rétablir ce projet</button>
            <button class="btn btn-ghost" data-close-modal>Annuler</button>
            <button class="btn btn-primary" data-texts-save="${esc(pr.id)}">Enregistrer</button>
          </div>
        </div>
      </div>`;
      return;
    }
    if (kind === 'menu') {
      const s = state.sessions.find((x) => x.id === payload);
      if (!s) return;
      root.innerHTML = `<div class="modal-root" data-backdrop>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-menu">
          <div class="modal-head"><div><h2 id="m-menu">${esc(s.title)}</h2><p>${s.pages.length} pages · ${relDate(s.updatedAt)}</p></div><button class="icon-btn" data-close-modal aria-label="Fermer"><svg class="ico"><use href="#i-close"/></svg></button></div>
          <div class="modal-body menu-list">
            <button class="menu-row" data-open-session="${s.id}"><svg class="ico"><use href="#i-settings"/></svg><span><strong>Ouvrir l’éditeur</strong><small>Modifier les pages et le quiz</small></span></button>
            <button class="menu-row" data-play="${s.id}"><svg class="ico"><use href="#i-play"/></svg><span><strong>Lancer la séance</strong><small>Mode plein écran</small></span></button>
            <button class="menu-row" data-dup="${s.id}"><svg class="ico"><use href="#i-copy"/></svg><span><strong>Dupliquer</strong><small>Une copie indépendante</small></span></button>
            <button class="menu-row" data-export-session="${s.id}"><svg class="ico"><use href="#i-download"/></svg><span><strong>Télécharger</strong><small>Fichier .json</small></span></button>
            <button class="menu-row danger" data-del="${s.id}"><svg class="ico"><use href="#i-close"/></svg><span><strong>Supprimer</strong><small>Action définitive</small></span></button>
          </div>
        </div>
      </div>`;
      return;
    }
  }

  function closeModal() { $('#modal-root').innerHTML = ''; }

  /* ------------------------------------------------------------
     Tiroirs et plein écran
     ------------------------------------------------------------ */
  function openDrawer(name) {
    const d = $('#drawer-' + name);
    if (!d) return;
    $$('.drawer').forEach((x) => { x.hidden = true; x.classList.remove('is-open'); });
    $('#drawer-scrim').hidden = false;
    d.hidden = false;
    requestAnimationFrame(() => d.classList.add('is-open'));
  }
  function closeDrawer() {
    $$('.drawer').forEach((d) => { d.classList.remove('is-open'); setTimeout(() => { if (!d.classList.contains('is-open')) d.hidden = true; }, 280); });
    const scrim = $('#drawer-scrim');
    if (scrim) scrim.hidden = true;
  }

  function openInspector() {
    $('#editor-inspector')?.classList.add('is-open');
    const scrim = $('#inspector-scrim');
    if (scrim) scrim.hidden = false;
  }
  function closeInspector() {
    $('#editor-inspector')?.classList.remove('is-open');
    const scrim = $('#inspector-scrim');
    if (scrim) scrim.hidden = true;
  }

  /* ------------------------------------------------------------
     Navigation
     ------------------------------------------------------------ */
  const SCREENS = ['library', 'import', 'generate', 'editor', 'prof', 'correction', 'messages', 'creation', 'experience', 'settings', 'outils', 'journal', 'carte'];
  function parseHash() { return location.hash.replace(/^#\/?/, '') || 'library'; }

  function teacherAuthed() { return !!(window.ClioAuth && ClioAuth.teacherAuthed()); }

  const TEACHER_LOCK_KEY = 'clio_teacher_lock';
  function teacherLockRemaining() {
    return window.ClioAuth ? ClioAuth.lockRemaining(TEACHER_LOCK_KEY) : 0;
  }
  function updateTeacherOnly() {
    const authed = teacherAuthed();
    $$('[data-teacher-only]').forEach((el) => { el.hidden = !authed; });
    document.body.classList.toggle('is-teacher', authed);
  }

  let corrFrameTimer = null;
  function fitCorrFrame() {
    const fr = document.getElementById('corr-parc-frame');
    if (!fr || !fr.getAttribute('src')) return;
    try {
      const doc = fr.contentDocument;
      if (!doc) return;
      const h = Math.max(760, Math.min(2600, Math.ceil(doc.documentElement.scrollHeight) + 24));
      if (h && Math.abs(h - (fr._fitH || 0)) > 8) { fr.style.height = h + 'px'; fr._fitH = h; }
    } catch (e) {}
  }

  function showScreen(name, arg) {
    if (LIBRARY_ONLY && (name === 'import' || name === 'generate' || name === 'editor')) name = 'library';
    if (name === 'correction' || name === 'messages' || name === 'creation') {
      if (!teacherAuthed()) { afterLogin = { screen: name, arg: arg || '' }; name = 'prof'; }
      else if (name === 'correction') state.correctionArg = arg || '';
    }
    state.screen = name;
    if (name !== 'generate') clearGeneration();
    document.body.classList.toggle('is-editing', name === 'editor');
    document.body.classList.toggle('is-prof', name === 'prof');
    document.body.classList.toggle('is-correction', name === 'correction');
    SCREENS.forEach((s) => $('#screen-' + s)?.classList.toggle('is-active', s === name));
    $$('.rail-link').forEach((a) => a.classList.toggle('is-active', a.dataset.nav === name));
    if (name === 'editor') { renderEditor(true); closeInspector(); }
    if (name === 'library') renderLibrary();
    if (name === 'import') { fillImportForm(); renderFiles(); }
    if (name === 'prof') renderProf();
    if (name === 'correction') {
      const frame = document.getElementById('corr-parc-frame');
      if (frame && !frame.getAttribute('src')) frame.setAttribute('src', frame.dataset.src || 'projects/parc-asterix/reponses.html?embed=1');
      if (!corrFrameTimer) corrFrameTimer = setInterval(() => { if (document.body.classList.contains('is-correction')) fitCorrFrame(); }, 900);
      if (window.KleoCorrection) KleoCorrection.show(state.correctionArg || arg || '');
      setTimeout(fitCorrFrame, 1200);
    }
    if (name === 'messages' && window.KleoMessages) KleoMessages.show();
    if (name === 'creation' && window.KleoStudio) KleoStudio.show();
    if (name === 'experience' && window.KleoStudio) KleoStudio.showStudent(arg || '');
    if (name === 'settings') renderSettings();
    if (window.KleoTools) {
      if (name === 'outils') KleoTools.mount('outils', arg);
      if (name === 'journal') KleoTools.mount('journal', arg);
      if (name === 'carte') KleoTools.mount('carte', arg);
    }
    if (name !== 'viewer') window.scrollTo({ top: 0 });
  }

  function go(name) {
    const target = '#/' + name;
    if (location.hash === target) route();
    else location.hash = target;
  }

  function joinSession(code) {
    const clean = String(code || '').toUpperCase();
    if (!clean) { showScreen('library'); return; }
    const g = window.KleoLive ? KleoLive.gateState() : { known: true, open: true };
    if (g.known && !g.open) { showScreen('library'); KleoLive.applyGate(); return; }
    KleoLive.beginJoin();
    toast('Ouverture de la séance…');
    KleoLive.fetchSession(clean, (incoming) => {
      if (!incoming || !Array.isArray(incoming.pages) || !incoming.pages.length) {
        toast('Séance introuvable ou expirée. Demandez le QR au professeur.');
        showScreen('library');
        KleoLive.endJoin();
        return;
      }
      incoming.id = 'live_' + clean;
      incoming.updatedAt = D.now();
      incoming.title = incoming.title || 'Séance de classe';
      const existing = state.sessions.findIndex((s) => s.id === incoming.id);
      if (existing >= 0) state.sessions[existing] = incoming;
      else state.sessions.push(incoming);
      state.currentId = incoming.id;
      state.pageIndex = 0;
      state.quizStates = {};
      save(true);
      renderLibrary();
      openViewer(0);
      KleoLive.endJoin();
      toast('Séance chargée.');
    });
  }

  function route() {
    const [name, arg] = parseHash().split('/');
    if (name === 'correction') { closeInspector(); showScreen('correction', parseHash().split('/').slice(1).join('/')); return; }
    if (LIBRARY_ONLY && (name === 'import' || name === 'generate' || name === 'editor')) {
      history.replaceState(null, '', '#/library');
      showScreen('library');
      return;
    }
    if (name === 'ouvrir') { openStudentProject(arg); return; }
    if (name === 'classe') { showScreen('library'); return; }
    if (name === 'viewer') { openViewer(Number(arg) || 0); return; }
    if (name === 'partage') {
      const shared = D.decodeSession(arg || '');
      if (!shared) { toast('Lien de partage invalide ou incomplet.'); showScreen('library'); return; }
      if (state.sessions.some((s) => s.id === shared.id)) shared.id = D.uid('s');
      state.sessions.push(shared);
      state.currentId = shared.id;
      save(true);
      history.replaceState(null, '', '#/viewer/0');
      showScreen('library');
      openViewer(0);
      toast('Séance importée depuis le lien. Elle est maintenant dans votre bibliothèque.');
      return;
    }
    if (state.viewer) {
      state.viewer = false;
      $('#screen-viewer').hidden = true;
      document.body.style.overflow = '';
      closeDrawer();
    }
    closeInspector();
    if (name === 'join') { joinSession(arg); return; }
    if (name === 'generate' && !state.genTimers.length) {
      showScreen(state.currentId ? 'editor' : 'library');
      return;
    }
    if (SCREENS.includes(name)) showScreen(name, arg);
    else showScreen('library');
  }

  /* ------------------------------------------------------------
     Événements
     ------------------------------------------------------------ */
  document.addEventListener('click', async (e) => {
    const t = e.target;

    if (t.closest('#qr-screen-close') || t.id === 'qr-screen') { closeQrScreen(); return; }

    const editBtn = t.closest('#editTextsBtn');
    if (editBtn) {
      if (!teacherAuthed()) {
        afterLogin = { texts: true };
        go('prof');
        toast('Entre le code professeur pour modifier les textes.');
        return;
      }
      editTexts = !editTexts;
      document.body.classList.toggle('is-editing-texts', editTexts);
      renderProjects();
      toast(editTexts ? 'Clique sur un texte pour le changer.' : 'Textes enregistrés.');
      return;
    }

    const levelBtn = t.closest('[data-level]');
    if (levelBtn) {
      const subject = levelBtn.dataset.subject || 'histoire';
      subjectFilters[subject] = levelBtn.dataset.level || 'all';
      renderProjects();
      return;
    }

    if (t.closest('#prof-class-copy')) {
      copyText(appBase() + '#/classe').then(
        () => toast('Lien de classe copié. Il se bloque quand tu fermes l’accès.'),
        () => toast('Copie impossible sur ce navigateur.')
      );
      return;
    }
    if (t.closest('#prof-class-qr-big')) {
      openQrScreen(appBase() + '#/classe', 'Lien de classe');
      return;
    }

    const parcDebatToggle = t.closest('[data-parc-debat-toggle]');
    if (parcDebatToggle) {
      if (!window.ParcGate) { toast('Contrôle du débat indisponible.'); return; }
      if (parcDebatToggle.dataset.busy) return;
      const next = !parcDebatGate.open;
      parcDebatToggle.dataset.busy = '1';
      parcDebatToggle.disabled = true;
      const oldText = parcDebatToggle.textContent;
      parcDebatToggle.textContent = next ? 'Ouverture…' : 'Verrouillage…';
      window.ParcGate.setOpen(next, (err) => {
        delete parcDebatToggle.dataset.busy;
        parcDebatToggle.disabled = false;
        if (err) {
          parcDebatToggle.textContent = oldText;
          toast('Impossible de modifier le débat : vérifie la connexion.');
          updateParcDebatUi();
          return;
        }
        toast(next ? 'Débat ouvert pour les élèves.' : 'Débat verrouillé pour les élèves.', next ? 'ok' : '');
        updateParcDebatUi();
      });
      return;
    }

    const profQr = t.closest('[data-prof-qr]');
    if (profQr) {
      const project = (D.PROJECTS || []).find((p) => p.id === profQr.dataset.profQr);
      if (project) {
        const sub = projectQrLink(project, profQr.dataset.profLink);
        openQrScreen(studentProjectLink(project, sub ? sub.id : ''), sub ? sub.label : project.title);
      }
      return;
    }

    const profCopy = t.closest('[data-prof-copy]');
    if (profCopy) {
      const project = (D.PROJECTS || []).find((p) => p.id === profCopy.dataset.profCopy);
      if (project) {
        const sub = projectQrLink(project, profCopy.dataset.profLink);
        navigator.clipboard?.writeText(studentProjectLink(project, sub ? sub.id : '')).then(
          () => toast(sub ? 'Lien de l’activité copié (bloqué quand tu fermes l’accès).' : 'Lien élève copié (bloqué quand tu fermes l’accès).'),
          () => toast('Copie impossible sur ce navigateur.')
        );
      }
      return;
    }

    const profOpen = t.closest('[data-prof-open]');
    if (profOpen) {
      const project = (D.PROJECTS || []).find((p) => p.id === profOpen.dataset.profOpen);
      if (project) {
        const sub = projectQrLink(project, profOpen.dataset.profLink);
        window.open(absoluteUrl(sub ? sub.url : project.url), '_blank', 'noopener');
      }
      return;
    }

    const createSession = t.closest('[data-create-session]');
    if (createSession) {
      const project = (D.PROJECTS || []).find((p) => p.id === createSession.dataset.createSession);
      if (!project) return;
      createSession.disabled = true;
      createSession.textContent = 'Création…';
      createSessionCode(project).then(
        (code) => {
          saveSessionCode(project.id, code);
          renderProfProjects();
          toast('Code de session créé.');
        },
        () => {
          createSession.disabled = false;
          createSession.textContent = 'Créer un code de session';
          toast('Création impossible. Vérifie la connexion.');
        }
      );
      return;
    }

    const copySession = t.closest('[data-copy-session]');
    if (copySession) {
      const project = (D.PROJECTS || []).find((p) => p.id === copySession.dataset.copySession);
      const code = project ? sessionCodes()[project.id] : null;
      if (project && code) {
        navigator.clipboard?.writeText(studentProjectSessionLink(project, code)).then(
          () => toast('Lien élèves copié.'),
          () => toast('Copie impossible sur ce navigateur.')
        );
      }
      return;
    }

    const openBareme = t.closest('[data-open-bareme]');
    if (openBareme) { go('correction/bareme/' + openBareme.dataset.openBareme); return; }

    const openTeacher = t.closest('[data-open-teacher]');
    if (openTeacher) {
      const project = (D.PROJECTS || []).find((p) => p.id === openTeacher.dataset.openTeacher);
      const code = project ? sessionCodes()[project.id] : null;
      go('correction' + (code ? '/' + code : ''));
      return;
    }

    const newSession = t.closest('[data-new-session]');
    if (newSession) {
      const project = (D.PROJECTS || []).find((p) => p.id === newSession.dataset.newSession);
      if (!project) return;
      if (!window.confirm('Créer un nouveau code (pour une autre classe) ? Les copies de l’ancien code restent dans Correction.')) return;
      newSession.disabled = true;
      createSessionCode(project).then(
        (code) => { saveSessionCode(project.id, code); renderProfProjects(); toast('Nouveau code de session créé.'); },
        () => { newSession.disabled = false; toast('Création impossible. Vérifie la connexion.'); }
      );
      return;
    }

    const editProject = t.closest('[data-edit-project]');
    if (editProject) {
      e.preventDefault();
      const id = editProject.dataset.editProject;
      if (!teacherAuthed()) {
        afterLogin = { edit: id };
        go('prof');
        toast('Entre le code professeur pour modifier les textes.');
        return;
      }
      openProjectEdit(id);
      return;
    }

    const profToggle = t.closest('[data-prof-toggle]');
    if (profToggle) {
      const project = (D.PROJECTS || []).find((p) => p.id === profToggle.dataset.profToggle);
      if (!project) return;
      const open = projectIsOpen(project.id);
      const nextOpen = !open;
      profToggle.disabled = true;
      KleoLive.publishProjectGate(project.id, nextOpen, (err) => {
        profToggle.disabled = false;
        if (err) { toast('Connexion au serveur de classe impossible.'); return; }
        const manifest = studentManifest();
        manifest.experiences[project.id].visible = nextOpen;
        publishStudentManifest(
          manifest,
          nextOpen ? `« ${project.title} » est rouverte et de nouveau visible.` : `« ${project.title} » est fermée et retirée de l’espace élèves.`,
          'Le lien direct est fermé, mais la mise à jour de l’espace élèves a échoué.'
        );
        renderProfProjects();
        renderProjects();
      });
      return;
    }

    const studentCopy = t.closest('[data-student-copy]');
    if (studentCopy) {
      const level = STUDENT_CLASSES.find((item) => item.id === studentCopy.dataset.studentCopy);
      if (!level) return;
      const url = studentLevelUrl(level.id);
      navigator.clipboard?.writeText(url).then(
        () => toast(`Lien ${level.label} copié.`),
        () => toast('Copie impossible sur ce navigateur.')
      );
      return;
    }

    const studentQr = t.closest('[data-student-qr]');
    if (studentQr) {
      const level = STUDENT_CLASSES.find((item) => item.id === studentQr.dataset.studentQr);
      if (level) openQrScreen(studentLevelUrl(level.id), `Espace élèves · ${level.label}`);
      return;
    }

    const studentOpen = t.closest('[data-student-open]');
    if (studentOpen) {
      const level = STUDENT_CLASSES.find((item) => item.id === studentOpen.dataset.studentOpen);
      if (level) window.open(studentLevelUrl(level.id), '_blank', 'noopener');
      return;
    }

    const studentLevelToggle = t.closest('[data-student-level-toggle]');
    if (studentLevelToggle) {
      const level = STUDENT_CLASSES.find((item) => item.id === studentLevelToggle.dataset.studentLevelToggle);
      if (!level) return;
      const manifest = studentManifest();
      const next = manifest.levels[level.id].open === false;
      manifest.levels[level.id].open = next;
      publishStudentManifest(
        manifest,
        next ? `Lien ${level.label} ouvert.` : `Lien ${level.label} fermé.`,
        'Publication impossible. Vérifie la connexion.'
      );
      return;
    }

    const studentExpTest = t.closest('[data-student-exp-test]');
    if (studentExpTest) {
      const project = (D.PROJECTS || []).find((p) => p.id === studentExpTest.dataset.studentExpTest);
      if (!project) return;
      const manifest = studentManifest();
      const ex = manifest.experiences[project.id] || { visible: true, test: false };
      const next = ex.test !== true;
      ex.test = next;
      manifest.experiences[project.id] = ex;
      publishStudentManifest(
        manifest,
        next ? `« ${project.title} » passe en mode test : invisible pour les élèves.` : `« ${project.title} » sort du mode test.`,
        'Publication impossible. Vérifie la connexion.'
      );
      return;
    }

    const studentExpToggle = t.closest('[data-student-exp-toggle]');
    if (studentExpToggle) {
      const project = (D.PROJECTS || []).find((p) => p.id === studentExpToggle.dataset.studentExpToggle);
      if (!project) return;
      const manifest = studentManifest();
      if (manifest.experiences[project.id]?.test === true) return;
      const next = manifest.experiences[project.id].visible === false;
      manifest.experiences[project.id].visible = next;
      publishStudentManifest(
        manifest,
        next ? `« ${project.title} » est visible pour les élèves.` : `« ${project.title} » est masquée pour les élèves.`,
        'Publication impossible. Vérifie la connexion.'
      );
      return;
    }

    if (t.closest('[data-go]')) { go(t.closest('[data-go]').dataset.go); return; }

    const scrollEl = t.closest('[data-scroll]');
    if (scrollEl) {
      e.preventDefault();
      const id = scrollEl.dataset.scroll;
      if (state.screen !== 'library') go('library');
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 260);
      return;
    }

    const tfPen = t.closest('[data-tf-edit]');
    if (tfPen) { e.preventDefault(); startTfEdit(tfPen.closest('.tf-editable')); return; }
    const tfOk = t.closest('[data-tf-ok]');
    if (tfOk) { e.preventDefault(); commitTfEdit(tfOk.closest('.tf-editable'), tfOk.dataset.tfOk, true); return; }
    const tfCancel = t.closest('[data-tf-cancel]');
    if (tfCancel) { e.preventDefault(); commitTfEdit(tfCancel.closest('.tf-editable'), tfCancel.dataset.tfCancel, false); return; }

    if (t.closest('[data-edit-library-texts]')) {
      editTexts = true;
      document.body.classList.add('is-editing-texts');
      go('library');
      setTimeout(() => document.getElementById('projects-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
      return;
    }
    const editActivity = t.closest('[data-edit-activity]');
    if (editActivity) {
      const pr = (D.PROJECTS || []).find((x) => x.id === editActivity.dataset.editActivity);
      if (pr) {
        if (pr.inAppEditor) window.open(projectUrlFor(pr, { clioedit: 1 }), '_blank', 'noopener');
        else if (pr.editUrl) window.open(pr.editUrl, '_blank', 'noopener');
      }
      return;
    }
    if (t.closest('[data-project-texts]')) {
      openModal('project-texts', t.closest('[data-project-texts]').dataset.projectTexts);
      return;
    }
    const textsSave = t.closest('[data-texts-save]');
    if (textsSave) {
      const id = textsSave.dataset.textsSave;
      const project = (D.PROJECTS || []).find((x) => x.id === id);
      if (!project) return;
      document.querySelectorAll('[data-texts-field]').forEach((inp) => {
        const field = inp.dataset.textsField;
        const value = inp.value.trim();
        const key = id + ':' + field;
        if (value && value !== projectBaseText(project, field)) textOverrides[key] = value;
        else delete textOverrides[key];
      });
      saveTextOverrides();
      scheduleTextsPublish();
      renderProjects();
      closeModal();
      toast('Textes enregistrés.');
      return;
    }
    const textsReset = t.closest('[data-texts-reset]');
    if (textsReset) {
      const id = textsReset.dataset.textsReset;
      Object.keys(textOverrides).forEach((k) => { if (k.indexOf(id + ':') === 0) delete textOverrides[k]; });
      saveTextOverrides();
      scheduleTextsPublish();
      renderProjects();
      closeModal();
      toast('Textes d’origine rétablis pour ce projet.');
      return;
    }
    if (t.closest('[data-text-done]')) {
      editTexts = false;
      editTextsFor = null;
      document.body.classList.remove('is-editing-texts');
      renderProjects();
      toast('Textes enregistrés.');
      return;
    }
    if (t.closest('[data-text-reset]')) {
      if (!confirm('Rétablir tous les textes d’origine ? Tes modifications de texte seront perdues.')) return;
      textOverrides = {};
      saveTextOverrides();
      if (window.KleoLive) KleoLive.publishTexts({}, (err) => { if (err) toast('Publication impossible.'); });
      renderProjects();
      toast('Textes d’origine rétablis.');
      return;
    }

    const projectOpen = t.closest('[data-project-open]');
    if (projectOpen) { openModal('project', projectOpen.dataset.projectOpen); return; }
    if (t.closest('[data-go-prof]')) { closeModal(); go('prof'); return; }
    const projectLaunch = t.closest('[data-project-launch]');
    if (projectLaunch) {
      const pr = (D.PROJECTS || []).find((x) => x.id === projectLaunch.dataset.projectLaunch);
      if (pr) window.open(absoluteUrl(pr.url), '_blank', 'noopener');
      return;
    }
    const projectTeacher = t.closest('[data-project-teacher]');
    if (projectTeacher) {
      const pr = (D.PROJECTS || []).find((x) => x.id === projectTeacher.dataset.projectTeacher);
      if (pr) window.open(absoluteUrl(pr.teacherUrl), '_blank', 'noopener');
      return;
    }

    const tplOpt = t.closest('[data-template]');
    if (tplOpt) {
      state.importOpts.template = tplOpt.dataset.template;
      renderTemplates();
      updateEstimate();
      return;
    }

    if (t.closest('#prof-login-btn')) {
      const input = $('#prof-code');
      const msg = $('#prof-code-msg');
      const remaining = teacherLockRemaining();
      if (remaining > 0) {
        if (msg) {
          msg.hidden = false;
          msg.textContent = ClioAuth.lockMessage(remaining);
        }
        return;
      }
      const btn = t.closest('#prof-login-btn');
      if (btn) btn.disabled = true;
      const ok = input && window.KleoLive ? await KleoLive.checkTeacherCode(input.value) : false;
      if (btn) btn.disabled = false;
      if (ok) {
        if (window.ClioAuth) { ClioAuth.lockReset(TEACHER_LOCK_KEY); ClioAuth.grantTeacher(); ClioAuth.storeTeacherCode(input.value.trim()); updateTeacherOnly(); }
        if (msg) msg.hidden = true;
        updateTeacherOnly();
        renderProjects();
        renderProf();
        if (afterLogin) {
          const next = afterLogin;
          afterLogin = null;
          if (next.screen === 'correction' || next.screen === 'messages' || next.screen === 'creation') go(next.screen + (next.arg ? '/' + next.arg : ''));
          else if (next.edit) openProjectEdit(next.edit);
          else if (next.texts) {
            editTexts = true;
            document.body.classList.add('is-editing-texts');
            go('library');
            setTimeout(() => document.getElementById('projects-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
          }
        }
      } else {
        const delay = window.ClioAuth ? ClioAuth.lockFail(TEACHER_LOCK_KEY) : 0;
        if (msg) {
          msg.hidden = false;
          msg.textContent = delay ? 'Code incorrect. ' + ClioAuth.lockMessage(delay) : 'Code incorrect.';
        }
        if (input) input.value = '';
        input?.select();
      }
      return;
    }
    if (t.closest('#prof-gate-btn')) {
      const g = KleoLive.gateState();
      const open = g.known ? g.open : true;
      const next = !open;
      if (!window.confirm(next ? 'Fermer l’accès au site pour les élèves ?' : 'Rouvrir l’accès au site ?')) return;
      const btn = $('#prof-gate-btn');
      const note = $('#prof-gate-note');
      if (btn) btn.disabled = true;
      if (note) note.textContent = 'Publication en cours…';
      KleoLive.publishGate(next, (err) => {
        if (btn) btn.disabled = false;
        if (err) toast('Publication impossible. Vérifiez la connexion.');
        else toast(next ? 'Accès fermé. Les élèves voient « Séance fermée ».' : 'Accès rouvert.');
        updateProfGate(KleoLive.gateState());
      });
      return;
    }
    if (t.closest('#prof-publish')) {
      const select = $('#prof-session');
      const s = state.sessions.find((x) => x.id === (select ? select.value : ''));
      if (!s) { toast('Aucune séance à publier.'); return; }
      const code = s.liveCode || KleoLive.randomCode();
      s.liveCode = code;
      save(true);
      const btn = $('#prof-publish');
      const old = btn ? btn.innerHTML : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Publication…'; }
      KleoLive.publishSession(s, code, (err) => {
        if (btn) { btn.disabled = false; btn.innerHTML = old; }
        if (err) { toast('Publication impossible. Vérifiez la connexion.'); return; }
        showPublishedQr(s);
        toast('Séance publiée. Le QR est prêt.');
      });
      return;
    }
    if (t.closest('#prof-copy')) {
      const link = t.closest('#prof-copy').dataset.link;
      if (!link) return;
      copyText(link).then(() => toast('Lien copié.')).catch(() => toast('Copie impossible.'));
      return;
    }
    if (t.closest('#prof-download')) {
      const canvas = $('#prof-qr canvas');
      const img = $('#prof-qr img');
      const url = img && img.src ? img.src : canvas ? canvas.toDataURL('image/png') : '';
      if (!url) { toast('Publiez d’abord une séance.'); return; }
      const code = ($('#prof-code-value')?.textContent || 'seance').trim();
      const a = document.createElement('a');
      a.href = url;
      a.download = `qr-kleo-${code}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('QR téléchargé.');
      return;
    }
    if (t.closest('#prof-logout')) {
      if (window.ClioAuth) ClioAuth.revokeTeacher();
      updateTeacherOnly();
      renderProf();
      toast('Déconnecté du panneau.');
      return;
    }
    if (t.closest('#prof-project-open')) {
      const project = (D.PROJECTS || [])[0];
      if (project) window.open(absoluteUrl(project.url), '_blank', 'noopener');
      return;
    }

    const example = t.closest('[data-open-viewer]');
    if (example) {
      const first = state.sessions[0];
      if (first) { state.currentId = first.id; openViewer(0); }
      else { toast('Créez une séance pour commencer.'); go('import'); }
      return;
    }

    const openS = t.closest('[data-open-session]');
    if (openS) {
      state.currentId = openS.dataset.openSession;
      state.pageIndex = 0;
      state.tab = 'content';
      closeModal();
      go('editor');
      return;
    }

    const play = t.closest('[data-play]');
    if (play) { state.currentId = play.dataset.play; closeModal(); openViewer(0); return; }

    const menu = t.closest('[data-menu]');
    if (menu) { openModal('menu', menu.dataset.menu); return; }

    const dup = t.closest('[data-dup]');
    if (dup) {
      const src = state.sessions.find((x) => x.id === dup.dataset.dup);
      if (!src) return;
      const copy = D.clone(src);
      copy.id = D.uid('s');
      copy.title = `${src.title} (copie)`;
      copy.createdAt = D.now();
      copy.updatedAt = D.now();
      copy.pages = copy.pages.map((p) => ({ ...p, id: D.uid('p') }));
      state.sessions.push(copy);
      save(true);
      closeModal();
      renderLibrary();
      toast('Séance dupliquée.');
      return;
    }

    const del = t.closest('[data-del]');
    if (del) {
      const s = state.sessions.find((x) => x.id === del.dataset.del);
      if (!s) return;
      if (!window.confirm(`Supprimer « ${s.title} » ? Cette action est définitive.`)) return;
      state.sessions = state.sessions.filter((x) => x.id !== s.id);
      if (state.currentId === s.id) state.currentId = state.sessions[0]?.id || null;
      save(true);
      closeModal();
      renderLibrary();
      toast('Séance supprimée.');
      return;
    }

    const exp = t.closest('[data-export-session]');
    if (exp) {
      const s = state.sessions.find((x) => x.id === exp.dataset.exportSession);
      if (s) { download(`${slug(s.title)}.json`, JSON.stringify(s, null, 2)); toast('Fichier téléchargé.'); }
      return;
    }

    if (t.closest('[data-export-json]')) {
      const s = session();
      if (s) { download(`${slug(s.title)}.json`, JSON.stringify(s, null, 2)); toast('Fichier téléchargé.'); }
      return;
    }

    if (t.closest('[data-copy-link]')) {
      const s = session();
      if (!s) return;
      copyText(shareURL(s)).then(() => toast('Lien copié.')).catch(() => toast('Copie impossible — sélectionnez le lien.'));
      return;
    }

    if (t.closest('[data-open-share]')) {
      const s = session();
      if (s) window.open(shareURL(s), '_blank', 'noopener');
      return;
    }

    if (t.closest('#import-json-btn')) { $('#import-json-input').click(); return; }

    if (t.closest('#generate-btn')) {
      state.importOpts.title = ($('#session-title')?.value || '').trim();
      createFromImport(false);
      return;
    }
    if (t.closest('#blank-session')) {
      state.importOpts.title = ($('#session-title')?.value || '').trim();
      createFromImport(true);
      return;
    }

    if (t.closest('#dropzone')) { $('#file-input').click(); return; }
    if (t.closest('#link-add')) {
      const input = $('#link-input');
      const v = input.value.trim();
      if (!v) { toast('Collez d’abord un lien.'); input.focus(); return; }
      state.importFiles.push({ name: v.replace(/^https?:\/\//, '').slice(0, 56), meta: 'Lien · joint', type: 'link', size: 0 });
      input.value = '';
      renderFiles();
      return;
    }
    const rm = t.closest('[data-remove-file]');
    if (rm) { state.importFiles.splice(Number(rm.dataset.removeFile), 1); renderFiles(); return; }

    if (t.closest('[data-close-modal]')) { closeModal(); return; }
    if (t.closest('.modal-root[data-backdrop]') && !t.closest('.modal')) { closeModal(); return; }

    if (t.closest('[data-save-session]')) {
      const s = session();
      if (s) {
        $$('[data-session-field]').forEach((el) => { s[el.dataset.sessionField] = el.dataset.sessionField === 'duration' ? Number(el.value) || 55 : el.value; });
        save(true);
        closeModal();
        renderEditor(true);
        toast('Réglages enregistrés.');
      }
      return;
    }

    if (t.closest('[data-modal]')) { openModal(t.closest('[data-modal]').dataset.modal); return; }

    /* Éditeur */
    const edPage = t.closest('[data-editor-page]');
    if (edPage) { selectPage(Number(edPage.dataset.editorPage)); return; }

    if (t.closest('#add-page-btn') || t.closest('#mobile-blocks')) { openModal('add-page'); return; }
    const addPage = t.closest('[data-add-page]');
    if (addPage) {
      const s = session();
      if (!s) return;
      const p = D.createPage(addPage.dataset.addPage);
      s.pages.splice(state.pageIndex + 1, 0, p);
      state.pageIndex += 1;
      state.tab = 'content';
      save(true);
      closeModal();
      renderEditor(true);
      toast('Page ajoutée.');
      return;
    }

    if (t.closest('[data-tab]')) {
      state.tab = t.closest('[data-tab]').dataset.tab;
      renderInspector();
      return;
    }

    if (t.closest('[data-page-up]') || t.closest('[data-page-down]')) {
      const s = session();
      const dir = t.closest('[data-page-up]') ? -1 : 1;
      const j = state.pageIndex + dir;
      if (j < 0 || j >= s.pages.length) return;
      [s.pages[state.pageIndex], s.pages[j]] = [s.pages[j], s.pages[state.pageIndex]];
      state.pageIndex = j;
      save(true); renderEditor(true);
      return;
    }
    if (t.closest('[data-page-dup]')) {
      const s = session();
      const copy = D.clone(s.pages[state.pageIndex]);
      copy.id = D.uid('p');
      copy.name = `${copy.name} (copie)`;
      s.pages.splice(state.pageIndex + 1, 0, copy);
      state.pageIndex += 1;
      save(true); renderEditor(true);
      toast('Page dupliquée.');
      return;
    }
    if (t.closest('[data-page-del]')) {
      const s = session();
      if (s.pages.length <= 1) { toast('Une séance doit garder au moins une page.'); return; }
      if (!window.confirm(`Supprimer la page « ${page().name} » ?`)) return;
      s.pages.splice(state.pageIndex, 1);
      state.pageIndex = Math.max(0, state.pageIndex - 1);
      save(true); renderEditor(true);
      toast('Page supprimée.');
      return;
    }

    const listAdd = t.closest('[data-list-add]');
    if (listAdd) {
      const p = page();
      const key = listAdd.dataset.listAdd;
      const schema = D.SCHEMAS[p.kind];
      const def = schema.lists.find((l) => l.key === key);
      p.data[key] = p.data[key] || [];
      const item = {};
      (def.fields || []).forEach((f) => { item[f.k] = ''; });
      if (key === 'places') { const pos = D.DEFAULT_PLACES[p.data[key].length % D.DEFAULT_PLACES.length]; item.x = pos[0]; item.y = pos[1]; item.name = 'Nouveau lieu'; }
      p.data[key].push(item);
      save(true); renderEditor(true);
      return;
    }
    const listDel = t.closest('[data-list-del]');
    if (listDel) {
      const p = page();
      p.data[listDel.dataset.listDel].splice(Number(listDel.dataset.idx), 1);
      save(true); renderEditor(true);
      return;
    }
    const listUp = t.closest('[data-list-up]');
    const listDown = t.closest('[data-list-down]');
    if (listUp || listDown) {
      const el = listUp || listDown;
      const p = page();
      const arr = p.data[el.dataset.listUp || el.dataset.listDown];
      const i = Number(el.dataset.idx);
      const j = listUp ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      save(true); renderEditor(true);
      return;
    }

    /* Quiz builder */
    if (t.closest('[data-q-add]') || t.closest('[data-q-add-tf]')) {
      const p = page();
      p.data.questions = p.data.questions || [];
      const tf = !!t.closest('[data-q-add-tf]');
      p.data.questions.push(tf
        ? { q: 'Vrai ou faux ?', options: ['Vrai', 'Faux'], correct: 0, good: 'Bonne réponse.', bad: 'Ce n’est pas la bonne réponse.' }
        : { q: 'Nouvelle question', options: ['La bonne réponse', 'Une autre réponse', 'Une troisième réponse'], correct: 0, good: 'Bonne réponse !', bad: 'Ce n’est pas la bonne réponse.' });
      save(true); renderEditor(true);
      return;
    }
    const qDel = t.closest('[data-q-del]');
    if (qDel) {
      const p = page();
      const i = Number(qDel.dataset.qDel);
      if (p.data.questions.length <= 1) { toast('Gardez au moins une question, ou supprimez la page.'); return; }
      p.data.questions.splice(i, 1);
      save(true); renderEditor(true);
      return;
    }
    const qUp = t.closest('[data-q-up]');
    const qDown = t.closest('[data-q-down]');
    if (qUp || qDown) {
      const el = qUp || qDown;
      const i = Number(el.dataset.qUp ?? el.dataset.qDown);
      const j = qUp ? i - 1 : i + 1;
      const p = page();
      if (j < 0 || j >= p.data.questions.length) return;
      [p.data.questions[i], p.data.questions[j]] = [p.data.questions[j], p.data.questions[i]];
      save(true); renderEditor(true);
      return;
    }
    const qOptAdd = t.closest('[data-qopt-add]');
    if (qOptAdd) {
      const p = page();
      const q = p.data.questions[Number(qOptAdd.dataset.qoptAdd)];
      q.options = q.options || [];
      q.options.push(`Réponse ${q.options.length + 1}`);
      save(true); renderEditor(true);
      return;
    }
    const qOptDel = t.closest('[data-qopt-del]');
    if (qOptDel) {
      const p = page();
      const q = p.data.questions[Number(qOptDel.dataset.qoptDel)];
      if (q.options.length <= 2) { toast('Une question doit garder au moins deux réponses.'); return; }
      q.options.splice(Number(qOptDel.dataset.oi), 1);
      if (q.correct >= q.options.length) q.correct = 0;
      save(true); renderEditor(true);
      return;
    }

    /* Mode séance */
    if (t.closest('[data-viewer-close]')) { closeViewer(); return; }
    const stepEl = t.closest('[data-step]');
    if (stepEl) { step(Number(stepEl.dataset.step)); return; }
    const dot = t.closest('[data-dot]');
    if (dot) { setViewerPage(Number(dot.dataset.dot)); history.replaceState(null, '', '#/viewer/' + dot.dataset.dot); return; }
    const goto = t.closest('[data-page-goto]');
    if (goto) {
      if (state.viewer) { setViewerPage(Number(goto.dataset.pageGoto)); history.replaceState(null, '', '#/viewer/' + goto.dataset.pageGoto); closeDrawer(); }
      else { selectPage(Number(goto.dataset.pageGoto)); go('editor'); }
      return;
    }
    const synthQuiz = t.closest('[data-synth-quiz]');
    if (synthQuiz) {
      const idx = Number(synthQuiz.dataset.synthQuiz);
      if (idx >= 0) { const p = viewerSession().pages[idx]; state.quizStates[p.id] = { index: 0, answers: {}, done: false }; paintQuiz(p); setViewerPage(idx); history.replaceState(null, '', '#/viewer/' + idx); }
      return;
    }
    const synth = t.closest('[data-synth]');
    if (synth) {
      const s = viewerSession();
      const label = (s.pages[state.viewerPage].data.links || [])[Number(synth.dataset.synth)] || '';
      if (/quiz/i.test(label)) { const idx = s.pages.findIndex((p) => p.kind === 'quiz'); if (idx >= 0) setViewerPage(idx); }
      else if (/début|debut/i.test(label)) setViewerPage(0);
      else if (/partager/i.test(label)) openModal('publish');
      else toast('Fiche de révision : à ajouter dans une prochaine version.');
      return;
    }

    const event = t.closest('[data-event]');
    if (event) {
      const frame = event.closest('.slide-frame');
      const p = viewerSession().pages[Number(frame.dataset.frame)];
      const idx = Number(event.dataset.event);
      frame.querySelector('[data-tl-detail]').innerHTML = S.eventDetailHTML(p.data.events[idx]);
      frame.querySelectorAll('.tl-event').forEach((b, k) => { b.classList.toggle('is-on', k === idx); b.setAttribute('aria-pressed', String(k === idx)); });
      return;
    }
    const place = t.closest('[data-place]');
    if (place) {
      const frame = place.closest('.slide-frame');
      const p = viewerSession().pages[Number(frame.dataset.frame)];
      const idx = Number(place.dataset.place);
      const card = frame.querySelector('[data-place-card]');
      card.innerHTML = S.placeCardHTML(p.data.places[idx], idx);
      card.dataset.num = pad(idx + 1);
      frame.querySelectorAll('.map-pin').forEach((g, k) => g.classList.toggle('is-on', k === idx));
      frame.querySelectorAll('.place-chip').forEach((b, k) => { b.classList.toggle('is-on', k === idx); b.setAttribute('aria-pressed', String(k === idx)); });
      return;
    }
    const flip = t.closest('[data-flip]');
    if (flip) { flip.classList.toggle('is-flipped'); flip.setAttribute('aria-pressed', String(flip.classList.contains('is-flipped'))); return; }

    const qOpt = t.closest('[data-quiz-opt]');
    if (qOpt) {
      const area = qOpt.closest('[data-quiz-area]');
      const p = viewerSession().pages.find((x) => x.id === area.dataset.pageId) || viewerSession().pages[state.viewerPage];
      const qs = state.quizStates[p.id];
      if (!qs || qs.done) return;
      if (qs.answers[qs.index] !== undefined) return;
      qs.answers[qs.index] = Number(qOpt.dataset.quizOpt);
      paintQuiz(p);
      return;
    }
    const qNext = t.closest('[data-quiz-next]');
    if (qNext) {
      const area = qNext.closest('[data-quiz-area]');
      const p = viewerSession().pages.find((x) => x.id === area.dataset.pageId) || viewerSession().pages[state.viewerPage];
      const qs = state.quizStates[p.id];
      if (!qs || qs.answers[qs.index] === undefined) return;
      if (qs.index < (p.data.questions || []).length - 1) qs.index += 1;
      else qs.done = true;
      paintQuiz(p);
      return;
    }
    if (t.closest('[data-quiz-restart]')) {
      const area = t.closest('[data-quiz-area]');
      const p = viewerSession().pages.find((x) => x.id === area.dataset.pageId) || viewerSession().pages[state.viewerPage];
      state.quizStates[p.id] = { index: 0, answers: {}, done: false };
      paintQuiz(p);
      return;
    }

    if (t.closest('[data-drawer="summary"]')) { openDrawer('summary'); return; }
    if (t.closest('[data-close-drawer]')) { closeDrawer(); return; }
    if (t.closest('#drawer-scrim')) { closeDrawer(); return; }

    if (t.closest('#fullscreen-btn')) {
      const el = document.documentElement;
      const fs = el.requestFullscreen || el.webkitRequestFullscreen;
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (!document.fullscreenElement && !document.webkitFullscreenElement) fs?.call(el);
      else exit?.call(document);
      return;
    }
    if (t.closest('#timer-btn')) { toggleTimer(); return; }

    if (t.closest('#present-btn') || t.closest('#canvas-present')) {
      openViewer(state.pageIndex);
      return;
    }
    if (t.closest('#edit-page-btn')) { openInspector(); return; }
    if (t.closest('#inspector-close') || t.closest('#inspector-scrim')) { closeInspector(); return; }

    if (t.closest('[data-toggle]')) { const c = t.closest('[data-toggle]'); c.classList.toggle('is-on'); return; }
    const seg = t.closest('.segmented button');
    if (seg) {
      $$('button', seg.parentElement).forEach((b) => b.classList.remove('is-on'));
      seg.classList.add('is-on');
      const wrapp = seg.closest('[data-seg]');
      if (wrapp) {
        if (wrapp.dataset.seg === 'subject') state.importOpts.subject = seg.dataset.value;
        if (wrapp.dataset.seg === 'duration') state.importOpts.duration = Number(seg.dataset.value);
      }
      return;
    }

    const filter = t.closest('[data-filter]');
    if (filter) {
      const label = filter.textContent.trim().toLowerCase();
      state.libraryFilter = label.startsWith('hist') ? 'histoire' : label.startsWith('géo') || label.startsWith('geo') ? 'geo' : label.startsWith('emc') ? 'emc' : 'all';
      $$('[data-filter]').forEach((c) => c.classList.toggle('is-on', c === filter));
      applyLibraryFilter();
      return;
    }

    const soon = t.closest('[data-soon]');
    if (soon) { e.preventDefault(); toast(soon.dataset.soon + ' — à venir.'); return; }

    const toastEl = t.closest('[data-toast]');
    if (toastEl) { toast(toastEl.dataset.toast); }
  });

  /* Saisie dans l'éditeur */
  document.addEventListener('input', (e) => {
    const el = e.target;
    const s = session();
    const p = page();
    if (s && p) {
      if (el.matches('[data-field]')) {
        setPath(p.data, el.dataset.field, el.dataset.split ? splitValue(el.value, el.dataset.split) : el.value);
        refreshAfterEdit();
      } else if (el.matches('[data-list]')) {
        const arr = p.data[el.dataset.list];
        if (arr && arr[Number(el.dataset.idx)]) {
          const v = el.dataset.split ? splitValue(el.value, el.dataset.split) : el.value;
          arr[Number(el.dataset.idx)][el.dataset.ki] = v;
          refreshAfterEdit();
        }
      } else if (el.matches('[data-page-field]')) {
        const k = el.dataset.pageField;
        p[k] = k === 'minutes' ? Number(el.value) || 0 : el.value;
        refreshAfterEdit();
      } else if (el.matches('[data-q="q"]')) {
        p.data.questions[Number(el.dataset.qi)].q = el.value;
        refreshAfterEdit();
      } else if (el.matches('[data-qopt]')) {
        p.data.questions[Number(el.dataset.qi)].options[Number(el.dataset.qopt)] = el.value;
        refreshAfterEdit();
      } else if (el.matches('[data-qgood]')) {
        p.data.questions[Number(el.dataset.qgood)].good = el.value;
        refreshAfterEdit();
      } else if (el.matches('[data-qbad]')) {
        p.data.questions[Number(el.dataset.qbad)].bad = el.value;
        refreshAfterEdit();
      }
    }
    if (el.matches('#session-title')) { state.importOpts.title = el.value; }
    if (el.matches('.search input')) applyLibraryFilter();
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const s = session();
    const p = page();
    if (s && p) {
      if (el.matches('[data-qcorrect]')) {
        p.data.questions[Number(el.dataset.qcorrect)].correct = Number(el.value);
        refreshAfterEdit();
      }
      if (el.matches('[data-session-field]')) {
        s[el.dataset.sessionField] = el.dataset.sessionField === 'duration' ? Number(el.value) || 55 : el.value;
        if (el.dataset.sessionField === 'subject') renderEditor(true);
      }
    }
    if (el.id === 'file-input') { addImportFiles(el.files); el.value = ''; }
    if (el.id === 'opt-quiz') updateEstimate();
    if (el.id === 'prof-session') showPublishedQr(state.sessions.find((s) => s.id === el.value));
    if (el.id === 'level') { state.importOpts.level = el.value; }
    if (el.id === 'import-json-input') {
      const f = el.files && el.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          const list = Array.isArray(data) ? data : [data];
          list.forEach((x) => { if (x && Array.isArray(x.pages) && x.pages.length) { x.id = D.uid('s'); x.updatedAt = D.now(); state.sessions.push(x); } });
          save(true); renderLibrary(); toast(`${list.length} séance(s) importée(s).`);
        } catch (err) { toast('Fichier illisible : ce n’est pas un export HG-EMC SANCHEZ.'); }
      };
      reader.readAsText(f);
      el.value = '';
    }
    if (el.matches('[data-deposit-input]')) {
      const f = el.files && el.files[0];
      if (!f) return;
      const drop = el.closest('[data-drop]');
      drop.classList.add('is-done');
      drop.innerHTML = `<span class="big-ico" style="background:var(--ok)"><svg class="ico"><use href="#i-check"/></svg></span><strong>Travail déposé</strong><small>${esc(f.name)}</small>`;
      toast('Devoir déposé (démo : rien n’est envoyé).');
    }
  });

  /* Drag & drop import */
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) => dz?.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz?.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('is-over'); }));
  dz?.addEventListener('drop', (e) => addImportFiles(e.dataTransfer.files));
  dz?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file-input').click(); } });

  /* Dépôt devoir */
  document.addEventListener('dragover', (e) => { const d = e.target.closest('[data-drop]'); if (d) { e.preventDefault(); d.classList.add('is-over'); } });
  document.addEventListener('drop', (e) => {
    const d = e.target.closest('[data-drop]');
    if (!d) return;
    e.preventDefault(); d.classList.remove('is-over');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) { d.classList.add('is-done'); d.innerHTML = `<span class="big-ico" style="background:var(--ok)"><svg class="ico"><use href="#i-check"/></svg></span><strong>${esc(f.name)}</strong><small>Travail déposé.</small>`; }
  });

  /* Timer */
  function toggleTimer() {
    const btn = $('#timer-btn');
    if (state.timer) { clearInterval(state.timer); state.timer = null; btn.textContent = 'Reprendre'; return; }
    btn.textContent = 'Pause';
    state.timer = setInterval(() => {
      state.seconds += 1;
      const m = Math.floor(state.seconds / 60), s = state.seconds % 60;
      $('#notes-time').textContent = `${pad(m)}:${pad(s)}`;
    }, 1000);
  }

  /* Clavier */
  document.addEventListener('paste', (e) => {
    if (!e.target.closest || !e.target.closest('.tf-text[contenteditable]')) return;
    e.preventDefault();
    const plain = (e.clipboardData || window.clipboardData)?.getData('text') || '';
    document.execCommand('insertText', false, plain);
  });

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"]')) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return;
    }
    const tfText = e.target.closest && e.target.closest('.tf-text[contenteditable]');
    if (tfText) {
      const holder = tfText.closest('.tf-editable');
      if (e.key === 'Escape') { e.preventDefault(); commitTfEdit(holder, '', false); return; }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        commitTfEdit(holder, holder.querySelector('[data-tf-ok]')?.dataset.tfOk || '', true);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (!$('#qr-screen')?.hidden) { closeQrScreen(); return; }
      if ($('#modal-root').children.length) { closeModal(); return; }
      if (!$('#drawer-scrim').hidden) { closeDrawer(); return; }
      if ($('#editor-inspector')?.classList.contains('is-open')) { closeInspector(); return; }
      if (state.viewer) closeViewer();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); go('prof'); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('.search input')?.focus(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(true); toast('Séance enregistrée.'); return; }
    if (e.target.id === 'prof-code' && e.key === 'Enter') { e.preventDefault(); $('#prof-login-btn')?.click(); return; }
    if (!state.viewer) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    if (e.key === 'Home') setViewerPage(0);
    if (e.key === 'End') setViewerPage(viewerSession().pages.length - 1);
  });

  /* Swipe */
  const deckWrap = $('#deck-wrap');
  let tx = 0, ty = 0, touching = false;
  deckWrap?.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    tx = e.touches[0].clientX; ty = e.touches[0].clientY; touching = true;
  }, { passive: true });
  deckWrap?.addEventListener('touchend', (e) => {
    if (!touching) return;
    touching = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  window.addEventListener('hashchange', route);

  /* ------------------------------------------------------------
     Démarrage
     ------------------------------------------------------------ */
  function scheduleTextsPublish() {
    clearTimeout(textsTimer);
    textsTimer = setTimeout(() => {
      if (!window.KleoLive) return;
      KleoLive.publishTexts(textOverrides, (err) => {
        if (err) toast('Enregistrement des textes impossible.');
      });
    }, 800);
  }



  if (window.KleoLive) {
    KleoLive.onGate((g) => {
      updateProfGate(g);
      renderProfProjects();
      renderStudentPanel();
      const json = JSON.stringify(g.texts || {});
      if (json !== lastTextsJson) {
        lastTextsJson = json;
        if (!editTexts && !editTextsFor) {
          textOverrides = { ...textOverrides, ...cleanTextOverrides(g.texts || {}) };
          saveTextOverrides();
        }
      }
      if (LIBRARY_ONLY && !editTexts && !editTextsFor) renderProjects();
    });
  }

  loadTextOverrides();
  updateTeacherOnly();
  /* Page d'accueil reservee a lou et son pere : code professeur une
     seule fois a l'ouverture. Les eleves passent par leur lien de
     classe (?classe=...) ou le lien de l'experience, sans cette fenetre. */
  (function startCode() {
    const box = document.getElementById('start-code');
    const studentLink = /[?&]classe=/.test(location.search) || /^#\/ouvrir\//.test(location.hash);
    if (!box || teacherAuthed() || studentLink) return;
    box.hidden = false;
    const input = document.getElementById('start-code-input');
    const err = document.getElementById('start-code-err');
    setTimeout(() => input && input.focus(), 300);
    async function submit() {
      const ok = input && window.KleoLive ? await KleoLive.checkTeacherCode(input.value) : false;
      if (ok) {
        if (window.ClioAuth) { ClioAuth.lockReset(TEACHER_LOCK_KEY); ClioAuth.grantTeacher(); ClioAuth.storeTeacherCode(input.value.trim()); }
        updateTeacherOnly(); renderProjects(); box.hidden = true;
      } else if (err) err.hidden = false;
    }
    document.getElementById('start-code-btn')?.addEventListener('click', submit);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  })();
  loadSettings();
  applySettings();
  bindSettings();
  renderLibrary();
  renderFiles();
  route();
  window.addEventListener('beforeunload', () => { state.genTimers.forEach(clearTimeout); });
})();
