/* ============================================================
   Activité B — Enquête sur le territoire
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const { $, $$, esc, load, save, clamp, fmt, fmtInt, toast, findFigures, normalizeText } = U;

  const KEY = 'b';

  /* ============================================================
     1. CARTE RÉELLE INTERACTIVE (Leaflet + tuiles OpenStreetMap)
     ============================================================ */
  const A1_POINTS = [[48.8976,2.3564],[48.9008,2.3594],[48.9061,2.3586],[48.9129,2.358],[48.9195,2.3575],[48.9257,2.357],[48.9291,2.3608],[48.9303,2.3656],[48.9316,2.3705],[48.933,2.3761],[48.9337,2.3818],[48.934,2.3886],[48.9342,2.3953],[48.935,2.401],[48.937,2.4096],[48.9383,2.4151],[48.9413,2.4282],[48.9428,2.4337],[48.9449,2.4388],[48.9486,2.4459],[48.9509,2.4502],[48.9548,2.4574],[48.9574,2.4623],[48.9596,2.4662],[48.9619,2.47],[48.9655,2.4755],[48.968,2.4792],[48.9732,2.4871],[48.9769,2.4927],[48.9796,2.4969],[48.9821,2.5006],[48.9852,2.5052],[48.9886,2.5093],[48.9917,2.5126],[48.996,2.5173],[48.9991,2.5208],[49.0022,2.5239],[49.0058,2.5265],[49.0143,2.5308],[49.0183,2.5328],[49.0232,2.5353],[49.0284,2.538],[49.0326,2.54],[49.0378,2.5419],[49.0424,2.5438],[49.0465,2.5462],[49.0518,2.5481],[49.0576,2.55],[49.0619,2.552],[49.0675,2.5527],[49.0754,2.5521],[49.0814,2.5515],[49.0876,2.551],[49.095,2.5504],[49.1009,2.5505],[49.1071,2.5515],[49.1117,2.553],[49.116,2.5551],[49.1208,2.5567],[49.1265,2.5576],[49.1309,2.5599],[49.134,2.5628],[49.1369,2.5665],[49.1405,2.571],[49.1432,2.5744],[49.1477,2.5801],[49.1525,2.5862],[49.1567,2.5915],[49.1594,2.595],[49.1631,2.5981],[49.1678,2.5995],[49.1734,2.6005],[49.1773,2.6033],[49.1814,2.6053],[49.1872,2.6047],[49.1918,2.6033],[49.1971,2.6049],[49.1981,2.6056],[49.24,2.615],[49.29,2.635],[49.34,2.655],[49.4,2.68]];
  const MAP_CENTER = [48.985, 2.56];
  const MAP_BOUNDS = { south: 48.70, west: 1.95, north: 49.37, east: 2.98 };

  const TARGETS = {
    parc: { lat: 49.1329, lng: 2.5719, label: 'Parc Astérix', tol: 2800, color: '#CF6028', dir: 'top' },
    paris: { lat: 48.8566, lng: 2.3522, label: 'Paris', tol: 9000, color: '#153F35', dir: 'bottom' },
    a1: { line: true, label: 'Autoroute A1', tol: 2200, color: '#B4501F' },
    cdg: { lat: 49.0097, lng: 2.5479, label: 'Aéroport Charles-de-Gaulle', tol: 4500, color: '#2C6D8C', dir: 'right' },
    disney: { lat: 48.8701, lng: 2.7741, label: 'Disneyland Paris', tol: 4500, color: '#7A4B6B', dir: 'bottom' }
  };
  const MAP_ITEMS = ['parc', 'paris', 'a1', 'cdg', 'disney'];
  const ITEM_LETTERS = { parc: 'A', paris: 'B', a1: 'C', cdg: 'D', disney: 'E' };

  const A1_FLOW = A1_POINTS.filter((p) => p[0] >= 49.133).slice().reverse().concat([[49.1329, 2.5719]]);
  const FLOWS = [
    {
      id: 'proximite', num: 1, label: 'Flux de proximité', sub: 'Paris et l’Île-de-France → parc',
      color: '#1F7A68', dash: '9 9',
      pts: [[48.862, 2.36], [48.895, 2.395], [48.93, 2.44], [48.965, 2.485], [49.005, 2.522], [49.045, 2.545], [49.085, 2.553], [49.115, 2.558], [49.128, 2.566]]
    },
    {
      id: 'longue', num: 2, label: 'Flux longue distance', sub: 'Reste de la France et Europe → parc par l’A1',
      color: '#C58B20', dash: '3 8', pts: A1_FLOW
    },
    {
      id: 'disney', num: 3, label: 'Disneyland Paris', sub: 'Concurrence ou complémentarité ?',
      color: '#8A4D6E', dash: '2 8',
      pts: [[49.127, 2.575], [49.10, 2.59], [49.06, 2.615], [49.02, 2.655], [48.98, 2.70], [48.94, 2.735], [48.905, 2.758], [48.877, 2.770]]
    }
  ];

  const MAP_QCM = [
    {
      id: 'm1', q: 'Pourquoi le Parc Astérix est-il situé à Plailly ?',
      opts: [
        'Au cœur d’une métropole dense',
        'À la limite sud de l’Oise, près des 10 millions de Franciliens et relié à l’A1',
        'Loin des villes, pour préserver le calme'
      ], correct: 1
    },
    {
      id: 'm2', q: 'Quel rôle jouent l’autoroute A1 et le bassin parisien ?',
      opts: [
        'L’A1 rapproche le parc d’un immense bassin de clientèle : les Franciliens, mais aussi les visiteurs venus de plus loin.',
        'L’A1 sert uniquement à transporter les marchandises.',
        'Le bassin parisien éloigne les visiteurs du parc.'
      ], correct: 0
    },
    {
      id: 'm3', q: 'Disneyland Paris est à la fois un concurrent et un atout. Pourquoi ?',
      opts: [
        'Concurrent : même clientèle et même région ; atout : les deux forment un pôle touristique qui attire des visiteurs de loin.',
        'Les deux parcs appartiennent à la même entreprise.',
        'Disneyland Paris est situé dans l’Oise, à côté du Parc Astérix.'
      ], correct: 0
    }
  ];

  let map = null;
  let placedLayer = null;
  let flowLayer = null;

  function haversineMeters(a, b) {
    const R = 6371000;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat), lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function distToA1Meters(latlng, pts) {
    const mPerLat = 111320;
    const mPerLon = 111320 * Math.cos(latlng.lat * Math.PI / 180);
    const xy = (p) => [(p[1] - latlng.lng) * mPerLon, (p[0] - latlng.lat) * mPerLat];
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = xy(pts[i]), b = xy(pts[i + 1]);
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      let t = len2 ? (-(a[0] * dx + a[1] * dy)) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = a[0] + t * dx, py = a[1] + t * dy;
      best = Math.min(best, Math.hypot(px, py));
    }
    return best;
  }

  function initMap() {
    if (typeof window.L === 'undefined' || !document.getElementById('map')) return;
    map = window.L.map('map', {
      center: MAP_CENTER,
      zoom: 10,
      minZoom: 10,
      maxZoom: 11,
      maxBounds: [[MAP_BOUNDS.south, MAP_BOUNDS.west], [MAP_BOUNDS.north, MAP_BOUNDS.east]],
      maxBoundsViscosity: 1.0,
      zoomControl: false,
      preferCanvas: true,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false
    });
    window.L.control.zoom({ position: 'topright' }).addTo(map);
    window.L.tileLayer('tiles/{z}/{x}/{y}.png', {
      minZoom: 10,
      maxZoom: 11,
      noWrap: true,
      bounds: [[MAP_BOUNDS.south, MAP_BOUNDS.west], [MAP_BOUNDS.north, MAP_BOUNDS.east]],
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · OSM France',
      tileSize: 256
    }).addTo(map);
    if (map.attributionControl) map.attributionControl.setPrefix('');
    window.ParcMap = map;
    map.on('click', handleMapClick);
    setTimeout(() => { if (map) map.invalidateSize(); }, 120);
  }

  /* Position libre choisie par l'élève (même si c'est faux). */
  function getPlacedLatLng(id) {
    const pos = state.map.positions && state.map.positions[id];
    if (pos && Number.isFinite(Number(pos.lat)) && Number.isFinite(Number(pos.lng))) {
      return { lat: Number(pos.lat), lng: Number(pos.lng) };
    }
    /* Anciennes sauvegardes : le repère était posé sur la cible. */
    const t = TARGETS[id];
    if (t && Number.isFinite(t.lat) && Number.isFinite(t.lng)) return { lat: t.lat, lng: t.lng };
    if (t && t.line) return { lat: A1_POINTS[0][0], lng: A1_POINTS[0][1] };
    return null;
  }

  function isPlacementCorrect(id, ll) {
    const t = TARGETS[id];
    if (!t || !ll) return false;
    const d = t.line ? distToA1Meters(ll, A1_POINTS) : haversineMeters(ll, { lat: t.lat, lng: t.lng });
    return d <= t.tol;
  }

  function placedOkCount() {
    return MAP_ITEMS.filter((id) => state.map.placed[id] && isPlacementCorrect(id, getPlacedLatLng(id))).length;
  }

  function drawMapLayers() {
    if (!map || typeof window.L === 'undefined') return;
    if (placedLayer) map.removeLayer(placedLayer);
    if (flowLayer) map.removeLayer(flowLayer);
    placedLayer = window.L.layerGroup().addTo(map);
    flowLayer = window.L.layerGroup().addTo(map);
    const placed = state.map.placed || {};

    /* Flux schématiques */
    FLOWS.filter((f) => (state.map.flows || []).includes(f.id)).forEach((f) => {
      window.L.polyline(f.pts, {
        color: f.color, weight: 5, opacity: 0.92, dashArray: f.dash, lineCap: 'round', interactive: false
      }).addTo(flowLayer);
      const mid = f.pts[Math.floor(f.pts.length / 2)];
      window.L.marker(mid, {
        interactive: false,
        icon: window.L.divIcon({ className: 'flow-badge-wrap', html: `<span class="flow-badge" style="--c:${f.color}">${f.num}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] })
      }).addTo(flowLayer);
    });

    /* Repères placés librement : chacun reste à l'endroit choisi par l'élève */
    MAP_ITEMS.forEach((id) => {
      if (!placed[id]) return;
      const t = TARGETS[id];
      const ll = getPlacedLatLng(id);
      if (!ll) return;
      window.L.marker([ll.lat, ll.lng], {
        interactive: false,
        icon: window.L.divIcon({
          className: 'parc-pin-wrap',
          html: `<span class="parc-pin" style="--c:${t.color}"></span>`,
          iconSize: [28, 36], iconAnchor: [14, 34]
        })
      }).bindTooltip(t.label, {
        permanent: true, direction: 'top', offset: [0, -28], className: 'parc-map-label', opacity: 1
      }).addTo(placedLayer);
    });
  }

  function setMapFeedback(text, tone) {
    const el = $('#map-feedback');
    if (!el) return;
    el.textContent = text;
    el.className = 'map-feedback' + (tone ? ' is-' + tone : '');
  }

  function renderPalette() {
    const placed = state.map.placed || {};
    $('#palette').innerHTML = MAP_ITEMS.map((id) => {
      const t = TARGETS[id];
      const done = !!placed[id];
      const active = state.map.active === id;
      return `<button type="button" class="palette-item${active ? ' is-active' : ''}${done ? ' is-done' : ''}" data-map-item="${id}" aria-pressed="${active}" title="${done ? 'Cliquer pour déplacer ce repère' : 'Sélectionner cette étiquette'}">
        <span class="pi-dot" aria-hidden="true">${done ? '' : ITEM_LETTERS[id]}</span>
        <span class="pi-text">${esc(t.label)}</span>
        <span class="pi-check" aria-hidden="true">${done ? '✓' : ''}</span>
      </button>`;
    }).join('');
  }

  function renderFlowsPanel() {
    const placedCount = MAP_ITEMS.filter((id) => state.map.placed[id]).length;
    const complete = placedCount === MAP_ITEMS.length;
    const help = $('#flows-help');
    const holder = $('#flows');
    if (!complete) {
      help.textContent = `Place d’abord les 5 repères pour débloquer les flux (${placedCount}/5).`;
      holder.innerHTML = '';
      return;
    }
    help.textContent = 'Carte complète ! Affiche ou masque les flux pour t’aider à répondre.';
    holder.innerHTML = FLOWS.map((f) => {
      const on = (state.map.flows || []).includes(f.id);
      return `<button type="button" class="flow-btn${on ? ' is-on' : ''}" data-flow="${f.id}" aria-pressed="${on}">
        <span class="fb-num">${f.num}</span>
        <span><span>${esc(f.label)}</span><small>${esc(f.sub)}</small></span>
      </button>`;
    }).join('');
  }

  function renderMap() {
    const placedCount = MAP_ITEMS.filter((id) => state.map.placed[id]).length;
    $('#map-score').textContent = `${placedCount} / 5 placés`;
    drawMapLayers();
    renderPalette();
    renderFlowsPanel();
  }

  function handleMapClick(evt) {
    const id = state.map.active;
    if (!id) { setMapFeedback('Choisis d’abord une étiquette dans la liste, puis clique sur la carte.', 'warn'); return; }
    const t = TARGETS[id];
    const ll = { lat: evt.latlng.lat, lng: evt.latlng.lng };
    state.map.positions = state.map.positions || {};
    state.map.positions[id] = ll;
    state.map.placed[id] = true;
    state.map.active = null;
    persist();
    renderMap();
    const count = MAP_ITEMS.filter((x) => state.map.placed[x]).length;
    if (count < MAP_ITEMS.length) {
      setMapFeedback(`Repère « ${t.label} » placé. Tu peux le déplacer en le sélectionnant à nouveau.`);
      toast('Repère placé.');
      return;
    }
    setMapFeedback('Carte complète : les 5 repères sont placés. Tu peux les déplacer ou afficher les flux de visiteurs.');
    toast('Carte complète !', 'ok');
  }

  function recenterMap() {
    if (map) map.setView(MAP_CENTER, 10, { animate: false });
  }

  /* ============================================================
     2. QCM CARTE
     ============================================================ */
  function buildQcm(container, questions, answers, prefix) {
    container.innerHTML = questions.map((q, i) => `<div class="qcm-item" data-q="${q.id}">
      <div class="qcm-q"><span class="q-num">${i + 1}</span><span>${esc(q.q)}</span></div>
      <div class="qcm-opts${q.opts.length === 3 ? ' is-3' : ''}" role="radiogroup" aria-label="${esc(q.q)}">
        ${q.opts.map((opt, j) => `<label class="opt${String(answers[q.id]) === String(j) ? ' is-picked' : ''}">
          <input type="radio" name="${prefix}-${q.id}" value="${j}" ${String(answers[q.id]) === String(j) ? 'checked' : ''}>
          <span>${esc(opt)}</span>
        </label>`).join('')}
      </div>
    </div>`).join('');
  }

  function paintQcm(container, questions, answers) {
    questions.forEach((q) => {
      const item = $(`[data-q="${q.id}"]`, container);
      if (!item) return;
      $$('.opt', item).forEach((lab) => {
        const input = $('input', lab);
        const on = String(answers[q.id]) === String(input.value);
        input.checked = on;
        lab.classList.toggle('is-picked', on);
      });
    });
  }

  /* ============================================================
     3. GRAPHIQUES
     ============================================================ */
  function renderCharts() {
    /* Visiteurs */
    const vW = 360, vH = 240, vBase = 190, vTop = 30, vPlot = vBase - vTop, vMax = 3.2;
    const vData = [
      { year: '2016', val: 1.7, fill: '#C9B58E' },
      { year: '2024', val: 2.84, fill: '#6FA592' },
      { year: '2025', val: 2.95, fill: '#2E7562' },
      { year: '2026*', val: 2.93, fill: '#CF6028' }
    ];
    const vCenters = [76, 152, 228, 304], vBw = 46;
    let v = `<svg class="chart-svg" viewBox="0 0 ${vW} ${vH}" role="img" aria-label="Visiteurs : 1,7 million en 2016, 2,84 millions en 2024, 2,95 millions en 2025, 2,93 millions sur l’exercice 2025-2026.">`;
    [0, 1, 2, 3].forEach((tick) => {
      const y = vBase - (tick / vMax) * vPlot;
      v += `<line x1="42" y1="${y}" x2="${vW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      v += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${tick}</text>`;
    });
    vData.forEach((d, i) => {
      const h = (d.val / vMax) * vPlot;
      const y = vBase - h;
      const x = vCenters[i] - vBw / 2;
      v += `<rect x="${x}" y="${y}" width="${vBw}" height="${h}" rx="7" fill="${d.fill}"/>`;
      v += `<text x="${vCenters[i]}" y="${y - 8}" text-anchor="middle" class="chart-value">${fmt(d.val, 2).replace(/,?0+$/, '')}</text>`;
      v += `<text x="${vCenters[i]}" y="${vBase + 23}" text-anchor="middle" class="chart-label">${d.year}</text>`;
    });
    v += `<text x="${vW - 10}" y="${vH - 5}" text-anchor="end" class="chart-note">millions de visiteurs · *exercice clos le 30 sept. 2026</text></svg>`;
    $('#chart-visitors').innerHTML = v;

    /* Emplois */
    const jW = 360, jH = 248, jBase = 192, jTop = 32, jPlot = jBase - jTop, jMax = 2700;
    const jGroups = [
      { name: 'Permanents', cx: 108, a: 200, b: 420 },
      { name: 'Saisonniers', cx: 252, a: 1000, b: 2500 }
    ];
    let j = `<svg class="chart-svg" viewBox="0 0 ${jW} ${jH}" role="img" aria-label="Emplois : permanents 200 en 2016 et 420 en 2026 ; saisonniers 1 000 en 2016 et 2 500 en 2026.">`;
    [0, 1000, 2000].forEach((tick) => {
      const y = jBase - (tick / jMax) * jPlot;
      j += `<line x1="42" y1="${y}" x2="${jW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      j += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${fmtInt(tick)}</text>`;
    });
    const jBw = 32;
    jGroups.forEach((g) => {
      const hA = (g.a / jMax) * jPlot, hB = (g.b / jMax) * jPlot;
      const xA = g.cx - jBw - 2, xB = g.cx + 2;
      j += `<rect x="${xA}" y="${jBase - hA}" width="${jBw}" height="${hA}" rx="6" fill="#E8C98F"/>`;
      j += `<text x="${xA + jBw / 2}" y="${jBase - hA - 7}" text-anchor="middle" class="chart-value">${fmtInt(g.a)}</text>`;
      const fillB = g.name === 'Permanents' ? '#CF6028' : '#2C6D8C';
      j += `<rect x="${xB}" y="${jBase - hB}" width="${jBw}" height="${hB}" rx="6" fill="${fillB}"/>`;
      j += `<text x="${xB + jBw / 2}" y="${jBase - hB - 7}" text-anchor="middle" class="chart-value">${fmtInt(g.b)}</text>`;
      j += `<text x="${g.cx}" y="${jBase + 23}" text-anchor="middle" class="chart-label">${g.name}</text>`;
      j += `<text x="${xA + jBw / 2}" y="${jBase + 40}" text-anchor="middle" class="chart-note">2016</text>`;
      j += `<text x="${xB + jBw / 2}" y="${jBase + 40}" text-anchor="middle" class="chart-note">2026</text>`;
    });
    j += `</svg>`;
    $('#chart-jobs').innerHTML = j;

    /* Jours d'ouverture */
    const dW = 340, dH = 232, dBase = 186, dTop = 30, dPlot = dBase - dTop, dMax = 300;
    const dData = [
      { label: '2025', val: 208, fill: '#1F5A4A' },
      { label: '2026', val: 217, fill: '#2E7562' },
      { label: 'Objectif', val: 270, fill: '#E2A63A' }
    ];
    const dCenters = [78, 170, 262], dBw = 52;
    let d = `<svg class="chart-svg" viewBox="0 0 ${dW} ${dH}" role="img" aria-label="Jours d’ouverture : 208 en 2025, 217 en 2026, objectif 270.">`;
    [0, 100, 200, 300].forEach((tick) => {
      const y = dBase - (tick / dMax) * dPlot;
      d += `<line x1="42" y1="${y}" x2="${dW - 10}" y2="${y}" class="${tick === 0 ? 'chart-axis' : 'chart-grid'}"/>`;
      d += `<text x="34" y="${y + 4}" text-anchor="end" class="chart-note">${tick}</text>`;
    });
    dData.forEach((item, i) => {
      const h = (item.val / dMax) * dPlot;
      const y = dBase - h;
      const x = dCenters[i] - dBw / 2;
      d += `<rect x="${x}" y="${y}" width="${dBw}" height="${h}" rx="8" fill="${item.fill}"/>`;
      d += `<text x="${dCenters[i]}" y="${y - 8}" text-anchor="middle" class="chart-value">${item.val}</text>`;
      d += `<text x="${dCenters[i]}" y="${dBase + 23}" text-anchor="middle" class="chart-label">${item.label}</text>`;
    });
    d += `<text x="${dW - 10}" y="${dH - 5}" text-anchor="end" class="chart-note">+53 jours visés par rapport à 2026</text></svg>`;
    $('#chart-days').innerHTML = d;
  }

  /* ============================================================
     4. CALCULS
     ============================================================ */
  const CALC_DEFS = {
    visitors: { input: '#calc-visitors', answer: 1.23, tol: 0.02 },
    perm: { input: '#calc-perm', answer: 220, tol: 0 },
    days: { input: '#calc-days', answer: 53, tol: 0 }
  };

  function parseNumber(raw) {
    const s = String(raw || '').replace(/\s/g, '').replace(',', '.');
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function paintCalc() {
    ['visitors', 'perm', 'days'].forEach((key) => {
      const input = $(CALC_DEFS[key].input);
      if (input) input.value = state.calc[key] || '';
    });
  }

  /* ============================================================
     5. CLASSEMENT DES CAUSES
     ============================================================ */
  const CAUSES = [
    { id: 'investissements', label: 'Les investissements (250 M€ d’ici 2030)' },
    { id: 'nouveautes', label: 'Les nouveautés et nouvelles zones (Grèce 2027, L’Odyssée 2027, Londinium 2028…)' },
    { id: 'proximite', label: 'La proximité de Paris et l’accès par l’A1' },
    { id: 'hotels', label: 'Les hôtels (3 hôtels, 450 chambres, bientôt 750 avec L’Odyssée)' },
    { id: 'saisons', label: 'Les saisons événementielles (Halloween, Noël gaulois)' }
  ];
  const POOL_ORDER = ['saisons', 'nouveautes', 'investissements', 'hotels', 'proximite'];
  const JUSTIFS = [
    { id: 'investissements', text: 'Parce qu’il finance l’ensemble des autres projets.' },
    { id: 'nouveautes', text: 'Parce qu’il renouvelle l’offre et attire de nouveaux visiteurs.' },
    { id: 'proximite', text: 'Parce qu’il apporte la clientèle francilienne.' },
    { id: 'hotels', text: 'Parce qu’il prolonge les séjours.' },
    { id: 'saisons', text: 'Parce qu’il étale la fréquentation sur l’année.' }
  ];
  const causeById = (id) => CAUSES.find((c) => c.id === id);

  function renderRank() {
    const order = state.rank.order.filter((id) => causeById(id));
    state.rank.order = order;
    const pool = POOL_ORDER.filter((id) => !order.includes(id));
    const poolEl = $('#rank-pool');
    const orderEl = $('#rank-order');
    poolEl.innerHTML = pool.length
      ? pool.map((id) => `<button type="button" class="rank-item" data-rank-add="${id}"><span class="ri-text">${esc(causeById(id).label)}</span><span class="ri-plus" aria-hidden="true">+</span></button>`).join('')
      : '<div class="rank-empty">Toutes les causes sont classées. Tu peux encore les déplacer ou en retirer.</div>';
    orderEl.innerHTML = order.length
      ? order.map((id, i) => `<div class="rank-item" data-rank-item="${id}">
          <span class="rank-badge">${i + 1}</span>
          <span class="ri-text">${esc(causeById(id).label)}</span>
          <span class="rank-tools">
            <button type="button" data-rank-up="${id}" aria-label="Monter"${i === 0 ? ' disabled' : ''}>↑</button>
            <button type="button" data-rank-down="${id}" aria-label="Descendre"${i === order.length - 1 ? ' disabled' : ''}>↓</button>
            <button type="button" data-rank-remove="${id}" aria-label="Retirer">×</button>
          </span>
        </div>`).join('')
      : '<div class="rank-empty">Clique les causes à gauche dans l’ordre de ton choix.</div>';
    $$('.opt', $('#justif-list')).forEach((lab) => {
      const input = $('input', lab);
      input.checked = state.rank.justif === input.value;
      lab.classList.toggle('is-picked', input.checked);
    });
  }

  /* ============================================================
     6. ACTEURS
     ============================================================ */
  const PAIRS = [
    { id: 'ca', actor: 'Compagnie des Alpes', role: 'Propriétaire du parc ; finance 250 M€ d’investissements d’ici 2030.' },
    { id: 'permanents', actor: 'Salariés permanents', role: '420 salariés qui travaillent toute l’année pour faire fonctionner le parc.' },
    { id: 'saisonniers', actor: 'Saisonniers', role: '2 500 personnes embauchées aux pics (été, Halloween, Noël) ; des emplois plus précaires.' },
    { id: 'plailly', actor: 'Commune de Plailly', role: 'Commune qui accueille le parc ; gère circulation, bruit et retombées locales.' },
    { id: 'visiteurs', actor: 'Visiteurs franciliens et étrangers', role: 'Clientèle de proximité (10 millions de Franciliens) et 15 % de visiteurs étrangers.' },
    { id: 'agriculteurs', actor: 'Agriculteurs voisins', role: 'Subissent la pression sur les terres agricoles, les nuisances et la hausse du prix des terres.' }
  ];
  const ACTOR_ORDER = ['ca', 'permanents', 'saisonniers', 'plailly', 'visiteurs', 'agriculteurs'];
  const ROLE_ORDER = ['saisonniers', 'ca', 'agriculteurs', 'plailly', 'permanents', 'visiteurs'];
  const pairById = (id) => PAIRS.find((p) => p.id === id);
  const links = () => (Array.isArray(state.match.links) ? state.match.links : []);
  const linkForActor = (actorId) => links().find((l) => l.actor === actorId) || null;
  const linkForRole = (roleId) => links().find((l) => l.role === roleId) || null;

  function renderMatch() {
    const m = state.match;
    const list = links();
    $('#actors').innerHTML = ACTOR_ORDER.map((id, i) => {
      const done = !!linkForActor(id);
      const picked = m.pickedActor === id && !done;
      return `<button type="button" class="match-item is-actor${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}" data-actor="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : String.fromCharCode(65 + i)}</span><span>${esc(pairById(id).actor)}</span>
      </button>`;
    }).join('');
    $('#roles').innerHTML = ROLE_ORDER.map((id, i) => {
      const done = !!linkForRole(id);
      const picked = m.pickedRole === id && !done;
      return `<button type="button" class="match-item${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}" data-role="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : i + 1}</span><span>${esc(pairById(id).role)}</span>
      </button>`;
    }).join('');
    $('#match-count').textContent = `${list.length} / ${PAIRS.length} associations`;
    const mount = $('#match-links');
    if (mount) {
      mount.innerHTML = list.length
        ? list.map((l, idx) => `<div class="match-link">
            <span><strong>${esc(pairById(l.actor).actor)}</strong> → ${esc(pairById(l.role).role)}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-remove-link="${idx}" aria-label="Retirer cette association">Retirer</button>
          </div>`).join('')
        : '';
    }
  }

  function setMatchFeedback(text, tone) {
    const el = $('#match-feedback');
    el.textContent = text;
    el.className = 'match-feedback' + (tone ? ' ' + tone : '');
  }

  function tryMatch(actorId, roleId) {
    if (!pairById(actorId) || !pairById(roleId)) return;
    if (linkForActor(actorId) || linkForRole(roleId)) return;
    state.match.links.push({ actor: actorId, role: roleId });
    state.match.pickedActor = null;
    state.match.pickedRole = null;
    persist();
    renderMatch();
    const left = PAIRS.length - state.match.links.length;
    setMatchFeedback(left
      ? `Association enregistrée. Il reste ${left} rôle${left > 1 ? 's' : ''} à associer.`
      : 'Toutes les associations sont faites. Tu peux en retirer pour modifier ta réponse.');
  }

  /* ============================================================
     7. CONCLUSION
     ============================================================ */
  const FIGURES = [
    { id: 'v2026', label: '2,93 M de visiteurs (exercice 2025-2026)', test: (t) => /2[.,]93\s*(m\b|millions?)/.test(t) || /2\s?930\s?000/.test(t) },
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'fr', label: '10 M de Franciliens', test: (t) => /(10\s*(m\b|millions?)|dix\s*millions).*(francilien|habitants|ile-de-france|region parisienne)/.test(t) || /(francilien|ile-de-france|region parisienne).*(10\s*(m\b|millions?)|dix\s*millions)/.test(t) },
    { id: 'invest', label: '250 M€ d’investissement', test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?|millions?\s*d['’]euros?)/.test(t) },
    { id: 'perm', label: '420 salariés permanents', test: (t) => /420\s*(salari[ée]s?\s*)?permanents?/.test(t) || /420\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'j217', label: '217 jours d’ouverture (2026)', test: (t) => /217\s*jours?/.test(t) },
    { id: 'j208', label: '208 jours d’ouverture (2025)', test: (t) => /208\s*jours?/.test(t) },
    { id: 'j270', label: '270 jours d’ouverture visés', test: (t) => /270\s*jours?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent|vingt\s*pour\s*cent)/.test(t) && /(capacit|interieur|couvert)/.test(t) },
    { id: 'hotels', label: 'L’Odyssée / 300 chambres', test: (t) => /odyssee/.test(t) || /300\s*chambres?/.test(t) },
    { id: 'totalchambres', label: '750 chambres', test: (t) => /750\s*chambres?/.test(t) },
    { id: 'grece', label: '5 000 m² (Grèce)', test: (t) => /5\s?000\s*(m2|m²|metres? carres?|m[eè]tres? carr[ée]s?)/.test(t) },
    { id: 'londinium', label: 'Londinium en 2028', test: (t) => /londinium/.test(t) }
  ];

  function countFigures() {
    const text = normalizeText($('#conclusion-text').value);
    return findFigures(text, FIGURES);
  }

  function updateWriting() {
    const ta = $('#conclusion-text');
    if (ta.value !== state.conclusion) ta.value = state.conclusion || '';
    const count = countFigures().length;
    $('#figure-counter').innerHTML = `<span class="fc-label">Chiffres cités dans ta conclusion : ${count} / 3 minimum</span>`;
    const st = $('#save-state-b');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? 'Conclusion enregistrée automatiquement' : `Conclusion enregistrée automatiquement · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
      st.classList.toggle('is-saved', count >= 3);
    } else {
      st.textContent = 'Enregistrement automatique sur cet appareil';
      st.classList.remove('is-saved');
    }
  }

  /* ============================================================
     8. ÉTAT ET INITIALISATION
     ============================================================ */
  const defaultState = {
    map: { placed: {}, active: null, flows: [] },
    mapQcm: { answers: {} },
    calc: { visitors: '', perm: '', days: '' },
    rank: { order: [], justif: '' },
    match: { links: [], pickedActor: null, pickedRole: null },
    conclusion: '',
    tache: { format: '', notes: '' }
  };
  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.map = Object.assign({ placed: {}, positions: {}, active: null, flows: [] }, stored.map || {});
  state.map.placed = state.map.placed && typeof state.map.placed === 'object' ? state.map.placed : {};
  state.map.positions = state.map.positions && typeof state.map.positions === 'object' ? state.map.positions : {};
  MAP_ITEMS.forEach((id) => {
    if (state.map.placed[id]) state.map.placed[id] = true;
    const pos = state.map.positions[id];
    if (pos && Number.isFinite(Number(pos.lat)) && Number.isFinite(Number(pos.lng))) {
      state.map.positions[id] = { lat: Number(pos.lat), lng: Number(pos.lng) };
    } else {
      delete state.map.positions[id];
    }
  });
  state.map.flows = Array.isArray(state.map.flows) ? state.map.flows.filter((id) => FLOWS.some((f) => f.id === id)) : [];
  if (state.map.active && !TARGETS[state.map.active]) state.map.active = null;
  delete state.map.errors;
  state.mapQcm = Object.assign({ answers: {} }, stored.mapQcm || {});
  state.calc = Object.assign({ visitors: '', perm: '', days: '' }, stored.calc || {});
  state.rank = Object.assign({ order: [], justif: '' }, stored.rank || {});
  state.rank.order = Array.isArray(state.rank.order) ? state.rank.order.filter((id) => causeById(id)) : [];
  const oldMatched = stored.match && !Array.isArray(stored.match.links) && Array.isArray(stored.match.matched) ? stored.match.matched : [];
  state.match = Object.assign({ links: [], pickedActor: null, pickedRole: null }, stored.match || {});
  state.match.links = Array.isArray(state.match.links) ? state.match.links : oldMatched.filter((id) => pairById(id)).map((id) => ({ actor: id, role: id }));
  {
    const usedA = new Set(), usedR = new Set();
    state.match.links = state.match.links.filter((l) => {
      if (!l || !pairById(l.actor) || !pairById(l.role) || usedA.has(l.actor) || usedR.has(l.role)) return false;
      usedA.add(l.actor); usedR.add(l.role); return true;
    });
  }
  if (state.match.pickedActor && linkForActor(state.match.pickedActor)) state.match.pickedActor = null;
  if (state.match.pickedRole && linkForRole(state.match.pickedRole)) state.match.pickedRole = null;
  state.conclusion = typeof state.conclusion === 'string' ? state.conclusion : '';
  state.tache = Object.assign({ format: '', notes: '' }, stored.tache || {});
  if (!['rapport', 'oral', 'video'].includes(state.tache.format)) state.tache.format = '';
  if (typeof state.tache.notes !== 'string') state.tache.notes = '';
  const TACHE_FORMATS = { rapport: 'Rapport écrit', oral: 'Exposé oral', video: 'Courte vidéo' };

  /* --- Carte --- */
  $('#palette').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-map-item]');
    if (!btn || !TARGETS[btn.dataset.mapItem]) return;
    const id = btn.dataset.mapItem;
    state.map.active = state.map.active === id ? null : id;
    persist();
    renderPalette();
    if (state.map.active) {
      const done = !!state.map.placed[id];
      setMapFeedback(done
        ? `Étiquette « ${TARGETS[id].label} » sélectionnée : clique sur la carte pour la déplacer où tu veux.`
        : `Étiquette « ${TARGETS[id].label} » sélectionnée : clique sur la carte, à l’endroit que tu veux.`);
    } else {
      setMapFeedback('Choisis une étiquette dans la liste, puis clique sur la carte.');
    }
  });
  $('#flows').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-flow]');
    if (!btn) return;
    const id = btn.dataset.flow;
    const list = state.map.flows || [];
    const idx = list.indexOf(id);
    if (idx >= 0) list.splice(idx, 1); else list.push(id);
    state.map.flows = list;
    persist();
    renderFlowsPanel();
    drawMapLayers();
  });
  $('#btn-reset-map').addEventListener('click', () => {
    state.map = { placed: {}, positions: {}, active: null, flows: [] };
    persist();
    recenterMap();
    renderMap();
    setMapFeedback('Carte réinitialisée. Choisis une étiquette dans la liste, puis clique sur la carte.');
    toast('Carte réinitialisée.');
  });
  $('#btn-recenter-map').addEventListener('click', () => {
    recenterMap();
    setMapFeedback('Carte recentrée sur la région. Choisis une étiquette, puis clique sur la carte.');
  });

  /* --- QCM carte --- */
  buildQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, 'map');
  paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers);
  $('#map-qcm-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.mapQcm.answers[input.name.replace(/^map-/, '')] = Number(input.value);
    persist();
    paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers);
  });

  /* --- Calculs --- */
  paintCalc();
  ['visitors', 'perm', 'days'].forEach((key) => {
    const input = $(CALC_DEFS[key].input);
    input.addEventListener('input', (e) => {
      state.calc[key] = e.target.value;
      persist();
    });
  });

  /* --- Classement --- */
  $('#justif-list').innerHTML = JUSTIFS.map((j) => `<label class="opt">
    <input type="radio" name="justif" value="${j.id}">
    <span>${esc(j.text)}</span>
  </label>`).join('');
  $('#justif-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.rank.justif = input.value;
    persist();
    renderRank();
  });
  $('#rank-pool').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rank-add]');
    if (!btn) return;
    state.rank.order.push(btn.dataset.rankAdd);
    persist();
    renderRank();
  });
  $('#rank-order').addEventListener('click', (e) => {
    const up = e.target.closest('[data-rank-up]');
    const down = e.target.closest('[data-rank-down]');
    const rem = e.target.closest('[data-rank-remove]');
    if (!up && !down && !rem) return;
    const order = state.rank.order;
    if (up) {
      const i = order.indexOf(up.dataset.rankUp);
      if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; }
    } else if (down) {
      const i = order.indexOf(down.dataset.rankDown);
      if (i >= 0 && i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; }
    } else if (rem) {
      const i = order.indexOf(rem.dataset.rankRemove);
      if (i >= 0) order.splice(i, 1);
    }
    persist();
    renderRank();
  });
  $('#btn-reset-rank').addEventListener('click', () => {
    state.rank = { order: [], justif: '' };
    persist();
    renderRank();
    toast('Classement réinitialisé.');
  });

  /* --- Acteurs --- */
  $('#actors').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-actor]');
    if (!btn || btn.disabled) return;
    state.match.pickedActor = state.match.pickedActor === btn.dataset.actor ? null : btn.dataset.actor;
    persist();
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedActor) setMatchFeedback('Acteur sélectionné : choisis maintenant un rôle.');
  });
  $('#roles').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-role]');
    if (!btn || btn.disabled) return;
    state.match.pickedRole = state.match.pickedRole === btn.dataset.role ? null : btn.dataset.role;
    persist();
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedRole) setMatchFeedback('Rôle sélectionné : choisis maintenant un acteur.');
  });
  $('#match-links').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-link]');
    if (!btn) return;
    const idx = Number(btn.dataset.removeLink);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.match.links.length) return;
    state.match.links.splice(idx, 1);
    persist();
    renderMatch();
    setMatchFeedback('Association retirée.');
  });
  $('#btn-reset-match').addEventListener('click', () => {
    state.match = { links: [], pickedActor: null, pickedRole: null };
    persist();
    renderMatch();
    setMatchFeedback('');
  });

  /* --- Conclusion --- */
  $('#conclusion-text').addEventListener('input', (e) => {
    state.conclusion = e.target.value;
    persist();
    updateWriting();
  });
  $('#btn-save-conclusion').addEventListener('click', () => {
    persist();
    updateWriting();
    toast('Conclusion enregistrée.', 'ok');
  });
  /* --- Tâche complexe --- */
  function paintTache() {
    $$('input[name="tache-format"]').forEach((r) => { r.checked = state.tache.format === r.value; });
    const ta = document.getElementById('tache-notes');
    if (ta && ta.value !== (state.tache.notes || '')) ta.value = state.tache.notes || '';
    const st = document.getElementById('save-state-tache');
    if (st) {
      const has = !!(state.tache.notes.trim() || state.tache.format);
      st.textContent = has ? 'Tâche complexe enregistrée automatiquement' : 'Enregistrement automatique sur cet appareil';
      st.classList.toggle('is-saved', has);
    }
  }
  $$('input[name="tache-format"]').forEach((r) => r.addEventListener('change', () => {
    if (!r.checked) return;
    state.tache.format = r.value;
    persist();
    paintTache();
  }));
  {
    const ta = document.getElementById('tache-notes');
    if (ta) ta.addEventListener('input', () => { state.tache.notes = ta.value; persist(); paintTache(); });
  }

  /* --- Rail --- */
  const railSteps = $$('[data-rail]');
  function updateRail() {
    const ids = ['mission', 'carte', 'chiffres', 'acteurs', 'conclusion', 'tache-complexe'];
    let current = 'mission';
    const y = window.scrollY + 150;
    ids.forEach((id) => { const el = document.getElementById(id); if (el && el.offsetTop <= y) current = id; });
    let passed = false;
    railSteps.forEach((a) => {
      const id = a.dataset.rail;
      a.classList.toggle('is-current', id === current);
      a.classList.toggle('is-done', !passed && id !== current);
      if (id === current) passed = true;
    });
  }
  let raf = null;
  window.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = null; updateRail(); });
  }, { passive: true });

  /* --- Envoi des réponses au professeur --- */
  function buildSyncPayload() {
    const placedList = MAP_ITEMS.map((id) => {
      const done = !!state.map.placed[id];
      const ok = done && isPlacementCorrect(id, getPlacedLatLng(id));
      return {
        label: TARGETS[id].label,
        value: done ? 'Placé' : 'Non placé',
        ok
      };
    });
    const placedOk = MAP_ITEMS.filter((id) => state.map.placed[id]).length;
    const placedRight = placedOkCount();
    const flowLabels = FLOWS.filter((f) => (state.map.flows || []).includes(f.id)).map((f) => f.label);
    const qcmItems = MAP_QCM.map((q) => {
      const val = state.mapQcm.answers[q.id];
      const has = val !== undefined && val !== null && val !== '';
      return { label: q.q, value: has ? q.opts[Number(val)] : 'Sans réponse', ok: has ? Number(val) === q.correct : undefined };
    });
    const qcmOk = MAP_QCM.filter((q) => Number(state.mapQcm.answers[q.id]) === q.correct).length;
    const calcItems = [
      { id: 'visitors', label: 'Hausse des visiteurs 2016-2026 (million)' },
      { id: 'perm', label: 'Permanents en plus (2016-2026)' },
      { id: 'days', label: 'Jours d’ouverture à gagner pour atteindre 270' }
    ].map((c) => {
      const val = String(state.calc[c.id] || '').trim();
      const num = parseNumber(val);
      const def = CALC_DEFS[c.id];
      const ok = val ? Math.abs(num - def.answer) <= def.tol + 1e-9 : undefined;
      return { label: c.label, value: val || 'Sans réponse', ok };
    });
    const calcOk = ['visitors', 'perm', 'days'].filter((k) => String(state.calc[k] || '').trim() && Math.abs(parseNumber(state.calc[k]) - CALC_DEFS[k].answer) <= CALC_DEFS[k].tol + 1e-9).length;
    const rankItems = state.rank.order.map((id, i) => ({ label: `${i + 1}. ${(causeById(id) || {}).label || id}`, value: '' }));
    if (state.rank.justif) {
      rankItems.push({ label: 'Justification du 1er choix', value: ((JUSTIFS.find((j) => j.id === state.rank.justif) || {}).text) || state.rank.justif });
    }
    const linkList = Array.isArray(state.match.links) ? state.match.links : [];
    const matchItems = PAIRS.map((p) => {
      const link = linkList.find((l) => l && l.actor === p.id);
      const chosen = link ? pairById(link.role) : null;
      return { label: p.actor, value: chosen ? 'Associé : ' + chosen.role : 'Non associé', ok: chosen ? link.role === p.id : undefined };
    });
    const figures = findFigures(normalizeText(state.conclusion), FIGURES).map((f) => f.label);
    const concl = (state.conclusion || '').trim();
    return {
      activity: 'b',
      title: 'Activité B — Enquête sur le territoire',
      summary: `Carte ${placedOk}/5 placés (${placedRight} bien placés) · QCM ${qcmOk}/${MAP_QCM.length} · Calculs ${calcOk}/3 · Classement ${state.rank.order.length}/5 · Acteurs ${linkList.length}/${PAIRS.length} · Conclusion ${concl ? 'rédigée' : 'à rédiger'}`,
      sections: [
        { title: 'Carte réelle', items: placedList.concat([{ label: 'Flux affichés', value: flowLabels.length ? flowLabels.join(' · ') : 'Aucun' }]) },
        { title: 'Questions sur la localisation', items: qcmItems },
        { title: 'Calculs', items: calcItems },
        { title: 'Classement des causes', items: rankItems.length ? rankItems : [{ label: 'Classement', value: 'Non commencé' }] },
        { title: 'Acteurs et rôles', items: matchItems },
        { title: 'Conclusion', text: concl || '—', items: [{ label: 'Chiffres repérés', value: figures.length ? figures.join(' · ') : 'Aucun chiffre repéré' }] },
        { title: 'Tâche complexe — Présenter le Parc Astérix', items: [
          { label: 'Format de présentation', value: TACHE_FORMATS[state.tache.format] || 'Non choisi' },
          { label: 'Notes / plan / script', value: (state.tache.notes || '').trim() || '—' }
        ] }
      ]
    };
  }

  function scheduleSync() {
    if (!window.ParcSync) return;
    try { window.ParcSync.publish('b', buildSyncPayload()); } catch (e) {}
  }

  function persist() { save(KEY, state); scheduleSync(); }

  /* --- Démarrage --- */
  renderCharts();
  initMap();
  renderMap();
  {
    const placedCount = MAP_ITEMS.filter((id) => state.map.placed[id]).length;
    if (placedCount === MAP_ITEMS.length) {
      setMapFeedback('Carte complète : les 5 repères sont placés. Tu peux les déplacer ou afficher les flux de visiteurs.');
    } else if (placedCount > 0) {
      setMapFeedback('Continue : choisis une étiquette, puis clique sur la carte. Tu peux aussi déplacer un repère déjà placé.');
    }
  }
  paintCalc();
  renderRank();
  renderMatch();
  if (state.match.links.length === PAIRS.length) {
    setMatchFeedback('Toutes les associations sont faites. Tu peux en retirer pour modifier ta réponse.');
  } else if (state.match.links.length > 0) {
    setMatchFeedback(`${state.match.links.length} association${state.match.links.length > 1 ? 's' : ''} enregistrée${state.match.links.length > 1 ? 's' : ''}.`);
  }
  updateWriting();
  paintTache();
  updateRail();
  if (window.ParcSync) window.ParcSync.bindActivity('b', buildSyncPayload);
  scheduleSync();
  window.addEventListener('beforeunload', () => persist());
  window.addEventListener('pagehide', () => persist());
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
