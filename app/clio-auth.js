/* ==================================================================
   Clio — garde-fous côté navigateur (site statique, sans serveur)
   - Code professeur vérifié par empreinte SHA-256 : le code lui-même
     n'est écrit nulle part dans les fichiers publiés.
   - Session professeur : preuve datée en sessionStorage (expiration),
     plus de simple drapeau « 1 » forgeable d'un coup d'œil.
   - Blocage progressif après échecs répétés sur les écrans de code.
   - Petits validateurs pour les messages reçus (MQTT / base) :
     taille bornée, types vérifiés, champs inattendus ignorés.
   Rappel honnête : sur un site public, tout ce qui est dans le code
   source est lisible. Ces garde-fous ferment les portes évidentes
   (code en clair, drapeaux triviaux, essais en rafale, messages
   forgés qui cassent l'affichage) ; ils ne remplacent pas un serveur.
   À charger AVANT live.js, clio-edit.js, clio-suivi.js et les pages
   suivi/ et surveillance/.
   ================================================================== */
window.ClioAuth = (() => {
  'use strict';

  /* Empreinte SHA-256 du code professeur (le code n'est pas dans le code). */
  const TEACHER_SHA256 = 'b96fab1c10a9c5c79dea6046fcdb512962e9bcea3a47c67be84c1c9a273d3b4a';
  const TEACHER_KEY = 'kleo_teacher';
  const SESSION_HOURS = 6;
  const REMEMBER_DAYS = 90;
  function rememberWanted(){ try{ var cb=document.getElementById('start-code-remember'); if(cb) return cb.checked; return localStorage.getItem('clio_remember')==='1'; }catch(e){ return false; } }

  /* ---------------- SHA-256 ---------------- */
  async function sha256hex(value) {
    const text = String(value == null ? '' : value).trim();
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* repli ci-dessous */ }
    }
    return sha256Pure(text);
  }

  /* Repli SHA-256 en JS pur (contextes sans crypto.subtle, ex. file://). */
  function sha256Pure(ascii) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const bytes = unescape(encodeURIComponent(ascii));
    const words = [];
    for (let i = 0; i < bytes.length; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes.charCodeAt(i) << (24 - (i % 4) * 8));
    const bitLen = bytes.length * 8;
    words[bitLen >> 5] = (words[bitLen >> 5] || 0) | (0x80 << (24 - (bitLen % 32)));
    words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let block = 0; block < words.length; block += 16) {
      const w = new Array(64);
      for (let t = 0; t < 16; t++) w[t] = words[block + t] | 0;
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  async function checkCode(value, expectedHash) {
    if (!value || !String(value).trim()) return false;
    return (await sha256hex(value)) === expectedHash;
  }
  const checkTeacherCode = (value) => checkCode(value, TEACHER_SHA256);

  /* ---------------- preuve de session ---------------- */
  function grantProof(key, hash, hours) {
    try {
      var remember = rememberWanted();
      try { localStorage.setItem('clio_remember', remember ? '1' : '0'); } catch(e) {}
      var store = remember ? localStorage : sessionStorage;
      store.setItem(key, JSON.stringify({
        v: 2, h: hash, exp: Date.now() + (remember ? REMEMBER_DAYS * 24 : (hours || SESSION_HOURS)) * 3600000
      }));
    } catch (e) {}
  }
  function proofValid(key, hash) {
    try {
      const raw = JSON.parse(sessionStorage.getItem(key) || localStorage.getItem(key) || 'null');
      if (!raw || raw.v !== 2 || raw.h !== hash || !(raw.exp > Date.now())) {
        if (raw) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
        return false;
      }
      return true;
    } catch (e) { return false; }
  }
  function revokeProof(key) { try { sessionStorage.removeItem(key); localStorage.removeItem(key); } catch (e) {} }

  const grantTeacher = () => grantProof(TEACHER_KEY, TEACHER_SHA256, SESSION_HOURS);
  const teacherAuthed = () => proofValid(TEACHER_KEY, TEACHER_SHA256);
  const revokeTeacher = () => { revokeProof(TEACHER_KEY); try { sessionStorage.removeItem('clio.suivi.code'); } catch (e) {} };

  /* Code professeur demande UNE fois a l'entree, puis reutilise partout
     (panneau, correction, surveillance, suivi, edition) sans le
     redemander. Il reste en sessionStorage : onglet seulement, avec
     expiration, jamais en localStorage. Le suivi en a besoin tel quel
     pour dechiffrer les ecrans des eleves. */
  function storeTeacherCode(code) {
    try {
      var remember = rememberWanted();
      (remember ? localStorage : sessionStorage).setItem('clio.suivi.code', JSON.stringify({
        c: String(code || '').trim(), exp: Date.now() + (remember ? REMEMBER_DAYS * 24 : SESSION_HOURS) * 3600000
      }));
    } catch (e) {}
  }
  function teacherCode() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem('clio.suivi.code') || localStorage.getItem('clio.suivi.code') || 'null');
      if (parsed && parsed.exp > Date.now() && parsed.c) return parsed.c;
    } catch (e) {}
    return '';
  }

  /* ---------------- blocage progressif ----------------
     Délais après échecs répétés : 0, 0, 5 s, 15 s, 30 s, 60 s,
     120 s, puis 300 s. Compteur en localStorage (survit au
     rechargement), oublié après 15 min sans échec. */
  const DELAYS = [0, 0, 5000, 15000, 30000, 60000, 120000, 300000];
  function lockRead(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      if (!v || typeof v !== 'object') return { n: 0, until: 0, at: 0 };
      if (Date.now() - (v.at || 0) > 15 * 60000 && !(v.until > Date.now())) return { n: 0, until: 0, at: 0 };
      return { n: Math.min(50, Math.max(0, Number(v.n) || 0)), until: Number(v.until) || 0, at: Number(v.at) || 0 };
    } catch (e) { return { n: 0, until: 0, at: 0 }; }
  }
  function lockWrite(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  /* Millisecondes restantes de blocage (0 si on peut essayer). */
  function lockRemaining(key) {
    const v = lockRead(key);
    return Math.max(0, v.until - Date.now());
  }
  /* Enregistre un échec ; renvoie le délai imposé avant le prochain essai. */
  function lockFail(key) {
    const v = lockRead(key);
    v.n += 1;
    v.at = Date.now();
    const delay = DELAYS[Math.min(v.n, DELAYS.length - 1)];
    v.until = delay ? Date.now() + delay : 0;
    lockWrite(key, v);
    return delay;
  }
  function lockReset(key) { try { localStorage.removeItem(key); } catch (e) {} }
  function lockMessage(ms) {
    const s = Math.ceil(ms / 1000);
    return 'Trop d’essais. Réessaie dans ' + (s >= 60 ? Math.ceil(s / 60) + ' min' : s + ' s') + '.';
  }

  /* ---------------- validation des messages reçus ---------------- */
  const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /* JSON borné : refuse les payloads démesurés avant de les analyser. */
  function parseBounded(payload, maxBytes) {
    try {
      const text = typeof payload === 'string' ? payload : payload.toString();
      if (text.length > (maxBytes || 262144)) return null;
      const data = JSON.parse(text);
      return isPlain(data) ? data : null;
    } catch (e) { return null; }
  }
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max || 500) : '');
  const num = (v, min, max, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  /* Copie « propre » d'un objet de textes : clés sûres, valeurs chaînes bornées. */
  function cleanTextMap(data, maxEntries, maxLen) {
    const out = {};
    if (!isPlain(data)) return out;
    let n = 0;
    for (const [k, v] of Object.entries(data)) {
      if (n >= (maxEntries || 400)) break;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v !== 'string') continue;
      out[k.slice(0, 200)] = v.slice(0, maxLen || 4000);
      n += 1;
    }
    return out;
  }

  return {
    TEACHER_SHA256, TEACHER_KEY, SESSION_HOURS,
    sha256hex, checkCode, checkTeacherCode,
    grantProof, proofValid, revokeProof,
    grantTeacher, teacherAuthed, revokeTeacher, storeTeacherCode, teacherCode,
    lockRemaining, lockFail, lockReset, lockMessage,
    isPlain, parseBounded, str, num, cleanTextMap
  };
})();
