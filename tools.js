/* ============================================================
   HG-EMC SANCHEZ — Outils de la classe
   Journal (une de presse) et cartes interactives.
   Tout fonctionne sur l'appareil, sans serveur.
   ============================================================ */
window.KleoTools = (() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const uid = (p = 'b') => p + '_' + Math.random().toString(36).slice(2, 9);
  const D = () => window.KleoData || { PROJECTS: [] };

  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2400);
  }

  function readStore(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  }
  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { toast('Stockage local indisponible : exporte ton travail.'); return false; }
  }
  function download(name, text, type = 'text/html;charset=utf-8') {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function projectById(id) {
    return (D().PROJECTS || []).find((p) => p.id === id) || null;
  }
  function parseArg(arg) {
    const raw = String(arg || '');
    const [id, qs] = raw.split('?');
    const params = new URLSearchParams(qs || '');
    let retour = params.get('retour') || '';
    try {
      const q = new URLSearchParams(location.search);
      if (!retour) retour = q.get('retour') || '';
    } catch (e) {}
    return { id: id || '', retour };
  }

  /* ============================================================
     Planisphère : décodage TopoJSON (Natural Earth 110m)
     ============================================================ */
  let WORLD_PATHS = null;
  function worldPaths() {
    if (WORLD_PATHS) return WORLD_PATHS;
    const topo = window.KleoWorld;
    if (!topo) { WORLD_PATHS = []; return WORLD_PATHS; }
    const tr = topo.transform || { scale: [1, 1], translate: [0, 0] };
    const sx = tr.scale[0];
    const sy = tr.scale[1];
    const tx = tr.translate[0];
    const ty = tr.translate[1];
    const arcs = (topo.arcs || []).map((arc) => {
      let x = 0;
      let y = 0;
      return arc.map(([dx, dy]) => {
        x += dx; y += dy;
        return [x * sx + tx, y * sy + ty];
      });
    });
    const arcPoints = (i) => {
      const reversed = i < 0;
      const pts = arcs[reversed ? ~i : i] || [];
      return reversed ? pts.slice().reverse() : pts;
    };
    const toXY = (lon, lat) => [
      (lon + 180) / 360 * 1000,
      (90 - lat) / 180 * 500 + 10
    ];
    const ringD = (ring) => {
      let out = '';
      ring.forEach((idx, k) => {
        const pts = arcPoints(idx);
        for (let i = k === 0 ? 0 : 1; i < pts.length; i += 1) {
          const [x, y] = toXY(pts[i][0], pts[i][1]);
          out += (out ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
        }
      });
      return out ? out + 'Z' : '';
    };
    const geomD = (geom) => {
      if (!geom || !geom.arcs) return '';
      if (geom.type === 'Polygon') return geom.arcs.map(ringD).join(' ');
      if (geom.type === 'MultiPolygon') {
        return geom.arcs.map((poly) => poly.map(ringD).join(' ')).join(' ');
      }
      return '';
    };
    const objs = topo.objects || {};
    const coll = objs.countries || objs.land;
    WORLD_PATHS = coll && coll.geometries
      ? coll.geometries.map((g) => ({ d: geomD(g), name: (g.properties && g.properties.name) || '' })).filter((o) => o.d)
      : [];
    return WORLD_PATHS;
  }

  /* ============================================================
     JOURNAL
     ============================================================ */
  const J_KEY = 'clio.journal.v1.';
  const J_BGS = [
    { id: 'press', name: 'Quotidien' },
    { id: 'broadsheet', name: 'Grand format' },
    { id: 'magazine', name: 'Magazine' },
    { id: 'ivory', name: 'Ivoire' },
    { id: 'sepia', name: 'Sépia' },
    { id: 'grid', name: 'Cahier' },
    { id: 'sport', name: 'Sport' },
    { id: 'culture', name: 'Culture' },
    { id: 'mono', name: 'Noir & blanc' },
    { id: 'blueprint', name: 'Plan' }
  ];
  const J_PRESETS = {
    masthead: { size: 54, font: 'display', weight: 700, align: 'center', uppercase: true, line: .92, spacing: -1.5, italic: false },
    kicker: { size: 10, font: 'ui', weight: 700, align: 'left', uppercase: true, line: 1.2, spacing: 2, italic: false },
    headline: { size: 34, font: 'display', weight: 700, align: 'left', uppercase: false, line: .98, spacing: -.5, italic: false },
    deck: { size: 14, font: 'display', weight: 400, align: 'left', uppercase: false, line: 1.3, spacing: 0, italic: true },
    body: { size: 10.5, font: 'ui', weight: 400, align: 'left', uppercase: false, line: 1.45, spacing: 0, italic: false },
    caption: { size: 8.5, font: 'ui', weight: 500, align: 'left', uppercase: false, line: 1.3, spacing: 0, italic: true },
    byline: { size: 8.5, font: 'ui', weight: 700, align: 'left', uppercase: true, line: 1.2, spacing: 1, italic: false },
    quote: { size: 17, font: 'display', weight: 400, align: 'left', uppercase: false, line: 1.2, spacing: 0, italic: true }
  };
  const J_TEXTS = {
    masthead: 'LA GAZETTE',
    kicker: 'Édition spéciale',
    headline: 'À la une',
    deck: 'Le récit de la classe, en trois colonnes et une grande photo.',
    body: 'Écrivez ici votre article. Double-cliquez pour modifier le texte. Ajoutez des images, déplacez-les, changez le fond du journal : tout se règle dans le panneau de gauche.',
    caption: 'Légende de la photographie.',
    byline: 'Par la classe · HG-EMC SANCHEZ',
    quote: '« Une phrase que l’on retient. »'
  };
  const J = { doc: null, docId: 'libre', project: null, retour: '', selected: null, drag: null, saveTimer: 0 };
  const J_HISTORY = [];
  function jSnapshot() {
    if (!J.doc) return;
    J_HISTORY.push(JSON.stringify(J.doc));
    if (J_HISTORY.length > 50) J_HISTORY.shift();
  }
  function jUndo() {
    const last = J_HISTORY.pop();
    if (!last) { toast('Rien à annuler.'); return; }
    try { J.doc = JSON.parse(last); } catch (e) { return; }
    J.selected = null;
    jSaveSoon();
    renderJournal();
  }

  function jBlock(preset, x, y, w, h) {
    const p = J_PRESETS[preset] || J_PRESETS.body;
    return {
      id: uid('t'), type: 'text', preset, x, y, w, h,
      text: J_TEXTS[preset] || 'Texte',
      size: p.size, font: p.font, weight: p.weight, align: p.align,
      uppercase: p.uppercase, line: p.line, spacing: p.spacing, italic: p.italic,
      color: '', columns: preset === 'body' ? 2 : 1, z: 2
    };
  }
  function jDefault(project) {
    const title = project ? project.title : 'Le journal de la classe';
    const blocks = [
      jBlock('masthead', 5, 3, 90, 12),
      { id: uid('s'), type: 'shape', shape: 'line', x: 5, y: 15.6, w: 90, h: .8, fill: '', color: '', z: 1 },
      jBlock('kicker', 5, 17.5, 50, 3),
      jBlock('headline', 5, 21, 55, 20),
      jBlock('deck', 5, 42.5, 52, 12),
      { id: uid('i'), type: 'image', src: '', x: 62, y: 20.5, w: 33, h: 30, fit: 'cover', radius: 0, opacity: 1, z: 2, caption: '' },
      jBlock('body', 5, 57, 34, 33),
      jBlock('body', 41, 57, 34, 33),
      jBlock('caption', 62, 51.5, 33, 5),
      jBlock('byline', 5, 93.5, 90, 3)
    ];
    blocks[3].text = title;
    blocks[2].text = project ? (project.subject === 'geo' ? 'Géographie · reportage' : 'Histoire · reportage') : 'Édition spéciale';
    blocks[4].text = project ? project.subtitle || project.description || J_TEXTS.deck : J_TEXTS.deck;
    return {
      id: J.docId, title: project ? 'Journal · ' + project.title : 'Journal de la classe',
      size: 'A4', orient: 'portrait', bg: 'press', blocks
    };
  }
  function jLoad() {
    const saved = readStore(J_KEY + J.docId, null);
    J.doc = saved && Array.isArray(saved.blocks) ? saved : jDefault(J.project);
    J.selected = null;
  }
  function jSaveNow() {
    if (!J.doc) return;
    writeStore(J_KEY + J.docId, J.doc);
    const el = $('#j-save-state');
    if (el) el.textContent = 'Enregistré sur cet appareil';
  }
  function jSaveSoon() {
    const el = $('#j-save-state');
    if (el) el.textContent = 'Enregistrement…';
    clearTimeout(J.saveTimer);
    J.saveTimer = setTimeout(jSaveNow, 500);
  }
  function jSelected() {
    return J.doc && J.selected ? J.doc.blocks.find((b) => b.id === J.selected) : null;
  }

  function jStyle(b) {
    const st = [
      'left:' + b.x + '%', 'top:' + b.y + '%', 'width:' + b.w + '%',
      'z-index:' + (b.z || 1)
    ];
    if (b.h) st.push((b.type === 'text' ? 'min-height:' : 'height:') + b.h + '%');
    if (b.type === 'text') {
      st.push('font-family:' + (b.font === 'display' ? 'var(--font-display)' : 'var(--font-ui)'));
      st.push('font-size:calc(' + b.size + ' * 0.13cqw)');
      st.push('font-weight:' + (b.weight || 400));
      st.push('font-style:' + (b.italic ? 'italic' : 'normal'));
      st.push('text-align:' + (b.align || 'left'));
      st.push('line-height:' + (b.line || 1.4));
      st.push('letter-spacing:' + (b.spacing || 0) + 'px');
      st.push('text-transform:' + (b.uppercase ? 'uppercase' : 'none'));
      st.push('--jt-cols:' + (b.columns || 1));
      if (b.color) st.push('color:' + b.color);
    }
    if (b.type === 'image' || b.type === 'shape') {
      if (b.radius) st.push('border-radius:' + b.radius + 'px');
      if (b.opacity != null && b.opacity !== 1) st.push('opacity:' + b.opacity);
    }
    if (b.type === 'shape') {
      st.push('background:' + (b.shape === 'line' ? 'var(--jt-rule)' : (b.fill || 'transparent')));
      if (b.color) st.push('border:1px solid ' + b.color);
    }
    return st.join(';');
  }

  function jBlockHTML(b) {
    const common = 'data-jblock="' + b.id + '" style="' + jStyle(b) + '"';
    const tools = '<div class="jt-block-tools">'
      + '<button type="button" data-jact="up" title="Avant-plan">↑</button>'
      + '<button type="button" data-jact="down" title="Arrière-plan">↓</button>'
      + '<button type="button" data-jact="dup" title="Dupliquer">⧉</button>'
      + '<button type="button" data-jact="del" title="Supprimer">×</button>'
      + '</div>';
    if (b.type === 'text') {
      return '<div class="jt-block jt-text" ' + common + '>'
        + '<div class="jt-grip" data-jgrip title="Déplacer">⠿</div>'
        + '<div class="jt-text-inner" contenteditable="true" spellcheck="false">' + esc(b.text) + '</div>'
        + tools
        + '<div class="jt-resize" data-jresize title="Redimensionner"></div>'
        + '</div>';
    }
    if (b.type === 'image') {
      return '<div class="jt-block jt-image" ' + common + '>'
        + '<div class="jt-grip" data-jgrip title="Déplacer">⠿</div>'
        + (b.src ? '<img src="' + esc(b.src) + '" alt="" draggable="false">' : '<div class="jt-image-empty">Cliquez pour choisir une image</div>')
        + tools
        + '<div class="jt-resize" data-jresize title="Redimensionner"></div>'
        + '</div>';
    }
    return '<div class="jt-block jt-shape jt-shape-' + (b.shape || 'rect') + '" ' + common + '>'
      + '<div class="jt-grip" data-jgrip title="Déplacer">⠿</div>'
      + tools
      + '<div class="jt-resize" data-jresize title="Redimensionner"></div>'
      + '</div>';
  }

  function jPageClass(doc) {
    return 'jt-page bg-' + (doc.bg || 'press');
  }

  function renderJournal() {
    const old = $('#journal-root');
    if (!old) return;
    const root = old.cloneNode(false);
    old.replaceWith(root);
    const doc = J.doc;
    root.innerHTML = ''
      + '<div class="tool-shell">'
      + '<aside class="tool-side">'
      + '<header class="tool-side-head">'
      + '<p class="crumb">Outils / Journal</p>'
      + '<h1>' + esc(doc.title) + '</h1>'
      + '<p class="meta">Compose une une de journal : fonds, images, manchette, colonnes. Tout est enregistré sur cet appareil.</p>'
      + '<div class="tool-bar">'
      + '<button class="btn btn-primary btn-sm" data-jact="save">Enregistrer</button>'
      + '<button class="btn btn-ghost btn-sm" data-jact="export">Exporter</button>'
      + '<button class="btn btn-ghost btn-sm" data-jact="print">Imprimer</button>'
      + '<button class="btn btn-ghost btn-sm" data-jact="new">Nouveau</button>'
      + '<button class="btn btn-ghost btn-sm" data-jact="undo">Annuler</button>'
      + '</div>'
      + '</header>'
      + '<div class="tool-group"><h2>Fond du journal</h2><div class="jt-bgs">'
      + J_BGS.map((bg) => '<button type="button" class="jt-bg bg-' + bg.id + (doc.bg === bg.id ? ' is-on' : '') + '" data-jbg="' + bg.id + '"><span>' + bg.name + '</span></button>').join('')
      + '</div></div>'
      + '<div class="tool-group"><h2>Ajouter</h2><div class="tool-grid">'
      + '<button class="tool-btn" data-jadd="masthead"><b>Manchette</b><small>Le titre du journal</small></button>'
      + '<button class="tool-btn" data-jadd="kicker"><b>Surtitre</b><small>Rubrique</small></button>'
      + '<button class="tool-btn" data-jadd="headline"><b>Titre</b><small>À la une</small></button>'
      + '<button class="tool-btn" data-jadd="deck"><b>Chapô</b><small>Accroche</small></button>'
      + '<button class="tool-btn" data-jadd="body"><b>Article</b><small>Texte en colonnes</small></button>'
      + '<button class="tool-btn" data-jadd="caption"><b>Légende</b><small>Sous la photo</small></button>'
      + '<button class="tool-btn" data-jadd="byline"><b>Signature</b><small>Auteur</small></button>'
      + '<button class="tool-btn" data-jadd="quote"><b>Citation</b><small>Grande phrase</small></button>'
      + '<button class="tool-btn" data-jadd="image"><b>Image</b><small>Photo ou dessin</small></button>'
      + '<button class="tool-btn" data-jadd="line"><b>Filet</b><small>Séparateur</small></button>'
      + '<button class="tool-btn" data-jadd="box"><b>Encadré</b><small>Bloc couleur</small></button>'
      + '</div><input type="file" id="j-image-input" accept="image/*" hidden></div>'
      + '<div class="tool-group" id="j-inspector"></div>'
      + '<div class="tool-group"><h2>Format</h2>'
      + '<div class="tool-row"><label>Page<select data-jdoc="size"><option value="A4"' + (doc.size === 'A4' ? ' selected' : '') + '>A4</option><option value="A3"' + (doc.size === 'A3' ? ' selected' : '') + '>A3</option></select></label>'
      + '<label>Orientation<select data-jdoc="orient"><option value="portrait"' + (doc.orient === 'portrait' ? ' selected' : '') + '>Portrait</option><option value="landscape"' + (doc.orient === 'landscape' ? ' selected' : '') + '>Paysage</option></select></label></div>'
      + '</div>'
      + '<div class="tool-group"><h2>Modèles</h2><div class="tool-grid">'
      + '<button class="tool-btn" data-jtemplate="une"><b>La une</b><small>Grand titre + photo</small></button>'
      + '<button class="tool-btn" data-jtemplate="magazine"><b>Magazine</b><small>Photo pleine page</small></button>'
      + '<button class="tool-btn" data-jtemplate="reportage"><b>Reportage</b><small>Trois colonnes</small></button>'
      + '<button class="tool-btn" data-jtemplate="clair"><b>Clair</b><small>Sobre et lisible</small></button>'
      + '</div></div>'
      + (J.retour ? '<div class="tool-group"><a class="btn btn-ghost btn-sm" href="' + esc(J.retour) + '"><svg class="ico"><use href="#i-arrow-left"/></svg>Retour à l’activité</a></div>' : '')
      + '</aside>'
      + '<div class="tool-stage">'
      + '<div class="tool-stage-bar"><span>' + esc(doc.size + ' · ' + (doc.orient === 'portrait' ? 'portrait' : 'paysage')) + '</span><span id="j-save-state">Enregistré sur cet appareil</span></div>'
      + '<div class="jt-scroll"><div class="' + jPageClass(doc) + '" id="j-page" data-size="' + doc.size + '" data-orient="' + doc.orient + '">'
      + '<div class="jt-blocks" id="j-blocks">' + doc.blocks.map(jBlockHTML).join('') + '</div>'
      + '</div></div>'
      + '</div>'
      + '</div>';
    const selBlock = J.selected ? root.querySelector('[data-jblock="' + J.selected + '"]') : null;
    if (selBlock) selBlock.classList.add('is-on');
    renderJInspector();
    jBindSide();
    jBindPointer();
  }

  function renderJInspector() {
    const box = $('#j-inspector');
    if (!box) return;
    const b = jSelected();
    if (!b) {
      box.innerHTML = '<h2>Réglages</h2><p class="meta">Clique un bloc pour le régler : taille, couleur, colonnes, position.</p>';
      return;
    }
    if (b.type === 'text') {
      box.innerHTML = '<h2>Texte</h2>'
        + '<label class="tool-field">Style<select data-jset="preset">'
        + Object.keys(J_PRESETS).map((k) => '<option value="' + k + '"' + (b.preset === k ? ' selected' : '') + '>' + k + '</option>').join('')
        + '</select></label>'
        + '<div class="tool-row"><label>Taille<input type="range" min="7" max="80" step="1" data-jset="size" value="' + b.size + '"></label>'
        + '<label>Interligne<input type="range" min="0.85" max="2" step="0.05" data-jset="line" value="' + b.line + '"></label></div>'
        + '<div class="tool-row"><label>Colonnes<input type="range" min="1" max="4" step="1" data-jset="columns" value="' + (b.columns || 1) + '"></label>'
        + '<label>Approche<input type="range" min="-3" max="6" step="0.5" data-jset="spacing" value="' + (b.spacing || 0) + '"></label></div>'
        + '<div class="tool-checks"><label><input type="checkbox" data-jset="weight"' + (b.weight >= 600 ? ' checked' : '') + '> Gras</label>'
        + '<label><input type="checkbox" data-jset="italic"' + (b.italic ? ' checked' : '') + '> Italique</label>'
        + '<label><input type="checkbox" data-jset="uppercase"' + (b.uppercase ? ' checked' : '') + '> Capitales</label></div>'
        + '<div class="tool-row"><label>Alignement<select data-jset="align">'
        + ['left', 'center', 'right', 'justify'].map((a) => '<option value="' + a + '"' + (b.align === a ? ' selected' : '') + '>' + a + '</option>').join('')
        + '</select></label><label>Couleur<input type="color" data-jset="color" value="' + (b.color || '#152420') + '"></label></div>';
      return;
    }
    if (b.type === 'image') {
      box.innerHTML = '<h2>Image</h2>'
        + '<div class="tool-bar"><button class="btn btn-primary btn-sm" data-jact="pick-image">Choisir une image</button>'
        + (b.src ? '<button class="btn btn-ghost btn-sm" data-jact="clear-image">Vider</button>' : '') + '</div>'
        + '<div class="tool-row"><label>Opacité<input type="range" min="0" max="1" step="0.05" data-jset="opacity" value="' + (b.opacity == null ? 1 : b.opacity) + '"></label>'
        + '<label>Arrondi<input type="range" min="0" max="40" step="1" data-jset="radius" value="' + (b.radius || 0) + '"></label></div>'
        + '<label class="tool-field">Légende<input type="text" data-jset="caption" value="' + esc(b.caption || '') + '"></label>';
      return;
    }
    box.innerHTML = '<h2>Forme</h2>'
      + '<div class="tool-row"><label>Couleur<input type="color" data-jset="fill" value="' + (b.fill || '#b8542f') + '"></label>'
      + '<label>Opacité<input type="range" min="0" max="1" step="0.05" data-jset="opacity" value="' + (b.opacity == null ? 1 : b.opacity) + '"></label></div>'
      + '<label class="tool-field">Arrondi<input type="range" min="0" max="40" step="1" data-jset="radius" value="' + (b.radius || 0) + '"></label>';
  }

  function jApplyBlock(b) {
    const el = document.querySelector('[data-jblock="' + b.id + '"]');
    if (!el) return;
    el.setAttribute('style', jStyle(b));
  }

  function bindJournal() {
    const root = $('#journal-root');
    if (!root || root.dataset.bound === '1') {
      if (root) root.dataset.bound = '1';
    }
  }

  function jAdd(kind) {
    jSnapshot();
    const page = $('#j-page');
    const ratio = page ? page.getBoundingClientRect().height / page.getBoundingClientRect().width : 1.414;
    let b;
    if (kind === 'image') {
      b = { id: uid('i'), type: 'image', src: '', x: 25, y: 25, w: 32, h: 26, fit: 'cover', radius: 0, opacity: 1, z: 2 };
    } else if (kind === 'line') {
      b = { id: uid('s'), type: 'shape', shape: 'line', x: 10, y: 50, w: 60, h: .8, fill: '', color: '', z: 1 };
    } else if (kind === 'box') {
      b = { id: uid('s'), type: 'shape', shape: 'rect', x: 20, y: 30, w: 40, h: 18, fill: '#f3ded4', color: '', radius: 6, opacity: 1, z: 1 };
    } else {
      b = jBlock(kind, 15, 30, 60, 10);
      b.h = Math.max(4, Math.round(10 * ratio));
    }
    J.doc.blocks.push(b);
    J.selected = b.id;
    jSaveSoon();
    renderJournal();
    if (kind === 'image' && !b.src) {
      const input = $('#j-image-input');
      if (input) input.click();
    }
  }

  function jDelete(id) {
    jSnapshot();
    J.doc.blocks = J.doc.blocks.filter((b) => b.id !== id);
    if (J.selected === id) J.selected = null;
    jSaveSoon();
    renderJournal();
  }

  function jMoveZ(id, dir) {
    const b = J.doc.blocks.find((x) => x.id === id);
    if (!b) return;
    jSnapshot();
    b.z = clamp((b.z || 1) + dir, 0, 40);
    jSaveSoon();
    jApplyBlock(b);
  }

  function jDuplicate(id) {
    jSnapshot();
    const b = J.doc.blocks.find((x) => x.id === id);
    if (!b) return;
    const copy = JSON.parse(JSON.stringify(b));
    copy.id = uid(b.type === 'text' ? 't' : b.type === 'image' ? 'i' : 's');
    copy.x = clamp(b.x + 3, 0, 100 - b.w);
    copy.y = clamp(b.y + 3, 0, 95);
    J.doc.blocks.push(copy);
    J.selected = copy.id;
    jSaveSoon();
    renderJournal();
  }

  function jSetPreset(id, preset) {
    jSnapshot();
    const b = J.doc.blocks.find((x) => x.id === id);
    if (!b || !J_PRESETS[preset]) return;
    const p = J_PRESETS[preset];
    b.preset = preset;
    b.size = p.size; b.font = p.font; b.weight = p.weight; b.align = p.align;
    b.uppercase = p.uppercase; b.line = p.line; b.spacing = p.spacing; b.italic = p.italic;
    jSaveSoon();
    jApplyBlock(b);
    renderJInspector();
  }

  function jSetColor(id, value) {
    const b = J.doc.blocks.find((x) => x.id === id);
    if (!b) return;
    b.color = value;
    jApplyBlock(b);
    jSaveSoon();
  }

  function jApplyDoc() {
    const page = $('#j-page');
    if (!page) return;
    page.dataset.size = J.doc.size;
    page.dataset.orient = J.doc.orient;
    const bar = page.closest('.tool-stage')?.querySelector('.tool-stage-bar span');
    if (bar) bar.textContent = J.doc.size + ' · ' + (J.doc.orient === 'portrait' ? 'portrait' : 'paysage');
    jSaveSoon();
  }

  function jTemplate(name) {
    jSnapshot();
    const project = J.project;
    const base = jDefault(project);
    if (name === 'magazine') {
      base.bg = 'magazine';
      base.blocks = [
        jBlock('masthead', 5, 3, 90, 10),
        jBlock('kicker', 5, 15, 40, 3),
        jBlock('headline', 5, 18, 50, 26),
        jBlock('deck', 5, 45, 46, 10),
        { id: uid('i'), type: 'image', src: '', x: 52, y: 14, w: 43, h: 52, fit: 'cover', radius: 0, opacity: 1, z: 2 },
        jBlock('body', 5, 57, 44, 32),
        jBlock('caption', 52, 68, 43, 5),
        jBlock('byline', 5, 93, 90, 3)
      ];
    } else if (name === 'reportage') {
      base.bg = 'broadsheet';
      base.blocks = [
        jBlock('masthead', 5, 3, 90, 10),
        jBlock('kicker', 5, 15, 50, 3),
        jBlock('headline', 5, 18, 60, 18),
        { id: uid('i'), type: 'image', src: '', x: 68, y: 16, w: 27, h: 22, fit: 'cover', radius: 0, opacity: 1, z: 2 },
        jBlock('deck', 5, 38, 60, 9),
        jBlock('body', 5, 50, 28, 40),
        jBlock('body', 35, 50, 28, 40),
        jBlock('body', 65, 50, 28, 40),
        jBlock('caption', 68, 39, 27, 5),
        jBlock('byline', 5, 93, 90, 3)
      ];
    } else if (name === 'clair') {
      base.bg = 'ivory';
      base.blocks = [
        jBlock('kicker', 8, 7, 60, 3),
        jBlock('headline', 8, 11, 70, 18),
        jBlock('deck', 8, 31, 62, 8),
        { id: uid('i'), type: 'image', src: '', x: 8, y: 42, w: 84, h: 30, fit: 'cover', radius: 0, opacity: 1, z: 2 },
        jBlock('caption', 8, 73, 84, 5),
        jBlock('body', 8, 79, 40, 14),
        jBlock('body', 52, 79, 40, 14)
      ];
    } else {
      base.bg = 'press';
    }
    const head = base.blocks.find((b) => b.preset === 'masthead') || base.blocks.find((b) => b.preset === 'headline');
    if (head) head.text = project ? (project.title || 'LA GAZETTE').toUpperCase().slice(0, 26) : 'LA GAZETTE';
    J.doc.blocks = base.blocks;
    J.doc.bg = base.bg;
    J.selected = null;
    jSaveSoon();
    renderJournal();
  }

  function jPageAspect() {
    const doc = J.doc;
    const sizes = { A4: [210, 297], A3: [297, 420] };
    const [w, h] = sizes[doc.size] || sizes.A4;
    return doc.orient === 'landscape' ? h / w : w / h;
  }

  function jPickImage() {
    const input = $('#j-image-input');
    if (!input) return;
    input.value = '';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        jSnapshot();
        const src = String(reader.result || '');
        const img = new Image();
        img.onload = () => {
          const b = jSelected();
          if (b && b.type === 'image') {
            b.src = src;
            const ratio = jPageAspect();
            b.w = Math.min(42, b.w || 32);
            b.h = clamp((img.height / img.width) / ratio * b.w, 6, 92);
            jSaveSoon();
            renderJournal();
          } else {
            const w = 34;
            const h = clamp((img.height / img.width) / jPageAspect() * w, 6, 90);
            const block = { id: uid('i'), type: 'image', src, x: 30, y: 28, w, h, fit: 'cover', radius: 0, opacity: 1, z: 2 };
            J.doc.blocks.push(block);
            J.selected = block.id;
            jSaveSoon();
            renderJournal();
          }
        };
        img.onerror = () => toast('Image illisible.');
        img.src = src;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function jBindPointer() {
    const page = $('#j-page');
    if (!page) return;
    page.addEventListener('pointerdown', (e) => {
      const act = e.target.closest('[data-jact]');
      if (act) {
        e.stopPropagation();
        const id = act.closest('[data-jblock]')?.dataset.jblock;
        const b = id ? J.doc.blocks.find((x) => x.id === id) : null;
        if (act.dataset.jact === 'del' && id) jDelete(id);
        else if (act.dataset.jact === 'dup' && id) jDuplicate(id);
        else if (act.dataset.jact === 'up' && id) jMoveZ(id, 1);
        else if (act.dataset.jact === 'down' && id) jMoveZ(id, -1);
        return;
      }
      const grip = e.target.closest('[data-jgrip]');
      const resize = e.target.closest('[data-jresize]');
      const el = e.target.closest('[data-jblock]');
      if (!el) { J.selected = null; renderJInspector(); $$('.jt-block.is-on').forEach((n) => n.classList.remove('is-on')); return; }
      const id = el.dataset.jblock;
      const b = J.doc.blocks.find((x) => x.id === id);
      if (!b) return;
      J.selected = id;
      $$('.jt-block').forEach((n) => n.classList.toggle('is-on', n === el));
      renderJInspector();
      const canMove = grip || !e.target.closest('.jt-text-inner');
      if (resize || canMove) {
        jSnapshot();
        J.drag = {
          id, mode: resize ? 'resize' : 'move',
          sx: e.clientX, sy: e.clientY,
          x: b.x, y: b.y, w: b.w, h: b.h || 6,
          rect: page.getBoundingClientRect()
        };
        try { el.setPointerCapture?.(e.pointerId); } catch (err) {}
        e.preventDefault();
      }
    });
    page.addEventListener('pointermove', (e) => {
      const d = J.drag;
      if (!d) return;
      const b = J.doc.blocks.find((x) => x.id === d.id);
      if (!b) return;
      const dx = (e.clientX - d.sx) / d.rect.width * 100;
      const dy = (e.clientY - d.sy) / d.rect.height * 100;
      if (d.mode === 'move') {
        b.x = clamp(d.x + dx, 0, 100 - b.w);
        b.y = clamp(d.y + dy, 0, 100 - Math.min(b.h || 6, 96));
      } else {
        b.w = clamp(d.w + dx, 6, 100 - b.x);
        b.h = clamp(d.h + dy, 2, 100 - b.y);
      }
      jApplyBlock(b);
    });
    page.addEventListener('pointerup', () => {
      if (!J.drag) return;
      J.drag = null;
      jSaveSoon();
    });
    page.addEventListener('focusin', (e) => {
      if (e.target.closest('.jt-text-inner')) jSnapshot();
    });
    page.addEventListener('input', (e) => {
      const inner = e.target.closest('.jt-text-inner');
      if (!inner) return;
      const el = inner.closest('[data-jblock]');
      const b = el && J.doc.blocks.find((x) => x.id === el.dataset.jblock);
      if (b) { b.text = inner.innerText; jSaveSoon(); }
    });
    page.addEventListener('paste', (e) => {
      const inner = e.target.closest('.jt-text-inner');
      if (!inner) return;
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
      document.execCommand('insertText', false, text);
    });
  }

  function jBindSide() {
    const root = $('#journal-root');
    if (!root) return;
    root.addEventListener('click', (e) => {
      const bg = e.target.closest('[data-jbg]');
      if (bg) { jSnapshot(); J.doc.bg = bg.dataset.jbg; jSaveSoon(); renderJournal(); return; }
      const add = e.target.closest('[data-jadd]');
      if (add) {
        const kind = add.dataset.jadd;
        if (kind === 'image') jPickImage();
        else jAdd(kind);
        return;
      }
      const tpl = e.target.closest('[data-jtemplate]');
      if (tpl) { jTemplate(tpl.dataset.jtemplate); return; }
      const act = e.target.closest('[data-jact]');
      if (act) {
        const a = act.dataset.jact;
        if (a === 'save') { jSaveNow(); toast('Journal enregistré.'); }
        if (a === 'undo') { jUndo(); }
        if (a === 'new') {
          if (!confirm('Créer un nouveau journal ? Le journal actuel sera remplacé.')) return;
          jSnapshot();
          J.doc = jDefault(J.project);
          J.selected = null;
          jSaveNow();
          renderJournal();
        }
        if (a === 'pick-image') jPickImage();
        if (a === 'clear-image') { const b = jSelected(); if (b) { b.src = ''; jSaveSoon(); renderJournal(); } }
        if (a === 'export') { download('journal-' + J.docId + '.html', journalHTML()); toast('Export HTML prêt.'); }
        if (a === 'print') {
          const w = window.open('', '_blank');
          if (!w) { toast('Autorise les fenêtres pour imprimer.'); return; }
          w.document.write(journalHTML());
          w.document.close();
          w.focus();
          setTimeout(() => w.print(), 700);
        }
        return;
      }
    });
    root.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-jdoc]');
      if (sel) { J.doc[sel.dataset.jdoc] = sel.value; jApplyDoc(); return; }
      const inp = e.target.closest('[data-jset]');
      if (!inp) return;
      const id = J.selected;
      const b = id && J.doc.blocks.find((x) => x.id === id);
      if (!b) return;
      const key = inp.dataset.jset;
      let value = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (['size', 'line', 'columns', 'spacing', 'opacity', 'radius'].includes(key)) value = Number(value);
      if (key === 'weight') value = inp.checked ? 700 : 400;
      if (key === 'preset') { jSetPreset(id, inp.value); return; }
      if (key === 'color') { jSnapshot(); jSetColor(id, inp.value); return; }
      jSnapshot();
      b[key] = value;
      jApplyBlock(b);
      jSaveSoon();
      if (key === 'opacity' || key === 'radius') renderJInspector();
    });
    root.addEventListener('input', (e) => {
      const inp = e.target.closest('[data-jset]');
      if (!inp) return;
      const id = J.selected;
      const b = id && J.doc.blocks.find((x) => x.id === id);
      if (!b) return;
      const key = inp.dataset.jset;
      if (['size', 'line', 'columns', 'spacing', 'opacity', 'radius'].includes(key)) {
        b[key] = Number(inp.value);
        jApplyBlock(b);
        jSaveSoon();
      }
    });
  }

  function journalPageCSS() {
    return `
      *{box-sizing:border-box}
      :root{--font-display:"Fraunces",Georgia,serif;--font-ui:Inter,system-ui,sans-serif}
      body{margin:0;background:#e9e3d6;font-family:Inter,sans-serif;display:flex;justify-content:center;padding:24px}
      .jt-page{position:relative;width:100%;max-width:820px;background:#f7f2e7;color:#152420;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.15);container-type:inline-size;--jt-ink:#152420;--jt-strong:#0e1a16;--jt-rule:#152420}
      .jt-page[data-size="A4"][data-orient="portrait"]{aspect-ratio:210/297}
      .jt-page[data-size="A4"][data-orient="landscape"]{aspect-ratio:297/210}
      .jt-page[data-size="A3"][data-orient="portrait"]{aspect-ratio:297/420}
      .jt-page[data-size="A3"][data-orient="landscape"]{aspect-ratio:420/297}
      .jt-blocks{position:absolute;inset:0}
      .jt-block{position:absolute;overflow:hidden}
      .jt-text{white-space:pre-wrap;word-break:break-word;color:var(--jt-ink)}
      .jt-text-inner{width:100%;min-height:1em;outline:none}
      .jt-image img{width:100%;height:100%;object-fit:cover;display:block}
      .jt-image-empty{height:100%;display:grid;place-items:center;border:1px dashed rgba(0,0,0,.25);font-size:10px;color:#7b7165}
      .jt-shape{background:#b8542f}
      .jt-shape-line{height:2px!important;min-height:0!important;background:var(--jt-rule)!important}
      .jt-grip,.jt-block-tools,.jt-resize{display:none}
      .bg-press{background-color:#f5efe2;background-image:radial-gradient(rgba(0,0,0,.035) 1px,transparent 1px);background-size:4px 4px}
      .bg-broadsheet{background:#fbf8f0}
      .bg-magazine{background:#161514;--jt-ink:#f3ede0;--jt-strong:#fff8ea;--jt-rule:#f3ede0}
      .bg-ivory{background:#fffdf6}
      .bg-sepia{background:#efe0c6;--jt-ink:#3a2c1c;--jt-strong:#241a0f;--jt-rule:#3a2c1c}
      .bg-grid{background-color:#fbfaf5;background-image:linear-gradient(rgba(31,94,150,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(31,94,150,.12) 1px,transparent 1px);background-size:26px 26px}
      .bg-sport{background:#0f241b;--jt-ink:#eaf4ec;--jt-strong:#fff;--jt-rule:#d9b44a}
      .bg-culture{background:linear-gradient(145deg,#2a1735,#6b2b4a);--jt-ink:#fdeaf2;--jt-strong:#fff;--jt-rule:#ffd166}
      .bg-mono{background:#fff;--jt-ink:#111;--jt-strong:#000;--jt-rule:#000}
      .bg-blueprint{background:#123a5c;background-image:linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px);background-size:22px 22px;--jt-ink:#e7f2fb;--jt-strong:#fff;--jt-rule:#e7f2fb}
    `;
  }

  function journalHTML() {
    const page = $('#j-page');
    if (!page) return '';
    const clone = page.cloneNode(true);
    clone.querySelectorAll('.jt-grip,.jt-block-tools,.jt-resize').forEach((n) => n.remove());
    clone.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
    clone.querySelectorAll('.jt-block').forEach((n) => n.classList.remove('is-on'));
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>' + esc(J.doc ? J.doc.title : 'Journal') + '</title>'
      + '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">'
      + '<style>' + journalPageCSS() + '</style></head><body>' + clone.outerHTML + '</body></html>';
  }

  function mountJournal(arg) {
    const parsed = parseArg(arg);
    J.docId = parsed.id || 'libre';
    J.project = projectById(parsed.id);
    J.retour = parsed.retour || (J.project ? '#/ouvrir/' + encodeURIComponent(J.project.id) : '');
    jLoad();
    renderJournal();
    if (!J.keysBound) {
      J.keysBound = true;
      document.addEventListener('keydown', (e) => {
        if (!document.querySelector('#screen-journal.is-active')) return;
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
        if (e.target.closest && e.target.closest('[contenteditable]')) return;
        e.preventDefault();
        jUndo();
      });
    }
  }

  /* ============================================================
     CARTES
     ============================================================ */
  const M_KEY = 'clio.carte.v1.';
  const M = { doc: null, docId: 'libre', project: null, retour: '', selected: null, tool: 'select', draft: null, drag: null, view: { x: 0, y: 0, w: 1000, h: 520 } };
  const M_COLORS = ['#b8542f', '#1e4a41', '#2e5e8c', '#d9a441', '#7a3b8f', '#c0392b', '#2c7a4b', '#111827'];
  const M_HISTORY = [];
  function mSnapshot() {
    if (!M.doc) return;
    M_HISTORY.push(JSON.stringify(M.doc));
    if (M_HISTORY.length > 50) M_HISTORY.shift();
  }
  function mUndo() {
    const last = M_HISTORY.pop();
    if (!last) { toast('Rien à annuler.'); return; }
    try { M.doc = JSON.parse(last); } catch (e) { return; }
    M.selected = null;
    mSaveSoon();
    renderMap();
  }
  const M_W = 1000;
  const M_H = 520;

  function mDefault(project) {
    return {
      id: M.docId,
      title: project ? 'Carte · ' + project.title : 'Carte interactive',
      mode: 'planisphere',
      bg: '',
      points: [
        { id: uid('p'), x: 500, y: 250, label: 'Point 1', desc: '', color: '#b8542f', size: 9 }
      ],
      zones: [],
      lines: [],
      texts: [],
      legend: [
        { color: '#b8542f', label: 'Un lieu' },
        { color: '#2e5e8c', label: 'Une zone' }
      ],
      legendPos: 'bl'
    };
  }
  function mLoad() {
    const saved = readStore(M_KEY + M.docId, null);
    M.doc = saved && Array.isArray(saved.points) ? saved : mDefault(M.project);
    if (!Array.isArray(M.doc.zones)) M.doc.zones = [];
    if (!Array.isArray(M.doc.lines)) M.doc.lines = [];
    if (!Array.isArray(M.doc.texts)) M.doc.texts = [];
    if (!Array.isArray(M.doc.legend)) M.doc.legend = [];
    M.selected = null;
  }
  function mSaveNow() {
    if (!M.doc) return;
    writeStore(M_KEY + M.docId, M.doc);
    const el = $('#m-save-state');
    if (el) el.textContent = 'Enregistré sur cet appareil';
  }
  let mSaveTimer = 0;
  function mSaveSoon() {
    const el = $('#m-save-state');
    if (el) el.textContent = 'Enregistrement…';
    clearTimeout(mSaveTimer);
    mSaveTimer = setTimeout(mSaveNow, 450);
  }
  function mSelected() {
    if (!M.doc || !M.selected) return null;
    const all = [...M.doc.points, ...M.doc.zones, ...M.doc.lines, ...(M.doc.texts || [])];
    return all.find((x) => x.id === M.selected) || null;
  }
  function mZoneCenter(z) {
    const pts = z.points || [];
    if (!pts.length) return { x: 0, y: 0 };
    return {
      x: pts.reduce((a, p) => a + p.x, 0) / pts.length,
      y: pts.reduce((a, p) => a + p.y, 0) / pts.length
    };
  }

  function mGraticule() {
    let out = '';
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = (lon + 180) / 360 * M_W;
      out += '<line x1="' + x + '" y1="10" x2="' + x + '" y2="510" class="mt-grid' + (lon === 0 ? ' is-main' : '') + '"/>';
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = (90 - lat) / 180 * 500 + 10;
      out += '<line x1="0" y1="' + y + '" x2="' + M_W + '" y2="' + y + '" class="mt-grid' + (lat === 0 ? ' is-main' : '') + '"/>';
    }
    return out;
  }

  function mWorldHTML() {
    return worldPaths().map((o, i) => '<path d="' + o.d + '" class="mt-country' + (i % 3 === 0 ? ' alt' : '') + '" data-country="' + esc(o.name) + '"><title>' + esc(o.name) + '</title></path>').join('');
  }

  function mPointHTML(p) {
    const label = p.label || 'Point';
    const size = p.size || 9;
    const w = Math.max(34, label.length * 6.4 + 14);
    const flipX = p.x + size + 10 + w > M_W;
    const below = p.y < 18;
    const lx = flipX ? -(size + 3) - w : (size + 3);
    const ly = below ? size + 2 : -10;
    return '<g class="mt-point" data-mpoint="' + p.id + '" transform="translate(' + p.x + ',' + p.y + ')">'
      + (p.desc ? '<title>' + esc(p.desc) + '</title>' : '')
      + '<circle r="' + size + '" fill="' + esc(p.color) + '" class="mt-dot"/>'
      + '<rect x="' + lx + '" y="' + ly + '" width="' + w + '" height="20" rx="5" class="mt-label-bg"/>'
      + '<text x="' + (lx + 7) + '" y="' + (ly + 14) + '" class="mt-label">' + esc(label) + '</text>'
      + '</g>';
  }
  function mZoneHTML(z) {
    const pts = (z.points || []).map((pt) => pt.x + ',' + pt.y).join(' ');
    if (!pts) return '';
    const c = mZoneCenter(z);
    return '<g class="mt-zone" data-mzone="' + z.id + '">'
      + '<polygon points="' + pts + '" fill="' + esc(z.color) + '" fill-opacity="' + (z.opacity == null ? .22 : z.opacity) + '" stroke="' + esc(z.color) + '" stroke-width="2"/>'
      + (z.label ? '<text x="' + c.x + '" y="' + (c.y - 6) + '" class="mt-zone-label">' + esc(z.label) + '</text>' : '')
      + '</g>';
  }
  function mLineHTML(l) {
    const mx = (l.x1 + l.x2) / 2;
    const my = (l.y1 + l.y2) / 2;
    return '<g class="mt-line" data-mline="' + l.id + '">'
      + '<line x1="' + l.x1 + '" y1="' + l.y1 + '" x2="' + l.x2 + '" y2="' + l.y2 + '" class="mt-line-hit"/>'
      + '<line x1="' + l.x1 + '" y1="' + l.y1 + '" x2="' + l.x2 + '" y2="' + l.y2 + '" stroke="' + esc(l.color) + '" stroke-width="' + (l.width || 2.4) + '" ' + (l.dashed ? 'stroke-dasharray="7 5"' : '') + ' marker-end="url(#m-arrow)"/>'
      + (l.label ? '<text x="' + mx + '" y="' + (my - 6) + '" class="mt-line-label">' + esc(l.label) + '</text>' : '')
      + '</g>';
  }
  function mTextHTML(t) {
    return '<g class="mt-text" data-mtext="' + t.id + '" transform="translate(' + t.x + ',' + t.y + ')">'
      + '<text font-size="' + (t.size || 18) + '" fill="' + esc(t.color || '#152420') + '">' + esc(t.text || 'Texte') + '</text>'
      + '</g>';
  }

  function mLegendHTML() {
    const entries = M.doc.legend || [];
    if (!entries.length) return '';
    const boxW = Math.max(150, ...entries.map((e) => String(e.label || '').length * 7 + 44));
    const boxH = 26 + entries.length * 19;
    const pos = M.doc.legendPos || 'bl';
    let x = 20;
    let y = M_H - boxH - 18;
    if (pos === 'br') x = M_W - boxW - 20;
    if (pos === 'tl') y = 18;
    if (pos === 'tr') { x = M_W - boxW - 20; y = 18; }
    return '<g class="mt-legend" transform="translate(' + x + ',' + y + ')">'
      + '<rect width="' + boxW + '" height="' + boxH + '" rx="8" class="mt-legend-bg"/>'
      + '<text x="10" y="17" class="mt-legend-title">Légende</text>'
      + entries.map((e, i) => '<rect x="10" y="' + (27 + i * 19) + '" width="13" height="13" rx="3" fill="' + esc(e.color) + '"/>'
        + '<text x="30" y="' + (37 + i * 19) + '" class="mt-legend-item">' + esc(e.label) + '</text>').join('')
      + '</g>';
  }

  function mHandleCircle(x, y, kind, extra, title, move) {
    return '<g data-mhandle="' + kind + '"' + (extra || '') + '>'
      + '<title>' + title + '</title>'
      + '<circle cx="' + x + '" cy="' + y + '" r="16" class="mt-handle-hit"/>'
      + '<circle cx="' + x + '" cy="' + y + '" r="' + (move ? 7 : 6) + '" class="mt-handle' + (move ? ' mt-handle-move' : '') + '"/>'
      + '</g>';
  }

  function mHandlesHTML() {
    const sel = mSelected();
    if (!sel) return '';
    const h = [];
    if (sel.text != null) {
      h.push(mHandleCircle(sel.x, sel.y - (sel.size || 18) - 8, 'text-move', '', 'Déplacer le texte', true));
    } else if (sel.x != null) {
      const s = sel.size || 9;
      h.push(mHandleCircle(sel.x + s + 10, sel.y + s + 10, 'point-size', '', 'Redimensionner'));
    } else if (sel.points) {
      sel.points.forEach((p, i) => h.push(mHandleCircle(p.x, p.y, 'zone-vertex', ' data-index="' + i + '"', 'Sommet')));
      const c = mZoneCenter(sel);
      h.push(mHandleCircle(c.x, c.y, 'zone-move', '', 'Déplacer la zone', true));
    } else if (sel.x1 != null) {
      h.push(mHandleCircle(sel.x1, sel.y1, 'line-start', '', 'Début'));
      h.push(mHandleCircle(sel.x2, sel.y2, 'line-end', '', 'Fin'));
      h.push(mHandleCircle((sel.x1 + sel.x2) / 2, (sel.y1 + sel.y2) / 2, 'line-move', '', 'Déplacer', true));
    }
    return h.length ? '<g id="m-handles">' + h.join('') + '</g>' : '';
  }

  function mDraftHTML() {
    if (!M.draft) return '';
    if (M.draft.type === 'zone') {
      const pts = M.draft.points.map((p) => p.x + ',' + p.y).join(' ');
      return '<polygon points="' + pts + '" class="mt-draft-zone"/>'
        + M.draft.points.map((p) => '<circle cx="' + p.x + '" cy="' + p.y + '" r="4" class="mt-draft-dot"/>').join('');
    }
    if (M.draft.type === 'line') {
      return '<line x1="' + M.draft.x1 + '" y1="' + M.draft.y1 + '" x2="' + M.draft.x2 + '" y2="' + M.draft.y2 + '" class="mt-draft-line"/>';
    }
    return '';
  }

  function renderMap() {
    const old = $('#carte-root');
    if (!old) return;
    const root = old.cloneNode(false);
    old.replaceWith(root);
    const doc = M.doc;
    const toolName = { select: 'Sélection', point: 'Point', zone: 'Zone', line: 'Flèche', text: 'Texte', pan: 'Déplacer' }[M.tool] || 'Sélection';
    root.innerHTML = ''
      + '<div class="mt-layout">'
      + '<div class="mt-stage-full">'
      + '<div class="tool-stage-bar"><span class="mt-stage-mode">' + (doc.mode === 'image' ? 'Fond importé' : 'Planisphère') + '</span><span id="m-save-state">Enregistré sur cet appareil</span></div>'
      + '<div class="mt-scroll"><svg id="m-svg" viewBox="' + M.view.x + ' ' + M.view.y + ' ' + M.view.w + ' ' + M.view.h + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Carte interactive">'
      + '<defs><radialGradient id="m-ocean-grad" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#eef5fa"/><stop offset=".55" stop-color="#dcebf4"/><stop offset="1" stop-color="#c6dcea"/></radialGradient><marker id="m-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>'
      + '<rect x="0" y="0" width="' + M_W + '" height="' + M_H + '" class="mt-ocean" style="fill:url(#m-ocean-grad)"/>'
      + (doc.mode === 'image' && doc.bg ? '<image href="' + esc(doc.bg) + '" x="0" y="0" width="' + M_W + '" height="' + M_H + '" preserveAspectRatio="xMidYMid slice"/>' : '<g id="m-world">' + mWorldHTML() + '</g><g id="m-graticule">' + mGraticule() + '</g>')
      + '<g id="m-zones">' + doc.zones.map(mZoneHTML).join('') + '</g>'
      + '<g id="m-lines">' + doc.lines.map(mLineHTML).join('') + '</g>'
      + '<g id="m-points">' + doc.points.map(mPointHTML).join('') + '</g>'
      + '<g id="m-texts">' + (doc.texts || []).map(mTextHTML).join('') + '</g>'
      + '<g id="m-legend">' + mLegendHTML() + '</g>'
      + (M.draft ? '<g id="m-draft">' + mDraftHTML() + '</g>' : '')
      + mHandlesHTML()
      + '</svg>'
      + '<div class="mt-zoom">'
      + '<button type="button" data-mzoom="in" aria-label="Zoom avant">+</button>'
      + '<button type="button" data-mzoom="out" aria-label="Zoom arrière">−</button>'
      + '<button type="button" data-mzoom="reset" aria-label="Recentrer">⌂</button>'
      + '</div></div>'
      + '<p class="mt-hint">Clique un élément pour le sélectionner : glisse-le pour le déplacer, utilise les poignées pour le redimensionner. La molette zoome.</p>'
      + '</div>'
      + '<div class="mt-panel">'
      + '<section class="mt-panel-card mt-panel-head">'
      + '<div class="mt-head-row"><a class="icon-btn" href="#/outils" aria-label="Retour aux outils"><svg class="ico"><use href="#i-arrow-left"/></svg></a>'
      + '<div><p class="crumb">Outils / Cartes</p><h1>' + esc(doc.title) + '</h1></div></div>'
      + '<p class="meta">Planisphère ou fond importé. Place des points, dessine des zones, trace des flèches, puis habille la carte d’une légende.</p>'
      + '<div class="tool-bar">'
      + '<button class="btn btn-primary btn-sm" data-mact="save">Enregistrer</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="export">Exporter</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="png">Image PNG</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="undo">Annuler</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="print">Imprimer</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="new">Nouvelle carte</button>'
      + '</div>'
      + (M.retour ? '<a class="btn btn-ghost btn-sm" href="' + esc(M.retour) + '"><svg class="ico"><use href="#i-arrow-left"/></svg>Retour à l’activité</a>' : '')
      + '</section>'
      + '<section class="mt-panel-card"><h2>Outil</h2><div class="mt-tools">'
      + [['select', 'Sélection'], ['point', 'Point'], ['zone', 'Zone'], ['line', 'Flèche'], ['text', 'Texte'], ['pan', 'Déplacer']].map(([k, label]) => '<button type="button" class="mt-tool' + (M.tool === k ? ' is-on' : '') + '" data-mtool="' + k + '">' + label + '</button>').join('')
      + '</div><p class="meta tiny">Outil : ' + toolName + (M.draft ? ' · clique pour fermer' : '') + '</p></section>'
      + '<section class="mt-panel-card"><h2>Fond</h2><div class="tool-bar">'
      + '<button class="btn btn-ghost btn-sm' + (doc.mode === 'planisphere' ? ' is-on' : '') + '" data-mm="planisphere">Planisphère</button>'
      + '<button class="btn btn-ghost btn-sm' + (doc.mode === 'image' ? ' is-on' : '') + '" data-mm="image">Image</button>'
      + '<button class="btn btn-ghost btn-sm" data-mact="pick-bg">Importer un fond</button>'
      + '</div><input type="file" id="m-bg-input" accept="image/*" hidden></section>'
      + '<section class="mt-panel-card"><div id="m-inspector"></div></section>'
      + '<section class="mt-panel-card"><div class="mt-card-head"><h2>Éléments</h2><button class="btn btn-ghost btn-sm is-danger" data-mact="clear-all">Tout effacer</button></div><div id="m-elements"></div></section>'
      + '<section class="mt-panel-card"><h2>Légende</h2><div id="m-legend-list"></div>'
      + '<div class="tool-row"><input type="text" id="m-legend-label" placeholder="Nouvelle entrée"><input type="color" id="m-legend-color" value="#b8542f"></div>'
      + '<button class="btn btn-ghost btn-sm" data-mact="add-legend">Ajouter à la légende</button>'
      + '<label class="tool-field">Position<select data-mlegend-pos>'
      + [['bl', 'En bas à gauche'], ['br', 'En bas à droite'], ['tl', 'En haut à gauche'], ['tr', 'En haut à droite']].map(([v, l]) => '<option value="' + v + '"' + (doc.legendPos === v ? ' selected' : '') + '>' + l + '</option>').join('')
      + '</select></label></section>'
      + '<section class="mt-panel-card"><h2>Zoom</h2><div class="tool-bar">'
      + '<button class="btn btn-ghost btn-sm" data-mzoom="in">+</button>'
      + '<button class="btn btn-ghost btn-sm" data-mzoom="out">−</button>'
      + '<button class="btn btn-ghost btn-sm" data-mzoom="reset">Recentrer</button>'
      + '</div></section>'
      + '</div>'
      + '</div>';
    renderMLegend();
    renderMElements();
    renderMInspector();
    bindMap();
  }

  function renderMLegend() {
    const box = $('#m-legend-list');
    if (!box) return;
    box.innerHTML = (M.doc.legend || []).map((e, i) => '<div class="mt-legend-row"><span style="background:' + esc(e.color) + '"></span>'
      + '<input type="text" data-mlegend="' + i + '" value="' + esc(e.label) + '">'
      + '<button type="button" data-mlegend-del="' + i + '" aria-label="Supprimer">×</button></div>').join('');
  }

  function renderMElements() {
    const box = $('#m-elements');
    if (!box) return;
    const rows = [];
    M.doc.points.forEach((p) => rows.push({ id: p.id, type: 'Point', color: p.color, label: p.label || 'Point' }));
    M.doc.zones.forEach((z) => rows.push({ id: z.id, type: 'Zone', color: z.color, label: z.label || 'Zone' }));
    M.doc.lines.forEach((l) => rows.push({ id: l.id, type: 'Flèche', color: l.color, label: l.label || 'Flèche' }));
    (M.doc.texts || []).forEach((t) => rows.push({ id: t.id, type: 'Texte', color: t.color || '#152420', label: t.text || 'Texte' }));
    box.innerHTML = rows.length
      ? rows.map((r) => '<div class="mt-el-row' + (M.selected === r.id ? ' is-on' : '') + '" data-mselect="' + r.id + '">'
        + '<span class="mt-el-dot" style="background:' + esc(r.color) + '"></span>'
        + '<span class="mt-el-type">' + r.type + '</span>'
        + '<span class="mt-el-label">' + esc(r.label) + '</span>'
        + '<button type="button" data-mel-del="' + r.id + '" aria-label="Supprimer">×</button>'
        + '</div>').join('')
      : '<p class="meta">Aucun élément pour le moment. Ajoute un point, une zone ou une flèche.</p>';
  }

  function renderMInspector() {
    const box = $('#m-inspector');
    if (!box) return;
    if (M.draft && M.draft.type === 'zone') {
      box.innerHTML = '<h2>Zone en cours</h2><p class="meta">Clique sur la carte pour ajouter des sommets.</p>'
        + '<div class="tool-bar"><button class="btn btn-primary btn-sm" data-mact="close-zone">Terminer la zone</button>'
        + '<button class="btn btn-ghost btn-sm" data-mact="cancel-draft">Annuler</button></div>';
      return;
    }
    if (M.draft && M.draft.type === 'line') {
      box.innerHTML = '<h2>Flèche en cours</h2><p class="meta">Clique sur le point d’arrivée.</p>'
        + '<button class="btn btn-ghost btn-sm" data-mact="cancel-draft">Annuler</button>';
      return;
    }
    const sel = mSelected();
    if (!sel) {
      box.innerHTML = '<h2>Réglages</h2><p class="meta">Clique un élément sur la carte ou dans la liste. Ses réglages apparaissent ici : couleur, taille, texte, position.</p>';
      return;
    }
    if (sel.text != null) {
      box.innerHTML = '<h2>Texte</h2>'
        + '<label class="tool-field">Contenu<textarea rows="3" data-mset="text">' + esc(sel.text || '') + '</textarea></label>'
        + '<div class="tool-row"><label>Couleur<input type="color" data-mset="color" value="' + esc(sel.color || '#152420') + '"></label>'
        + '<label>Taille <output data-mout="size">' + (sel.size || 18) + '</output><input type="range" min="8" max="72" step="1" data-mset="size" value="' + (sel.size || 18) + '"></label></div>'
        + '<div class="tool-row"><label>X<input type="number" min="0" max="1000" step="1" data-mset="x" value="' + Math.round(sel.x) + '"></label>'
        + '<label>Y<input type="number" min="0" max="520" step="1" data-mset="y" value="' + Math.round(sel.y) + '"></label></div>'
        + '<button class="btn btn-ghost btn-sm is-danger" data-mact="del">Supprimer le texte</button>';
      return;
    }
    if (sel.x != null) {
      box.innerHTML = '<h2>Point</h2>'
        + '<label class="tool-field">Nom<input type="text" data-mset="label" value="' + esc(sel.label || '') + '"></label>'
        + '<label class="tool-field">Description<textarea rows="2" data-mset="desc">' + esc(sel.desc || '') + '</textarea></label>'
        + '<div class="tool-row"><label>Couleur<input type="color" data-mset="color" value="' + esc(sel.color || '#b8542f') + '"></label>'
        + '<label>Taille <output data-mout="size">' + (sel.size || 9) + '</output><input type="range" min="4" max="40" step="1" data-mset="size" value="' + (sel.size || 9) + '"></label></div>'
        + '<div class="tool-row"><label>X<input type="number" min="0" max="1000" step="1" data-mset="x" value="' + Math.round(sel.x) + '"></label>'
        + '<label>Y<input type="number" min="0" max="520" step="1" data-mset="y" value="' + Math.round(sel.y) + '"></label></div>'
        + '<button class="btn btn-ghost btn-sm is-danger" data-mact="del">Supprimer le point</button>';
      return;
    }
    if (sel.points) {
      box.innerHTML = '<h2>Zone</h2>'
        + '<label class="tool-field">Nom<input type="text" data-mset="label" value="' + esc(sel.label || '') + '"></label>'
        + '<div class="tool-row"><label>Couleur<input type="color" data-mset="color" value="' + esc(sel.color || '#2e5e8c') + '"></label>'
        + '<label>Opacité <output data-mout="opacity">' + Math.round((sel.opacity == null ? .22 : sel.opacity) * 100) + '%</output><input type="range" min="0.05" max="0.8" step="0.05" data-mset="opacity" value="' + (sel.opacity == null ? .22 : sel.opacity) + '"></label></div>'
        + '<p class="meta tiny">' + sel.points.length + ' sommets · glisse les poignées blanches pour redimensionner.</p>'
        + '<button class="btn btn-ghost btn-sm is-danger" data-mact="del">Supprimer la zone</button>';
      return;
    }
    box.innerHTML = '<h2>Flèche</h2>'
      + '<label class="tool-field">Nom<input type="text" data-mset="label" value="' + esc(sel.label || '') + '"></label>'
      + '<div class="tool-row"><label>Couleur<input type="color" data-mset="color" value="' + esc(sel.color || '#b8542f') + '"></label>'
      + '<label>Épaisseur <output data-mout="width">' + (sel.width || 2.4) + '</output><input type="range" min="1" max="10" step="0.4" data-mset="width" value="' + (sel.width || 2.4) + '"></label></div>'
      + '<label class="tool-check"><input type="checkbox" data-mset="dashed"' + (sel.dashed ? ' checked' : '') + '> Pointillés</label>'
      + '<button class="btn btn-ghost btn-sm is-danger" data-mact="del">Supprimer la flèche</button>';
  }

  function mToBase(e) {
    const svg = $('#m-svg');
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: p.y };
  }

  function mSetTool(tool) {
    M.tool = tool;
    if (tool !== 'zone' && M.draft?.type === 'zone') M.draft = null;
    if (tool !== 'line' && M.draft?.type === 'line') M.draft = null;
    renderMap();
  }

  function mAddPoint(x, y) {
    mSnapshot();
    const n = M.doc.points.length + 1;
    const p = { id: uid('p'), x, y, label: 'Point ' + n, desc: '', color: M_COLORS[(n - 1) % M_COLORS.length], size: 9 };
    M.doc.points.push(p);
    M.selected = p.id;
    M.tool = 'select';
    mSaveSoon();
    renderMap();
  }

  function mAddText(x, y) {
    mSnapshot();
    const t = { id: uid('t'), x, y, text: 'Texte', size: 18, color: '#152420' };
    M.doc.texts.push(t);
    M.selected = t.id;
    M.tool = 'select';
    mSaveSoon();
    renderMap();
    setTimeout(() => {
      const ta = document.querySelector('[data-mset="text"]');
      if (ta) { ta.focus(); ta.select(); }
    }, 60);
  }

  function mCloseZone() {
    if (!M.draft || M.draft.points.length < 3) { toast('Ajoute au moins trois points.'); return; }
    mSnapshot();
    const z = {
      id: uid('z'), label: 'Zone', color: M_COLORS[(M.doc.zones.length + 2) % M_COLORS.length],
      opacity: .22, points: M.draft.points.slice()
    };
    M.doc.zones.push(z);
    M.selected = z.id;
    M.draft = null;
    M.tool = 'select';
    mSaveSoon();
    renderMap();
  }

  function mDelete(id) {
    if (!id) return;
    mSnapshot();
    M.doc.points = M.doc.points.filter((x) => x.id !== id);
    M.doc.zones = M.doc.zones.filter((x) => x.id !== id);
    M.doc.lines = M.doc.lines.filter((x) => x.id !== id);
    M.doc.texts = (M.doc.texts || []).filter((x) => x.id !== id);
    if (M.selected === id) M.selected = null;
    mSaveSoon();
    renderMap();
  }

  function mUpdateElement(sel) {
    const svg = $('#m-svg');
    if (!svg || !sel) return;
    if (sel.text != null) {
      const g = svg.querySelector('[data-mtext="' + sel.id + '"]');
      if (g) {
        g.setAttribute('transform', 'translate(' + sel.x + ',' + sel.y + ')');
        const t = g.querySelector('text');
        if (t) { t.textContent = sel.text || ''; t.setAttribute('font-size', sel.size || 18); t.setAttribute('fill', sel.color || '#152420'); }
      }
      return;
    }
    if (sel.x != null) {
      const g = svg.querySelector('[data-mpoint="' + sel.id + '"]');
      if (g) {
        const size = sel.size || 9;
        g.setAttribute('transform', 'translate(' + sel.x + ',' + sel.y + ')');
        const dot = g.querySelector('.mt-dot');
        if (dot) dot.setAttribute('r', size);
        const bg = g.querySelector('.mt-label-bg');
        if (bg) bg.setAttribute('x', size + 3);
        const tx = g.querySelector('.mt-label');
        if (tx) tx.setAttribute('x', size + 10);
      }
    } else if (sel.points) {
      const g = svg.querySelector('[data-mzone="' + sel.id + '"]');
      if (g) {
        const poly = g.querySelector('polygon');
        if (poly) {
          poly.setAttribute('points', sel.points.map((p) => p.x + ',' + p.y).join(' '));
          poly.setAttribute('fill-opacity', sel.opacity == null ? .22 : sel.opacity);
          poly.setAttribute('fill', sel.color);
          poly.setAttribute('stroke', sel.color);
        }
        const lbl = g.querySelector('.mt-zone-label');
        if (lbl) { const c = mZoneCenter(sel); lbl.setAttribute('x', c.x); lbl.setAttribute('y', c.y - 6); lbl.textContent = sel.label || ''; }
      }
    } else if (sel.x1 != null) {
      const g = svg.querySelector('[data-mline="' + sel.id + '"]');
      if (g) {
        const line = g.querySelector('line');
        if (line) {
          line.setAttribute('x1', sel.x1); line.setAttribute('y1', sel.y1);
          line.setAttribute('x2', sel.x2); line.setAttribute('y2', sel.y2);
          line.setAttribute('stroke', sel.color);
          line.setAttribute('stroke-width', sel.width || 2.4);
          line.setAttribute('stroke-dasharray', sel.dashed ? '7 5' : 'none');
        }
        const lbl = g.querySelector('.mt-line-label');
        if (lbl) { lbl.setAttribute('x', (sel.x1 + sel.x2) / 2); lbl.setAttribute('y', (sel.y1 + sel.y2) / 2 - 6); lbl.textContent = sel.label || ''; }
      }
    }
  }

  function mRenderHandles() {
    const svg = $('#m-svg');
    if (!svg) return;
    const old = svg.querySelector('#m-handles');
    if (old) old.remove();
    const html = mHandlesHTML();
    if (html) svg.insertAdjacentHTML('beforeend', html);
  }

  function bindMap() {
    const svg = $('#m-svg');
    const root = $('#carte-root');
    if (!svg || !root) return;

    svg.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('[data-mhandle]');
      const sel0 = mSelected();
      if (handle && sel0) {
        mSnapshot();
        M.drag = {
          type: 'handle', kind: handle.dataset.mhandle, index: Number(handle.dataset.index || 0),
          id: sel0.id, start: mToBase(e), base: JSON.parse(JSON.stringify(sel0))
        };
        try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
        e.preventDefault();
        return;
      }
      const pointEl = e.target.closest('[data-mpoint]');
      if (pointEl) {
        M.selected = pointEl.dataset.mpoint;
        const p = M.doc.points.find((x) => x.id === M.selected);
        if (p) {
          mSnapshot();
          M.drag = { type: 'point', id: p.id, start: mToBase(e), base: { x: p.x, y: p.y } };
          try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
          e.preventDefault();
        }
        mRenderHandles();
        renderMInspector(); renderMElements();
        return;
      }
      const zoneEl = e.target.closest('[data-mzone]');
      if (zoneEl) {
        M.selected = zoneEl.dataset.mzone;
        const z = M.doc.zones.find((x) => x.id === M.selected);
        if (z) {
          mSnapshot();
          M.drag = { type: 'zone', id: z.id, start: mToBase(e), base: JSON.parse(JSON.stringify(z)) };
          try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
          e.preventDefault();
        }
        mRenderHandles();
        renderMInspector(); renderMElements();
        return;
      }
      const lineEl = e.target.closest('[data-mline]');
      if (lineEl) {
        M.selected = lineEl.dataset.mline;
        const l = M.doc.lines.find((x) => x.id === M.selected);
        if (l) {
          mSnapshot();
          M.drag = { type: 'line', id: l.id, start: mToBase(e), base: { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 } };
          try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
          e.preventDefault();
        }
        mRenderHandles();
        renderMInspector(); renderMElements();
        return;
      }
      const textEl = e.target.closest('[data-mtext]');
      if (textEl) {
        M.selected = textEl.dataset.mtext;
        const t = M.doc.texts.find((x) => x.id === M.selected);
        if (t) {
          mSnapshot();
          M.drag = { type: 'text', id: t.id, start: mToBase(e), base: { x: t.x, y: t.y } };
          try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
          e.preventDefault();
        }
        mRenderHandles();
        renderMInspector(); renderMElements();
        return;
      }
      const base = mToBase(e);
      if (M.tool === 'pan') {
        M.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: M.view.x, vy: M.view.y, rect: svg.getBoundingClientRect() };
        try { svg.setPointerCapture?.(e.pointerId); } catch (err) {}
        e.preventDefault();
        return;
      }
      if (M.tool === 'point') { mAddPoint(base.x, base.y); return; }
      if (M.tool === 'text') { mAddText(base.x, base.y); return; }
      if (M.tool === 'zone') {
        if (!M.draft) M.draft = { type: 'zone', points: [] };
        M.draft.points.push({ x: base.x, y: base.y });
        renderMap();
        return;
      }
      if (M.tool === 'line') {
        if (!M.draft) { M.draft = { type: 'line', x1: base.x, y1: base.y, x2: base.x, y2: base.y }; renderMap(); }
        else {
          M.draft.x2 = base.x; M.draft.y2 = base.y;
          const l = { id: uid('l'), x1: M.draft.x1, y1: M.draft.y1, x2: base.x, y2: base.y, label: '', color: '#b8542f', dashed: false, width: 2.4 };
          M.doc.lines.push(l);
          M.selected = l.id;
          M.draft = null;
          M.tool = 'select';
          mSaveSoon();
          renderMap();
        }
        return;
      }
      M.selected = null;
      renderMInspector(); renderMElements();
    });

    svg.addEventListener('pointermove', (e) => {
      const d = M.drag;
      if (!d) return;
      const base = mToBase(e);
      if (d.type === 'pan') {
        const rect = d.rect;
        M.view.x = d.vx - (e.clientX - d.sx) / rect.width * M.view.w;
        M.view.y = d.vy - (e.clientY - d.sy) / rect.height * M.view.h;
        svg.setAttribute('viewBox', M.view.x + ' ' + M.view.y + ' ' + M.view.w + ' ' + M.view.h);
        return;
      }
      if (d.type === 'point') {
        const p = M.doc.points.find((x) => x.id === d.id);
        if (!p) return;
        p.x = clamp(base.x, 4, M_W - 4);
        p.y = clamp(base.y, 4, M_H - 4);
        mUpdateElement(p); mRenderHandles();
        return;
      }
      if (d.type === 'zone') {
        const z = M.doc.zones.find((x) => x.id === d.id);
        if (!z) return;
        const dx = base.x - d.start.x;
        const dy = base.y - d.start.y;
        z.points = d.base.points.map((p) => ({ x: clamp(p.x + dx, 0, M_W), y: clamp(p.y + dy, 0, M_H) }));
        mUpdateElement(z); mRenderHandles();
        return;
      }
      if (d.type === 'line') {
        const l = M.doc.lines.find((x) => x.id === d.id);
        if (!l) return;
        const dx = base.x - d.start.x;
        const dy = base.y - d.start.y;
        const bx = clamp(dx, -Math.min(d.base.x1, d.base.x2), M_W - Math.max(d.base.x1, d.base.x2));
        const by = clamp(dy, -Math.min(d.base.y1, d.base.y2), M_H - Math.max(d.base.y1, d.base.y2));
        l.x1 = d.base.x1 + bx; l.y1 = d.base.y1 + by;
        l.x2 = d.base.x2 + bx; l.y2 = d.base.y2 + by;
        mUpdateElement(l); mRenderHandles();
        return;
      }
      if (d.type === 'text') {
        const t = M.doc.texts.find((x) => x.id === d.id);
        if (!t) return;
        t.x = clamp(d.base.x + (base.x - d.start.x), 0, M_W - 20);
        t.y = clamp(d.base.y + (base.y - d.start.y), (t.size || 18), M_H - 4);
        mUpdateElement(t); mRenderHandles();
        return;
      }
      if (d.type === 'handle') {
        const sel = mSelected();
        if (!sel) return;
        if (d.kind === 'point-size') {
          const dist = Math.hypot(base.x - sel.x, base.y - sel.y);
          sel.size = clamp(Math.round(dist / 1.6), 4, 40);
        } else if (d.kind === 'line-start') {
          sel.x1 = clamp(base.x, 0, M_W); sel.y1 = clamp(base.y, 0, M_H);
        } else if (d.kind === 'line-end') {
          sel.x2 = clamp(base.x, 0, M_W); sel.y2 = clamp(base.y, 0, M_H);
        } else if (d.kind === 'line-move') {
          const dx = base.x - d.start.x;
          const dy = base.y - d.start.y;
          const bx = clamp(dx, -Math.min(d.base.x1, d.base.x2), M_W - Math.max(d.base.x1, d.base.x2));
          const by = clamp(dy, -Math.min(d.base.y1, d.base.y2), M_H - Math.max(d.base.y1, d.base.y2));
          sel.x1 = d.base.x1 + bx; sel.y1 = d.base.y1 + by;
          sel.x2 = d.base.x2 + bx; sel.y2 = d.base.y2 + by;
        } else if (d.kind === 'zone-vertex') {
          const pt = sel.points[d.index];
          if (pt) { pt.x = clamp(base.x, 0, M_W); pt.y = clamp(base.y, 0, M_H); }
        } else if (d.kind === 'zone-move') {
          const dx = base.x - d.start.x;
          const dy = base.y - d.start.y;
          sel.points = d.base.points.map((p) => ({ x: clamp(p.x + dx, 0, M_W), y: clamp(p.y + dy, 0, M_H) }));
        }
        mUpdateElement(sel);
        mRenderHandles();
        const out = document.querySelector('[data-mout="size"]');
        if (out && sel.size != null) out.textContent = sel.size;
      }
    });

    const endDrag = () => {
      if (M.drag && M.drag.type !== 'pan') mSaveSoon();
      M.drag = null;
    };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const base = mToBase(e);
      const factor = e.deltaY < 0 ? .9 : 1.1;
      const nw = clamp(M.view.w * factor, 180, 1600);
      const nh = nw * M_H / M_W;
      const rx = (base.x - M.view.x) / M.view.w;
      const ry = (base.y - M.view.y) / M.view.h;
      M.view.x = base.x - rx * nw;
      M.view.y = base.y - ry * nh;
      M.view.w = nw; M.view.h = nh;
      svg.setAttribute('viewBox', M.view.x + ' ' + M.view.y + ' ' + M.view.w + ' ' + M.view.h);
    }, { passive: false });

    root.addEventListener('click', (e) => {
      const mt = e.target.closest('[data-mtool]');
      if (mt) { mSetTool(mt.dataset.mtool); return; }
      const mm = e.target.closest('[data-mm]');
      if (mm) { M.doc.mode = mm.dataset.mm; mSaveSoon(); renderMap(); return; }
      const zoom = e.target.closest('[data-mzoom]');
      if (zoom) {
        const z = zoom.dataset.mzoom;
        if (z === 'reset') M.view = { x: 0, y: 0, w: M_W, h: M_H };
        else {
          const f = z === 'in' ? .82 : 1.22;
          const cx = M.view.x + M.view.w / 2;
          const cy = M.view.y + M.view.h / 2;
          const nw = clamp(M.view.w * f, 180, 1600);
          const nh = nw * M_H / M_W;
          M.view = { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
        }
        svg.setAttribute('viewBox', M.view.x + ' ' + M.view.y + ' ' + M.view.w + ' ' + M.view.h);
        return;
      }
      const elDel = e.target.closest('[data-mel-del]');
      if (elDel) { mDelete(elDel.dataset.melDel); return; }
      const selRow = e.target.closest('[data-mselect]');
      if (selRow) { M.selected = selRow.dataset.mselect; renderMap(); return; }
      const lgDel = e.target.closest('[data-mlegend-del]');
      if (lgDel) {
        mSnapshot();
        M.doc.legend.splice(Number(lgDel.dataset.mlegendDel), 1);
        mSaveSoon(); renderMap(); return;
      }
      const act = e.target.closest('[data-mact]');
      if (act) {
        const a = act.dataset.mact;
        if (a === 'save') { mSaveNow(); toast('Carte enregistrée.'); }
        if (a === 'undo') { mUndo(); }
        if (a === 'png') { mapPng(); }
        if (a === 'new') {
          if (!confirm('Créer une nouvelle carte ? La carte actuelle sera remplacée.')) return;
          mSnapshot();
          M.doc = mDefault(M.project);
          M.selected = null;
          mSaveNow();
          renderMap();
        }
        if (a === 'export') { download('carte-' + M.docId + '.html', mapHTML()); toast('Export HTML prêt.'); }
        if (a === 'print') {
          const w = window.open('', '_blank');
          if (!w) { toast('Autorise les fenêtres pour imprimer.'); return; }
          w.document.write(mapHTML());
          w.document.close();
          w.focus();
          setTimeout(() => w.print(), 700);
        }
        if (a === 'pick-bg') $('#m-bg-input')?.click();
        if (a === 'close-zone') mCloseZone();
        if (a === 'cancel-draft') { M.draft = null; renderMap(); }
        if (a === 'clear-all') {
          if (!confirm('Effacer tous les points, zones et flèches de la carte ?')) return;
          mSnapshot();
          M.doc.points = []; M.doc.zones = []; M.doc.lines = []; M.selected = null;
          mSaveSoon(); renderMap();
        }
        if (a === 'del') {
          const sel = mSelected();
          if (!sel) return;
          if (!confirm('Supprimer cet élément ?')) return;
          mDelete(sel.id);
        }
        if (a === 'add-legend') {
          const label = ($('#m-legend-label')?.value || '').trim();
          mSnapshot();
          const color = $('#m-legend-color')?.value || '#b8542f';
          if (!label) return;
          M.doc.legend.push({ color, label });
          mSaveSoon();
          renderMap();
        }
        return;
      }
    });

    root.addEventListener('focusin', (e) => {
      if (e.target.closest('[data-mset]')) mSnapshot();
    });
    root.addEventListener('input', (e) => {
      const lg = e.target.closest('[data-mlegend]');
      if (lg) {
        const i = Number(lg.dataset.mlegend);
        if (M.doc.legend[i]) { M.doc.legend[i].label = lg.value; mSaveSoon(); }
        return;
      }
      const set = e.target.closest('[data-mset]');
      if (!set) return;
      const sel = mSelected();
      if (!sel) return;
      const key = set.dataset.mset;
      let value = set.type === 'checkbox' ? set.checked : set.value;
      if (['size', 'opacity', 'width', 'x', 'y'].includes(key)) value = Number(value);
      sel[key] = value;
      mUpdateElement(sel);
      mRenderHandles();
      const out = document.querySelector('[data-mout="' + key + '"]');
      if (out) {
        if (key === 'opacity') out.textContent = Math.round(value * 100) + '%';
        else out.textContent = value;
      }
      mSaveSoon();
    });

    root.addEventListener('change', (e) => {
      const pos = e.target.closest('[data-mlegend-pos]');
      if (pos) { M.doc.legendPos = pos.value; mSaveSoon(); renderMap(); return; }
      const lg = e.target.closest('[data-mlegend]');
      if (lg) {
        const i = Number(lg.dataset.mlegend);
        if (M.doc.legend[i]) { M.doc.legend[i].label = lg.value; mSaveSoon(); renderMap(); }
        return;
      }
      const set = e.target.closest('[data-mset]');
      if (set) {
        const sel = mSelected();
        if (!sel) return;
        const key = set.dataset.mset;
        let value = set.type === 'checkbox' ? set.checked : set.value;
        if (['size', 'opacity', 'width', 'x', 'y'].includes(key)) value = Number(value);
        sel[key] = value;
        mSaveSoon();
        renderMap();
      }
    });

    const bgInput = $('#m-bg-input');
    if (bgInput) {
      bgInput.onchange = () => {
        const file = bgInput.files && bgInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          mSnapshot();
          M.doc.bg = String(reader.result || '');
          M.doc.mode = 'image';
          mSaveSoon();
          renderMap();
        };
        reader.readAsDataURL(file);
      };
    }
  }

  const MAP_SVG_CSS = `
    .mt-ocean{fill:#dfeaf2}
    .mt-country{fill:#e9e2cf;stroke:#cfc6ae;stroke-width:.6}
    .mt-country.alt{fill:#e4dcc6}
    .mt-grid{stroke:rgba(30,74,65,.16);stroke-width:.7}
    .mt-grid.is-main{stroke:rgba(30,74,65,.35);stroke-width:1.2}
    .mt-dot{stroke:#fff;stroke-width:2}
    .mt-label-bg{fill:rgba(255,255,255,.92);stroke:rgba(0,0,0,.08)}
    .mt-label{font:600 10px Inter,sans-serif;fill:#152420}
    .mt-zone-label,.mt-line-label{font:700 12px Inter,sans-serif;fill:#152420;paint-order:stroke;stroke:#fff;stroke-width:3px}
    .mt-legend-bg{fill:rgba(255,255,255,.94);stroke:rgba(0,0,0,.15)}
    .mt-legend-title{font:700 10px Inter,sans-serif;fill:#152420;letter-spacing:.08em;text-transform:uppercase}
    .mt-legend-item{font:500 10.5px Inter,sans-serif;fill:#152420}
    .mt-text text{font-family:Inter,sans-serif}
  `;

  function mapCSS() {
    return `
      *{box-sizing:border-box}
      body{margin:0;background:#e9e3d6;font-family:Inter,sans-serif;display:flex;justify-content:center;padding:24px}
      .mt-wrap{width:100%;max-width:1100px;background:#f7f2e7;box-shadow:0 20px 60px rgba(0,0,0,.15)}
      svg{display:block;width:100%;height:auto}
      ${MAP_SVG_CSS}
    `;
  }

  function mapHTML() {
    const svg = $('#m-svg');
    if (!svg) return '';
    const clone = svg.cloneNode(true);
    clone.querySelectorAll('#m-draft, #m-handles').forEach((n) => n.remove());
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>' + esc(M.doc ? M.doc.title : 'Carte') + '</title>'
      + '<style>' + mapCSS() + '</style></head><body><div class="mt-wrap">' + clone.outerHTML + '</div></body></html>';
  }

  function mapPng() {
    const svg = $('#m-svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.querySelectorAll('#m-draft, #m-handles').forEach((n) => n.remove());
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = MAP_SVG_CSS;
    clone.insertBefore(style, clone.firstChild);
    const data = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 2000;
      canvas.height = 1040;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) { toast('Export PNG impossible.'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'carte-' + M.docId + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Image PNG prête.');
      }, 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Export PNG impossible.'); };
    img.src = url;
  }

  function mountMap(arg) {
    if (!M.keysBound) {
      M.keysBound = true;
      document.addEventListener('keydown', (e) => {
        if (!document.querySelector('#screen-carte.is-active')) return;
        if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); mUndo(); return; }
        if ((e.key === 'Delete' || e.key === 'Backspace') && M.selected) { e.preventDefault(); mDelete(M.selected); }
      });
    }
    const parsed = parseArg(arg);
    M.docId = parsed.id || 'libre';
    M.project = projectById(parsed.id);
    M.retour = parsed.retour || (M.project ? '#/ouvrir/' + encodeURIComponent(M.project.id) : '');
    M.tool = 'select';
    M.draft = null;
    M.view = { x: 0, y: 0, w: M_W, h: M_H };
    mLoad();
    renderMap();
  }

  /* ============================================================
     HUB
     ============================================================ */
  const IDEAS = [
    { icon: 'i-map', title: 'Cartes interactives', text: 'Planisphère, points, zones, flèches et légende.', ready: true },
    { icon: 'i-news', title: 'Journal de la classe', text: 'Une de presse, fonds, photos et colonnes.', ready: true },
    { icon: 'i-timeline', title: 'Frise vivante', text: 'Des dates qui s’ouvrent en récit, à compléter par les élèves.' },
    { icon: 'i-layers', title: 'Mur d’exposition', text: 'Des cartels, des œuvres et un parcours de visite.' },
    { icon: 'i-cards', title: 'Studio d’affiche', text: 'Affiche de propagande ou de campagne, avec contraintes.' },
    { icon: 'i-quiz', title: 'Tribunal de l’histoire', text: 'Rôles, arguments, preuves et verdict.' },
    { icon: 'i-column', title: 'Infographie', text: 'Données, diagrammes et titres, à assembler.' },
    { icon: 'i-mic', title: 'Podcast', text: 'Un conducteur, des rôles et un enregistrement.' },
    { icon: 'i-doc', title: 'Boîte à preuves', text: 'Sources, citations et indices à classer.' },
    { icon: 'i-pin', title: 'Atlas sonore', text: 'Des lieux, des sons et des récits géographiques.' }
  ];

  function mountHub() {
    const root = $('#outils-root');
    if (!root) return;
    root.innerHTML = ''
      + '<header class="focusbar">'
      + '<button class="icon-btn" data-go="library" aria-label="Retour à la bibliothèque"><svg class="ico"><use href="#i-arrow-left"/></svg></button>'
      + '<div class="focusbar-title"><p class="crumb">HG-EMC SANCHEZ / Outils</p><h1 id="outils-title">Les outils de la classe</h1></div>'
      + '</header>'
      + '<div class="page tools-page">'
      + '<p class="lede">Des ateliers autonomes, utilisables depuis un lien, une activité ou le panneau du professeur. Tout se fabrique et s’enregistre sur l’appareil.</p>'
      + '<div class="tools-cards">'
      + '<a class="tool-card tool-card-journal" href="#/journal"><span class="tool-card-icon"><svg class="ico"><use href="#i-news"/></svg></span><div><h2>Journal de la classe</h2><p>Compose une une : dix fonds, photos déplaçables, manchette, chapô, colonnes, légendes. Exporte en HTML ou imprime.</p><span class="tool-card-cta">Ouvrir le journal →</span></div></a>'
      + '<a class="tool-card tool-card-map" href="#/carte"><span class="tool-card-icon"><svg class="ico"><use href="#i-map"/></svg></span><div><h2>Cartes interactives</h2><p>Planisphère ou fond importé. Place des points, dessine des zones, trace des flèches et ajoute une légende.</p><span class="tool-card-cta">Ouvrir les cartes →</span></div></a>'
      + '<a class="tool-card tool-card-roulette" href="https://yhglasalle.github.io/roulette-secret-santa/" target="_blank" rel="noopener"><span class="tool-card-icon" aria-hidden="true" style="font-size:28px;background:#e3efe0">🎄</span><div><h2>Roulette Secret Santa</h2><p>Entre la liste des prénoms, indique qui tourne la roue, et tire un prénom au hasard sans que le tourneur puisse se piocher lui-même.</p><span class="tool-card-cta">Ouvrir la roulette →</span></div></a>'
      + '</div>'
      + '<section class="tool-embed-help"><h2>Dans une activité</h2>'
      + '<p>Un lien suffit : <code>#/journal/&lt;activité&gt;</code> ou <code>#/carte/&lt;activité&gt;</code>. Les activités qui ont <code>tools: [\'journal\']</code> affichent le bouton « Créer un journal » sur leur carte.</p>'
      + '<p class="meta">Exemple : <a href="#/journal/proj_regimes">journal de l’URSS de Staline</a> · <a href="#/carte/proj_regimes">carte de l’URSS de Staline</a></p></section>'
      + '<section class="tool-ideas"><h2>Idées d’outils à venir</h2><div class="tool-idea-grid">'
      + IDEAS.map((i) => '<article class="tool-idea' + (i.ready ? ' is-ready' : '') + '"><span><svg class="ico"><use href="#' + i.icon + '"/></svg></span><h3>' + esc(i.title) + (i.ready ? ' <em>disponible</em>' : '') + '</h3><p>' + esc(i.text) + '</p></article>').join('')
      + '</div></section>'
      + '</div>';
  }

  /* ============================================================
     API
     ============================================================ */
  function mount(kind, arg) {
    if (kind === 'outils') mountHub();
    else if (kind === 'journal') mountJournal(arg);
    else if (kind === 'carte') mountMap(arg);
  }

  return { mount };
})();
