/* ============================================================
   Clio — Studio Création
   Génération locale d'expériences à partir d'une description et
   de documents, éditeur visuel (mêmes principes que l'édition
   des textes : champs modifiables, sauvegarde immédiate),
   bibliothèque, brouillon/publication, lien élève, copies.
   Publication et copies via le canal MQTT déjà utilisé par Clio
   (messages retained), aucun serveur à payer.
   ============================================================ */
window.KleoStudio = (() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const uid = () => Math.random().toString(36).slice(2, 9);
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const KEY = 'clio.studio.experiences.v1';
  let docs = [];           // {name, text, image}
  let current = null;      // expérience en édition
  let preview = false;
  let mounted = false;
  let student = null;      // expérience côté élève
  let copies = [];

  const loadAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const saveAll = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { toast('Sauvegarde impossible : stockage plein (images trop lourdes ?).'); } };
  function saveCurrent() {
    if (!current) return;
    current.updatedAt = Date.now();
    const list = loadAll().filter((x) => x.id !== current.id);
    list.unshift(current); saveAll(list);
    const el = $('#studio-save-state'); if (el) el.textContent = 'Enregistré · ' + new Date().toLocaleTimeString('fr-FR');
  }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'studio-toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 4200);
  }

  /* ---------- analyse de documents ---------- */
  async function extractFile(file) {
    const name = file.name;
    if (/^image\//.test(file.type)) {
      if (file.size > 900000) throw new Error(name + ' : image trop lourde (900 Ko max pour rester gratuit et rapide).');
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      return { name, text: '', image: data };
    }
    if (/\.(txt|md|csv|json)$/i.test(name) || /^text\//.test(file.type)) {
      return { name, text: (await file.text()).slice(0, 60000), image: '' };
    }
    if (/\.pdf$/i.test(name)) {
      const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs';
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      let text = '';
      for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        text += tc.items.map((it) => it.str).join(' ') + '\n';
      }
      if (!text.trim()) throw new Error(name + ' : aucun texte lisible dans ce PDF (scan ?).');
      return { name, text: text.slice(0, 60000), image: '' };
    }
    if (/\.docx$/i.test(name)) {
      await new Promise((res, rej) => {
        const sc = document.createElement('script');
        sc.src = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';
        sc.onload = res; sc.onerror = () => rej(new Error('Lecteur Word injoignable.'));
        document.head.appendChild(sc);
      });
      const out = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return { name, text: String(out.value || '').slice(0, 60000), image: '' };
    }
    throw new Error(name + ' : format non pris en charge (PDF, Word .docx, texte, image).');
  }

  /* ---------- génération ---------- */
  const STOP = new Set('avec dans pour plus sont cette ces des les une est qui que aux par sur pas ont comme aussi leur leurs alors donc mais tout tous deux entre apres avant pendant contre chez nous vous elle elles ne se sa son ses au du de la le un en et'.split(' '));
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function sentencesOf(text) {
    return String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/)
      .map((s) => s.trim()).filter((s) => s.length > 45 && s.length < 320);
  }
  function keywordsOf(text, n) {
    const freq = {};
    norm(text).split(/[^a-z0-9]+/).forEach((w) => { if (w.length > 4 && !STOP.has(w)) freq[w] = (freq[w] || 0) + 1; });
    return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
  }
  function generate(desc, level, type) {
    const docText = docs.map((d) => d.text).join('\n');
    const source = (desc + '\n' + docText).trim();
    if (source.length < 40) throw new Error('Décris ton idée en quelques phrases, ou ajoute un document avec du texte.');
    const sentences = sentencesOf(docText || desc);
    const keys = keywordsOf(source, 14);
    const titleMatch = desc.match(/(?:sur|à propos de|theme|thème)\s+([^.,;]{3,60})/i);
    const title = (titleMatch ? titleMatch[1].trim() : (keys.slice(0, 3).join(' · ') || 'Nouvelle expérience'))
      .replace(/^./, (c) => c.toUpperCase());
    const picked = sentences.filter((_, i) => i % Math.max(1, Math.floor(sentences.length / 6 || 1)) === 0).slice(0, 6);
    const steps = [];
    steps.push({ id: uid(), kind: 'briefing', title: 'La mission', text: desc.trim() || ('Découvrir : ' + title + '.'), questions: [] });
    if (docs.length) steps.push({
      id: uid(), kind: 'documents', title: 'Les documents',
      text: docs.map((d) => d.name).join(' · '), questions: [],
      docs: docs.map((d) => ({ name: d.name, text: d.text.slice(0, 4000), image: d.image || '' }))
    });
    const qStep = { id: uid(), kind: 'questions', title: 'Enquête', text: 'Réponds en t’appuyant sur les documents. Cite un élément précis à chaque fois.', questions: [] };
    (picked.length ? picked : [desc]).slice(0, 5).forEach((s, i) => {
      qStep.questions.push({
        id: uid(), kind: 'redigee',
        prompt: 'D’après les documents, explique avec tes mots : « ' + s.slice(0, 140) + (s.length > 140 ? '…' : '') + ' »',
        correction: s, points: 2
      });
    });
    steps.push(qStep);
    const qcm = { id: uid(), kind: 'qcm', title: 'Vérifier', text: 'Choisis la bonne réponse.', questions: [] };
    keys.slice(0, 4).forEach((k, i) => {
      const others = keys.filter((x) => x !== k).slice(i, i + 3);
      if (others.length < 2) return;
      const choices = [k, ...others].sort(() => 0.5 - Math.random());
      qcm.questions.push({
        id: uid(), kind: 'qcm',
        prompt: 'Quel mot-clé est au cœur de cette expérience ? (' + (i + 1) + ')',
        choices, answer: choices.indexOf(k), correction: 'Le mot-clé attendu est « ' + k + ' ».', points: 1
      });
    });
    if (qcm.questions.length) steps.push(qcm);
    steps.push({
      id: uid(), kind: 'conclusion', title: 'Conclusion', text: 'Rédige une conclusion qui répond à la mission, en réutilisant au moins trois mots-clés : ' + keys.slice(0, 5).join(', ') + '.',
      questions: [{ id: uid(), kind: 'redigee', prompt: 'Ta conclusion', correction: 'Conclusion attendue : réponse à la mission, idées des documents, mots-clés ' + keys.slice(0, 5).join(', ') + '.', points: 4 }]
    });
    return {
      id: uid(), title, level, type, status: 'brouillon', createdAt: Date.now(), updatedAt: Date.now(),
      desc, keywords: keys, steps
    };
  }
  async function generateAI(desc, level, type, key, model) {
    const docText = docs.map((d) => '--- ' + d.name + ' ---\n' + d.text).join('\n').slice(0, 24000);
    const prompt = `Tu es concepteur pédagogique en histoire-géographie pour Clio, une application d'expériences interactives sur tablettes, comme ses activités existantes (enquête, comparaison, mécanismes, carte mentale, conclusion).
Crée une expérience complète, cohérente, adaptée au niveau ${level}, type : ${type}.
Demande du professeur : ${desc}
Documents fournis (utilise réellement leur contenu, cite des éléments précis) :
${docText || '(aucun document)'}
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de cette forme exacte :
{"title":"...","keywords":["..."],"steps":[
 {"kind":"briefing","title":"La mission","text":"consigne motivante","questions":[]},
 {"kind":"documents","title":"Les documents","text":"présentation","questions":[]},
 {"kind":"questions","title":"Enquête","text":"consigne","questions":[{"kind":"redigee","prompt":"question précise appuyée sur les documents","correction":"réponse attendue détaillée","points":2}]},
 {"kind":"qcm","title":"Mécanismes","text":"consigne","questions":[{"kind":"qcm","prompt":"question","choices":["a","b","c","d"],"answer":0,"correction":"explication","points":1}]},
 {"kind":"conclusion","title":"Conclusion","text":"consigne","questions":[{"kind":"redigee","prompt":"Ta conclusion","correction":"attentes détaillées","points":4}]}
]}
Exigences : 5 à 7 questions rédigées progressives, 4 à 6 QCM avec une seule bonne réponse, corrigés utilisables par le professeur, vocabulaire adapté au niveau, aucun fait inventé hors des documents quand ils existent.`;
    const [provider, modelId] = model.split('|');
    const endpoints = {
      opencode: 'https://opencode.ai/zen/go/v1/chat/completions',
      groq: 'https://api.groq.com/openai/v1/chat/completions',
      openrouter: 'https://openrouter.ai/api/v1/chat/completions',
      gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    };
    const res = await fetch(endpoints[provider] || endpoints.opencode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key, 'x-opencode-session': 'clio-studio' },
      body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: prompt }], temperature: 0.6 })
    });
    if (!res.ok) throw new Error('Le fournisseur IA a refusé la demande (' + res.status + '). Vérifie la clé, le fournisseur choisi et les limites gratuites du jour.');
    const data = await res.json();
    const raw = data.choices?.[0]?.message?.content || '';
    const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
    const exp = JSON.parse(json);
    if (!exp.title || !Array.isArray(exp.steps) || !exp.steps.length) throw new Error('Réponse IA illisible, réessaie.');
    exp.steps.forEach((st) => {
      st.id = uid(); st.questions = st.questions || [];
      st.questions.forEach((q) => { q.id = uid(); q.points = Number(q.points) || 1; });
      if (st.kind === 'documents') st.docs = docs.map((d) => ({ name: d.name, text: d.text.slice(0, 4000), image: d.image || '' }));
    });
    return { id: uid(), title: exp.title, level, type, status: 'brouillon', createdAt: Date.now(), updatedAt: Date.now(), desc, keywords: exp.keywords || [], steps: exp.steps };
  }
  function regenerateStep(step) {
    const fresh = generate(current.desc, current.level, current.type);
    const match = fresh.steps.find((s) => s.kind === step.kind);
    if (match) { match.id = step.id; return match; }
    return step;
  }

  /* ---------- publication / copies (MQTT retained) ---------- */
  function mqttPublish(topic, payload) {
    return new Promise((resolve) => {
      let done = false;
      BROKERS.forEach((url) => {
        let c; try { c = mqtt.connect(url, { clientId: 'clio-studio-' + uid(), clean: true, reconnectPeriod: 0, connectTimeout: 12000 }); } catch (e) { return; }
        c.on('connect', () => c.publish(topic, payload, { qos: 1, retain: true }, () => { c.end(true); if (!done) { done = true; resolve(true); } }));
        c.on('error', () => { try { c.end(true); } catch (e) {} });
      });
      setTimeout(() => { if (!done) resolve(false); }, 15000);
    });
  }
  function mqttRead(topic) {
    return new Promise((resolve) => {
      let done = false;
      BROKERS.forEach((url) => {
        let c; try { c = mqtt.connect(url, { clientId: 'clio-studio-' + uid(), clean: true, reconnectPeriod: 0, connectTimeout: 12000 }); } catch (e) { return; }
        c.on('connect', () => c.subscribe(topic, { qos: 1 }));
        c.on('message', (t, p) => { if (!done) { done = true; resolve(String(p)); } try { c.end(true); } catch (e) {} });
        c.on('error', () => { try { c.end(true); } catch (e) {} });
      });
      setTimeout(() => { if (!done) resolve(null); }, 15000);
    });
  }
  const studentLink = (exp) => location.href.split('#')[0] + '#/experience/' + exp.id;

  /* ---------- rendu studio ---------- */
  function render() {
    const root = $('#studio-root'); if (!root) return;
    const list = loadAll();
    root.innerHTML = `
    <div class="studio-grid">
      <section class="panel studio-form">
        <h2>Décris ton expérience</h2>
        <label class="field"><span>Idée, objectif, niveau, type d’expérience</span>
          <textarea class="einput" id="studio-desc" rows="6" placeholder="Ex. Une enquête de 3e sur la Résistance, à partir des documents joints : les élèves comparent deux tracts, répondent à des questions, puis rédigent une conclusion.">${esc(current ? current.desc : '')}</textarea></label>
        <div class="studio-row">
          <label class="field"><span>Niveau</span><select class="einput" id="studio-level">
            ${['6e', '5e', '4e', '3e', '2de'].map((l) => `<option ${current && current.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field"><span>Type</span><select class="einput" id="studio-type">
            ${['Enquête', 'Comparaison', 'Étude de documents', 'Quiz', 'Carte mentale'].map((l) => `<option ${current && current.type === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <label class="field"><span>Documents (plusieurs à la fois : PDF, Word, texte, images)</span>
          <input class="einput" id="studio-files" type="file" multiple accept=".pdf,.docx,.txt,.md,.csv,.json,image/*"></label>
        <ul class="studio-docs">${docs.map((d, i) => `<li>${esc(d.name)} <small>${d.image ? 'image' : d.text.length + ' caractères lus'}</small> <button type="button" class="link-btn" data-doc-del="${i}">retirer</button></li>`).join('')}</ul>
        <div class="studio-row">
          <label class="field"><span>Clé IA du fournisseur choisi (gardée sur cet appareil, jamais dans le site)</span>
            <input class="einput" id="studio-key" type="password" autocomplete="off" placeholder="Colle ta clé ici une fois"></label>
          <label class="field"><span>Fournisseur IA</span><select class="einput" id="studio-model">
            <option value="opencode|deepseek-v4-flash">OpenCode Go · DeepSeek V4 Flash</option>
            <option value="opencode|deepseek-v4-pro">OpenCode Go · DeepSeek V4 Pro</option>
            <option value="groq|openai/gpt-oss-120b">Groq gratuit · GPT-OSS 120B</option>
            <option value="openrouter|openrouter/free">OpenRouter gratuit · modèle libre auto</option>
            <option value="gemini|gemini-3.5-flash-lite">Google Gemini gratuit · Flash-Lite</option></select></label>
        </div>
        <p class="meta" id="studio-state"></p>
        <button type="button" class="btn btn-primary btn-lg" id="studio-generate">✨ Générer l’expérience</button>
        <p class="meta tiny">Avec ta clé OpenCode Go, DeepSeek génère l’expérience comme les autres activités Clio, à partir de ta description et de tes documents. Sans clé, génération locale de secours. La clé reste sur cet appareil du professeur, elle n’est jamais publiée dans le site.</p>
      </section>
      <section class="panel studio-lib">
        <h2>Mes expériences créées</h2>
        ${list.length ? list.map((x) => `<div class="studio-lib-row">
          <div><strong>${esc(x.title)}</strong><small>${esc(x.level)} · ${esc(x.type)} · ${x.status === 'publie' ? 'publiée' : 'brouillon'}</small></div>
          <span>
            <button type="button" class="btn btn-ghost btn-sm" data-exp-open="${x.id}">Modifier</button>
            <button type="button" class="btn btn-ghost btn-sm" data-exp-dup="${x.id}">Dupliquer</button>
            <button type="button" class="btn btn-ghost btn-sm" data-exp-del="${x.id}">Supprimer</button>
          </span></div>`).join('') : '<p class="meta">Aucune expérience créée pour le moment.</p>'}
      </section>
    </div>
    <div id="studio-editor">${current ? editorHtml() : ''}</div>`;
    bindForm();
  }
  function editorHtml() {
    const x = current;
    if (preview) return `<section class="panel studio-preview">
      <div class="studio-bar"><h2>Aperçu élève — ${esc(x.title)}</h2><button type="button" class="btn btn-ghost btn-sm" id="studio-preview-off">Retour à l’éditeur</button></div>
      ${studentHtml(x, true)}</section>`;
    return `<section class="panel studio-editor">
      <div class="studio-bar">
        <label class="field studio-title"><span>Titre</span><input class="einput" data-exp-field="title" value="${esc(x.title)}"></label>
        <span class="badge ${x.status === 'publie' ? 'badge-ready' : 'badge-soft'}">${x.status === 'publie' ? 'Publiée' : 'Brouillon'}</span>
        <small id="studio-save-state" class="meta"></small>
      </div>
      <div class="studio-bar">
        <button type="button" class="btn btn-ghost btn-sm" id="studio-preview">👁 Prévisualiser comme un élève</button>
        <button type="button" class="btn btn-ghost btn-sm" id="studio-add-step">+ Ajouter une étape</button>
        ${x.status === 'publie'
          ? `<button type="button" class="btn btn-ghost btn-sm" id="studio-unpublish">Repasser en brouillon</button>
             <button type="button" class="btn btn-primary btn-sm" id="studio-copy-link">Copier le lien élève</button>`
          : `<button type="button" class="btn btn-primary btn-sm" id="studio-publish">Publier pour les élèves</button>`}
      </div>
      ${x.status === 'publie' ? `<p class="meta">Lien élève : <code>${esc(studentLink(x))}</code></p>` : ''}
      ${x.steps.map((s, si) => stepHtml(s, si)).join('')}
      <div class="studio-copies"><h3>Copies reçues</h3><div id="studio-copies-list"><p class="meta">Chargement…</p></div></div>
    </section>`;
  }
  function stepHtml(s, si) {
    return `<article class="studio-step" data-step="${s.id}">
      <div class="studio-bar">
        <strong>Étape ${si + 1} · ${esc(s.kind)}</strong>
        <span>
          <button type="button" class="btn btn-ghost btn-sm" data-step-up="${s.id}">↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-step-down="${s.id}">↓</button>
          <button type="button" class="btn btn-ghost btn-sm" data-step-regen="${s.id}">↻ Régénérer cette étape</button>
          <button type="button" class="btn btn-ghost btn-sm" data-step-del="${s.id}">Supprimer</button>
        </span>
      </div>
      <label class="field"><span>Titre de l’étape</span><input class="einput" data-step-field="title" value="${esc(s.title)}"></label>
      <label class="field"><span>Consigne / texte</span><textarea class="einput" rows="3" data-step-field="text">${esc(s.text)}</textarea></label>
      ${(s.docs || []).map((d) => `<div class="studio-doc">${d.image ? `<img src="${d.image}" alt="${esc(d.name)}">` : ''}<strong>${esc(d.name)}</strong>${d.text ? `<p>${esc(d.text.slice(0, 900))}…</p>` : ''}</div>`).join('')}
      ${(s.questions || []).map((q) => questionHtml(s, q)).join('')}
      <button type="button" class="btn btn-ghost btn-sm" data-q-add="${s.id}">+ Ajouter une question</button>
    </article>`;
  }
  function questionHtml(s, q) {
    return `<div class="studio-q" data-q="${q.id}">
      <label class="field"><span>Question (${esc(q.kind)}, ${q.points} pt)</span>
        <textarea class="einput" rows="2" data-q-field="prompt">${esc(q.prompt)}</textarea></label>
      ${q.kind === 'qcm' ? `<label class="field"><span>Choix, un par ligne</span>
        <textarea class="einput" rows="4" data-q-field="choices">${esc((q.choices || []).join('\n'))}</textarea></label>
        <label class="field"><span>Bonne réponse (numéro, à partir de 1)</span>
        <input class="einput" type="number" min="1" data-q-field="answer1" value="${(q.answer || 0) + 1}"></label>` : ''}
      <label class="field"><span>Réponse attendue / corrigé</span>
        <textarea class="einput" rows="2" data-q-field="correction">${esc(q.correction || '')}</textarea></label>
      <button type="button" class="link-btn" data-q-del="${s.id}|${q.id}">Supprimer cette question</button>
    </div>`;
  }
  function studentHtml(x, isPreview) {
    return `<div class="studio-student">
      <h2>${esc(x.title)}</h2><p class="meta">${esc(x.level)} · ${esc(x.type)}</p>
      ${isPreview ? '' : `<div class="studio-identity">
        <label class="field"><span>Classe</span><input class="einput" id="exp-classe" placeholder="Ex. 3e B"></label>
        <label class="field"><span>Groupe</span><select class="einput" id="exp-size"><option value="1">1 · Je travaille seul</option><option value="2" selected>2 · Binôme</option><option value="3">3 · Trinôme</option></select></label>
        <div id="exp-members"></div></div>`}
      ${x.steps.map((s) => `<section class="studio-step-view"><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
        ${(s.docs || []).map((d) => `<div class="studio-doc">${d.image ? `<img src="${d.image}" alt="${esc(d.name)}">` : ''}<strong>${esc(d.name)}</strong>${d.text ? `<p>${esc(d.text.slice(0, 2500))}</p>` : ''}</div>`).join('')}
        ${(s.questions || []).map((q) => `<div class="studio-q-view"><p><strong>${esc(q.prompt)}</strong> <small>(${q.points} pt)</small></p>
          ${q.kind === 'qcm'
            ? (q.choices || []).map((c, i) => `<label class="studio-choice"><input type="radio" name="exp-${q.id}" value="${i}" ${isPreview ? 'disabled' : ''}> ${esc(c)}</label>`).join('')
            : `<textarea class="einput" rows="4" data-exp-answer="${q.id}" ${isPreview ? 'disabled' : ''} placeholder="Ta réponse…"></textarea>`}
        </div>`).join('')}
      </section>`).join('')}
      ${isPreview ? '' : '<button type="button" class="btn btn-primary btn-lg" id="exp-submit">Envoyer ma copie au professeur</button><p class="meta" id="exp-state"></p>'}
    </div>`;
  }

  function bindForm() {
    const files = $('#studio-files');
    files?.addEventListener('change', async () => {
      const state = $('#studio-state');
      for (const f of files.files) {
        try { state.textContent = 'Lecture de ' + f.name + '…'; docs.push(await extractFile(f)); }
        catch (e) { toast(e.message); }
      }
      state.textContent = docs.length ? docs.length + ' document(s) prêt(s).' : '';
      render();
    });
    const keyInput = $('#studio-key');
    if (keyInput) {
      keyInput.value = localStorage.getItem('clio.studio.key') || '';
      keyInput.addEventListener('change', () => localStorage.setItem('clio.studio.key', keyInput.value.trim()));
    }
    $('#studio-generate')?.addEventListener('click', async () => {
      const state = $('#studio-state');
      try {
        const key = ($('#studio-key')?.value || '').trim();
        if (key) localStorage.setItem('clio.studio.key', key);
        state.textContent = key ? 'L’IA génère l’expérience… (30 à 90 secondes)' : 'Génération locale en cours…';
        current = key
          ? await generateAI($('#studio-desc').value, $('#studio-level').value, $('#studio-type').value, key, $('#studio-model').value)
          : generate($('#studio-desc').value, $('#studio-level').value, $('#studio-type').value);
        saveCurrent(); render();
        toast('Expérience générée. Modifie-la, prévisualise, puis publie.');
        $('#studio-editor')?.scrollIntoView({ behavior: 'smooth' });
      } catch (e) { state.textContent = e.message; }
    });
  }
  function bindOnce() {
    if (mounted) return; mounted = true;
    document.addEventListener('click', async (e) => {
      const t = e.target;
      const open = t.closest('[data-exp-open]');
      if (open) { current = loadAll().find((x) => x.id === open.dataset.expOpen) || null; preview = false; render(); loadCopies(); return; }
      const dup = t.closest('[data-exp-dup]');
      if (dup) { const x = loadAll().find((v) => v.id === dup.dataset.expDup); if (x) { const c = JSON.parse(JSON.stringify(x)); c.id = uid(); c.title += ' (copie)'; c.status = 'brouillon'; const l = loadAll(); l.unshift(c); saveAll(l); render(); } return; }
      const del = t.closest('[data-exp-del]');
      if (del && confirm('Supprimer cette expérience créée ?')) { saveAll(loadAll().filter((x) => x.id !== del.dataset.expDel)); if (current && current.id === del.dataset.expDel) current = null; render(); return; }
      const docDel = t.closest('[data-doc-del]');
      if (docDel) { docs.splice(Number(docDel.dataset.docDel), 1); render(); return; }
      if (!current) return;
      if (t.closest('#studio-preview')) { preview = true; render(); return; }
      if (t.closest('#studio-preview-off')) { preview = false; render(); loadCopies(); return; }
      if (t.closest('#studio-add-step')) { current.steps.push({ id: uid(), kind: 'questions', title: 'Nouvelle étape', text: '', questions: [] }); saveCurrent(); render(); loadCopies(); return; }
      const up = t.closest('[data-step-up]'), down = t.closest('[data-step-down]');
      if (up || down) {
        const id = (up || down).dataset.stepUp || (up || down).dataset.stepDown;
        const i = current.steps.findIndex((s) => s.id === id); const j = up ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < current.steps.length) { [current.steps[i], current.steps[j]] = [current.steps[j], current.steps[i]]; saveCurrent(); render(); loadCopies(); }
        return;
      }
      const regen = t.closest('[data-step-regen]');
      if (regen) { const i = current.steps.findIndex((s) => s.id === regen.dataset.stepRegen); if (i >= 0) { current.steps[i] = regenerateStep(current.steps[i]); saveCurrent(); render(); loadCopies(); toast('Étape régénérée, tes autres modifications sont gardées.'); } return; }
      const sdel = t.closest('[data-step-del]');
      if (sdel && confirm('Supprimer cette étape ?')) { current.steps = current.steps.filter((s) => s.id !== sdel.dataset.stepDel); saveCurrent(); render(); loadCopies(); return; }
      const qadd = t.closest('[data-q-add]');
      if (qadd) { const s = current.steps.find((v) => v.id === qadd.dataset.qAdd); if (s) { s.questions = s.questions || []; s.questions.push({ id: uid(), kind: 'redigee', prompt: 'Nouvelle question', correction: '', points: 2 }); saveCurrent(); render(); loadCopies(); } return; }
      const qdel = t.closest('[data-q-del]');
      if (qdel) { const [sid, qid] = qdel.dataset.qDel.split('|'); const s = current.steps.find((v) => v.id === sid); if (s) s.questions = s.questions.filter((q) => q.id !== qid); saveCurrent(); render(); loadCopies(); return; }
      if (t.closest('#studio-publish')) {
        current.status = 'publie'; saveCurrent(); render();
        toast('Publication en cours…');
        const ok = await mqttPublish('clio/exp/v1/' + current.id, JSON.stringify(current));
        toast(ok ? 'Publiée. Le lien élève est prêt.' : 'Publiée sur cet appareil, mais le canal élèves est injoignable pour le moment : réessaie de publier.');
        loadCopies(); return;
      }
      if (t.closest('#studio-unpublish')) { current.status = 'brouillon'; saveCurrent(); render(); loadCopies(); return; }
      if (t.closest('#studio-copy-link')) { navigator.clipboard?.writeText(studentLink(current)); toast('Lien élève copié.'); return; }
    });
    document.addEventListener('input', (e) => {
      if (!current || preview) return;
      const t = e.target;
      if (t.matches('[data-exp-field]')) { current[t.dataset.expField] = t.value; saveCurrent(); return; }
      const stepEl = t.closest('[data-step]');
      if (stepEl && t.matches('[data-step-field]')) {
        const s = current.steps.find((v) => v.id === stepEl.dataset.step);
        if (s) { s[t.dataset.stepField] = t.value; saveCurrent(); }
        return;
      }
      const qEl = t.closest('[data-q]');
      if (qEl && t.matches('[data-q-field]')) {
        for (const s of current.steps) {
          const q = (s.questions || []).find((v) => v.id === qEl.dataset.q);
          if (!q) continue;
          const f = t.dataset.qField;
          if (f === 'choices') q.choices = t.value.split('\n').map((x) => x.trim()).filter(Boolean);
          else if (f === 'answer1') q.answer = Math.max(0, Number(t.value) - 1 || 0);
          else q[f] = t.value;
          saveCurrent();
        }
      }
    });
  }
  async function loadCopies() {
    const box = $('#studio-copies-list'); if (!box || !current) return;
    const raw = await mqttRead('clio/exp-copies/v1/' + current.id);
    let list = [];
    try { list = raw ? JSON.parse(raw) : []; } catch (e) {}
    copies = Array.isArray(list) ? list : [];
    box.innerHTML = copies.length
      ? copies.map((c) => `<div class="studio-lib-row"><div><strong>${esc(c.names)}</strong><small>${esc(c.classe)} · ${esc(new Date(c.at).toLocaleString('fr-FR'))}</small></div><span><strong>${c.score} / ${c.max}</strong></span></div>
        <details><summary>Détail et corrigé</summary>${c.detail.map((d) => `<p>${d.ok === null ? '✍️' : d.ok ? '✓' : '✗'} ${esc(d.prompt)}<br><em>${esc(d.answer || 'Non répondu')}</em><br><small>Corrigé : ${esc(d.correction || '')}</small></p>`).join('')}</details>`).join('')
      : '<p class="meta">Aucune copie reçue pour cette expérience.</p>';
  }

  /* ---------- côté élève ---------- */
  async function showStudent(id) {
    const root = $('#experience-root'); if (!root) return;
    root.innerHTML = '<section class="panel"><p class="meta">Chargement de l’expérience…</p></section>';
    student = loadAll().find((x) => x.id === id) || null;
    if (!student) {
      const raw = await mqttRead('clio/exp/v1/' + id);
      try { student = raw ? JSON.parse(raw) : null; } catch (e) { student = null; }
    }
    if (!student || student.status !== 'publie') {
      root.innerHTML = '<section class="panel"><h2>Expérience introuvable</h2><p class="meta">Ce lien n’est pas publié, ou le canal est injoignable. Demande le bon lien à ton professeur.</p></section>';
      return;
    }
    root.innerHTML = '<section class="panel">' + studentHtml(student, false) + '</section>';
    const members = () => {
      const n = Number($('#exp-size').value);
      $('#exp-members').innerHTML = Array.from({ length: n }, (_, i) =>
        `<div class="studio-row"><label class="field"><span>Élève ${i + 1} · Prénom</span><input class="einput" data-member-first="${i}"></label>
         <label class="field"><span>Nom</span><input class="einput" data-member-last="${i}"></label></div>`).join('');
    };
    $('#exp-size').addEventListener('change', members); members();
    $('#exp-submit').addEventListener('click', async () => {
      const classe = $('#exp-classe').value.trim();
      const names = [...document.querySelectorAll('[data-member-first]')].map((el, i) =>
        (el.value.trim() + ' ' + document.querySelector(`[data-member-last="${i}"]`).value.trim()).trim());
      const state = $('#exp-state');
      if (!classe || names.some((n) => n.split(' ').filter(Boolean).length < 2)) {
        state.textContent = 'Écris la classe, et le prénom et le nom de chaque élève du groupe.'; return;
      }
      let score = 0, max = 0; const detail = [];
      student.steps.forEach((s) => (s.questions || []).forEach((q) => {
        max += Number(q.points) || 0;
        let answer = '', ok = null;
        if (q.kind === 'qcm') {
          const sel = document.querySelector(`input[name="exp-${q.id}"]:checked`);
          answer = sel ? q.choices[Number(sel.value)] : '';
          ok = !!sel && Number(sel.value) === q.answer;
          if (ok) score += Number(q.points) || 0;
        } else {
          answer = document.querySelector(`[data-exp-answer="${q.id}"]`)?.value.trim() || '';
        }
        detail.push({ prompt: q.prompt, answer, correction: q.correction, ok });
      }));
      const copy = { id: uid(), at: Date.now(), classe, names: names.join(' & '), score, max, detail };
      state.textContent = 'Envoi de la copie…';
      const raw = await mqttRead('clio/exp-copies/v1/' + student.id);
      let list = []; try { list = raw ? JSON.parse(raw) : []; } catch (e) {}
      if (!Array.isArray(list)) list = [];
      list.push(copy);
      const okSend = await mqttPublish('clio/exp-copies/v1/' + student.id, JSON.stringify(list.slice(-80)));
      state.textContent = okSend
        ? 'Copie envoyée au professeur. Réponses fermées : ' + score + ' / ' + max + ' points, le reste sera corrigé par ton professeur.'
        : 'Envoi impossible pour le moment : préviens ton professeur, ne ferme pas cette page.';
    });
  }

  return {
    show() { bindOnce(); render(); if (current) loadCopies(); },
    showStudent
  };
})();
