/* ============================================================
   L'Acropole d'Athènes - visite 3D interactive, époques et caméra AR
   ============================================================ */
(() => {
  'use strict';

  const D = window.AcropoleData || { monuments: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PLATEAU = 9.4;

  /* ------------------------------------------------------------
     Époques
     ------------------------------------------------------------ */
  const ERAS = [
    { id: 'classique', label: 'Ve s. av. J.-C.', note: 'Acropole classique : polychromie, Athéna Parthénos et procession des Panathénées.', poly: true, roof: true, damage: false, athena: true, figures: true, odeon: false, minaret: false, scaffold: false },
    { id: 'romaine', label: 'Époque romaine', note: 'Athènes romaine : monuments entretenus, Odéon d’Hérode Atticus construit en 161 apr. J.-C.', poly: false, roof: true, damage: false, athena: false, figures: true, odeon: true, minaret: false, scaffold: false },
    { id: '1687-avant', label: '1687 · avant', note: 'Avant le siège vénitien : le Parthénon est une mosquée dotée d’un minaret.', poly: false, roof: true, damage: false, athena: false, figures: false, odeon: true, minaret: true, scaffold: false },
    { id: '1687-apres', label: '1687 · après', note: 'Le 26 septembre 1687, une bombe vénitienne atteint la poudrière installée dans le Parthénon : la toiture explose.', poly: false, roof: false, damage: true, athena: false, figures: false, odeon: true, minaret: false, scaffold: false },
    { id: 'aujourdhui', label: 'Aujourd’hui', note: 'Ruines consolidées et chantiers de restauration : échafaudages sur le Parthénon.', poly: false, roof: false, damage: true, athena: false, figures: false, odeon: true, minaret: false, scaffold: true }
  ];
  let era = 'classique';

  /* ------------------------------------------------------------
     Scène
     ------------------------------------------------------------ */
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR);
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
  let radius = 60;
  let theta = 0.55;
  let phi = 1.12;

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

  /* lumières */
  scene.add(new THREE.HemisphereLight(0xbcd6e8, 0x5a472c, 0.5));
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.6);
  sun.position.set(46, 64, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(DPR > 1.5 ? 2048 : 1024, DPR > 1.5 ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 190 });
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
    ivory: new THREE.MeshStandardMaterial({ color: 0xf3e7cf, roughness: 0.55 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4c6b32, roughness: 0.95 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f31, roughness: 1 }),
    house: new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ color: 0x9a4e33, roughness: 0.9 }),
    red: new THREE.MeshStandardMaterial({ color: 0x9e3b2b, roughness: 0.8 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2f5d8c, roughness: 0.8 }),
    ochre: new THREE.MeshStandardMaterial({ color: 0xc9963f, roughness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.9 })
  };

  const eraParts = {
    poly: [], roofs: [], damage: [], rubble: [], scaffold: [],
    minaret: null, athena: null, figures: null, odeon: null, spectators: []
  };
  function polyTarget(mesh, painted) {
    eraParts.poly.push({ mesh, plain: mesh.material, painted });
    return mesh;
  }

  /* ------------------------------------------------------------
     Constructeurs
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
    const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 0.86, r, h, 10), mat, spots.length);
    const capGeo = new THREE.BoxGeometry(r * 2.7, h * 0.05, r * 2.7);
    const cap = new THREE.InstancedMesh(capGeo, mat, spots.length);
    const base = new THREE.InstancedMesh(capGeo, mat, spots.length);
    const mtx = new THREE.Matrix4();
    spots.forEach((p, i) => {
      mtx.makeTranslation(p.x, h / 2, p.z); shaft.setMatrixAt(i, mtx);
      mtx.makeTranslation(p.x, h + h * 0.025, p.z); cap.setMatrixAt(i, mtx);
      mtx.makeTranslation(p.x, h * 0.025, p.z); base.setMatrixAt(i, mtx);
    });
    [shaft, cap, base].forEach((m) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); });
  }
  function pediment(parent, w, h, d, x, y, z, mat, ry = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* ------------------------------------------------------------
     Sol, rocher, plateau
     ------------------------------------------------------------ */
  const world = new THREE.Group();
  scene.add(world);
  let ground = null;

  function buildGround() {
    ground = new THREE.Mesh(new THREE.CircleGeometry(180, 60), M.earth);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.2;
    ground.receiveShadow = true;
    world.add(ground);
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
    rock.castShadow = true; rock.receiveShadow = true;
    world.add(rock);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(23.8, 26, 1.6, 26), M.rockDark);
    base.position.y = 0.6; base.receiveShadow = true;
    world.add(base);

    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2 + 0.3;
      const r = 24 + (i % 3) * 2.2;
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3 + (i % 4) * 0.5, 0), M.rockDark);
      b.position.set(Math.cos(a) * r, 0.6 + (i % 3) * 0.4, Math.sin(a) * r);
      b.rotation.set(i, i * 2, i * 0.5);
      b.castShadow = true; b.receiveShadow = true;
      world.add(b);
    }

    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(17.6, 17.2, 1, 30), M.stone);
    plateau.position.y = PLATEAU - 0.5;
    plateau.receiveShadow = true; plateau.castShadow = true;
    world.add(plateau);

    const wall = new THREE.Mesh(new THREE.CylinderGeometry(17.8, 18.2, 1.2, 30, 1, true), M.stone);
    wall.position.y = PLATEAU + 0.05;
    wall.castShadow = true; wall.receiveShadow = true;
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
    const W = 6.5, Z = 3.3;
    for (let i = 0; i < 8; i += 1) { const x = -W + (i * 2 * W) / 7; spots.push({ x, z: Z }, { x, z: -Z }); }
    for (let i = 1; i < 16; i += 1) { const z = -Z + (i * 2 * Z) / 16; spots.push({ x: W, z }, { x: -W, z }); }
    columns(g, spots, 0.27, 3.25, M.marble);
    box(g, 14.6, 0.85, 7.7, 0, top + 3.25 + 0.42, 0, M.marbleLight);
    const frieze = box(g, 14.2, 0.42, 7.3, 0, top + 3.25 + 1.05, 0, M.marbleWarm);
    polyTarget(frieze, M.ochre);
    for (let i = 0; i < 14; i += 1) {
      const tri = box(g, 0.34, 0.34, 0.2, -6.2 + i * 0.96, top + 3.25 + 1.05, 3.72, M.blue);
      polyTarget(tri, M.blue);
      const tri2 = box(g, 0.34, 0.34, 0.2, -6.2 + i * 0.96, top + 3.25 + 1.05, -3.72, M.blue);
      polyTarget(tri2, M.blue);
    }
    const ped1 = pediment(g, 14.2, 1.45, 0.45, 0, top + 3.67 + 0.42, 3.45, M.marbleLight);
    polyTarget(ped1, M.blue);
    const ped2 = pediment(g, 14.2, 1.45, 0.45, 0, top + 3.67 + 0.42, -3.45, M.marbleLight);
    polyTarget(ped2, M.blue);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16), M.gold);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, top + 4.35, 3.72);
    g.add(shield);
    polyTarget(shield, M.gold);
    const roof = box(g, 14.9, 0.35, 7.9, 0, top + 5.2, 0, M.marbleWarm);
    eraParts.roofs.push(roof);

    // cella en U : visible de face
    box(g, 9.6, 3.4, 0.35, 0, top + 1.7, -2.2, M.marbleWarm);
    box(g, 0.35, 3.4, 4.4, -4.6, top + 1.7, 0, M.marbleWarm);
    box(g, 0.35, 3.4, 4.4, 4.6, top + 1.7, 0, M.marbleWarm);

    // Athéna Parthénos chryséléphantine
    const ath = new THREE.Group();
    ath.position.set(0, top + 0.4, -1.2);
    box(ath, 1.8, 0.5, 1.8, 0, 0.25, 0, M.marbleWarm);
    const dress = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.7, 14), M.gold);
    dress.position.y = 1.85; dress.castShadow = true; ath.add(dress);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.0, 12), M.ivory);
    torso.position.y = 3.6; ath.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), M.ivory);
    head.position.y = 4.35; ath.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 12), M.gold);
    helm.position.y = 4.8; ath.add(helm);
    const nike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 8), M.gold);
    nike.position.set(0.45, 3.9, 0.1); ath.add(nike);
    const athShield = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 16), M.gold);
    athShield.rotation.z = Math.PI / 2;
    athShield.position.set(-0.6, 2.4, 0.2); ath.add(athShield);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 5.2, 6), M.gold);
    spear.position.set(0.75, 2.8, 0); ath.add(spear);
    ath.visible = false;
    g.add(ath);
    eraParts.athena = ath;

    // dégâts et gravats (1687 après)
    const rubble = new THREE.Group();
    for (let i = 0; i < 12; i += 1) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + (i % 4) * 0.18, 0), M.marbleWarm);
      r.position.set(-6 + (i % 4) * 3.2, 0.3 + (i % 2) * 0.2, -1 + Math.floor(i / 4) * 2.2);
      r.rotation.set(i, i * 1.7, i * 0.6);
      r.castShadow = true;
      rubble.add(r);
    }
    rubble.visible = false;
    g.add(rubble);
    eraParts.rubble.push(rubble);

    // minaret ottoman
    const minaret = new THREE.Group();
    minaret.position.set(3.5, 0, 1.5);
    box(minaret, 0.9, 4.5, 0.9, 0, 2.25, 0, M.marbleWarm);
    box(minaret, 1.2, 0.3, 1.2, 0, 4.6, 0, M.marbleWarm);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 10), M.roof);
    cone.position.y = 5.4; minaret.add(cone);
    minaret.visible = false;
    g.add(minaret);
    eraParts.minaret = minaret;

    // échafaudages (aujourd'hui)
    const scaf = new THREE.Group();
    for (let i = 0; i < 6; i += 1) box(scaf, 0.14, 5, 0.14, -6 + i * 2.4, 2.5, 4.1, M.dark);
    for (let k = 0; k < 4; k += 1) box(scaf, 12.4, 0.12, 0.12, 0, 1 + k * 1.3, 4.1, M.dark);
    box(scaf, 12.4, 0.12, 0.12, 0, 5, 4.1, M.dark);
    scaf.visible = false;
    g.add(scaf);
    eraParts.scaffold.push(scaf);

    return g;
  }

  function buildPropylees() {
    const g = startMonument('propylees', -11, PLATEAU, 9, 0.42);
    box(g, 10, 0.5, 7, 0, 0.25, 0, M.marbleWarm);
    box(g, 9.2, 0.4, 6.4, 0, 0.7, 0, M.marbleWarm);
    const top = 0.9;
    const spots = [];
    for (let i = 0; i < 6; i += 1) spots.push({ x: -3.75 + i * 1.5, z: 2.6 }, { x: -3.75 + i * 1.5, z: -2.6 });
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
    const ped = pediment(g, 6.8, 1.1, 0.4, 0, 3.7, 2.6, M.marbleLight);
    polyTarget(ped, M.ochre);
    const frieze = box(g, 6.9, 0.3, 5.3, 0, 3.15, 0, M.marbleWarm);
    polyTarget(frieze, M.blue);
    box(g, 3.4, 0.5, 2.6, 2.4, 0.25, 3.4, M.marbleWarm);
    const cary = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const x = 1.0 + i * 0.56;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 1.5, 8), M.marbleLight);
      body.position.set(x, 1.25, 3.4); body.castShadow = true; cary.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), M.marbleLight);
      head.position.set(x, 2.08, 3.4); cary.add(head);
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
    skirt.position.y = 3.8; skirt.castShadow = true; g.add(skirt);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 1.5, 10), M.bronze);
    torso.position.y = 6.3; torso.castShadow = true; g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), M.gold);
    head.position.y = 7.5; head.castShadow = true; g.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.9, 10), M.gold);
    helm.position.y = 8.05; g.add(helm);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 8.6, 6), M.gold);
    spear.position.set(0.95, 5.2, 0); spear.rotation.z = -0.12; spear.castShadow = true; g.add(spear);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16), M.gold);
    shield.position.set(-0.8, 5.1, 0.3); shield.rotation.z = Math.PI / 2; g.add(shield);
    return g;
  }

  function buildNike() {
    const g = startMonument('nike', -15, PLATEAU, 13, -0.5);
    box(g, 4.4, 1.2, 3.6, 0, 0.6, 0, M.marbleWarm);
    box(g, 3.8, 0.35, 3, 0, 1.35, 0, M.marbleWarm);
    const spots = [];
    for (let i = 0; i < 4; i += 1) spots.push({ x: -1.35 + i * 0.9, z: 1.15 }, { x: -1.35 + i * 0.9, z: -1.15 });
    columns(g, spots, 0.15, 1.8, M.marbleLight);
    box(g, 3.6, 0.45, 2.8, 0, 3.4, 0, M.marbleLight);
    pediment(g, 3.6, 0.7, 0.3, 0, 3.62, 1.4, M.marbleLight);
    return g;
  }

  function buildTrees() {
    [[-16, 3], [16, -6], [-6, -12], [18, 12], [-18, -4], [9, 13]].forEach(([x, z]) => {
      const g = new THREE.Group();
      g.position.set(x, PLATEAU, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.4, 7), M.trunk);
      trunk.position.y = 1.2; trunk.castShadow = true; g.add(trunk);
      for (let k = 0; k < 3; k += 1) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 + k * 0.25, 0), M.olive);
        crown.position.set((k - 1) * 0.6, 2.7 + k * 0.4, (k % 2 ? 0.4 : -0.3));
        crown.castShadow = true; g.add(crown);
      }
      world.add(g);
    });
  }

  /* ------------------------------------------------------------
     Théâtres et odéon
     ------------------------------------------------------------ */
  function buildTheatre(x, z, ry, scale, withRoof) {
    const g = new THREE.Group();
    g.position.set(x, 0.8, z);
    g.rotation.y = ry;
    g.scale.setScalar(scale);
    for (let row = 0; row < 9; row += 1) {
      const r = 4 + row * 1.1;
      const seats = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.9, 30, 1, 0, Math.PI), row % 2 ? M.marbleWarm : M.marble);
      seats.rotation.x = -Math.PI / 2;
      seats.position.y = row * 0.42;
      seats.receiveShadow = true;
      g.add(seats);
    }
    const orchestra = new THREE.Mesh(new THREE.CircleGeometry(4, 30), M.stone);
    orchestra.rotation.x = -Math.PI / 2;
    orchestra.position.y = -0.15;
    g.add(orchestra);
    box(g, 10, 2.2, 1.4, 0, 0.6, -5.2, M.marbleWarm);
    if (withRoof) {
      box(g, 12, 0.4, 7, 0, 5.2, -3.4, M.roof);
      for (let i = 0; i < 5; i += 1) box(g, 0.5, 5, 0.5, -5 + i * 2.5, 2.6, -5.2, M.marbleWarm);
    }
    // spectateurs
    const spec = new THREE.Group();
    const cols = [0x9e3b2b, 0xe2b45c, 0x2f5d8c, 0xcfc0a6, 0x4c6b32];
    for (let row = 1; row < 8; row += 1) {
      const r = 4 + row * 1.1 + 0.45;
      for (let k = 0; k < 8; k += 1) {
        const a = (k + 0.5) / 8 * Math.PI;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshStandardMaterial({ color: cols[(row + k) % cols.length], roughness: 0.9 }));
        m.position.set(Math.cos(a) * r, row * 0.42 + 0.16, -Math.sin(a) * r);
        spec.add(m);
      }
    }
    g.add(spec);
    eraParts.spectators.push(spec);
    world.add(g);
    return g;
  }

  function buildTheatres() {
    buildTheatre(15, -27, -0.55, 0.85, false);   // théâtre de Dionysos
    eraParts.odeon = buildTheatre(-15, -25, 0.55, 0.7, true); // odéon d'Hérode Atticus
  }

  /* ------------------------------------------------------------
     Procession des Panathénées
     ------------------------------------------------------------ */
  let procession = null;
  function buildProcession() {
    const pts = [
      new THREE.Vector3(-16, PLATEAU + 0.1, 13),
      new THREE.Vector3(-10, PLATEAU + 0.1, 11),
      new THREE.Vector3(-4, PLATEAU + 0.1, 7),
      new THREE.Vector3(2, PLATEAU + 0.1, 2),
      new THREE.Vector3(8, PLATEAU + 0.1, -1)
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const group = new THREE.Group();
    const colors = [0x9e3b2b, 0xe2b45c, 0x2f5d8c, 0xcfc0a6, 0x4c6b32, 0xf0e8d7];
    const people = [];
    for (let i = 0; i < 16; i += 1) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.5, 3, 6), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.9 }));
      body.position.y = 0.5;
      body.castShadow = true;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), M.ivory);
      head.position.y = 1.0;
      g.add(head);
      group.add(g);
      people.push({ g, t: i / 16 });
    }
    world.add(group);
    procession = { group, curve, people, speed: 0.014 };
    eraParts.figures = group;
    group.visible = false;
  }

  function animateProcession(dt) {
    if (!procession || !procession.group.visible) return;
    procession.people.forEach((p, i) => {
      p.t = (p.t + dt * procession.speed) % 1;
      const pos = procession.curve.getPointAt(p.t);
      const next = procession.curve.getPointAt((p.t + 0.01) % 1);
      p.g.position.set(pos.x, pos.y + Math.abs(Math.sin(p.t * 60 + i)) * 0.04, pos.z);
      p.g.lookAt(next.x, pos.y, next.z);
    });
  }

  /* ------------------------------------------------------------
     États des époques
     ------------------------------------------------------------ */
  function setEra(id) {
    const e = ERAS.find((x) => x.id === id) || ERAS[0];
    era = e.id;
    eraParts.poly.forEach((t) => { t.mesh.material = e.poly ? t.painted : t.plain; });
    eraParts.roofs.forEach((m) => { m.visible = e.roof; });
    eraParts.rubble.forEach((m) => { m.visible = e.damage; });
    eraParts.scaffold.forEach((m) => { m.visible = e.scaffold; });
    if (eraParts.minaret) eraParts.minaret.visible = e.minaret;
    if (eraParts.athena) eraParts.athena.visible = e.athena;
    if (eraParts.figures) eraParts.figures.visible = e.figures;
    if (eraParts.odeon) eraParts.odeon.visible = e.odeon;
    eraParts.spectators.forEach((s) => { s.visible = e.figures; });
    $$('[data-era]').forEach((b) => b.classList.toggle('is-on', b.dataset.era === e.id));
    const note = $('#eraNote');
    if (note) note.textContent = e.note || '';
  }

  /* ------------------------------------------------------------
     Contrôles
     ------------------------------------------------------------ */
  let dragging = false;
  let moved = 0;
  const pointers = new Map();
  let pinchStart = 0;
  let pinchRadius = 0;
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

  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = true;
    moved = 0;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRadius = radius;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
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
      if (pinchStart > 10) radius = clamp(pinchRadius * (pinchStart / Math.max(10, dist)), 12, 110);
    } else {
      theta -= dx * 0.0052;
      phi = clamp(phi - dy * 0.0042, 0.3, 1.47);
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
    radius = clamp(radius * (1 + e.deltaY * 0.0011), 12, 110);
    placeCamera();
  }, { passive: false });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(world.children, true);
    if (!hits.length) return;
    let obj = hits[0].object;
    while (obj && !obj.userData.monument) obj = obj.parent;
    if (obj) focusMonument(obj.userData.monument);
  }

  /* ------------------------------------------------------------
     Étiquettes des monuments et repères d'architecture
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

  const OVERLAYS = [
    { a: [1.5, 13.2, 0.6], t: 'Colonnes doriques' },
    { a: [12.6, 12.8, 10.2], t: 'Colonnes ioniques' },
    { a: [5, 17.6, -3], t: 'Charpente et tuiles de marbre' },
    { a: [-11, 15.6, 10.2], t: 'Propylées · porte d’entrée' }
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
    const p = v.clone().project(camera);
    return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight, z: p.z, ok: p.z < 1 && p.x > -1.05 && p.x < 1.05 && p.y > -1.05 && p.y < 1.05 };
  }
  function updateLabels() {
    if (mode !== '3d') {
      hotspots.forEach((hs) => hs.el.classList.remove('is-on'));
      overlayLabels.forEach((o) => o.el.classList.remove('is-on'));
      return;
    }
    hotspots.forEach((hs) => {
      const p = project(hs.anchor);
      if (!p.ok) { hs.el.classList.remove('is-on'); return; }
      hs.el.style.left = p.x + 'px';
      hs.el.style.top = p.y + 'px';
      hs.el.classList.toggle('is-on', !focusId || focusId === hs.m.id);
      hs.el.classList.toggle('is-focus', focusId === hs.m.id);
    });
    overlayLabels.forEach((o) => {
      const p = project(o.anchor);
      o.el.classList.toggle('is-on', overlaysOn && p.ok && !focusId);
      o.el.style.left = p.x + 'px';
      o.el.style.top = p.y + 'px';
    });
  }

  /* ------------------------------------------------------------
     Fiche, quiz, focus
     ------------------------------------------------------------ */
  let focusId = null;
  const card = $('#card');
  const chips = $('#chips');

  const STOPS = [
    { id: 'ensemble', label: 'Vue d’ensemble', pos: [4, 22, 60], target: [0, 11, 0] },
    { id: 'propylees', label: 'Esplanade des Propylées', pos: [-22, 14, 26], target: [-9, 11, 8] },
    { id: 'parthenon', label: 'Angle nord-ouest du Parthénon', pos: [-6, 17, 12], target: [6, 13, -3] },
    { id: 'erechtheion', label: 'Côté sud de l’Érechthéion', pos: [18, 14, 22], target: [12, 11, 8] },
    { id: 'dionysos', label: 'Belvédère théâtre de Dionysos', pos: [16, 12, -34], target: [9, 6, -20] },
    { id: 'interieur', label: 'Salle du Parthénon', pos: [2, 13, 3], target: [5, 13, -3] }
  ];

  function updateChips() {
    chips.innerHTML = '';
    STOPS.forEach((stop) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = stop.label;
      b.addEventListener('click', () => {
        if (mode !== '3d') return;
        focusId = null;
        hideCard();
        tweenTo(new THREE.Vector3().fromArray(stop.pos), new THREE.Vector3().fromArray(stop.target), 1100);
        $$('.chips .chip').forEach((c) => c.classList.toggle('is-on', c === b));
      });
      chips.appendChild(b);
    });
    chips.firstChild?.classList.add('is-on');
  }

  function hideCard() { card.hidden = true; card.innerHTML = ''; document.body.classList.remove('card-open'); }
  function openCardById(idOrObj) {
    const m = typeof idOrObj === 'string'
      ? (D.monuments || []).find((x) => x.id === idOrObj)
      : idOrObj;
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
      document.body.classList.remove('card-open');
      if (mode === '3d' && focusId) {
        focusId = null;
        hideCard();
        updateChips();
        tweenTo(new THREE.Vector3().fromArray(STOPS[0].pos), new THREE.Vector3().fromArray(STOPS[0].target), 1000);
      } else {
        hideCard();
      }
    });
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
    focusId = id;
    hideHint();
    tweenTo(new THREE.Vector3().fromArray(m.focus.pos), new THREE.Vector3().fromArray(m.focus.target), 1150);
    showCard(m);
    $$('.chips .chip').forEach((c) => c.classList.remove('is-on'));
  }

  /* ------------------------------------------------------------
     Époques, audio, documents, AR
     ------------------------------------------------------------ */
  let mode = 'photo';
  let sceneBuilt = false;
  function setMode(next) {
    mode = next === '3d' ? '3d' : 'photo';
    document.body.classList.toggle('mode-photo', mode === 'photo');
    document.body.classList.toggle('mode-3d', mode === '3d');
    const mb = $('#modeBtn');
    if (mb) { mb.textContent = mode === 'photo' ? 'Photo' : '3D'; mb.setAttribute('aria-pressed', String(mode === 'photo')); }
    if (window.AcropolePhoto) window.AcropolePhoto.setMode(mode);
    if (mode === '3d') {
      if (!sceneBuilt) { build(); buildEraBarButtons(); sceneBuilt = true; }
      setEra(era);
      resize(); placeCamera();
      const l = $('#loading');
      if (l) { l.classList.remove('is-off'); l.hidden = false; setTimeout(() => { l.classList.add('is-off'); setTimeout(() => { l.hidden = true; }, 700); }, 350); }
      last = performance.now();
    } else if (window.AcropolePhoto) {
      window.AcropolePhoto.setEra(era);
    }
    hideCard();
    document.body.classList.remove('card-open');
    focusId = null;
  }

  function buildEraBarButtons() {
    const mount = $('#eraButtons');
    if (!mount || mount.dataset.built === '1') return;
    mount.dataset.built = '1';
    ERAS.forEach((e) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'era-btn';
      b.dataset.era = e.id;
      b.textContent = e.label;
      b.addEventListener('click', () => {
        if (window.AcropolePhoto && mode === 'photo') window.AcropolePhoto.setEra(e.id);
        setEra(e.id);
      });
      mount.appendChild(b);
    });
  }

  function buildEraBar() {
    buildEraBarButtons();
    $('#modeBtn')?.addEventListener('click', () => setMode(mode === 'photo' ? '3d' : 'photo'));
    $('#eraCompare')?.addEventListener('click', (ev) => {
      const btn = ev.currentTarget;
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      if (mode !== 'photo') setMode('photo');
      window.AcropolePhoto?.toggleCompare(on);
    });
    setEra('classique');
    setMode('photo');
  }

  let audioCtx = null;
  let ambient = null;
  function toggleAudio() {
    const btn = $('#audioBtn');
    const btn2 = $('#eraAudio');
    const setBtn = (on) => {
      [btn, btn2].forEach((b) => { if (!b) return; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '♪' : '♪'; b.classList.toggle('is-on', on); });
    };
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { toast('Audio indisponible sur cet appareil.'); return; }
    if (ambient) {
      const a = ambient;
      a.gain.gain.cancelScheduledValues(audioCtx.currentTime);
      a.gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.6);
      setTimeout(() => { try { a.src.stop(); } catch (e) {} }, 800);
      ambient = null;
      setBtn(false);
      return;
    }
    const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 3, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * 0.4;
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.7;
    const lfo = audioCtx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = audioCtx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(filter.frequency);
    const gain = audioCtx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start();
    lfo.start();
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

  const video = $('#arVideo');
  const arBtn = $('#arBtn');
  let stream = null;
  let arBusy = false;
  async function toggleAR() {
    if (arBusy) return;
    arBusy = true;
    try {
      if (document.body.classList.contains('is-ar')) {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        stream = null;
        video.srcObject = null;
        document.body.classList.remove('is-ar');
        arBtn.setAttribute('aria-pressed', 'false');
        if (ground) ground.visible = true;
        scene.fog = new THREE.Fog(0x122224, 95, 210);
        toast('Caméra coupée : mode table.');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Cet appareil ne permet pas d’ouvrir la caméra ici.'); return; }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      video.srcObject = stream;
      await video.play();
      document.body.classList.add('is-ar');
      arBtn.setAttribute('aria-pressed', 'true');
      if (ground) ground.visible = false;
      scene.fog = null;
      placeCamera();
      toast('Cadre ta table avec la tablette, puis touche un monument.');
    } catch (err) {
      toast('Caméra refusée ou indisponible : la visite reste jouable en 3D.');
    } finally {
      arBusy = false;
    }
  }
  arBtn?.addEventListener('click', toggleAR);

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

  $('#fsBtn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });

  $('#resetBtn')?.addEventListener('click', () => {
    if (mode === 'photo') {
      window.AcropolePhoto?.resetView();
      window.AcropoleUI?.closeCard?.();
    } else {
      overview();
    }
  });

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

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
    buildTheatres();
    buildProcession();
  }

  let last = performance.now();
  let first = true;
  function animate(now) {
    requestAnimationFrame(animate);
    if (mode !== '3d' || !sceneBuilt) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateTween(now);
    if (!tween) placeCamera();
    animateProcession(dt);
    updateLabels();
    renderer.render(scene, camera);
  }

  resize();
  buildEraBar();
  buildEraBarButtons();
  updateChips();
  placeCamera();
  setTimeout(() => { const l = $('#loading'); if (l) { l.classList.add('is-off'); setTimeout(() => { l.hidden = true; }, 600); } }, 200);
  requestAnimationFrame(animate);

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
