/* ============================================================
   Mode photo : visite interactive sur images réelles
   (peinture de Leo von Klenze 1846 + photos actuelles + documents)
   ============================================================ */
(() => {
  'use strict';
  const D = window.AcropoleData || {};
  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const stage = $('#photoStage');
  const viewport = $('#photoViewport');
  const img = $('#photoImg');
  const hot = $('#photoHotspots');
  const compare = $('#compare');
  const before = $('#compareBefore');
  const after = $('#compareAfter');
  const afterImg = $('#compareAfterImg');
  const range = $('#compareRange');
  const line = $('#compareLine');
  const lblLeft = $('#cmpLeft');
  const lblRight = $('#cmpRight');
  if (!stage || !img) return;

  const state = { mode: 'photo', scene: 'classique', compareOn: false, scale: 1, tx: 0, ty: 0 };
  const SCENE_FOR_ERA = {
    classique: 'classique', romaine: 'classique',
    '1687-avant': 'propylees', '1687-apres': 'propylees', aujourdhui: 'aujourdhui'
  };

  const cardsById = {};
  (D.monuments || []).forEach((m) => { cardsById[m.id] = m; });

  function applyTransform() {
    viewport.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.scale})`;
  }
  function resetView() {
    state.scale = 1; state.tx = 0; state.ty = 0;
    viewport.style.transform = '';
  }
  function sceneFor(era) {
    const id = SCENE_FOR_ERA[era] || 'classique';
    return (D.scenes || {})[id] || (D.scenes || {}).classique || { img: 'docs/epoque-classique.jpg', alt: '', points: [] };
  }
  function loadScene(sc) {
    img.src = sc.img;
    img.alt = sc.alt || '';
    hot.innerHTML = '';
    (sc.points || []).forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'photo-hot';
      b.style.left = p.x + '%';
      b.style.top = p.y + '%';
      b.innerHTML = `<span class="pin"></span><span class="name">${p.label}</span>`;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const card = cardsById[p.id];
        if (card && window.AcropoleUI && window.AcropoleUI.openCard) window.AcropoleUI.openCard(card);
      });
      hot.appendChild(b);
    });
  }

  /* ---------- zoom / déplacement au doigt ---------- */
  const pts = new Map();
  let startDist = 0, startScale = 1, startMid = { x: 0, y: 0 }, startTx = 0, startTy = 0;

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.photo-hot, #compare, .cmp-label')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      startMid = { x: e.clientX, y: e.clientY };
      startTx = state.tx; startTy = state.ty;
    } else if (pts.size === 2) {
      const a = Array.from(pts.values());
      startDist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
      startScale = state.scale;
    }
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      state.tx = startTx + (e.clientX - startMid.x);
      state.ty = startTy + (e.clientY - startMid.y);
      applyTransform();
    } else if (pts.size === 2) {
      const a = Array.from(pts.values());
      const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
      if (startDist > 10) {
        state.scale = clamp(startScale * (d / startDist), 1, 4);
        applyTransform();
      }
    }
  });
  const up = (e) => { pts.delete(e.pointerId); };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    if (state.mode !== 'photo') return;
    e.preventDefault();
    state.scale = clamp(state.scale * (e.deltaY < 0 ? 1.12 : 0.89), 1, 4);
    if (state.scale === 1) { state.tx = 0; state.ty = 0; }
    applyTransform();
  }, { passive: false });
  stage.addEventListener('dblclick', () => {
    if (state.mode !== 'photo') return;
    state.scale = state.scale > 1.5 ? 1 : 2.2;
    if (state.scale === 1) { state.tx = 0; state.ty = 0; }
    applyTransform();
  });

  /* ---------- comparaison avant / après ---------- */
  function setComparePos(v) {
    const p = clamp(Number(v) || 50, 0, 100);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    after.style.width = p + '%';
    line.style.left = p + '%';
    afterImg.style.width = w + 'px';
    afterImg.style.height = h + 'px';
    afterImg.style.objectFit = 'cover';
    afterImg.style.objectPosition = 'left center';
    afterImg.style.left = (-p / 100 * w) + 'px';
    if (lblLeft) lblLeft.style.opacity = p > 12 ? 1 : 0;
    if (lblRight) lblRight.style.opacity = p < 88 ? 1 : 0;
  }
  range.addEventListener('input', () => setComparePos(range.value));
  window.addEventListener('resize', () => { if (state.compareOn) setComparePos(range.value); });

  function renderCompare() {
    if (!state.compareOn) { compare.hidden = true; return; }
    compare.hidden = false;
    const now = (D.eras || {}).aujourdhui || { img: 'docs/epoque-aujourdhui.jpg' };
    const past = (D.eras || {}).classique || { img: 'docs/epoque-classique.jpg' };
    before.src = now.img;
    afterImg.src = past.img;
    if (lblLeft) lblLeft.textContent = 'Ve s. av. J.-C.';
    if (lblRight) lblRight.textContent = 'Aujourd’hui';
    setComparePos(range.value);
  }

  function setScene(sceneId) {
    state.scene = sceneId;
    loadScene((D.scenes || {})[sceneId] || { img: 'docs/epoque-classique.jpg', alt: '', points: [] });
    resetView();
    if (state.compareOn) renderCompare();
  }

  function setEra(eraId) {
    const id = SCENE_FOR_ERA[eraId] || 'classique';
    if (state.compareOn) {
      // en comparaison : la partie gauche suit l'époque choisie, la droite reste aujourd'hui
      const past = (D.scenes || {})[id] || (D.scenes || {}).classique || { img: 'docs/epoque-classique.jpg' };
      afterImg.src = past.img;
      setComparePos(range.value);
      return;
    }
    if (id !== state.scene || !img.getAttribute('src')) setScene(id);
  }

  function setMode(mode) {
    state.mode = mode;
    if (mode === 'photo') {
      stage.hidden = false;
      if (state.compareOn) renderCompare();
      else if (!img.getAttribute('src')) setScene(state.scene);
    } else {
      stage.hidden = true;
    }
  }

  function toggleCompare(on) {
    state.compareOn = on === undefined ? !state.compareOn : !!on;
    if (state.compareOn) {
      loadScene((D.scenes || {}).classique || { img: 'docs/epoque-classique.jpg', alt: '', points: [] });
      resetView();
      hot.innerHTML = '';
      renderCompare();
    } else {
      compare.hidden = true;
      setScene(state.scene);
    }
  }

  setScene('classique');
  setMode('photo');
  window.AcropolePhoto = { setEra, setScene, setMode, toggleCompare, resetView, state };
})();
