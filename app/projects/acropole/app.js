/* ============================================================
   L'Acropole d'Athènes — visite 3D interactive, époques et caméra AR
   ============================================================ */
(() => {
  'use strict';

  const D = window.AcropoleData || { monuments: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PLATEAU = 10;

  /* ---------------- époques ---------------- */
  const ERAS = [
    { id: 'classique', label: 'Ve s. av. J.-C.', note: 'Acropole classique : marbre peint, toits de tuiles, Athéna Parthénos dans le temple et procession des Panathénées.', poly: true, roof: true, damage: false, athena: true, figures: true, odeon: false, minaret: false, scaffold: false },
    { id: 'romaine', label: 'Époque romaine', note: 'Athènes romaine : monuments entretenus, Odéon d’Hérode Atticus construit au pied du rocher en 161 apr. J.-C.', poly: false, roof: true, damage: false, athena: false, figures: false, odeon: true, minaret: false, scaffold: false },
    { id: '1687-avant', label: '1687 · avant', note: 'Avant le siège vénitien : le Parthénon est devenu une mosquée, avec un minaret sur son côté ouest.', poly: false, roof: true, damage: false, athena: false, figures: false, odeon: true, minaret: true, scaffold: false },
    { id: '1687-apres', label: '1687 · après', note: 'Le 26 septembre 1687, une bombe vénitienne atteint la poudrière du Parthénon : la toiture explose, les colonnes tombent.', poly: false, roof: false, damage: true, athena: false, figures: false, odeon: true, minaret: false, scaffold: false },
    { id: 'aujourdhui', label: 'Aujourd’hui', note: 'Ruines consolidées et chantiers de restauration : échafaudages sur le Parthénon.', poly: false, roof: false, damage: true, athena: false, figures: false, odeon: true, minaret: false, scaffold: true }
  ];
  let era = 'classique';

  /* ---------------- rendu ---------------- */
  const canvas = $('#scene');
  let noWebGL = false;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (err) {
    noWebGL = true;
    renderer = { setPixelRatio() {}, setSize() {}, render() {}, shadowMap: {}, setClearColor() {}, domElement: canvas };
  }
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);
  const target = new THREE.Vector3(0, 12, 0);
  let radius = 62;
  let theta = 0.62;
  let phi = 1.13;

  function placeCamera() {
    const sp = Math.sin(phi);
    camera.position.set(
      target.x + radius * sp * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * sp * Math.cos(theta)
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

  /* ---------------- ciel, lumières ---------------- */
  function skyTexture() {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, '#2b5f9c');
    gr.addColorStop(0.42, '#7fb0d8');
    gr.addColorStop(0.72, '#d8d3c2');
    gr.addColorStop(0.86, '#f2d3a3');
    gr.addColorStop(1, '#e9c08d');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 512);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xcfd3cc, 150, 430);

  scene.add(new THREE.HemisphereLight(0xbfd8ee, 0x6a5538, 0.72));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.9);
  sun.position.set(58, 78, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(DPR > 1.5 ? 2048 : 1024, DPR > 1.5 ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 220 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fc5e8, 0.55);
  rim.position.set(-50, 30, -45);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, 0.08));

  /* ---------------- textures procédurales ---------------- */
  function tex(w, h, draw, rx = 1, ry = 1) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const marbleTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#ece4d3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i += 1) {
      const x = rnd() * w, y = rnd() * h, l = 20 + rnd() * 90;
      g.strokeStyle = `rgba(${160 + rnd() * 50},${150 + rnd() * 45},${130 + rnd() * 40},${0.05 + rnd() * 0.12})`;
      g.lineWidth = 0.6 + rnd() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.5, y + (rnd() - 0.5) * 24, x + l, y + (rnd() - 0.5) * 18); g.stroke();
    }
  }, 2, 2);

  const marbleWarmTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#d6c7ab'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i += 1) {
      g.fillStyle = `rgba(${120 + rnd() * 60},${100 + rnd() * 50},${70 + rnd() * 40},${0.05 + rnd() * 0.12})`;
      g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 30, 2 + rnd() * 5);
    }
  }, 2, 2);

  const rockTex = tex(512, 256, (g, w, h) => {
    g.fillStyle = '#a88a61'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i += 1) {
      g.fillStyle = `rgba(${90 + rnd() * 80},${70 + rnd() * 60},${40 + rnd() * 45},${0.08 + rnd() * 0.2})`;
      g.fillRect(rnd() * w, rnd() * h, 8 + rnd() * 46, 2 + rnd() * 8);
    }
    for (let i = 0; i < 22; i += 1) {
      g.strokeStyle = `rgba(70,50,30,${0.1 + rnd() * 0.18})`;
      g.lineWidth = 1 + rnd() * 2;
      const y = rnd() * h;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 40) g.lineTo(x, y + (rnd() - 0.5) * 18);
      g.stroke();
    }
  }, 3, 1.4);

  const roofTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#c9bea8'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r += 1) {
      for (let c = 0; c < 16; c += 1) {
        const x = c * 16 + (r % 2 ? 8 : 0), y = r * 16;
        g.fillStyle = `rgb(${205 + rnd() * 28},${194 + rnd() * 26},${172 + rnd() * 24})`;
        g.beginPath(); g.moveTo(x, y + 15); g.lineTo(x, y + 6); g.quadraticCurveTo(x + 8, y - 2, x + 16, y + 6); g.lineTo(x + 16, y + 15); g.fill();
        g.strokeStyle = 'rgba(90,80,60,.25)'; g.lineWidth = 0.8; g.stroke();
      }
    }
  }, 4, 4);

  const friezeBlueTex = tex(512, 64, (g, w, h) => {
    g.fillStyle = '#2e5f92'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e2b45c';
    for (let x = 0; x < w; x += 32) {
      g.fillRect(x + 2, 8, 12, h - 16);
      g.fillStyle = '#b03a2e'; g.fillRect(x + 18, 10, 8, h - 20);
      g.fillStyle = '#e2b45c';
    }
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, 0, w, 6);
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, h - 8, w, 8);
  }, 4, 1);

  const triglyphTex = tex(512, 64, (g, w, h) => {
    g.fillStyle = '#e9e1cf'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = '#3a3a38';
      for (let k = 0; k < 3; k += 1) g.fillRect(x + 10 + k * 8, 12, 4, h - 24);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x, 8, 64, 3); g.fillRect(x, h - 10, 64, 3);
      g.fillStyle = '#e3d8c0'; g.fillRect(x + 36, 12, 22, h - 24);
    }
  }, 3, 1);

  const wallTex = tex(256, 128, (g, w, h) => {
    g.fillStyle = '#c2b08f'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const x = c * 32 + (r % 2 ? 16 : 0), y = r * 16;
        g.fillStyle = `rgba(${150 + rnd() * 50},${130 + rnd() * 45},${95 + rnd() * 35},.9)`;
        g.fillRect(x + 1, y + 1, 30, 14);
        g.strokeStyle = 'rgba(70,55,35,.35)'; g.lineWidth = 1; g.strokeRect(x + 1, y + 1, 30, 14);
      }
    }
  }, 6, 1.6);

  /* ---------------- matériaux ---------------- */
  const MAT = {
    marble: new THREE.MeshStandardMaterial({ map: marbleTex, color: 0xffffff, roughness: 0.72, metalness: 0.02 }),
    marbleLight: new THREE.MeshStandardMaterial({ map: marbleTex, color: 0xfbf6ea, roughness: 0.68, metalness: 0.02 }),
    marbleWarm: new THREE.MeshStandardMaterial({ map: marbleWarmTex, color: 0xffffff, roughness: 0.86, metalness: 0.02 }),
    friezeBlue: new THREE.MeshStandardMaterial({ map: friezeBlueTex, roughness: 0.8 }),
    triglyph: new THREE.MeshStandardMaterial({ map: triglyphTex, roughness: 0.82 }),
    roof: new THREE.MeshStandardMaterial({ map: roofTex, color: 0xffffff, roughness: 0.85 }),
    rock: new THREE.MeshStandardMaterial({ map: rockTex, color: 0xffffff, roughness: 1, flatShading: true }),
    rockDark: new THREE.MeshStandardMaterial({ color: 0x6b5436, roughness: 1, flatShading: true }),
    wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95 }),
    earth: new THREE.MeshStandardMaterial({ color: 0x6f5d41, roughness: 1 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x9a6a28, roughness: 0.34, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe2b45c, roughness: 0.26, metalness: 0.9 }),
    ivory: new THREE.MeshStandardMaterial({ color: 0xf3e7cf, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.9 }),
    house: new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ color: 0xa8543a, roughness: 0.9 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x55703a, roughness: 0.95, flatShading: true }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f31, roughness: 1 }),
    hill: new THREE.MeshStandardMaterial({ color: 0x8fa0a8, roughness: 1, flatShading: true }),
    hill2: new THREE.MeshStandardMaterial({ color: 0x9aa8ac, roughness: 1, flatShading: true }),
    skin: new THREE.MeshStandardMaterial({ color: 0xcaa27e, roughness: 0.8 })
  };
  const CLOTH = [0x9e3b2b, 0xe2b45c, 0x2f5d8c, 0xcfc0a6, 0x4c6b32, 0x7a4b8c, 0xd98a3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));

  const eraParts = { poly: [], roofs: [], damage: [], rubble: [], scaffold: [], spectators: [], cutaway: [] };
  let minaret = null, athenaParthenos = null, procession = null, odeon = null;

  /* ---------------- helpers ---------------- */
  const world = new THREE.Group();
  scene.add(world);
  let ground = null;

  function box(parent, w, h, d, x, y, z, mat, ry = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function polyTarget(mesh, painted) {
    eraParts.poly.push({ mesh, plain: mesh.material, painted });
    return mesh;
  }

  /* colonnes doriques en instance (fût + chapiteau) */
  function doricColumns(parent, spots, r, h, mat) {
    const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 0.8, r, h, 14, 1), mat, spots.length);
    const echinus = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 1.25, r * 0.85, r * 0.55, 14), mat, spots.length);
    const abacus = new THREE.InstancedMesh(new THREE.BoxGeometry(r * 2.8, r * 0.42, r * 2.8), mat, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach((p, i) => {
      m4.makeTranslation(p.x, h / 2, p.z); shaft.setMatrixAt(i, m4);
      m4.makeTranslation(p.x, h + r * 0.275, p.z); echinus.setMatrixAt(i, m4);
      m4.makeTranslation(p.x, h + r * 0.75, p.z); abacus.setMatrixAt(i, m4);
    });
    [shaft, echinus, abacus].forEach((m) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); });
  }
  /* colonnes ioniques (base + fût + chapiteau à volutes) */
  function ionicColumns(parent, spots, r, h, mat) {
    const base = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 1.35, r * 1.5, h * 0.07, 14), mat, spots.length);
    const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 0.86, r, h, 14, 1), mat, spots.length);
    const volute = new THREE.InstancedMesh(new THREE.BoxGeometry(r * 3.1, r * 0.8, r * 1.6), mat, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach((p, i) => {
      m4.makeTranslation(p.x, h * 0.035, p.z); base.setMatrixAt(i, m4);
      m4.makeTranslation(p.x, h * 0.07 + h / 2, p.z); shaft.setMatrixAt(i, m4);
      m4.makeTranslation(p.x, h * 1.07 + r * 0.4, p.z); volute.setMatrixAt(i, m4);
    });
    [base, shaft, volute].forEach((m) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); });
  }

  /* fronton triangulaire */
  function pediment(parent, w, h, d, x, y, z, mat, ry = 0, paintedMat = null) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    if (paintedMat) polyTarget(m, paintedMat);
    return m;
  }

  /* toit à deux pans */
  function gableRoof(parent, len, width, rise, x, y, z, ry = 0, mat = MAT.roof) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const half = width / 2;
    const slope = Math.hypot(half, rise);
    const ang = Math.atan2(rise, half);
    const a = new THREE.Mesh(new THREE.BoxGeometry(len, 0.22, slope), mat);
    a.position.set(0, rise / 2, half / 2);
    a.rotation.x = -ang;
    const b = a.clone();
    b.position.z = -half / 2;
    b.rotation.x = ang;
    [a, b].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(len, 0.22, 0.3), mat);
    ridge.position.y = rise;
    g.add(ridge);
    parent.add(g);
    return g;
  }

  /* ---------------- sol, ville, collines ---------------- */
  let cityGroup = null;
  function buildGround() {
    ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64), MAT.earth);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.3;
    ground.receiveShadow = true;
    world.add(ground);

    cityGroup = new THREE.Group();
    world.add(cityGroup);

    // collines lointaines (Lycabette, Hymette)
    const hills = [
      [-95, 34, 120, 34, 62], [120, 30, 110, 30, 58], [40, 26, 170, 44, 66], [-150, 30, 60, 32, 60], [170, 36, -20, 38, 66]
    ];
    hills.forEach(([x, h, z, r, sy], i) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, sy, 8), i % 2 ? MAT.hill2 : MAT.hill);
      m.position.set(x, sy / 2 - 2, z);
      m.scale.set(1, h / sy, 1);
      cityGroup.add(m);
    });

    // ville d'Athènes autour du rocher
    for (let i = 0; i < 110; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = 32 + rnd() * 80;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = 2.4 + rnd() * 3.2, h = 1.5 + rnd() * 2.6, d = 2.4 + rnd() * 3;
      box(cityGroup, w, h, d, x, h / 2, z, MAT.house, rnd() * 0.6);
      box(cityGroup, w * 1.14, 0.35, d * 1.14, x, h + 0.17, z, MAT.tile, rnd() * 0.6);
    }
  }

  /* ---------------- le rocher ---------------- */
  let outskirts = null;
  function buildRock() {
    const geo = new THREE.CylinderGeometry(18.2, 26, 10, 40, 8, false);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      if (y > 3.6) continue;
      const t = i * 0.37;
      const k = 1 + (Math.sin(t * 1.7) + Math.sin(t * 0.6 + 1.3)) * 0.045;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
      pos.setY(i, y + Math.sin(t * 2.3) * 0.35);
    }
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, MAT.rock);
    rock.position.y = 5.2;
    rock.castShadow = true; rock.receiveShadow = true;
    world.add(rock);

    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(18.6, 18.2, 1.1, 40), MAT.stone || MAT.marbleWarm);
    plateau.position.y = PLATEAU - 0.55;
    plateau.receiveShadow = true; plateau.castShadow = true;
    world.add(plateau);

    // mur de soutènement du plateau
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(18.8, 19.4, 2.2, 40, 1, true), MAT.wall);
    wall.position.y = PLATEAU - 0.8;
    wall.receiveShadow = true;
    world.add(wall);

    // éboulis rocheux et théâtres au pied du rocher (masqués en AR : la maquette reste posée sur le repère)
    outskirts = new THREE.Group();
    world.add(outskirts);
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2 + 0.3;
      const r = 25 + (i % 3) * 2.4;
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + (i % 4) * 0.55, 0), MAT.rockDark);
      b.position.set(Math.cos(a) * r, 0.5 + (i % 3) * 0.35, Math.sin(a) * r);
      b.rotation.set(i, i * 2, i * 0.5);
      b.castShadow = true; b.receiveShadow = true;
      outskirts.add(b);
    }

    // oliviers
    [[-16.5, 3.5], [16.5, -6], [-7, -13], [17.5, 12.5], [-18, -4], [9, 14], [-14, 14.5]].forEach(([x, z]) => {
      const g = new THREE.Group();
      g.position.set(x, PLATEAU, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 2.6, 7), MAT.trunk);
      trunk.position.y = 1.3; trunk.rotation.z = 0.08; trunk.castShadow = true; g.add(trunk);
      for (let k = 0; k < 4; k += 1) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 + (k % 2) * 0.35, 1), MAT.olive);
        crown.position.set((k - 1.5) * 0.55, 3.0 + (k % 2) * 0.45, (k % 2 ? 0.4 : -0.35));
        crown.scale.y = 0.8;
        crown.castShadow = true; g.add(crown);
      }
      world.add(g);
    });
  }

  /* ---------------- monuments ---------------- */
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

  /* ---- Parthénon : 8 x 17 colonnes doriques ---- */
  function buildParthenon() {
    const g = startMonument('parthenon', 5, PLATEAU, -3, -0.14);
    // crépis (3 degrés)
    for (let i = 0; i < 3; i += 1) box(g, 16.6 - i * 0.55, 0.42, 9.8 - i * 0.55, 0, 0.21 + i * 0.42, 0, i === 2 ? MAT.marble : MAT.marbleWarm);
    const top = 1.26;
    const W = 7.2, Z = 4.0, r = 0.47, h = 5.15;
    const spots = [];
    for (let i = 0; i < 8; i += 1) { const x = -W + (i * 2 * W) / 7; spots.push({ x, z: Z }, { x, z: -Z }); }
    for (let i = 1; i < 17; i += 1) { const z = -Z + (i * 2 * Z) / 17; spots.push({ x: W, z }, { x: -W, z }); }
    doricColumns(g, spots, r, h, MAT.marble);
    const topCol = top + h + r * 0.95;
    // entablement
    box(g, 15.9, 0.62, 8.7, 0, topCol + 0.31, 0, MAT.marble);
    const frieze = box(g, 15.9, 0.58, 8.72, 0, topCol + 0.92, 0, MAT.triglyph);
    box(g, 16.5, 0.24, 9.3, 0, topCol + 1.33, 0, MAT.marbleLight);
    const pedY = topCol + 1.45;
    // frontons peints à l'époque classique
    const pedFront = pediment(g, 15.9, 1.95, 0.5, 0, pedY, 4.3, MAT.marbleLight);
    const pedBack = pediment(g, 15.9, 1.95, 0.5, 0, pedY, -4.3, MAT.marbleLight);
    const pedPainted = new THREE.MeshStandardMaterial({ color: 0x2e5f92, roughness: 0.8 });
    const pedPainted2 = new THREE.MeshStandardMaterial({ color: 0x3d6fa5, roughness: 0.8 });
    eraParts.poly.push({ mesh: pedFront, plain: MAT.marbleLight, painted: pedPainted });
    eraParts.poly.push({ mesh: pedBack, plain: MAT.marbleLight, painted: pedPainted2 });
    // frise peinte : on remplace la texture par un matériau bleu
    const friezePainted = new THREE.MeshStandardMaterial({ map: friezeBlueTex, roughness: 0.8 });
    eraParts.poly.push({ mesh: frieze, plain: MAT.triglyph, painted: friezePainted });

    // acrotères (palmettes dorées)
    [-W - 0.35, W + 0.35].forEach((x) => {
      [4.25, -4.25].forEach((z) => {
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 6), MAT.marbleLight);
        m.position.set(x, pedY + 1.0, z);
        polyTarget(m, MAT.gold);
        g.add(m);
      });
    });

    // toit
    const roofGroup = gableRoof(g, 16.3, 9.1, 2.05, 0, pedY, 0);
    eraParts.roofs.push(roofGroup);

    // cella (murs) — on garde le mur du fond et les longs côtés, le mur avant est retirable pour la coupe
    const cellaH = h - 0.2;
    box(g, 9.8, cellaH, 0.45, 0, top + cellaH / 2, -3.0, MAT.marbleWarm);
    const wallL = box(g, 0.45, cellaH, 5.6, -4.9, top + cellaH / 2, -0.2, MAT.marbleWarm);
    const wallR = box(g, 0.45, cellaH, 5.6, 4.9, top + cellaH / 2, -0.2, MAT.marbleWarm);
    const wallF = box(g, 4.4, cellaH, 0.45, 0, top + cellaH / 2, 2.6, MAT.marbleWarm);
    eraParts.cutaway.push(wallF, wallL, wallR);
    // colonnade intérieure
    doricColumns(g, [{ x: -4.2, z: -2.4 }, { x: -4.2, z: -1.2 }, { x: -4.2, z: 0 }, { x: 4.2, z: -2.4 }, { x: 4.2, z: -1.2 }, { x: 4.2, z: 0 }], 0.26, 3.4, MAT.marble);

    // Athéna Parthénos chryséléphantine
    const ath = new THREE.Group();
    ath.position.set(0, top + 0.3, -1.6);
    box(ath, 2.2, 0.55, 2.2, 0, 0.28, 0, MAT.marbleWarm);
    const dress = new THREE.Mesh(new THREE.ConeGeometry(0.72, 3.0, 16), MAT.gold);
    dress.position.y = 2.05; dress.castShadow = true; ath.add(dress);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.52, 1.15, 14), MAT.ivory);
    torso.position.y = 4.05; ath.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), MAT.ivory);
    head.position.y = 4.86; ath.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 12), MAT.gold);
    helm.position.y = 5.36; ath.add(helm);
    const nike = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 8), MAT.gold);
    nike.position.set(0.52, 4.4, 0.1); ath.add(nike);
    const aegis = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.1, 18), MAT.gold);
    aegis.rotation.z = Math.PI / 2; aegis.position.set(-0.68, 2.8, 0.25); ath.add(aegis);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 6.0, 6), MAT.gold);
    spear.position.set(0.86, 3.2, 0); ath.add(spear);
    ath.visible = false;
    g.add(ath);
    athenaParthenos = ath;

    // dégâts 1687 et aujourd'hui
    const dmg = new THREE.Group();
    box(dmg, 9.6, 0.6, 7.6, 0.5, 0.4, 0.4, MAT.marbleWarm);
    box(dmg, 8.8, 1.2, 0.5, 0.6, 1.1, -2.4, MAT.marbleWarm);
    box(dmg, 0.5, 1.4, 4.4, 4.4, 1.2, 0.2, MAT.marbleWarm);
    const rubble = new THREE.Group();
    for (let i = 0; i < 26; i += 1) {
      const rr = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + (i % 5) * 0.16, 0), i % 2 ? MAT.marbleWarm : MAT.marble);
      rr.position.set(-7.5 + rnd() * 13, 0.25 + (i % 3) * 0.18, -2 + rnd() * 6.5);
      rr.rotation.set(i, i * 1.7, i * 0.6);
      rr.castShadow = true;
      rubble.add(rr);
    }
    dmg.add(rubble);
    dmg.visible = false;
    g.add(dmg);
    eraParts.damage.push(dmg);

    // minaret ottoman
    const min = new THREE.Group();
    min.position.set(-5.4, 1.2, 1.2);
    box(min, 1.1, 5.6, 1.1, 0, 2.8, 0, MAT.marbleWarm);
    box(min, 1.5, 0.3, 1.5, 0, 5.75, 0, MAT.marbleWarm);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.7, 10), MAT.roof);
    cone.position.y = 6.8; cone.castShadow = true; min.add(cone);
    min.visible = false;
    g.add(min);
    minaret = min;

    // échafaudages
    const scaf = new THREE.Group();
    for (let i = 0; i < 9; i += 1) box(scaf, 0.13, 5.8, 0.13, -7.2 + i * 1.8, 2.9, 4.25, MAT.dark);
    for (let k = 0; k < 5; k += 1) box(scaf, 14.6, 0.13, 0.13, 0, 0.9 + k * 1.25, 4.25, MAT.dark);
    box(scaf, 14.6, 0.1, 0.9, 0, 0.9, 4.25, MAT.dark);
    box(scaf, 14.6, 0.1, 0.9, 0, 3.4, 4.25, MAT.dark);
    scaf.visible = false;
    g.add(scaf);
    eraParts.scaffold.push(scaf);

    return g;
  }

  /* ---- Propylées ---- */
  function buildPropylees() {
    const g = startMonument('propylees', -11.5, PLATEAU, 10.5, 0.36);
    // rampe d'accès
    box(g, 9, 0.3, 1.4, -0.5, 0.15, 4.6, MAT.marbleWarm);
    box(g, 10, 0.5, 7.4, 0, 0.25, 0, MAT.marbleWarm);
    box(g, 9.4, 0.45, 6.8, 0, 0.72, 0, MAT.marbleWarm);
    const top = 0.95;
    // portique central : 6 colonnes doriques en façade et au fond
    const spots = [];
    for (let i = 0; i < 6; i += 1) {
      const x = -3.75 + i * 1.5;
      spots.push({ x, z: 2.7 }, { x, z: -2.7 });
    }
    doricColumns(g, spots, 0.4, 3.75, MAT.marble);
    const topCol = top + 3.75 + 0.38;
    box(g, 9.2, 0.6, 6.2, 0, topCol + 0.3, 0, MAT.marble);
    const friezeP = box(g, 9.2, 0.45, 6.22, 0, topCol + 0.82, 0, MAT.triglyph);
    eraParts.poly.push({ mesh: friezeP, plain: MAT.triglyph, painted: new THREE.MeshStandardMaterial({ map: friezeBlueTex, roughness: 0.8 }) });
    box(g, 9.6, 0.24, 6.6, 0, topCol + 1.16, 0, MAT.marbleLight);
    pediment(g, 9.2, 1.55, 0.5, 0, topCol + 1.28, 3.05, MAT.marbleLight);
    gableRoof(g, 9.6, 6.6, 1.62, 0, topCol + 1.28, 0);
    // corps central : mur à 5 portes
    box(g, 2.0, 5.1, 5.6, 0, top + 2.55, -0.2, MAT.marbleWarm);
    [-1.6, -0.8, 0, 0.8, 1.6].forEach((x) => box(g, 0.55, 3.6, 5.0, x, top + 1.8, -0.4, MAT.marbleWarm).rotation.y = 0);
    // ailes (Pinacothèque à gauche, aile droite)
    [-5.4, 5.4].forEach((x, idx) => {
      box(g, 2.8, 0.35, 4.4, x, 0.95, 0.2, MAT.marbleWarm);
      doricColumns(g, [{ x, z: 1.6 }, { x: x - 0.9, z: 2.4 }, { x: x + 0.9, z: 2.4 }], 0.3, 2.9, MAT.marble);
      box(g, 3.1, 0.5, 4.6, x, 4.1, 0.2, MAT.marble);
      gableRoof(g, 3.1, 4.6, 0.7, x, 4.35, 0.2);
      if (idx === 0) box(g, 2.6, 2.2, 0.4, x, 2.1, -2.0, MAT.marbleWarm);
    });
    return g;
  }

  /* ---- Érechthéion ---- */
  function buildErechtheion() {
    const g = startMonument('erechtheion', 12, PLATEAU, 8.6, 0.24);
    box(g, 8.2, 0.5, 6.0, 0, 0.25, 0, MAT.marbleWarm);
    box(g, 7.4, 0.35, 5.2, 0, 0.67, 0, MAT.marbleWarm);
    const top = 0.85;
    // corps principal
    box(g, 6.4, 3.1, 4.4, 0.2, top + 1.55, -0.2, MAT.marble);
    // portique est (6 colonnes ioniques)
    const east = [];
    for (let i = 0; i < 6; i += 1) east.push({ x: -2.6 + i * 1.04, z: 2.5 });
    ionicColumns(g, east, 0.2, 3.3, MAT.marbleLight);
    box(g, 6.8, 0.45, 5.6, 0.2, top + 3.55, 0.1, MAT.marbleLight);
    const frieze = box(g, 6.82, 0.34, 5.62, 0.2, top + 3.2, 0.1, MAT.marbleWarm);
    eraParts.poly.push({ mesh: frieze, plain: MAT.marbleWarm, painted: new THREE.MeshStandardMaterial({ color: 0x2e5f92, roughness: 0.85 }) });
    pediment(g, 6.8, 1.15, 0.4, 0.2, top + 3.77, 2.9, MAT.marbleLight);
    gableRoof(g, 6.9, 5.8, 1.2, 0.2, top + 3.77, 0.1);
    // portique nord (4 colonnes)
    const north = [];
    for (let i = 0; i < 4; i += 1) north.push({ x: -4.2 + i * 0.9, z: -1.5 }, { x: -4.2 + i * 0.9, z: -3.0 });
    ionicColumns(g, north, 0.19, 3.2, MAT.marbleLight);
    box(g, 3.9, 0.4, 2.4, -2.85, top + 3.45, -2.25, MAT.marbleLight);
    gableRoof(g, 2.4, 3.9, 0.7, -2.85, top + 3.65, -2.25, Math.PI / 2);
    // terrasse des Caryatides (au sud)
    box(g, 4.0, 0.5, 2.8, 2.9, 0.25, 3.0, MAT.marbleWarm);
    const cary = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const x = 1.6 + i * 0.62;
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.75, 10), MAT.marbleLight);
      robe.position.set(x, 1.25, 3.2); robe.castShadow = true; cary.add(robe);
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), MAT.marbleLight);
      chest.position.set(x, 2.12, 3.2); chest.scale.set(1, 0.8, 0.8); cary.add(chest);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), MAT.marbleLight);
      head.position.set(x, 2.4, 3.22); cary.add(head);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.2, 10), MAT.marbleLight);
      basket.position.set(x, 2.62, 3.2); cary.add(basket);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.7, 6), MAT.marbleLight);
      arm.position.set(x + 0.19, 1.9, 3.25); arm.rotation.z = 0.1; cary.add(arm);
    }
    g.add(cary);
    box(g, 4.2, 0.38, 2.8, 2.9, 2.92, 3.2, MAT.marbleLight);
    box(g, 4.2, 0.22, 2.8, 2.9, 3.25, 3.2, MAT.marbleLight);
    // olivier sacré d'Athéna
    const olive = new THREE.Group();
    olive.position.set(-5.6, top, 2.6);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.4, 2.2, 8), MAT.trunk); tr.position.y = 1.1; tr.castShadow = true; olive.add(tr);
    for (let k = 0; k < 4; k += 1) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 + (k % 2) * 0.3, 1), MAT.olive);
      c.position.set((k - 1.5) * 0.6, 2.7 + (k % 2) * 0.4, (k % 2 ? 0.4 : -0.3)); c.castShadow = true; olive.add(c);
    }
    g.add(olive);
    return g;
  }

  /* ---- Athéna Promachos (bronze, 9 m) ---- */
  function buildAthena() {
    const g = startMonument('athena', -1.2, PLATEAU, 12.2, 0.15);
    box(g, 3.0, 0.7, 3.0, 0, 0.35, 0, MAT.marbleWarm);
    box(g, 2.5, 1.6, 2.5, 0, 1.5, 0, MAT.marble);
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1.25, 5.0, 18), MAT.bronze);
    robe.position.y = 4.8; robe.castShadow = true; g.add(robe);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.08, 8, 20), MAT.gold);
    belt.rotation.x = Math.PI / 2; belt.position.y = 6.9; g.add(belt);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.64, 1.5, 16), MAT.bronze);
    torso.position.y = 7.95; torso.castShadow = true; g.add(torso);
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 10), MAT.bronze);
    shoulders.position.y = 8.65; shoulders.scale.set(1.25, 0.6, 0.8); g.add(shoulders);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), MAT.bronze);
    head.position.y = 9.6; head.castShadow = true; g.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.1, 14), MAT.gold);
    helm.position.y = 10.25; helm.castShadow = true; g.add(helm);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.9), MAT.gold);
    crest.position.set(0, 10.6, -0.15); g.add(crest);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 10.5, 8), MAT.gold);
    spear.position.set(1.15, 6.4, 0.2); spear.rotation.z = -0.1; spear.castShadow = true; g.add(spear);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.6, 8), MAT.gold);
    tip.position.set(1.67, 11.6, 0.2); g.add(tip);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.18, 24), MAT.gold);
    shield.rotation.z = Math.PI / 2; shield.position.set(-1.0, 6.5, 0.35); shield.castShadow = true; g.add(shield);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), MAT.bronze);
    boss.position.set(-1.15, 6.5, 0.35); g.add(boss);
    return g;
  }

  /* ---- Athéna Nikè ---- */
  function buildNike() {
    const g = startMonument('nike', -15.5, PLATEAU, 13.6, -0.45);
    box(g, 4.8, 1.5, 4.0, 0, 0.75, 0, MAT.marbleWarm);   // bastion
    box(g, 4.2, 0.4, 3.4, 0, 1.7, 0, MAT.marbleWarm);
    const top = 1.9;
    const spots = [];
    for (let i = 0; i < 4; i += 1) { const x = -1.35 + i * 0.9; spots.push({ x, z: 1.2 }, { x, z: -1.2 }); }
    ionicColumns(g, spots, 0.16, 2.5, MAT.marbleLight);
    box(g, 4.0, 0.42, 2.9, 0, top + 2.72, 0, MAT.marbleLight);
    box(g, 4.02, 0.28, 2.92, 0, top + 2.42, 0, MAT.marbleWarm);
    pediment(g, 4.0, 0.85, 0.32, 0, top + 2.93, 1.45, MAT.marbleLight);
    gableRoof(g, 4.0, 2.9, 0.85, 0, top + 2.93, 0);
    // balustrade du bastion avec Nikè
    box(g, 4.8, 0.7, 0.25, 0, top + 0.35, 1.8, MAT.marbleLight);
    return g;
  }

  /* ---- autel d'Athéna et petits trésors ---- */
  function buildSmall() {
    const altar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.8), MAT.marbleWarm);
    altar.position.set(5.5, PLATEAU + 0.6, 8.2); altar.castShadow = true; world.add(altar);
    box(world, 2.0, 0.3, 1.4, 5.5, PLATEAU + 1.35, 8.2, MAT.marble);
    [[-9.5, 2.5], [9.5, 1.5], [14.5, 2.0]].forEach(([x, z], i) => {
      const g = new THREE.Group();
      g.position.set(x, PLATEAU, z);
      box(g, 2.4, 2.2, 2.0, 0, 1.1, 0, MAT.marbleWarm);
      gableRoof(g, 2.6, 2.2, 0.55, 0, 2.2, 0);
      world.add(g);
    });
  }

  /* ---- théâtres (pente sud) ---- */
  function buildTheatre(x, z, ry, scale, roofed) {
    const g = new THREE.Group();
    g.position.set(x, 0.4, z);
    g.rotation.y = ry;
    g.scale.setScalar(scale);
    for (let row = 0; row < 11; row += 1) {
      const r = 4 + row * 1.25;
      const seats = new THREE.Mesh(new THREE.RingGeometry(r, r + 1.0, 40, 1, 0, Math.PI), row % 2 ? MAT.marbleWarm : MAT.marble);
      seats.rotation.x = -Math.PI / 2;
      seats.position.y = row * 0.46;
      seats.receiveShadow = true; seats.castShadow = true;
      g.add(seats);
    }
    const orchestra = new THREE.Mesh(new THREE.CircleGeometry(4, 36), MAT.marbleWarm);
    orchestra.rotation.x = -Math.PI / 2; orchestra.position.y = -0.1; g.add(orchestra);
    // scène
    const stage = box(g, 11, 2.4, 1.8, 0, 0.4, -5.6, MAT.marbleWarm);
    if (roofed) {
      // façade à arcs de l'Odéon d'Hérode Atticus
      box(g, 13, 6.5, 2.0, 0, 3.2, -6.6, MAT.wall);
      for (let i = 0; i < 5; i += 1) {
        const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.6, 16, 1, false, 0, Math.PI), MAT.marble);
        arch.rotation.x = Math.PI / 2; arch.rotation.z = 0; arch.position.set(-4.4 + i * 2.2, 2.2, -5.6);
        g.add(arch);
      }
      box(g, 14, 0.5, 9.5, 0, 7.0, -3.6, MAT.roof);
      for (let i = 0; i < 6; i += 1) box(g, 0.5, 6.5, 0.5, -6 + i * 2.4, 3.6, -8.0, MAT.marble);
    }
    // spectateurs
    const spec = new THREE.Group();
    for (let row = 1; row < 10; row += 1) {
      const r = 4 + row * 1.25 + 0.5;
      for (let k = 0; k < 9; k += 1) {
        const a = (k + 0.5) / 9 * Math.PI;
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 2, 6), CLOTH[(row + k) % CLOTH.length]);
        m.position.set(Math.cos(a) * r, row * 0.46 + 0.32, -Math.sin(a) * r);
        spec.add(m);
      }
    }
    g.add(spec);
    eraParts.spectators.push(spec);
    (outskirts || world).add(g);
    return g;
  }
  function buildTheatres() {
    buildTheatre(15, -28, -0.55, 0.92, false);
    odeon = buildTheatre(-15, -27, 0.55, 0.78, true);
    odeon.visible = false;
  }

  /* ---- procession des Panathénées ---- */
  function buildProcession() {
    const pts = [
      new THREE.Vector3(-19, PLATEAU + 0.1, 16),
      new THREE.Vector3(-14, PLATEAU + 0.1, 14),
      new THREE.Vector3(-9, PLATEAU + 0.1, 11),
      new THREE.Vector3(-3, PLATEAU + 0.1, 8),
      new THREE.Vector3(3, PLATEAU + 0.1, 3),
      new THREE.Vector3(8, PLATEAU + 0.1, -0.5)
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const group = new THREE.Group();
    const people = [];
    for (let i = 0; i < 20; i += 1) {
      const p = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.62, 3, 7), CLOTH[i % CLOTH.length]);
      body.position.y = 0.62; body.castShadow = true; p.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), MAT.skin);
      head.position.y = 1.2; p.add(head);
      group.add(p);
      people.push({ g: p, t: i / 20 });
    }
    world.add(group);
    procession = { group, curve, people };
    eraParts.figures = group;
    group.visible = false;
  }
  function animateProcession(dt) {
    if (!procession || !procession.group.visible) return;
    procession.people.forEach((p, i) => {
      p.t = (p.t + Math.max(0, dt) * 0.012) % 1;
      if (!(p.t >= 0) || p.t >= 1) p.t = 0;
      const pos = procession.curve.getPointAt(p.t);
      const next = procession.curve.getPointAt((p.t + 0.01) % 1);
      p.g.position.set(pos.x, pos.y + Math.abs(Math.sin(p.t * 70 + i)) * 0.035, pos.z);
      p.g.lookAt(next.x, pos.y, next.z);
    });
  }

  /* ---------------- époques ---------------- */
  let cutaway = false;
  function applyEraVisuals() {
    const e = ERAS.find((x) => x.id === era) || ERAS[0];
    eraParts.poly.forEach((t) => { t.mesh.material = (e.poly && !t.mesh.userData.cutAway) ? t.painted : t.plain; });
    eraParts.roofs.forEach((m) => { m.visible = e.roof && !cutaway; });
    eraParts.damage.forEach((m) => { m.visible = e.damage; });
    eraParts.scaffold.forEach((m) => { m.visible = e.scaffold; });
    if (minaret) minaret.visible = e.minaret;
    if (athenaParthenos) athenaParthenos.visible = e.athena && (cutaway || e.athena);
    if (eraParts.figures) eraParts.figures.visible = e.figures;
    if (odeon) odeon.visible = e.odeon;
    eraParts.spectators.forEach((s) => { s.visible = e.figures; });
    eraParts.cutaway.forEach((m) => { m.visible = !cutaway; });
    if (e.id === 'classique' && cutaway) {
      // en coupe, on garde la statue visible même sans toit
    }
    $$('[data-era]').forEach((b) => b.classList.toggle('is-on', b.dataset.era === e.id));
    const note = $('#eraNote');
    if (note) note.textContent = e.note || '';
  }
  function setEra(id) {
    era = id;
    if (id !== 'classique' && cutaway) cutaway = false;
    applyEraVisuals();
  }
  function setCutaway(on) {
    cutaway = !!on;
    applyEraVisuals();
  }

  /* ---------------- contrôles ---------------- */
  let dragging = false, moved = 0;
  const pointers = new Map();
  let pinchStart = 0, pinchRadius = 0;
  let tween = null;

  function tweenTo(toPos, toTarget, dur = 1000) {
    tween = { t0: performance.now(), dur, fromPos: camera.position.clone(), toPos: toPos.clone(), fromTgt: target.clone(), toTgt: toTarget.clone() };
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

  /* état AR (caméra + repère posé sur la table) */
  let arActive = false, arVisible = false, arFoundOnce = false;
  let arMode = 'free', arPlaced = false;     // 'free' : posée sur la table sans repère ; 'marker' : sur feuille imprimée
  let arSpin = 0, arScale = 1, arSpinStart = 0, arScaleStart = 1, arDragStart = null;

  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = true; moved = 0;
    if (pointers.size === 1) {
      arDragStart = { x: e.clientX, spin: arSpin };
      arSpinStart = arSpin; arScaleStart = arScale;
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRadius = radius;
      arScaleStart = arScale;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (arActive) {
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchStart > 10) arScale = clamp(arScaleStart * (d / pinchStart), 0.55, 2.6);
      } else if (pointers.size === 1 && arDragStart) {
        arSpin = arSpinStart + (e.clientX - arDragStart.x) * 0.012;
      }
      return;
    }
    if (tween) return;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStart > 10) radius = clamp(pinchRadius * (pinchStart / Math.max(10, d)), 14, 120);
    } else {
      theta -= dx * 0.0052;
      phi = clamp(phi - dy * 0.0042, 0.28, 1.48);
    }
    placeCamera();
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) {
      if (dragging && moved < 8 && !tween) pick(e);
      dragging = false;
      arDragStart = null;
    } else if (pointers.size === 1) {
      const p = pointers.values().next().value;
      arDragStart = { x: p.x, spin: arSpin };
      arSpinStart = arSpin; arScaleStart = arScale;
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (arActive) { arScale = clamp(arScale * (1 - e.deltaY * 0.0011), 0.55, 2.6); return; }
    if (tween) return;
    radius = clamp(radius * (1 + e.deltaY * 0.0011), 14, 120);
    placeCamera();
  }, { passive: false });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  /* Ne teste que les objets réellement visibles (toits retirés, ville masquée en AR…). */
  function collectVisibleHits(root, out) {
    if (!root.visible) return;
    if (root.isMesh) {
      const h = raycaster.intersectObject(root, false);
      for (let i = 0; i < h.length; i += 1) out.push(h[i]);
    }
    for (let i = 0; i < root.children.length; i += 1) collectVisibleHits(root.children[i], out);
  }
  function firstMonument(hits) {
    for (let i = 0; i < hits.length; i += 1) {
      let obj = hits[i].object;
      while (obj && !obj.userData.monument) obj = obj.parent;
      if (obj) return obj.userData.monument;
    }
    return null;
  }

  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    if (arActive && arMode === 'free') {
      // sans repère : un monument ouvre sa fiche ; la table pose / déplace la maquette
      if (!arVisible) { arPlaceAt(e.clientX, e.clientY); return; }
      raycaster.setFromCamera(ndc, camera);
      const hits = [];
      collectVisibleHits(world, hits);
      hits.sort((a, b) => a.distance - b.distance);
      if (!hits.length) { arPlaceAt(e.clientX, e.clientY); return; }
      const id = firstMonument(hits);
      if (id) focusMonument(id);
      return;
    }
    if (arActive && !arVisible) return;
    raycaster.setFromCamera(ndc, camera);
    const hits = [];
    collectVisibleHits(world, hits);
    hits.sort((a, b) => a.distance - b.distance);
    const id = firstMonument(hits);
    if (id) focusMonument(id);
  }

  /* ---------------- étiquettes ---------------- */
  const labels = $('#labels');
  const hotspots = (D.monuments || []).map((m) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'hotspot';
    el.innerHTML = `<span class="pin"></span><span class="name">${m.label}</span>`;
    el.addEventListener('click', (ev) => { ev.stopPropagation(); focusMonument(m.id); });
    labels.appendChild(el);
    return { m, el, anchor: new THREE.Vector3().fromArray(m.anchor || [0, 14, 0]) };
  });

  const OVERLAYS = [
    { a: [2.5, 17.8, -3], t: 'Colonnes doriques' },
    { a: [1, 16.4, -3], t: 'Toit en charpente et tuiles de marbre' },
    { a: [12.6, 15.6, 10.2], t: 'Colonnes ioniques' },
    { a: [-11.5, 16.2, 10.8], t: 'Propylées · porte du sanctuaire' }
  ];
  const overlaysEl = $('#overlays');
  let overlaysOn = false;
  const overlayLabels = OVERLAYS.map((o) => {
    const el = document.createElement('span');
    el.className = 'overlay-label';
    el.textContent = o.t;
    overlaysEl.appendChild(el);
    return { el, anchor: new THREE.Vector3().fromArray(o.a) };
  });

  function project(v) {
    const p = v.clone().applyMatrix4(world.matrixWorld).project(camera);
    return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight, ok: p.z < 1 && p.x > -1.05 && p.x < 1.05 && p.y > -1.05 && p.y < 1.05 };
  }
  function updateLabels() {
    if (mode !== '3d' || (arActive && !arVisible)) {
      hotspots.forEach((hs) => hs.el.classList.remove('is-on'));
      overlayLabels.forEach((o) => o.el.classList.remove('is-on'));
      return;
    }
    hotspots.forEach((hs) => {
      const p = project(hs.anchor);
      if (!p.ok) { hs.el.classList.remove('is-on'); return; }
      hs.el.style.left = p.x + 'px'; hs.el.style.top = p.y + 'px';
      hs.el.classList.toggle('is-on', !focusId || focusId === hs.m.id || arActive);
      hs.el.classList.toggle('is-focus', focusId === hs.m.id);
    });
    overlayLabels.forEach((o) => {
      const p = project(o.anchor);
      o.el.classList.toggle('is-on', overlaysOn && p.ok && !focusId);
      o.el.style.left = p.x + 'px'; o.el.style.top = p.y + 'px';
    });
  }

  /* ---------------- fiche, quiz ---------------- */
  let focusId = null;
  const card = $('#card');
  const chips = $('#chips');

  const STOPS = [
    { id: 'ensemble', label: 'Vue d’ensemble', pos: [4, 26, 68], target: [0, 12, 0] },
    { id: 'propylees', label: 'Esplanade des Propylées', pos: [-24, 15, 28], target: [-10, 12, 9] },
    { id: 'parthenon', label: 'Angle nord-ouest du Parthénon', pos: [-6, 18, 13], target: [5, 14, -3] },
    { id: 'erechtheion', label: 'Côté sud de l’Érechthéion', pos: [19, 15, 23], target: [12, 12.5, 8.5] },
    { id: 'dionysos', label: 'Belvédère théâtre de Dionysos', pos: [16, 13, -38], target: [8, 5, -22] },
    { id: 'interieur', label: 'Salle du Parthénon', pos: [2.6, 16.2, 3.4], target: [5, 14.2, -4.2] }
  ];

  function updateChips() {
    chips.innerHTML = '';
    STOPS.forEach((stop) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = stop.label;
      b.addEventListener('click', () => {
        if (mode !== '3d') setMode('3d');
        focusId = null; hideCard();
        const cut = stop.id === 'interieur';
        if (cut) { setEra('classique'); }
        setCutaway(cut);
        const pos = new THREE.Vector3().fromArray(stop.pos);
        const tgt = new THREE.Vector3().fromArray(stop.target);
        if (cut) { pos.set(5.0, 15.4, 2.6); tgt.set(5, 14.6, -4.6); }
        tweenTo(pos, tgt, 1200);
        $$('.chips .chip').forEach((c) => c.classList.toggle('is-on', c === b));
      });
      chips.appendChild(b);
    });
    chips.firstChild?.classList.add('is-on');
  }

  function hideCard() { card.hidden = true; card.innerHTML = ''; document.body.classList.remove('card-open'); }
  function openCardById(idOrObj) {
    const m = typeof idOrObj === 'string' ? (D.monuments || []).find((x) => x.id === idOrObj) : idOrObj;
    if (!m) return;
    hideHint();
    showCard(m);
    document.body.classList.add('card-open');
  }
  window.AcropoleUI = {
    openCard: openCardById,
    closeCard: () => { if (mode === '3d' && focusId) overview(); else hideCard(); }
  };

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
    card.querySelector('[data-close]').addEventListener('click', () => {
      if (arActive) { focusId = null; hideCard(); return; }
      if (mode === '3d' && focusId) { focusId = null; hideCard(); updateChips(); tweenTo(new THREE.Vector3().fromArray(STOPS[0].pos), new THREE.Vector3().fromArray(STOPS[0].target), 1000); setCutaway(false); }
      else hideCard();
    });
    document.body.classList.add('card-open');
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

  function overview() {
    focusId = null;
    hideCard();
    setCutaway(false);
    tweenTo(new THREE.Vector3().fromArray(STOPS[0].pos), new THREE.Vector3().fromArray(STOPS[0].target), 1100);
    $$('.chips .chip').forEach((c, i) => c.classList.toggle('is-on', i === 0));
  }

  function focusMonument(id) {
    const m = (D.monuments || []).find((x) => x.id === id);
    if (!m || !m.focus) return;
    if (arActive && !arVisible) return;
    focusId = id;
    hideHint();
    if (arActive) {
      // en AR, la caméra est pilotée par le repère : on ouvre seulement la fiche
      showCard(m);
      return;
    }
    if (id === 'parthenon' && era === 'classique') setCutaway(false);
    tweenTo(new THREE.Vector3().fromArray(m.focus.pos), new THREE.Vector3().fromArray(m.focus.target), 1150);
    showCard(m);
    $$('.chips .chip').forEach((c) => c.classList.remove('is-on'));
  }

  /* ---------------- mode photo / 3D, époques, audio, docs, AR ---------------- */
  let mode = '3d';
  let sceneBuilt = false;
  function setMode(next) {
    const target2 = next === 'photo' ? 'photo' : '3d';
    if (target2 === '3d' && noWebGL) {
      toast('La vue 3D n’est pas disponible sur cet appareil : la visite photo reste accessible.');
      return;
    }
    if (target2 === 'photo' && arActive) stopAR();
    mode = target2;
    document.body.classList.toggle('mode-photo', mode === 'photo');
    document.body.classList.toggle('mode-3d', mode === '3d');
    const mb = $('#modeBtn');
    if (mb) { mb.textContent = mode === '3d' ? 'Photo' : '3D'; mb.setAttribute('aria-pressed', String(mode === '3d')); }
    if (window.AcropolePhoto) window.AcropolePhoto.setMode(mode);
    if (mode === '3d') {
      if (!sceneBuilt) { build(); sceneBuilt = true; }
      applyEraVisuals();
      resize(); placeCamera();
      const l = $('#loading');
      if (l) { l.classList.remove('is-off'); l.hidden = false; setTimeout(() => { l.classList.add('is-off'); setTimeout(() => { l.hidden = true; }, 600); }, 250); }
      last = performance.now();
    }
    hideCard();
    focusId = null;
  }

  function buildEraBarButtons() {
    const mount = $('#eraButtons');
    if (!mount || mount.dataset.built === '1') return;
    mount.dataset.built = '1';
    ERAS.forEach((e) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'era-btn'; b.dataset.era = e.id; b.textContent = e.label;
      b.addEventListener('click', () => {
        if (mode === 'photo') { window.AcropolePhoto?.setEra(e.id); setEra(e.id); return; }
        setEra(e.id);
        if (e.id === 'classique') { /* rien */ }
      });
      mount.appendChild(b);
    });
  }
  function buildEraBar() {
    buildEraBarButtons();
    $('#modeBtn')?.addEventListener('click', () => setMode(mode === '3d' ? 'photo' : '3d'));
    $('#eraCompare')?.addEventListener('click', (ev) => {
      const btn = ev.currentTarget;
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      if (mode !== 'photo') setMode('photo');
      window.AcropolePhoto?.toggleCompare(on);
    });
    setEra('classique');
  }

  let audioCtx = null, ambient = null;
  function toggleAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { toast('Audio indisponible sur cet appareil.'); return; }
    const setBtn = (on) => {
      ['#audioBtn', '#eraAudio'].forEach((s) => { const b = $(s); if (b) { b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); } });
    };
    if (ambient) {
      const a = ambient;
      a.gain.gain.cancelScheduledValues(audioCtx.currentTime);
      a.gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.5);
      setTimeout(() => { try { a.src.stop(); } catch (e) {} }, 700);
      ambient = null; setBtn(false); return;
    }
    const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 3, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * 0.4;
    const src = audioCtx.createBufferSource(); src.buffer = buffer; src.loop = true;
    const filter = audioCtx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 380; filter.Q.value = 0.7;
    const lfo = audioCtx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoGain = audioCtx.createGain(); lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(filter.frequency);
    const gain = audioCtx.createGain(); gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start(); lfo.start();
    gain.gain.linearRampToValueAtTime(0.055, audioCtx.currentTime + 2.5);
    ambient = { src, gain, filter, lfo };
    setBtn(true);
  }
  $('#audioBtn')?.addEventListener('click', toggleAudio);
  $('#eraAudio')?.addEventListener('click', toggleAudio);

  $('#overlayBtn')?.addEventListener('click', (e) => {
    overlaysOn = !overlaysOn;
    e.currentTarget.setAttribute('aria-pressed', String(overlaysOn));
  });

  const docsModal = $('#docsModal');
  $('#docsBtn')?.addEventListener('click', () => { docsModal.hidden = false; });
  $('#docsClose')?.addEventListener('click', () => { docsModal.hidden = true; });
  docsModal?.addEventListener('click', (e) => { if (e.target === docsModal) docsModal.hidden = true; });

  /* ---------------- caméra AR : l'Acropole posée sur la table ---------------- */
  const video = $('#arVideo'), arBtn = $('#arBtn'), arGuide = $('#arGuide');
  let stream = null, arBusy = false, arGyroAsked = false;
  let arDetect = null;                 // canvas d'analyse (petite résolution, mode repère)
  let arLastDetect = 0, arLastSeen = 0, arSmoothReady = false, arFocalVideo = 0;
  const AR_SCALE = 0.023;              // mode repère : échelle du diorama (côté du carré imprimé = 1)
  const AR_FREE_SCALE = 0.0048;        // mode table : mètres par unité du modèle (maquette ≈ 25 cm)
  const AR_DROP = 0.45;                // hauteur estimée de la tablette au-dessus de la table (m)
  const AR_ONE = new THREE.Vector3(1, 1, 1);
  const AR_POS = new THREE.Vector3(), AR_QUAT = new THREE.Quaternion();
  const AR_M_POSE = new THREE.Matrix4(), AR_M_SPIN = new THREE.Matrix4(), AR_M_SCALE = new THREE.Matrix4();
  const arSmooth = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const arTarget = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const arAnchor = new THREE.Vector3(0, -AR_DROP, -0.6);
  const arGyro = { active: false, quat: new THREE.Quaternion(), last: 0 };
  const arFixedQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.52, 0, 0, 'YXZ'));
  const _arEuler = new THREE.Euler();
  const _arZee = new THREE.Vector3(0, 0, 1);
  const _arQ0 = new THREE.Quaternion();
  const _arQ1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

  const GUIDE_MARKER_SVG = '<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><rect x="4" y="4" width="92" height="92" fill="#000"/><rect x="17" y="17" width="66" height="66" fill="#fff"/><rect x="37" y="37" width="26" height="26" fill="#000"/><rect x="21" y="21" width="10" height="10" fill="#000"/></svg>';
  const GUIDE_TAP_SVG = '<svg viewBox="0 0 54 54"><rect width="54" height="54" rx="9" fill="#122628"/><ellipse cx="27" cy="42" rx="17" ry="5.5" fill="none" stroke="#e2b45c" stroke-width="2" stroke-dasharray="4 3"/><circle cx="27" cy="22" r="10" fill="none" stroke="#e2b45c" stroke-width="1.5" opacity=".75"/><path d="M27 29v13" stroke="#f2ecdd" stroke-width="7.5" stroke-linecap="round"/><circle cx="27" cy="22" r="5.2" fill="#f2ecdd"/></svg>';

  function arFocalFor(vw, vh) { return 0.86 * Math.max(vw, vh); }

  function arRenderGuide() {
    const icon = $('#arGuideIcon'), title = $('#arGuideTitle'), text = $('#arGuideText');
    if (!icon || !title || !text) return;
    if (arMode === 'free') {
      icon.innerHTML = GUIDE_TAP_SVG;
      title.textContent = 'Touche la table pour y poser l’Acropole';
      text.innerHTML = 'Vise un endroit dégagé de la table et touche-le : la maquette s’y pose en 3D. ' +
        '<button type="button" class="ar-guide-link" data-ar-mode="marker">Utiliser le repère imprimé</button>';
    } else {
      icon.innerHTML = GUIDE_MARKER_SVG;
      title.textContent = 'Vise la feuille « repère » posée à plat sur la table';
      text.innerHTML = 'L’Acropole apparaît en 3D au milieu de la feuille. ' +
        '<a href="repere-ar.html" target="_blank" rel="noopener">Imprimer le repère (A4)</a>' +
        '<span class="ar-guide-sep">·</span>' +
        '<button type="button" class="ar-guide-link" data-ar-mode="free">Sans repère</button>';
    }
    $$('[data-ar-mode]', arGuide).forEach((b) => {
      b.addEventListener('click', (ev) => { ev.stopPropagation(); arSetMode(b.dataset.arMode); });
    });
  }

  /* La caméra Three épouse la caméra réelle : focale estimée, cadrage « cover » de la vidéo. */
  function arApplyCamera() {
    const W = window.innerWidth, H = window.innerHeight;
    const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
    const cover = Math.max(W / vw, H / vh);
    const fScreen = (arFocalVideo || arFocalFor(vw, vh)) * cover;
    camera.position.set(0, 0, 0);
    if (arMode === 'free') camera.quaternion.copy(arGyro.active ? arGyro.quat : arFixedQuat);
    else camera.quaternion.identity();
    camera.fov = 2 * Math.atan((H / 2) / fScreen) * 180 / Math.PI;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /* Orientation de la tablette (gyroscope) → caméra virtuelle alignée sur le monde réel (Y vers le haut). */
  function onDeviceOrientation(ev) {
    if (!arActive || arMode !== 'free') return;
    if (ev.alpha == null && ev.beta == null && ev.gamma == null) return;
    const alpha = ev.alpha ? THREE.MathUtils.degToRad(ev.alpha) : 0;
    const beta = ev.beta ? THREE.MathUtils.degToRad(ev.beta) : 0;
    const gamma = ev.gamma ? THREE.MathUtils.degToRad(ev.gamma) : 0;
    const orient = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    _arEuler.set(beta, alpha, -gamma, 'YXZ');
    arGyro.quat.setFromEuler(_arEuler);
    arGyro.quat.multiply(_arQ1);
    arGyro.quat.multiply(_arQ0.setFromAxisAngle(_arZee, -THREE.MathUtils.degToRad(orient)));
    arGyro.active = true;
    arGyro.last = performance.now();
  }

  function arSetFound(found) {
    if (found === arVisible) return;
    arVisible = found;
    document.body.classList.toggle('ar-found', found);
    if (world) world.visible = found;
    if (found && !arFoundOnce) {
      arFoundOnce = true;
      toast(arMode === 'free'
        ? 'Acropole posée sur la table ! Bouge la tablette autour, glisse pour la tourner, pince pour agrandir, touche un monument.'
        : 'Repère détecté : l’Acropole est sur la table. Glisse pour la tourner, pince pour l’agrandir, touche un monument.');
    }
  }

  /* Mode repère : détection du carré imprimé et pose de la caméra. */
  function arRunDetection() {
    if (!window.ARMarker || !video.videoWidth || video.readyState < 2) return false;
    const vw = video.videoWidth, vh = video.videoHeight;
    const dw = 320, dh = Math.max(120, Math.round(320 * vh / vw));
    if (!arDetect || arDetect.w !== dw || arDetect.h !== dh) {
      const c = document.createElement('canvas');
      c.width = dw; c.height = dh;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      arDetect = { canvas: c, ctx, w: dw, h: dh };
    }
    arDetect.ctx.drawImage(video, 0, 0, dw, dh);
    const img = arDetect.ctx.getImageData(0, 0, dw, dh);
    const focal = arFocalFor(vw, vh);
    const hit = window.ARMarker.track(img, vw, vh, focal);
    if (!hit) return false;
    arFocalVideo = focal;
    AR_M_POSE.fromArray(hit.pose);
    AR_M_POSE.decompose(AR_POS, AR_QUAT, AR_ONE);
    arTarget.pos.copy(AR_POS);
    arTarget.quat.copy(AR_QUAT);
    arLastSeen = performance.now();
    if (!arSmoothReady) {
      arSmooth.pos.copy(AR_POS); arSmooth.quat.copy(AR_QUAT); arSmoothReady = true;
    }
    arSetFound(true);
    return true;
  }

  /* Mode sans repère : pose la maquette au point de la table touché (rayon → ancre dans le monde). */
  function arPlaceAt(clientX, clientY) {
    if (!arActive || arMode !== 'free') return;
    arApplyCamera();
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const d = raycaster.ray.direction;
    if (d.y < -0.12) {
      const t = clamp(-AR_DROP / d.y, 0.38, 1.35);
      arAnchor.set(d.x * t, d.y * t, d.z * t);
    } else {
      const h = Math.hypot(d.x, d.z) || 1;
      arAnchor.set((d.x / h) * 0.6, -AR_DROP, (d.z / h) * 0.6);
    }
    arPlaced = true;
    hideCard(); focusId = null;
    arSetFound(true);
  }

  function arUpdateWorld(dt) {
    if (!arVisible || !sceneBuilt) return;
    AR_M_SPIN.makeRotationY(arSpin);
    if (arMode === 'marker') {
      const k = 1 - Math.exp(-dt * 16);
      arSmooth.pos.lerp(arTarget.pos, k);
      arSmooth.quat.slerp(arTarget.quat, k);
      const s = AR_SCALE * arScale;
      AR_M_SCALE.makeScale(s, s, s);
      // world : espace local du repère -> espace caméra Three
      AR_M_POSE.compose(arSmooth.pos, arSmooth.quat, AR_ONE);
    } else {
      const s = AR_FREE_SCALE * arScale;
      AR_M_SCALE.makeScale(s, s, s);
      // ancre fixe dans le monde « gravité » : la maquette reste sur la table quand on tourne la tablette
      AR_M_POSE.makeTranslation(arAnchor.x, arAnchor.y, arAnchor.z);
    }
    AR_M_POSE.multiply(AR_M_SPIN).multiply(AR_M_SCALE);
    world.matrix.copy(AR_M_POSE);
    world.matrixWorldNeedsUpdate = true;
  }

  function arSetMode(next) {
    if (next !== 'marker' && next !== 'free') return;
    if (arMode === next) return;
    if (next === 'marker' && !window.ARMarker) { toast('Le module de réalité augmentée n’est pas chargé : recharge la page.'); return; }
    arMode = next;
    arPlaced = false; arSmoothReady = false; arFoundOnce = false; arDetect = null;
    arSpin = 0; arScale = 1; arFocalVideo = 0;
    arSetFound(false);
    document.body.classList.remove('ar-found');
    if (world) world.visible = false;
    hideCard(); focusId = null;
    arRenderGuide();
  }

  async function startAR() {
    if (noWebGL) { toast('La 3D n’est pas disponible sur cet appareil : la visite photo reste accessible.'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('Caméra indisponible ici : ouvre la page en HTTPS (Safari, Chrome) pour la réalité augmentée.');
      throw new Error('no-media');
    }
    if (mode !== '3d') setMode('3d');
    if (!sceneBuilt) { build(); sceneBuilt = true; }
    // autorisation gyroscope (iOS 13+) demandée dans le geste de l'utilisateur
    if (!arGyroAsked && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { await DeviceOrientationEvent.requestPermission(); } catch (err) {}
      arGyroAsked = true;
    }
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = stream;
    try { await video.play(); } catch (err) {}
    arActive = true; arVisible = false; arPlaced = false; arSmoothReady = false; arFoundOnce = false;
    arDetect = null; arSpin = 0; arScale = 1; arLastDetect = 0; arLastSeen = 0; arFocalVideo = 0;
    arGyro.active = false;
    arAnchor.set(0, -AR_DROP, -0.6);
    window.addEventListener('deviceorientation', onDeviceOrientation);
    document.body.classList.add('is-ar');
    document.body.classList.remove('ar-found');
    if (arBtn) arBtn.setAttribute('aria-pressed', 'true');
    if (arGuide) { arGuide.hidden = false; arRenderGuide(); }
    if (world) { world.visible = false; world.matrixAutoUpdate = false; }
    if (ground) ground.visible = false;
    if (cityGroup) cityGroup.visible = false;
    if (outskirts) outskirts.visible = false;
    scene.fog = null; scene.background = null;
    hideCard(); focusId = null; hideHint(); setCutaway(false);
    last = performance.now();
    arApplyCamera();
  }

  function stopAR() {
    if (!arActive) return;
    arActive = false; arVisible = false; arPlaced = false; arSmoothReady = false;
    arGyro.active = false;
    window.removeEventListener('deviceorientation', onDeviceOrientation);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    try { video.pause(); } catch (err) {}
    video.srcObject = null;
    document.body.classList.remove('is-ar', 'ar-found');
    if (arBtn) arBtn.setAttribute('aria-pressed', 'false');
    if (arGuide) arGuide.hidden = true;
    if (world) {
      world.visible = true;
      world.matrixAutoUpdate = true;
      world.matrix.identity();
      world.matrixWorldNeedsUpdate = true;
    }
    if (ground) ground.visible = true;
    if (cityGroup) cityGroup.visible = true;
    if (outskirts) outskirts.visible = true;
    scene.fog = new THREE.Fog(0xcfd3cc, 150, 430);
    scene.background = skyTexture();
    camera.fov = 40;
    resize(); placeCamera();
    $$('.chips .chip').forEach((c, i) => c.classList.toggle('is-on', i === 0));
  }

  async function toggleAR() {
    if (arBusy) return;
    if (arActive) { stopAR(); toast('Caméra coupée : retour à la vue 3D.'); return; }
    arBusy = true;
    try { await startAR(); }
    catch (err) {
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
      if (video) video.srcObject = null;
      document.body.classList.remove('is-ar', 'ar-found');
      if (arGuide) arGuide.hidden = true;
      if (err && err.message !== 'no-media') {
        const denied = err.name === 'NotAllowedError' || err.name === 'SecurityError';
        toast(denied ? 'Autorise l’accès à la caméra pour voir l’Acropole sur la table.' : 'Caméra indisponible : la visite 3D reste jouable.');
      }
    } finally { arBusy = false; }
  }
  arBtn?.addEventListener('click', toggleAR);

  const toastEl = $('#toast');
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('is-on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 3200);
  }
  const hint = $('#hint');
  function hideHint() { hint.classList.add('is-off'); }

  $('#fsBtn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });
  $('#resetBtn')?.addEventListener('click', () => {
    if (mode === 'photo') { window.AcropolePhoto?.resetView(); hideCard(); return; }
    if (arActive) {
      arSpin = 0; arScale = 1; hideCard(); focusId = null;
      if (arMode === 'free') arPlaceAt(window.innerWidth / 2, window.innerHeight * 0.62);
      return;
    }
    overview();
  });

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    if (arActive) { arApplyCamera(); return; }
    camera.fov = 40;
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  /* ---------------- construction ---------------- */
  function build() {
    buildGround();
    buildRock();
    buildParthenon();
    buildPropylees();
    buildErechtheion();
    buildAthena();
    buildNike();
    buildSmall();
    buildTheatres();
    buildProcession();
  }

  let last = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    if (noWebGL || mode !== '3d' || !sceneBuilt) return;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
    if (arActive) {
      if (arMode === 'marker') {
        if (video.readyState >= 2 && video.videoWidth && now - arLastDetect > 90) {
          arLastDetect = now;
          arRunDetection();
        }
        if (arVisible && now - arLastSeen > 900) { arSetFound(false); arSmoothReady = false; }
      }
      arApplyCamera();
      arUpdateWorld(dt);
    } else {
      updateTween(now);
      if (!tween) placeCamera();
    }
    animateProcession(dt);
    updateLabels();
    renderer.render(scene, camera);
  }

  resize();
  buildEraBar();
  updateChips();
  placeCamera();
  setMode('3d');
  requestAnimationFrame(animate);

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
