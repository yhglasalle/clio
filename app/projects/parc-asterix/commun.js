/* ============================================================
   Parc Astérix — utilitaires partagés
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const PREFIX = 'clio_parc_asterix_v1_';

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function save(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch (e) {}
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function round(value, decimals = 2) {
    const p = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * p) / p;
  }

  function fmt(value, decimals = 2) {
    return Number(value).toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function fmtInt(value) {
    return Math.round(Number(value)).toLocaleString('fr-FR');
  }

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  let toastTimer = null;
  function toast(message, tone = '') {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.dataset.tone = tone;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
  }

  function normalizeText(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/\u00a0/g, ' ')
      .replace(/[’']/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* Détecte les chiffres d'une liste : chaque item = { id, label, test(t) }. */
  function findFigures(text, catalog) {
    const t = normalizeText(text);
    return catalog.filter((item) => { try { return item.test(t); } catch (e) { return false; } });
  }

  function beep(times = 2, freq = 740) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      for (let i = 0; i < times; i += 1) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq + i * 80;
        gain.gain.setValueAtTime(0.0001, now + i * 0.28);
        gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.28 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.28 + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + i * 0.28);
        osc.stop(now + i * 0.28 + 0.24);
      }
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, times * 300 + 400);
    } catch (e) {}
  }

  /* Minuteur simple, précision à la seconde, sans dérive. */
  function Countdown(options) {
    const opts = Object.assign({ seconds: 300, onTick: null, onDone: null, autoStart: false }, options || {});
    let total = opts.seconds;
    let remaining = opts.seconds;
    let endAt = 0;
    let running = false;
    let tick = null;
    let done = false;

    function emit() {
      if (opts.onTick) opts.onTick({ remaining, total, running, done, secondsLeft: remaining });
    }
    function stopTick() { if (tick) { clearInterval(tick); tick = null; } }
    function sync() {
      if (!running) return;
      remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      if (remaining <= 0) {
        running = false;
        done = true;
        stopTick();
        emit();
        if (opts.onDone) opts.onDone();
        return;
      }
      emit();
    }
    function start() {
      if (running) return;
      if (remaining <= 0) remaining = total;
      done = false;
      running = true;
      endAt = Date.now() + remaining * 1000;
      stopTick();
      tick = setInterval(sync, 250);
      emit();
    }
    function pause() {
      if (!running) return;
      sync();
      running = false;
      stopTick();
      emit();
    }
    function toggle() { if (running) pause(); else start(); }
    function reset(seconds) {
      if (typeof seconds === 'number') { total = seconds; opts.seconds = seconds; }
      running = false; done = false; remaining = total; stopTick(); emit();
    }
    if (opts.autoStart) start(); else emit();
    return {
      start, pause, toggle, reset,
      getRemaining: () => remaining,
      isRunning: () => running,
      isDone: () => done
    };
  }

  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  window.ParcUtils = { $, $$, esc, load, save, remove, clamp, round, fmt, fmtInt, shuffle, toast, normalizeText, findFigures, beep, formatClock };
  window.ParcTimer = Countdown;
})();
