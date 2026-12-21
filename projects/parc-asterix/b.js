/* ============================================================
   Activité B — Enquête sur le territoire
   ============================================================ */
(function () {
  'use strict';

  const U = window.ParcUtils;
  const { $, $$, esc, load, save, clamp, fmt, fmtInt, toast, findFigures, normalizeText } = U;

  const KEY = 'b';

  /* ============================================================
     1. CARTE
     ============================================================ */
  const TARGETS = {
    parc: { x: 557, y: 315, label: 'Parc Astérix', tol: 52, near: 104, color: '#CF6028', pos: 'top', success: 'Bien joué ! Le Parc Astérix est à Plailly, à la limite sud de l’Oise.' },
    paris: { x: 346, y: 605, label: 'Paris', tol: 64, near: 128, color: '#153F35', pos: 'bottom', success: 'Bien joué ! Paris est au cœur du bassin parisien.' },
    a1: { line: true, label: 'Autoroute A1', tol: 38, near: 78, color: '#B4501F', success: 'Bien joué ! L’A1 passe à proximité du parc et relie Paris au nord de la France.' },
    cdg: { x: 519, y: 406, label: 'Aéroport Charles-de-Gaulle', tol: 56, near: 112, color: '#2C6D8C', pos: 'right', success: 'Bien joué ! L’aéroport Charles-de-Gaulle est au nord-est de Paris, tout proche du parc.' },
    disney: { x: 757, y: 585, label: 'Disneyland Paris', tol: 60, near: 120, color: '#7A4B6B', pos: 'bottom', success: 'Bien joué ! Disneyland Paris est à l’est de Paris, dans le même bassin touristique.' }
  };
  const MAP_ITEMS = ['parc', 'paris', 'a1', 'cdg', 'disney'];
  const ITEM_LETTERS = { parc: 'A', paris: 'B', a1: 'C', cdg: 'D', disney: 'E' };
  const A1_POINTS = [[330, 560], [350, 520], [390, 470], [430, 425], [455, 398], [472, 380], [482, 350], [495, 315], [512, 275], [525, 225], [538, 175], [550, 120], [565, 30]];
  const A1_PATH = 'M330 560 C350 520 390 470 430 425 C455 398 472 380 482 350 C495 315 512 275 525 225 C538 175 550 120 565 30';

  const FLOWS = [
    { id: 'proximite', label: 'Flux de proximité', sub: 'Paris et l’Île-de-France → parc', d: 'M382 584 C440 500 500 420 544 342', color: '#1F7A68', marker: 'url(#arrow-teal)' },
    { id: 'longue', label: 'Flux longue distance', sub: 'Reste de la France et Europe → parc par l’A1', d: 'M586 36 C570 120 558 175 545 225 C532 275 515 315 502 350 C512 340 535 330 548 322', color: '#C58B20', marker: 'url(#arrow-gold)' },
    { id: 'disney', label: 'Disneyland Paris', sub: 'Concurrence ou complémentarité ?', d: 'M574 334 C640 365 700 470 744 564', color: '#8A4D6E', marker: 'url(#arrow-plum)', both: true }
  ];

  const MAP_QCM = [
    {
      id: 'm1', q: 'Pourquoi le Parc Astérix est-il situé à Plailly ?',
      opts: [
        'Au cœur d’une métropole dense',
        'À la limite sud de l’Oise, près des 10 millions de Franciliens et relié à l’A1',
        'Loin des villes, pour préserver le calme'
      ], correct: 1,
      why: 'Plailly se trouve à la limite sud de l’Oise, dans la campagne périurbaine, à proximité de Paris et raccordé à l’A1 : le parc profite d’un immense bassin de clientèle.'
    },
    {
      id: 'm2', q: 'Quel rôle jouent l’autoroute A1 et le bassin parisien ?',
      opts: [
        'L’A1 rapproche le parc d’un immense bassin de clientèle : les Franciliens, mais aussi les visiteurs venus de plus loin.',
        'L’A1 sert uniquement à transporter les marchandises.',
        'Le bassin parisien éloigne les visiteurs du parc.'
      ], correct: 0,
      why: 'L’A1 assure un accès rapide depuis Paris et le nord de la France. Le bassin parisien, avec ses près de 10 millions d’habitants, fournit au parc une clientèle de proximité.'
    },
    {
      id: 'm3', q: 'Disneyland Paris est à la fois un concurrent et un atout. Pourquoi ?',
      opts: [
        'Concurrent : même clientèle et même région ; atout : les deux forment un pôle touristique qui attire des visiteurs de loin.',
        'Les deux parcs appartiennent à la même entreprise.',
        'Disneyland Paris est situé dans l’Oise, à côté du Parc Astérix.'
      ], correct: 0,
      why: 'Les deux parcs sont proches et attirent la même clientèle : c’est une concurrence. Mais ensemble, ils forment un pôle touristique mondial qui renforce l’attractivité de la région.'
    }
  ];

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (!len2) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  function distToA1(x, y) {
    let best = Infinity;
    for (let i = 0; i < A1_POINTS.length - 1; i += 1) {
      const a = A1_POINTS[i], b = A1_POINTS[i + 1];
      best = Math.min(best, distToSegment(x, y, a[0], a[1], b[0], b[1]));
    }
    return best;
  }

  function markerSvg(t) {
    const x = t.x, y = t.y;
    /* Sur petit écran, la carte est réduite : on agrandit les étiquettes
       dans le repère SVG pour qu'elles restent lisibles. */
    const small = window.innerWidth <= 760;
    const fs = small ? 23 : 15;
    const h = Math.round(fs * 1.8);
    const w = Math.round(t.label.length * fs * 0.58 + (small ? 22 : 18));
    let rectX, rectY, textX, textAnchor;
    if (t.pos === 'top') {
      rectX = x - w / 2; rectY = y - (small ? 74 : 64); textX = x; textAnchor = 'middle';
    } else if (t.pos === 'right') {
      rectX = x + 18; rectY = y - h / 2; textX = x + 28; textAnchor = 'start';
    } else {
      rectX = x - w / 2; rectY = y + (small ? 22 : 20); textX = x; textAnchor = 'middle';
    }
    return `<g class="map-placed-pin">
      <circle cx="${x}" cy="${y}" r="12" fill="${t.color}" stroke="#FFFDF7" stroke-width="3"/>
      <circle cx="${x}" cy="${y}" r="4.2" fill="#FFFDF7"/>
      <rect x="${rectX}" y="${rectY}" width="${w}" height="${h}" rx="10" fill="#FFFDF7" stroke="${t.color}" stroke-width="1.6"/>
      <text x="${textX}" y="${rectY + Math.round(h * 0.69)}" text-anchor="${textAnchor}" class="map-marker-label" style="font-size:${fs}px">${esc(t.label)}</text>
    </g>`;
  }

  function drawMapLayers() {
    const placed = state.map.placed || {};
    const placedEl = $('#map-placed');
    const flowsEl = $('#map-flows');
    if (!placedEl || !flowsEl) return;

    flowsEl.innerHTML = FLOWS.filter((f) => (state.map.flows || []).includes(f.id)).map((f) => {
      const both = f.both ? ` marker-start="${f.marker}"` : '';
      return `<path class="flow-path" d="${f.d}" stroke="${f.color}" marker-end="${f.marker}"${both}></path>`;
    }).join('');

    let html = '';
    if (placed.a1) {
      html += `<path class="map-road-hl" d="${A1_PATH}"></path>
        <rect x="522" y="180" width="46" height="26" rx="9" fill="#CF6028" stroke="#FFFDF7" stroke-width="1.5"/>
        <text x="545" y="198" text-anchor="middle" style="font-size:13px;font-weight:800;fill:#fff">A1</text>`;
    }
    MAP_ITEMS.forEach((id) => {
      if (id === 'a1' || !placed[id]) return;
      html += markerSvg(TARGETS[id]);
    });
    placedEl.innerHTML = html;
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
      const active = state.map.active === id && !done;
      return `<button type="button" class="palette-item${active ? ' is-active' : ''}${done ? ' is-done' : ''}" data-map-item="${id}" aria-pressed="${active}"${done ? ' disabled' : ''}>
        <span class="pi-dot" aria-hidden="true">${done ? '' : ITEM_LETTERS[id]}</span>
        <span class="pi-text">${esc(t.label)}</span>
        <span class="pi-check" aria-hidden="true">✓</span>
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
    holder.innerHTML = FLOWS.map((f, i) => {
      const on = (state.map.flows || []).includes(f.id);
      return `<button type="button" class="flow-btn${on ? ' is-on' : ''}" data-flow="${f.id}" aria-pressed="${on}">
        <span class="fb-num">${i + 1}</span>
        <span><span>${esc(f.label)}</span><small>${esc(f.sub)}</small></span>
      </button>`;
    }).join('');
  }

  function renderMap() {
    const placedCount = MAP_ITEMS.filter((id) => state.map.placed[id]).length;
    $('#map-score').textContent = `${placedCount} / 5 placés` + (state.map.errors ? ` · ${state.map.errors} essai${state.map.errors > 1 ? 's' : ''}` : '');
    drawMapLayers();
    renderPalette();
    renderFlowsPanel();
  }

  function mapPointFromEvent(evt) {
    const svg = $('#map');
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: p.y };
  }

  function handleMapClick(evt) {
    const id = state.map.active;
    if (!id) { setMapFeedback('Choisis d’abord une étiquette dans la liste, puis clique sur la carte.', 'warn'); return; }
    if (state.map.placed[id]) return;
    const t = TARGETS[id];
    const pt = mapPointFromEvent(evt);
    const d = t.line ? distToA1(pt.x, pt.y) : dist(pt, t);
    if (d <= t.tol) {
      state.map.placed[id] = true;
      state.map.active = null;
      save(KEY, state);
      renderMap();
      setMapFeedback(t.success, 'ok');
      const count = MAP_ITEMS.filter((x) => state.map.placed[x]).length;
      if (count === MAP_ITEMS.length) {
        toast('Carte complète ! Affiche les flux de visiteurs.', 'ok');
        setMapFeedback('Carte complète ! Tu peux maintenant afficher les flux de visiteurs et répondre aux questions.', 'ok');
      } else {
        toast('Bien placé !', 'ok');
      }
      return;
    }
    state.map.errors = (state.map.errors || 0) + 1;
    save(KEY, state);
    renderMap();
    if (d <= t.near) {
      setMapFeedback(t.line ? 'Tu chauffes : tu es à côté de l’autoroute. Clique sur son tracé (l’étiquette reste sélectionnée).' : 'Tu chauffes : rapproche-toi encore (l’étiquette reste sélectionnée).', 'warn');
      toast('Presque ! Rapproche-toi.', 'warn');
    } else {
      setMapFeedback('Pas ici. Observe la Seine, la limite de région et les grands axes, puis clique à nouveau : l’étiquette reste sélectionnée.', 'ko');
      toast('Pas ici : observe les repères de la carte.', 'ko');
    }
  }

  /* ============================================================
     2. QCM CARTE
     ============================================================ */
  function buildQcm(container, questions, answers, checked, prefix) {
    container.innerHTML = questions.map((q, i) => `<div class="qcm-item" data-q="${q.id}">
      <div class="qcm-q"><span class="q-num">${i + 1}</span><span>${esc(q.q)}</span></div>
      <div class="qcm-opts${q.opts.length === 3 ? ' is-3' : ''}" role="radiogroup" aria-label="${esc(q.q)}">
        ${q.opts.map((opt, j) => `<label class="opt">
          <input type="radio" name="${prefix}-${q.id}" value="${j}" ${String(answers[q.id]) === String(j) ? 'checked' : ''}>
          <span>${esc(opt)}</span>
        </label>`).join('')}
      </div>
      <div class="q-feedback" hidden></div>
    </div>`).join('');
  }

  function paintQcm(container, questions, answers, checked, resultEl) {
    let correct = 0;
    questions.forEach((q) => {
      const item = $(`[data-q="${q.id}"]`, container);
      if (!item) return;
      const selected = answers[q.id];
      const has = selected !== undefined && selected !== null && selected !== '';
      item.classList.remove('is-correct', 'is-wrong');
      $$('.opt', item).forEach((lab) => { lab.classList.toggle('is-picked', $('input', lab).checked); });
      const fb = $('.q-feedback', item);
      fb.hidden = true; fb.className = 'q-feedback'; fb.textContent = '';
      if (!checked) return;
      const ok = has && Number(selected) === q.correct;
      if (ok) correct += 1;
      item.classList.add(ok ? 'is-correct' : 'is-wrong');
      fb.hidden = false;
      fb.classList.add(ok ? 'ok' : 'ko');
      if (ok) fb.textContent = 'Bonne réponse. ' + q.why;
      else if (!has) fb.textContent = 'Tu n’as pas répondu à cette question. ' + q.why;
      else fb.textContent = 'Ce n’est pas la bonne réponse. ' + q.why;
    });
    if (!checked) { resultEl.hidden = true; resultEl.innerHTML = ''; return { correct: 0, total: questions.length }; }
    const total = questions.length;
    const pct = Math.round((correct / total) * 100);
    let msg = 'Relis la carte et les documents, puis corrige tes réponses.';
    if (correct === total) msg = 'Parfait : tu as compris pourquoi le parc s’est installé ici.';
    else if (pct >= 67) msg = 'Bien joué : une réponse à revoir et tu auras tout bon.';
    resultEl.hidden = false;
    resultEl.innerHTML = `<div class="quiz-result"><strong>Résultat : <span class="score">${correct} / ${total}</span></strong><span>${esc(msg)}</span></div>`;
    return { correct, total };
  }

  /* ============================================================
     3. GRAPHIQUES
     ============================================================ */
  function renderCharts() {
    /* Visiteurs */
    const vW = 340, vH = 232, vBase = 186, vTop = 28, vPlot = vBase - vTop, vMax = 3.2;
    const vData = [
      { year: '2016', val: 1.7, fill: '#C9B58E' },
      { year: '2024', val: 2.84, fill: '#2E7562' },
      { year: '2025', val: 2.95, fill: '#CF6028' }
    ];
    const vCenters = [92, 178, 264], vBw = 48;
    let v = `<svg class="chart-svg" viewBox="0 0 ${vW} ${vH}" role="img" aria-label="Visiteurs : 1,7 million en 2016, 2,84 millions en 2024, 2,95 millions en 2025.">`;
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
    v += `<text x="${vW - 10}" y="${vH - 5}" text-anchor="end" class="chart-note">millions de visiteurs</text></svg>`;
    $('#chart-visitors').innerHTML = v;

    /* Emplois */
    const jW = 360, jH = 248, jBase = 192, jTop = 32, jPlot = jBase - jTop, jMax = 2700;
    const jGroups = [
      { name: 'Permanents', cx: 108, a: 200, b: 430 },
      { name: 'Saisonniers', cx: 252, a: 1000, b: 2500 }
    ];
    let j = `<svg class="chart-svg" viewBox="0 0 ${jW} ${jH}" role="img" aria-label="Emplois : permanents 200 en 2016 et 430 en 2025 ; saisonniers 1 000 en 2016 et 2 500 en 2025.">`;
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
      j += `<text x="${xB + jBw / 2}" y="${jBase + 40}" text-anchor="middle" class="chart-note">2025</text>`;
    });
    j += `</svg>`;
    $('#chart-jobs').innerHTML = j;

    /* Jours d'ouverture */
    const dW = 340, dH = 232, dBase = 186, dTop = 30, dPlot = dBase - dTop, dMax = 300;
    const dData = [
      { label: '2025', val: 208, fill: '#1F5A4A' },
      { label: 'Objectif', val: 270, fill: '#E2A63A' }
    ];
    const dCenters = [108, 236], dBw = 64;
    let d = `<svg class="chart-svg" viewBox="0 0 ${dW} ${dH}" role="img" aria-label="Jours d'ouverture : 208 en 2025, objectif 270.">`;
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
    d += `<text x="${dW - 10}" y="${dH - 5}" text-anchor="end" class="chart-note">+62 jours visés</text></svg>`;
    $('#chart-days').innerHTML = d;
  }

  /* ============================================================
     4. CALCULS
     ============================================================ */
  const CALC_DEFS = {
    visitors: {
      input: '#calc-visitors', answer: 1.25, tol: 0.02,
      ok: 'Exact : 2,95 − 1,7 = 1,25 million de visiteurs en plus, soit environ +74 %.',
      ko: 'Vérifie : 2,95 − 1,7 = 1,25 million de visiteurs en plus (environ +74 %).'
    },
    perm: {
      input: '#calc-perm', answer: 230, tol: 0,
      ok: 'Exact : 430 − 200 = 230 permanents en plus, soit +115 %.',
      ko: 'Vérifie : 430 − 200 = 230 permanents en plus.'
    },
    days: {
      input: '#calc-days', answer: 62, tol: 0,
      ok: 'Exact : 270 − 208 = 62 jours d’ouverture en plus, soit environ +30 %.',
      ko: 'Vérifie : 270 − 208 = 62 jours d’ouverture en plus.'
    }
  };

  function parseNumber(raw) {
    const s = String(raw || '').replace(/\s/g, '').replace(',', '.');
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function paintCalc() {
    if (!state.calc.checked) {
      ['visitors', 'perm', 'days'].forEach((key) => {
        const item = $(`.calc-item[data-calc="${key}"]`);
        const fb = $('.calc-feedback', item);
        fb.hidden = true; fb.textContent = ''; fb.className = 'calc-feedback';
      });
      return;
    }
    ['visitors', 'perm', 'days'].forEach((key) => {
      const def = CALC_DEFS[key];
      const item = $(`.calc-item[data-calc="${key}"]`);
      const fb = $('.calc-feedback', item);
      const val = parseNumber(state.calc[key]);
      const ok = Number.isFinite(val) && Math.abs(val - def.answer) <= def.tol + 1e-9;
      fb.hidden = false;
      fb.className = 'calc-feedback ' + (ok ? 'ok' : 'ko');
      fb.textContent = ok ? def.ok : (Number.isFinite(val) ? def.ko : 'Écris un nombre pour vérifier. ' + def.ko);
    });
  }

  /* ============================================================
     5. CLASSEMENT DES CAUSES
     ============================================================ */
  const CAUSES = [
    { id: 'investissements', label: 'Les investissements (250 M€ d’ici 2030)' },
    { id: 'nouveautes', label: 'Les nouveautés (Cétautomatix, Toutatis, Tour de Numérobis…)' },
    { id: 'proximite', label: 'La proximité de Paris et l’accès par l’A1' },
    { id: 'hotels', label: 'Les hôtels (3 hôtels, environ 450 chambres, occupation ~90 %)' },
    { id: 'saisons', label: 'Les saisons événementielles (Halloween, Noël)' }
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

  function rankResetChecked() {
    state.rank.checked = false;
    $('#rank-feedback').hidden = true;
  }

  function validateRank(silent) {
    if (state.rank.order.length < CAUSES.length) {
      if (!silent) toast('Classe les 5 causes avant de valider.', 'warn');
      return false;
    }
    if (!state.rank.justif) {
      if (!silent) toast('Choisis pourquoi tu as placé cette cause en 1er.', 'warn');
      return false;
    }
    const order = state.rank.order;
    const firstTwo = new Set(order.slice(0, 2));
    const top2ok = firstTwo.has('investissements') && firstTwo.has('nouveautes');
    const proxOk = order.indexOf('proximite') < 3;
    const hotelsOk = order.indexOf('hotels') < order.indexOf('saisons');
    const justifOk = state.rank.justif === order[0];
    const points = (top2ok ? 2 : 0) + (proxOk ? 1 : 0) + (hotelsOk ? 1 : 0) + (justifOk ? 1 : 0);
    const success = points >= 4 && justifOk;
    const firstCause = causeById(order[0]);
    const justifCause = causeById(state.rank.justif);
    state.rank.checked = true;
    save(KEY, state);
    renderRank();

    $('#rank-order').querySelectorAll('.rank-item').forEach((el) => {
      const id = el.dataset.rankItem;
      el.classList.remove('is-correct', 'is-wrong');
      if (top2ok && (id === 'investissements' || id === 'nouveautes')) el.classList.add('is-correct');
      if (!hotelsOk && id === 'saisons') el.classList.add('is-wrong');
    });

    const details = [];
    details.push(top2ok
      ? 'Tu as placé les <strong>investissements</strong> et les <strong>nouveautés</strong> en tête : ce sont les moteurs de la croissance.'
      : 'Les <strong>investissements</strong> (250 M€) et les <strong>nouveautés</strong> devraient occuper les deux premières places : ils financent et renouvellent l’offre.');
    details.push(proxOk
      ? 'La <strong>proximité de Paris et l’A1</strong> est bien dans le trio de tête : c’est l’atout de localisation de départ.'
      : 'La <strong>proximité de Paris et l’A1</strong> est un atout de départ : place-la dans le trio de tête.');
    details.push(hotelsOk
      ? 'Tu as bien distingué les <strong>hôtels</strong> (qui prolongent les séjours) des <strong>saisons événementielles</strong> (qui allongent l’année d’ouverture).'
      : 'Les <strong>hôtels</strong> prolongent les séjours ; les <strong>saisons événementielles</strong> allongent l’année : place les hôtels avant les saisons.');
    details.push(justifOk
      ? 'Ta justification correspond bien à ton 1<sup>er</sup> choix.'
      : `Ta justification (« ${esc(justifCause ? justifCause.label.toLowerCase() : '')} ») ne correspond pas à ton 1<sup>er</sup> choix (« ${esc(firstCause.label.toLowerCase())} »).`);

    const fb = $('#rank-feedback');
    fb.hidden = false;
    fb.className = 'rank-feedback ' + (success ? 'ok' : 'ko');
    fb.innerHTML = `<h4>${success ? 'Classement cohérent' : 'À revoir'}</h4>
      <p><strong>${points} / 5 points.</strong> ${details.join(' ')}</p>
      <div class="corrige-arg">
        <strong>Corrigé argumenté :</strong> 1. Les investissements (250 M€) financent les nouveautés, les hôtels et les espaces couverts. 2. Les nouveautés renouvellent l’offre et attirent les visiteurs. 3. La proximité de Paris et l’A1 fournit un immense bassin de clientèle. 4. Les hôtels prolongent les séjours. 5. Les saisons événementielles allongent l’année d’ouverture. <em>Nuance : placer les nouveautés en 1<sup>re</sup> position est aussi défendable, car ce sont elles qui donnent envie de revenir.</em>
      </div>`;
    if (!silent) toast(success ? 'Classement cohérent : regarde le corrigé argumenté.' : 'Classement à revoir : le corrigé argumenté est affiché.', success ? 'ok' : 'warn');
    return success;
  }

  /* ============================================================
     6. ACTEURS
     ============================================================ */
  const PAIRS = [
    { id: 'ca', actor: 'Compagnie des Alpes', role: 'Propriétaire du parc ; finance 250 M€ d’investissements d’ici 2030.' },
    { id: 'permanents', actor: 'Salariés permanents', role: '430 salariés qui travaillent toute l’année pour faire fonctionner le parc.' },
    { id: 'saisonniers', actor: 'Saisonniers', role: '2 500 personnes embauchées aux pics (été, Halloween, Noël) ; des emplois plus précaires.' },
    { id: 'plailly', actor: 'Commune de Plailly', role: 'Commune qui accueille le parc ; gère circulation, bruit et retombées locales.' },
    { id: 'visiteurs', actor: 'Visiteurs franciliens', role: 'Clientèle de proximité : 10 millions d’habitants à portée de l’A1.' },
    { id: 'agriculteurs', actor: 'Agriculteurs voisins', role: 'Subissent la pression sur les terres agricoles, les nuisances et la hausse du prix des terres.' }
  ];
  const ACTOR_ORDER = ['ca', 'permanents', 'saisonniers', 'plailly', 'visiteurs', 'agriculteurs'];
  const ROLE_ORDER = ['saisonniers', 'ca', 'agriculteurs', 'plailly', 'permanents', 'visiteurs'];
  const pairById = (id) => PAIRS.find((p) => p.id === id);
  let wrongPair = null;

  function renderMatch() {
    const m = state.match;
    const matched = m.matched || [];
    $('#actors').innerHTML = ACTOR_ORDER.map((id, i) => {
      const done = matched.includes(id);
      const picked = m.pickedActor === id && !done;
      const wrong = wrongPair && wrongPair.actor === id;
      return `<button type="button" class="match-item is-actor${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}${wrong ? ' is-wrong' : ''}" data-actor="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : String.fromCharCode(65 + i)}</span><span>${esc(pairById(id).actor)}</span>
      </button>`;
    }).join('');
    $('#roles').innerHTML = ROLE_ORDER.map((id, i) => {
      const done = matched.includes(id);
      const picked = m.pickedRole === id && !done;
      const wrong = wrongPair && wrongPair.role === id;
      return `<button type="button" class="match-item${picked ? ' is-picked' : ''}${done ? ' is-matched' : ''}${wrong ? ' is-wrong' : ''}" data-role="${id}"${done ? ' disabled' : ''} aria-pressed="${picked}">
        <span class="mi-mark" aria-hidden="true">${done ? '' : i + 1}</span><span>${esc(pairById(id).role)}</span>
      </button>`;
    }).join('');
    $('#match-count').textContent = `${matched.length} / ${PAIRS.length} associations` + ((m.errors || 0) ? ` · ${m.errors} erreur${m.errors > 1 ? 's' : ''}` : '');
  }

  function setMatchFeedback(text, tone) {
    const el = $('#match-feedback');
    el.textContent = text;
    el.className = 'match-feedback' + (tone ? ' ' + tone : '');
  }

  function tryMatch(actorId, roleId) {
    if (actorId === roleId) {
      if (!state.match.matched.includes(actorId)) state.match.matched.push(actorId);
      state.match.pickedActor = null;
      state.match.pickedRole = null;
      wrongPair = null;
      save(KEY, state);
      renderMatch();
      const left = PAIRS.length - state.match.matched.length;
      if (left === 0) {
        setMatchFeedback('Bravo ! Tu as identifié les acteurs et leurs rôles. Le parc met en relation des acteurs aux intérêts différents, parfois opposés.', 'ok');
        toast('Les 6 paires sont trouvées !', 'ok');
      } else {
        setMatchFeedback(`Bonne association ! Il reste ${left} paire${left > 1 ? 's' : ''}.`, 'ok');
      }
    } else {
      state.match.errors = (state.match.errors || 0) + 1;
      wrongPair = { actor: actorId, role: roleId };
      state.match.pickedActor = null;
      state.match.pickedRole = null;
      save(KEY, state);
      renderMatch();
      setMatchFeedback('Ce n’est pas le bon rôle pour cet acteur. Observe les chiffres et les mots-clés, puis réessaie.', 'ko');
      setTimeout(() => { wrongPair = null; renderMatch(); }, 650);
    }
  }

  /* ============================================================
     7. CONCLUSION
     ============================================================ */
  const FIGURES = [
    { id: 'v2025', label: '2,95 M de visiteurs (2025)', test: (t) => /2[.,]95\s*(m\b|millions?)/.test(t) || /2\s?950\s?000/.test(t) },
    { id: 'v2024', label: '2,84 M de visiteurs (2024)', test: (t) => /2[.,]84\s*(m\b|millions?)/.test(t) || /2\s?840\s?000/.test(t) },
    { id: 'v2016', label: '1,7 M de visiteurs (2016)', test: (t) => /1[.,]7\s*(m\b|millions?)/.test(t) || /1\s?700\s?000/.test(t) },
    { id: 'ha', label: '170 hectares', test: (t) => /170\s*(ha\b|hectares?)/.test(t) },
    { id: 'fr', label: '10 M de Franciliens', test: (t) => /(10\s*(m\b|millions?)|dix\s*millions).*(francilien|habitants|île-de-france|ile-de-france|r[ée]gion parisienne)/.test(t) || /(francilien|île-de-france|ile-de-france|r[ée]gion parisienne).*(10\s*(m\b|millions?)|dix\s*millions)/.test(t) },
    { id: 'invest', label: '250 M€ d’investissement', test: (t) => /250\s*(m€|m\s*€|millions?\s*(d['’]\s*)?euros?|millions?\s*d['’]euros?)/.test(t) },
    { id: 'perm', label: '430 salariés permanents', test: (t) => /430\s*(salari[ée]s?\s*)?permanents?/.test(t) || /430\s*salari/.test(t) },
    { id: 'sais', label: '2 500 saisonniers', test: (t) => /2\s?500\s*saisonniers?/.test(t) },
    { id: 'j208', label: '208 jours d’ouverture (2025)', test: (t) => /208\s*jours?/.test(t) },
    { id: 'j270', label: '270 jours d’ouverture visés', test: (t) => /270\s*jours?/.test(t) },
    { id: 'capacite', label: '+20 % de capacité', test: (t) => /(20\s*%|20\s*pour\s*cent)/.test(t) && /(capacit|int[ée]rieur|couvert)/.test(t) },
    { id: 'hotels', label: '3 hôtels (environ 450 chambres)', test: (t) => /3\s*h[ôo]tels?/.test(t) || /450\s*chambres?/.test(t) }
  ];

  function countFigures() {
    const text = normalizeText($('#conclusion-text').value);
    return findFigures(text, FIGURES);
  }

  function updateWriting() {
    const ta = $('#conclusion-text');
    if (ta.value !== state.conclusion) ta.value = state.conclusion || '';
    const found = countFigures();
    const foundIds = new Set(found.map((f) => f.id));
    const count = found.length;
    $('#figure-counter').innerHTML = `<span class="fc-label">Chiffres repérés : ${count} / 3 minimum</span>` +
      FIGURES.map((f) => `<span class="figure-chip${foundIds.has(f.id) ? ' is-found' : ''}">${esc(f.label)}</span>`).join('');
    const st = $('#save-state-b');
    if (state.conclusion && state.conclusion.trim()) {
      st.textContent = count >= 3 ? `Conclusion enregistrée · ${count} chiffres mobilisés` : `Conclusion enregistrée · encore ${3 - count} chiffre${3 - count > 1 ? 's' : ''} à citer`;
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
    map: { placed: {}, active: null, flows: [], errors: 0 },
    mapQcm: { answers: {}, checked: false },
    calc: { visitors: '', perm: '', days: '', checked: false },
    rank: { order: [], justif: '', checked: false },
    match: { matched: [], pickedActor: null, pickedRole: null, errors: 0 },
    conclusion: ''
  };
  let stored = load(KEY, {});
  let state = Object.assign({}, defaultState, stored);
  state.map = Object.assign({ placed: {}, active: null, flows: [], errors: 0 }, stored.map || {});
  state.map.placed = state.map.placed && typeof state.map.placed === 'object' ? state.map.placed : {};
  MAP_ITEMS.forEach((id) => { if (state.map.placed[id]) state.map.placed[id] = true; });
  state.map.flows = Array.isArray(state.map.flows) ? state.map.flows.filter((id) => FLOWS.some((f) => f.id === id)) : [];
  if (state.map.active && (state.map.placed[state.map.active] || !TARGETS[state.map.active])) state.map.active = null;
  state.mapQcm = Object.assign({ answers: {}, checked: false }, stored.mapQcm || {});
  state.calc = Object.assign({ visitors: '', perm: '', days: '', checked: false }, stored.calc || {});
  state.rank = Object.assign({ order: [], justif: '', checked: false }, stored.rank || {});
  state.rank.order = Array.isArray(state.rank.order) ? state.rank.order.filter((id) => causeById(id)) : [];
  state.match = Object.assign({ matched: [], pickedActor: null, pickedRole: null, errors: 0 }, stored.match || {});
  state.match.matched = Array.isArray(state.match.matched) ? state.match.matched.filter((id) => pairById(id)) : [];
  if (state.match.pickedActor && state.match.matched.includes(state.match.pickedActor)) state.match.pickedActor = null;
  if (state.match.pickedRole && state.match.matched.includes(state.match.pickedRole)) state.match.pickedRole = null;
  state.conclusion = typeof state.conclusion === 'string' ? state.conclusion : '';

  /* --- Carte --- */
  $('#palette').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-map-item]');
    if (!btn || btn.disabled) return;
    const id = btn.dataset.mapItem;
    state.map.active = state.map.active === id ? null : id;
    save(KEY, state);
    renderPalette();
    if (state.map.active) {
      setMapFeedback(`Étiquette « ${TARGETS[id].label} » sélectionnée : clique sur la carte à l’endroit que tu penses correct.`);
    } else {
      setMapFeedback('Choisis une étiquette dans la liste, puis clique sur la carte.');
    }
  });
  $('#map').addEventListener('click', handleMapClick);
  $('#flows').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-flow]');
    if (!btn) return;
    const id = btn.dataset.flow;
    const list = state.map.flows || [];
    const idx = list.indexOf(id);
    if (idx >= 0) list.splice(idx, 1); else list.push(id);
    state.map.flows = list;
    save(KEY, state);
    renderFlowsPanel();
    drawMapLayers();
  });
  $('#btn-reset-map').addEventListener('click', () => {
    state.map = { placed: {}, active: null, flows: [], errors: 0 };
    save(KEY, state);
    renderMap();
    setMapFeedback('Carte réinitialisée. Choisis une étiquette dans la liste, puis clique sur la carte.');
    toast('Carte réinitialisée.');
  });

  /* --- QCM carte --- */
  buildQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, state.mapQcm.checked, 'map');
  paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, state.mapQcm.checked, $('#map-quiz-result'));
  $('#map-qcm-list').addEventListener('change', (e) => {
    const input = e.target.closest('input[type="radio"]');
    if (!input) return;
    state.mapQcm.answers[input.name.replace(/^map-/, '')] = Number(input.value);
    save(KEY, state);
    paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, state.mapQcm.checked, $('#map-quiz-result'));
  });
  $('#btn-check-map-qcm').addEventListener('click', () => {
    const unanswered = MAP_QCM.filter((q) => state.mapQcm.answers[q.id] === undefined || state.mapQcm.answers[q.id] === null || state.mapQcm.answers[q.id] === '').length;
    if (unanswered) {
      toast(`Il reste ${unanswered} question${unanswered > 1 ? 's' : ''} sans réponse.`, 'warn');
      state.mapQcm.checked = false;
      save(KEY, state);
      paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, state.mapQcm.checked, $('#map-quiz-result'));
      return;
    }
    state.mapQcm.checked = true;
    save(KEY, state);
    const res = paintQcm($('#map-qcm-list'), MAP_QCM, state.mapQcm.answers, state.mapQcm.checked, $('#map-quiz-result'));
    toast(res.correct === res.total ? 'Tout est juste !' : `${res.correct} / ${res.total} bonnes réponses. Les corrigés sont affichés.`, res.correct === res.total ? 'ok' : '');
    const el = $('#map-quiz-result');
    if (el && !el.hidden) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* --- Calculs --- */
  ['visitors', 'perm', 'days'].forEach((key) => {
    const input = CALC_DEFS[key].input;
    $(input).value = state.calc[key] || '';
    $(input).addEventListener('input', (e) => {
      state.calc[key] = e.target.value;
      save(KEY, state);
      if (state.calc.checked) paintCalc();
    });
  });
  $('#btn-check-calc').addEventListener('click', () => {
    const empty = ['visitors', 'perm', 'days'].filter((key) => !String(state.calc[key] || '').trim()).length;
    if (empty) { toast('Remplis les trois réponses avant de vérifier.', 'warn'); return; }
    state.calc.checked = true;
    save(KEY, state);
    paintCalc();
    const ok = ['visitors', 'perm', 'days'].filter((key) => Math.abs(parseNumber(state.calc[key]) - CALC_DEFS[key].answer) <= CALC_DEFS[key].tol + 1e-9).length;
    toast(ok === 3 ? 'Les trois calculs sont justes !' : `${ok} / 3 calculs justes : lis les corrections.`, ok === 3 ? 'ok' : '');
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
    save(KEY, state);
    if (state.rank.checked) validateRank(true);
    else { renderRank(); }
  });
  $('#rank-pool').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rank-add]');
    if (!btn) return;
    state.rank.order.push(btn.dataset.rankAdd);
    rankResetChecked();
    save(KEY, state);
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
    rankResetChecked();
    save(KEY, state);
    renderRank();
  });
  $('#btn-check-rank').addEventListener('click', () => validateRank(false));
  $('#btn-reset-rank').addEventListener('click', () => {
    state.rank = { order: [], justif: '', checked: false };
    save(KEY, state);
    $('#rank-feedback').hidden = true;
    renderRank();
    toast('Classement réinitialisé.');
  });

  /* --- Acteurs --- */
  $('#actors').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-actor]');
    if (!btn || btn.disabled) return;
    state.match.pickedActor = state.match.pickedActor === btn.dataset.actor ? null : btn.dataset.actor;
    wrongPair = null;
    save(KEY, state);
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedActor) setMatchFeedback('Acteur sélectionné : choisis maintenant son rôle.');
  });
  $('#roles').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-role]');
    if (!btn || btn.disabled) return;
    state.match.pickedRole = state.match.pickedRole === btn.dataset.role ? null : btn.dataset.role;
    wrongPair = null;
    save(KEY, state);
    renderMatch();
    if (state.match.pickedActor && state.match.pickedRole) tryMatch(state.match.pickedActor, state.match.pickedRole);
    else if (state.match.pickedRole) setMatchFeedback('Rôle sélectionné : choisis maintenant l’acteur.');
  });
  $('#btn-reset-match').addEventListener('click', () => {
    state.match = { matched: [], pickedActor: null, pickedRole: null, errors: 0 };
    wrongPair = null;
    save(KEY, state);
    renderMatch();
    setMatchFeedback('');
  });

  /* --- Conclusion --- */
  let writingTimer = null;
  $('#conclusion-text').addEventListener('input', (e) => {
    state.conclusion = e.target.value;
    clearTimeout(writingTimer);
    writingTimer = setTimeout(() => { save(KEY, state); updateWriting(); }, 280);
  });
  $('#btn-save-conclusion').addEventListener('click', () => {
    save(KEY, state);
    updateWriting();
    const count = countFigures().length;
    if (state.conclusion.trim().length < 30) { toast('Développe un peu ta réponse : au moins une phrase complète.', 'warn'); return; }
    if (count < 3) { toast(`Conclusion enregistrée, mais il manque ${3 - count} chiffre${3 - count > 1 ? 's' : ''} pour respecter la consigne.`, 'warn'); return; }
    toast(`Conclusion enregistrée avec ${count} chiffres. Bien joué !`, 'ok');
  });
  $('#btn-print-b').addEventListener('click', () => window.print());

  /* --- Rail --- */
  const railSteps = $$('[data-rail]');
  function updateRail() {
    const ids = ['mission', 'carte', 'chiffres', 'acteurs', 'conclusion'];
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

  /* --- Démarrage --- */
  renderCharts();
  renderMap();
  if (MAP_ITEMS.every((id) => state.map.placed[id])) {
    setMapFeedback('Carte complète ! Tu peux afficher les flux de visiteurs et répondre aux questions.', 'ok');
  } else if (MAP_ITEMS.some((id) => state.map.placed[id])) {
    setMapFeedback('Continue : choisis une étiquette, puis clique sur la carte.');
  }
  paintCalc();
  renderRank();
  if (state.rank.checked && state.rank.order.length === CAUSES.length && state.rank.justif) validateRank(true);
  renderMatch();
  if (state.match.matched.length === PAIRS.length) {
    setMatchFeedback('Bravo ! Tu as identifié les acteurs et leurs rôles. Le parc met en relation des acteurs aux intérêts différents, parfois opposés.', 'ok');
  } else if (state.match.matched.length > 0) {
    setMatchFeedback(`${state.match.matched.length} paire${state.match.matched.length > 1 ? 's' : ''} déjà trouvée${state.match.matched.length > 1 ? 's' : ''}. Continue !`);
  }
  updateWriting();
  updateRail();
  window.addEventListener('beforeunload', () => save(KEY, state));
})();
