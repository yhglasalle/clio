/* ============================================================
   L'Acropole d'Athènes - visite 3D interactive et caméra AR
   ============================================================ */
(() => {
  'use strict';

  const D = window.AcropoleData || { monuments: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const PLATEAU = 9.4;

  /* ------------------------------------------------------------
     Scène
     ------------------------------------------------------------ */
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x122224, 95, 210);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 700);
  const target = new THREE.Vector3(0, 11.5, 0);
  let radius = 56;
  let theta = 0.55;
  let phi = 1.12;

  function placeCamera() {
    const sinPhi = Math.sin(phi);
    camera.position.set(
      target.x + radius * sinPhi * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * sinPhi * Math.cos(theta)
    );
    camera.lookAt(target);
  }

  function readCamera() {
    radius = camera.position.distanceTo(target);
    const dx = camera.position.x - target.x;
    const dy = camera.position.y - target.y;
    const dz = camera.position.z - target.z;
    theta = Math.atan2(dx, dz);
    phi = Math.acos(clamp(dy / (radius || 1), -1, 1));
  }

  /* ------------------------------------------------------------
     Lumières
     ------------------------------------------------------------ */
  const hemi = new THREE.HemisphereLight(0xbcd6e8, 0x5a472c, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.6);
  sun.position.set(46, 64, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -52;
  sun.shadow.camera.right = 52;
  sun.shadow.camera.top = 52;
  sun.shadow.camera.bottom = -52;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fc5e8, 0.42);
  rim.position.set(-40, 24, -35);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, 0.06));

  /* ------------------------------------------------------------
     Matériaux
     ------------------------------------------------------------ */
  const M = {
    marble: new THREE.MeshStandardMaterial({ color: 0xe3dac8, roughness: 0.82, metalness: 0.02 }),
    marbleLight: new THREE.MeshStandardMaterial({ color: 0xf0e8d7, roughness: 0.78, metalness: 0.02 }),
    marbleWarm: new THREE.MeshStandardMaterial({ color: 0xcfc0a6, roughness: 0.86, metalness: 0.02 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xb09a76, roughness: 0.95 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x7f6442, roughness: 1, flatShading: true }),
    rockDark: new THREE.MeshStandardMaterial({ color: 0x6b5436, roughness: 1, flatShading: true }),
    earth: new THREE.MeshStandardMaterial({ color: 0x5e4f36, roughness: 1 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x746049, roughness: 0.9 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0xb9832f, roughness: 0.35, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe2b45c, roughness: 0.28, metalness: 0.9 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4c6b32, roughness: 0.95 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f31, roughness: 1 }),
    house: new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ color: 0x9a4e33, roughness: 0.9 })
  };

  /* ------------------------------------------------------------
     Petits constructeurs
     ------------------------------------------------------------ */
  function box(parent, w, h, d, x, y, z, mat, ry = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function columns(parent, spots, r, h, mat) {
    const shaftGeo = new THREE.CylinderGeometry(r * 0.86, r, h, 10);
    const shaft = new THREE.InstancedMesh(shaftGeo, mat, spots.length);
    const capGeo = new THREE.BoxGeometry(r * 2.7, h * 0.05, r * 2.7);
    const cap = new THREE.InstancedMesh(capGeo, mat, spots.length);
    const base = new THREE.InstancedMesh(capGeo, mat, spots.length);
    const mtx = new THREE.Matrix4();
    spots.forEach((p, i) => {
      mtx.makeTranslation(p.x, h / 2, p.z);
      shaft.setMatrixAt(i, mtx);
      mtx.makeTranslation(p.x, h + h * 0.025, p.z);
      cap.setMatrixAt(i, mtx);
      mtx.makeTranslation(p.x, h * 0.025, p.z);
      base.setMatrixAt(i, mtx);
    });
    [shaft, cap, base].forEach((m) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); });
  }

  function pediment(parent, w, h, d, x, y, z, mat, ry = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* ------------------------------------------------------------
     Le rocher et la ville
     ------------------------------------------------------------ */
  const world = new THREE.Group();
  scene.add(world);
  let ground = null;

  function buildGround() {
    const geo = new THREE.CircleGeometry(180, 60);
    ground = new THREE.Mesh(geo, M.earth);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.2;
    ground.receiveShadow = true;
    world.add(ground);

    // maisons d'Athènes au pied du rocher
    const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    for (let i = 0; i < 70; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = 34 + rnd() * 62;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = 2.4 + rnd() * 3.4;
      const h = 1.6 + rnd() * 3.2;
      const d = 2.4 + rnd() * 3;
      box(world, w, h, d, x, h / 2, z, M.house, rnd() * 0.6);
      box(world, w * 1.12, 0.35, d * 1.12, x, h + 0.17, z, M.tile, rnd() * 0.6);
    }
  }

  function buildRock() {
    const geo = new THREE.CylinderGeometry(17.2, 23.5, 9.4, 26, 5, false);
    const pos = geo.attributes.position;
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      if (y > 3.8) continue;
      const k = 1 + (rnd() - 0.5) * 0.16;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
      pos.setY(i, y + (rnd() - 0.5) * 0.7);
    }
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, M.rock);
    rock.position.y = 4.7;
    rock.castShadow = true;
    rock.receiveShadow = true;
    world.add(rock);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(23.8, 26, 1.6, 26), M.rockDark);
    base.position.y = 0.6;
    base.receiveShadow = true;
    world.add(base);

    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(17.6, 17.2, 1, 30), M.stone);
    plateau.position.y = PLATEAU - 0.5;
    plateau.receiveShadow = true;
    plateau.castShadow = true;
    world.add(plateau);

    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2 + 0.3;
      const r = 24 + (i % 3) * 2.2;
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3 + (i % 4) * 0.5, 0), M.rockDark);
      b.position.set(Math.cos(a) * r, 0.6 + (i % 3) * 0.4, Math.sin(a) * r);
      b.rotation.set(i, i * 2, i * 0.5);
      b.castShadow = true;
      b.receiveShadow = true;
      world.add(b);
    }

    const wall = new THREE.Mesh(new THREE.CylinderGeometry(17.8, 18.2, 1.2, 30, 1, true), M.stone);
    wall.position.y = PLATEAU + 0.05;
    wall.castShadow = true;
    wall.receiveShadow = true;
    world.add(wall);
  }

  /* ------------------------------------------------------------
     Monuments
     ------------------------------------------------------------ */
  const monuments = {};

  function startMonument(id, x, y, z, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.userData.monument = id;
    world.add(g);
    monuments[id] = g;
    return g;
  }

  function buildParthenon() {
    const g = startMonument('parthenon', 5, PLATEAU, -3, -0.16);
    for (let i = 0; i < 3; i += 1) box(g, 16 - i * 0.7, 0.42, 9 - i * 0.7, 0, 0.21 + i * 0.42, 0, M.marbleWarm);
    const top = 1.26;
    const spots = [];
    const W = 6.5;
    const Z = 3.3;
    for (let i = 0; i < 8; i += 1) {
      const x = -W + (i * 2 * W) / 7;
      spots.push({ x, z: Z }, { x, z: -Z });
    }
    for (let i = 1; i < 16; i += 1) {
      const z = -Z + (i * 2 * Z) / 16;
      spots.push({ x: W, z }, { x: -W, z });
    }
    columns(g, spots, 0.27, 3.25, M.marble);
    box(g, 14.6, 0.85, 7.7, 0, top + 3.25 + 0.42, 0, M.marbleLight);
    box(g, 14.2, 0.42, 7.3, 0, top + 3.25 + 1.05, 0, M.marbleWarm);
    pediment(g, 14.2, 1.45, 0.45, 0, top + 3.67 + 0.42, 3.45, M.marbleLight);
    pediment(g, 14.2, 1.45, 0.45, 0, top + 3.67 + 0.42, -3.45, M.marbleLight);
    box(g, 14.9, 0.35, 7.9, 0, top + 5.2, 0, M.marbleWarm);
    box(g, 9.5, 3.4, 4.6, 0, top + 1.7, 0, M.marbleWarm);
    return g;
  }

  function buildPropylees() {
    const g = startMonument('propylees', -11, PLATEAU, 9, 0.42);
    box(g, 10, 0.5, 7, 0, 0.25, 0, M.marbleWarm);
    box(g, 9.2, 0.4, 6.4, 0, 0.7, 0, M.marbleWarm);
    const top = 0.9;
    const spots = [];
    for (let i = 0; i < 6; i += 1) spots.push({ x: -3.75 + i * 1.5, z: 2.6 });
    for (let i = 0; i < 6; i += 1) spots.push({ x: -3.75 + i * 1.5, z: -2.6 });
    columns(g, spots, 0.3, 3.4, M.marble);
    box(g, 8.6, 1.0, 5.6, 0, top + 3.82, 0, M.marbleLight);
    pediment(g, 8.6, 1.5, 0.5, 0, top + 4.32, 2.85, M.marbleLight);
    box(g, 2.4, 4.6, 4.4, 0, top + 2.3, 0, M.marbleWarm);
    [-5.2, 5.2].forEach((x) => {
      box(g, 2.6, 0.4, 3.8, x, 0.7, 0, M.marbleWarm);
      columns(g, [{ x, z: 1.2 }, { x, z: -1.2 }], 0.24, 2.5, M.marble);
      box(g, 2.8, 0.6, 4, x, 3.5, 0, M.marbleLight);
    });
    return g;
  }

  function buildErechtheion() {
    const g = startMonument('erechtheion', 12, PLATEAU, 8, 0.22);
    box(g, 7.4, 0.5, 5.4, 0, 0.25, 0, M.marbleWarm);
    box(g, 6.6, 2.6, 4.6, 0, 1.8, 0, M.marble);
    const spots = [];
    for (let i = 0; i < 4; i += 1) spots.push({ x: -2.4 + i * 1.6, z: 2.6 });
    columns(g, spots, 0.22, 2.6, M.marbleLight);
    box(g, 6.8, 0.6, 5.2, 0, 3.4, 0, M.marbleLight);
    pediment(g, 6.8, 1.1, 0.4, 0, 3.7, 2.6, M.marbleLight);
    // terrasse des caryatides
    box(g, 3.4, 0.5, 2.6, 2.4, 0.25, 3.4, M.marbleWarm);
    const cary = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const x = 1.4 + i * 0.72;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.5, 8), M.marbleLight);
      body.position.set(x, 1.25, 3.4);
      body.castShadow = true;
      cary.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), M.marbleLight);
      head.position.set(x, 2.1, 3.4);
      cary.add(head);
    }
    g.add(cary);
    box(g, 3.4, 0.35, 2.6, 2.4, 2.35, 3.4, M.marbleLight);
    return g;
  }

  function buildAthena() {
    const g = startMonument('athena', -1, PLATEAU, 11, 0);
    box(g, 2.6, 0.6, 2.6, 0, 0.3, 0, M.marbleWarm);
    box(g, 2.2, 1.1, 2.2, 0, 1.15, 0, M.marble);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(1.0, 4.2, 12), M.bronze);
    skirt.position.y = 3.8;
    skirt.castShadow = true;
    g.add(skirt);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 1.5, 10), M.bronze);
    torso.position.y = 6.3;
    torso.castShadow = true;
    g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), M.gold);
    head.position.y = 7.5;
    head.castShadow = true;
    g.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.9, 10), M.gold);
    helm.position.y = 8.05;
    g.add(helm);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 8.6, 6), M.gold);
    spear.position.set(0.95, 5.2, 0);
    spear.rotation.z = -0.12;
    spear.castShadow = true;
    g.add(spear);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16), M.gold);
    shield.position.set(-0.8, 5.1, 0.3);
    shield.rotation.z = Math.PI / 2;
    g.add(shield);
    return g;
  }

  function buildNike() {
    const g = startMonument('nike', -15, PLATEAU, 13, -0.5);
    box(g, 4.4, 1.2, 3.6, 0, 0.6, 0, M.marbleWarm);
    box(g, 3.8, 0.35, 3, 0, 1.35, 0, M.marbleWarm);
    const spots = [];
    for (let i = 0; i < 4; i += 1) spots.push({ x: -1.35 + i * 0.9, z: 1.15 });
    for (let i = 0; i < 4; i += 1) spots.push({ x: -1.35 + i * 0.9, z: -1.15 });
    columns(g, spots, 0.15, 1.8, M.marbleLight);
    box(g, 3.6, 0.45, 2.8, 0, 3.4, 0, M.marbleLight);
    pediment(g, 3.6, 0.7, 0.3, 0, 3.62, 1.4, M.marbleLight);
    return g;
  }

  function buildTrees() {
    const spots = [[-16, 3], [16, -6], [-6, -12], [18, 12], [-18, -4], [9, 13]];
    spots.forEach(([x, z], i) => {
      const g = new THREE.Group();
      g.position.set(x, PLATEAU, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.4, 7), M.trunk);
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      g.add(trunk);
      for (let k = 0; k < 3; k += 1) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + k * 0.25, 0), M.olive);
        crown.position.set((k - 1) * 0.6, 2.7 + k * 0.4, (k % 2 ? 0.4 : -0.3));
        crown.castShadow = true;
        g.add(crown);
      }
      world.add(g);
    });
  }

  /* ------------------------------------------------------------
     Interactions caméra
     ------------------------------------------------------------ */
  let dragging = false;
  let moved = 0;
  const pointers = new Map();
  let pinchStart = 0;
  let pinchRadius = 0;
  let tween = null;

  function tweenTo(toPos, toTarget, dur = 1000) {
    tween = {
      t0: performance.now(), dur,
      fromPos: camera.position.clone(), toPos: toPos.clone(),
      fromTgt: target.clone(), toTgt: toTarget.clone()
    };
  }

  function updateTween(now) {
    if (!tween) return;
    const k = clamp((now - tween.t0) / tween.dur, 0, 1);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
    target.lerpVectors(tween.fromTgt, tween.toTgt, e);
    camera.lookAt(target);
    if (k >= 1) { tween = null; readCamera(); }
  }

  function overview() {
    focusId = null;
    hideCard();
    tweenTo(new THREE.Vector3(4, 22, 60), new THREE.Vector3(0, 11, 0), 1100);
    updateChips();
    updateLabelsState();
  }

  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = true;
    moved = 0;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRadius = radius;
    }
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || tween) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStart > 10) radius = clamp(pinchRadius * (pinchStart / Math.max(10, dist)), 15, 100);
    } else {
      theta -= dx * 0.0052;
      phi = clamp(phi - dy * 0.0042, 0.32, 1.46);
    }
    placeCamera();
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) {
      if (dragging && moved < 8 && !tween) pick(e);
      dragging = false;
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (tween) return;
    radius = clamp(radius * (1 + e.deltaY * 0.0011), 15, 100);
    placeCamera();
  }, { passive: false });

  const raycaster = new THREE.Raycaster();
  const pointer2 = new THREE.Vector2();
  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    pointer2.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer2.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer2, camera);
    const hits = raycaster.intersectObjects(world.children, true);
    if (!hits.length) return;
    let obj = hits[0].object;
    while (obj && !obj.userData.monument) obj = obj.parent;
    if (obj) focusMonument(obj.userData.monument);
  }

  /* ------------------------------------------------------------
     Étiquettes
     ------------------------------------------------------------ */
  const labels = $('#labels');
  const hotspots = (D.monuments || []).map((m) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'hotspot';
    el.innerHTML = `<span class="pin"></span><span class="name">${m.label}</span>`;
    el.addEventListener('click', () => focusMonument(m.id));
    labels.appendChild(el);
    return { m, el, anchor: new THREE.Vector3().fromArray(m.anchor || [0, 12, 0]) };
  });

  function updateLabels() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    hotspots.forEach((hs) => {
      const v = hs.anchor.clone().project(camera);
      const visible = v.z < 1 && v.x > -1.04 && v.x < 1.04 && v.y > -1.04 && v.y < 1.04;
      if (!visible) { hs.el.classList.remove('is-on'); return; }
      hs.el.style.left = ((v.x + 1) / 2) * w + 'px';
      hs.el.style.top = ((1 - v.y) / 2) * h + 'px';
      hs.el.classList.toggle('is-on', !focusId || focusId === hs.m.id);
      hs.el.classList.toggle('is-focus', focusId === hs.m.id);
    });
  }
  function updateLabelsState() { updateLabels(); }

  /* ------------------------------------------------------------
     Fiche, quiz et focus
     ------------------------------------------------------------ */
  let focusId = null;
  let savedView = null;
  const card = $('#card');
  const chips = $('#chips');

  function updateChips() {
    chips.innerHTML = '';
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'chip' + (focusId ? '' : ' is-on');
    all.textContent = 'Toute l’Acropole';
    all.addEventListener('click', overview);
    chips.appendChild(all);
    (D.monuments || []).forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (focusId === m.id ? ' is-on' : '');
      b.textContent = m.label;
      b.addEventListener('click', () => focusMonument(m.id));
      chips.appendChild(b);
    });
  }

  function hideCard() {
    card.hidden = true;
    card.innerHTML = '';
  }

  function showCard(m) {
    card.hidden = false;
    const quiz = m.quiz;
    card.innerHTML = `
      <div class="card-head">
        <div><p class="kicker">${m.theme || 'Monument'}</p><h2>${m.label}</h2></div>
        <button type="button" class="close" data-close aria-label="Fermer">×</button>
      </div>
      <p class="lead">${m.text}</p>
      <ul class="facts">${(m.facts || []).map((f) => `<li>${f}</li>`).join('')}</ul>
      ${quiz ? `<div class="quiz">
        <p class="q">${quiz.q}</p>
        <div class="opts">${quiz.options.map((o, i) => `<button type="button" data-opt="${i}">${o}</button>`).join('')}</div>
        <p class="why">${quiz.why}</p>
      </div>` : ''}`;
    card.querySelector('[data-close]').addEventListener('click', overview);
    if (quiz) {
      card.querySelectorAll('[data-opt]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = Number(b.dataset.opt);
          card.querySelectorAll('[data-opt]').forEach((x) => {
            x.disabled = true;
            if (Number(x.dataset.opt) === quiz.answer) x.classList.add('good');
            else if (x === b) x.classList.add('bad');
          });
          card.querySelector('.why').classList.add('is-on');
        });
      });
    }
  }

  function focusMonument(id) {
    const m = (D.monuments || []).find((x) => x.id === id);
    if (!m || !m.focus) return;
    if (!focusId) savedView = { target: target.clone(), radius, theta, phi };
    focusId = id;
    hideHint();
    tweenTo(new THREE.Vector3().fromArray(m.focus.pos), new THREE.Vector3().fromArray(m.focus.target), 1150);
    showCard(m);
    updateChips();
  }

  /* ------------------------------------------------------------
     Caméra AR
     ------------------------------------------------------------ */
  const video = $('#arVideo');
  const arBtn = $('#arBtn');
  let stream = null;

  let arBusy = false;
  async function toggleAR() {
    if (arBusy) return;
    arBusy = true;
    try {
      await toggleAROnce();
    } finally {
      arBusy = false;
    }
  }

  async function toggleAROnce() {
    if (document.body.classList.contains('is-ar')) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
      document.body.classList.remove('is-ar');
      arBtn.setAttribute('aria-pressed', 'false');
      if (ground) ground.visible = true;
      scene.fog = new THREE.Fog(0x122224, 95, 210);
      toast('Caméra coupée.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('Cet appareil ne permet pas d’ouvrir la caméra ici.');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      video.srcObject = stream;
      await video.play();
      document.body.classList.add('is-ar');
      arBtn.setAttribute('aria-pressed', 'true');
      if (ground) ground.visible = false;
      scene.fog = null;
      radius = clamp(radius, 30, 70);
      placeCamera();
      toast('Bouge la tablette pour cadrer ta table, puis touche un monument.');
    } catch (err) {
      toast('Caméra refusée ou indisponible : la visite reste jouable en 3D.');
    }
  }
  arBtn.addEventListener('click', toggleAR);

  /* ------------------------------------------------------------
     Divers
     ------------------------------------------------------------ */
  const toastEl = $('#toast');
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 3200);
  }

  const hint = $('#hint');
  function hideHint() { hint.classList.add('is-off'); }

  $('#resetBtn').addEventListener('click', overview);
  $('#fsBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });

  window.addEventListener('resize', resize);
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------
     Démarrage
     ------------------------------------------------------------ */
  function build() {
    buildGround();
    buildRock();
    buildParthenon();
    buildPropylees();
    buildErechtheion();
    buildAthena();
    buildNike();
    buildTrees();
  }

  let first = true;
  function animate(now) {
    requestAnimationFrame(animate);
    updateTween(now);
    if (!tween) placeCamera();
    updateLabels();
    renderer.render(scene, camera);
    if (first) {
      first = false;
      setTimeout(() => $('#loading').classList.add('is-off'), 250);
      setTimeout(() => { $('#loading').hidden = true; }, 900);
    }
  }

  resize();
  build();
  updateChips();
  placeCamera();
  requestAnimationFrame(animate);
})();
