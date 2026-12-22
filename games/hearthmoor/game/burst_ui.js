// Dialogue portraits, boss-intro splash, and story CG viewer.
// Every asset is optional: a 404 leaves the existing canvas portrait / skips the overlay, and never logs.
import { BURST_PRESENT } from './burst_present.js';
const PORTRAIT_DIR = 'art/portraits/';
const CG_DIR = 'art/cgs/';

const portraitProbe = new Map(); // url -> true | false
let portraitGen = 0;
let current = null;

function safeId(v) {
  if (typeof v !== 'string') return null;
  const id = v.trim().toLowerCase();
  return /^[a-z0-9_]+$/.test(id) ? id : null;
}

export function portraitCandidates(speaker, expr) {
  const sp = safeId(speaker);
  if (!sp) return [];
  const blank = expr == null || expr === '';
  const ex = blank ? 'neutral' : safeId(expr);
  if (!ex) return [];
  const urls = [PORTRAIT_DIR + sp + '_' + ex + '.webp'];
  if (ex !== 'neutral') urls.push(PORTRAIT_DIR + sp + '_neutral.webp');
  return urls;
}

export function bossSplashUrl(id) {
  const raw = safeId(id);
  if (!raw) return null;
  const file = raw.startsWith('boss_') ? raw : 'boss_' + raw;
  return CG_DIR + file + '.webp';
}

export function bossBarkUrl(id) {
  const raw = safeId(id);
  if (!raw) return null;
  const file = raw.startsWith('boss_') ? raw : 'boss_' + raw;
  return 'audio/sfx/barks/' + file + '.ogg';
}

export function cgUrl(id) {
  const raw = safeId(id);
  return raw ? CG_DIR + raw + '.webp' : null;
}

export function probeImage(url) {
  return new Promise((resolve) => {
    if (!url || !BURST_PRESENT.has(url) || typeof Image === 'undefined') { resolve(false); return; }
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(!!ok); } };
    try {
      const img = new Image();
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = url;
    } catch (e) { done(false); }
  });
}

function portraitImg() {
  if (typeof document === 'undefined') return null;
  const face = document.querySelector('#dlg .face');
  if (!face) return null;
  let img = document.getElementById('dlgPortrait');
  if (!img) {
    img = document.createElement('img');
    img.id = 'dlgPortrait';
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.hidden = true;
    face.appendChild(img);
  }
  return img;
}

function concealPortrait() {
  const img = typeof document !== 'undefined' && document.getElementById('dlgPortrait');
  if (!img) return;
  img.hidden = true;
  img.removeAttribute('src');
}

export function hideDialoguePortrait() {
  portraitGen++;
  concealPortrait();
}

function revealPortrait(img, url) {
  img.src = url;
  img.hidden = false;
}

export function setDialoguePortrait(npc, expr) {
  const gen = ++portraitGen;
  try {
    const img = portraitImg();
    if (!img || !npc) { concealPortrait(); return; }
    const speaker = npc.portraitSpeaker || npc.speaker || npc.id || npc.role;
    const expression = expr || npc.expression || 'neutral';
    const urls = portraitCandidates(speaker, expression);
    const step = (i) => {
      if (gen !== portraitGen) return;
      if (i >= urls.length) { concealPortrait(); return; }
      const url = urls[i];
      if (!BURST_PRESENT.has(url)) { step(i + 1); return; }
      const known = portraitProbe.get(url);
      if (known === true) { revealPortrait(img, url); return; }
      if (known === false) { step(i + 1); return; }
      probeImage(url).then((ok) => {
        portraitProbe.set(url, ok);
        if (gen !== portraitGen) return;
        if (ok) revealPortrait(img, url);
        else step(i + 1);
      });
    };
    if (!urls.length) { concealPortrait(); return; }
    step(0);
  } catch (e) { /* missing DOM: leave the canvas portrait */ }
}

function closeCurrent(skipped) {
  const c = current;
  if (!c) return;
  current = null;
  c.close(!!skipped);
}

function armSkip(root, { duration, close }) {
  let done = false;
  let timer = 0;
  let raf = 0;
  const padPrev = new Map();
  let primed = false;
  const finish = (skipped) => {
    if (done) return;
    done = true;
    cleanup();
    close(!!skipped);
  };
  const onKey = (e) => { e.preventDefault(); e.stopPropagation(); finish(true); };
  const onPointer = (e) => { e.preventDefault(); finish(true); };
  const poll = () => {
    if (done) return;
    let hit = false;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const gp of pads || []) {
        if (!gp) continue;
        const pressed = Array.from(gp.buttons || [], (b) => (b && typeof b === 'object' ? !!(b.pressed || (b.value || 0) > 0.5) : !!b));
        const prev = padPrev.get(gp.index) || [];
        if (primed) for (let i = 0; i < pressed.length; i++) if (pressed[i] && !prev[i]) hit = true;
        padPrev.set(gp.index, pressed);
      }
    } catch (e) { /* permissions policy */ }
    primed = true;
    if (hit) { finish(true); return; }
    raf = requestAnimationFrame(poll);
  };
  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    root.removeEventListener('pointerdown', onPointer);
    if (root.parentNode) root.parentNode.removeChild(root);
  };
  window.addEventListener('keydown', onKey, true);
  root.addEventListener('pointerdown', onPointer);
  raf = requestAnimationFrame(poll);
  if (duration > 0) timer = setTimeout(() => finish(false), duration);
  return { finish };
}

function openOverlay(build, { duration }) {
  closeCurrent(true);
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'hm-burst';
    root.setAttribute('role', 'dialog');
    let settled = false;
    const settle = (skipped) => {
      if (settled) return;
      settled = true;
      if (current && current.root === root) current = null;
      resolve({ shown: true, skipped: !!skipped });
    };
    try { build(root); } catch (e) { resolve({ shown: false, skipped: false }); return; }
    try {
      document.body.appendChild(root);
      const skip = armSkip(root, { duration, close: settle });
      current = { root, close: (skipped) => skip.finish(skipped) };
    } catch (e) {
      if (root.parentNode) root.parentNode.removeChild(root);
      resolve({ shown: false, skipped: false });
    }
  });
}

function framedShot(root, { url, frame, shotFrame, name, title, caption }) {
  const card = document.createElement('div');
  card.className = 'hm-burst-card hm-burst-' + (frame === 'stone' ? 'stone' : 'night');
  const shot = document.createElement('div');
  shot.className = 'hm-burst-shot' + (shotFrame ? ' hm-burst-' + shotFrame : '');
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = url;
  shot.appendChild(img);
  card.appendChild(shot);
  if (name || title) {
    const line = document.createElement('p');
    line.className = 'hm-burst-name';
    if (name) { const b = document.createElement('b'); b.textContent = name; line.appendChild(b); }
    if (title) { const s = document.createElement('span'); s.textContent = title; line.appendChild(s); }
    card.appendChild(line);
  }
  if (caption) {
    const cap = document.createElement('p');
    cap.className = 'hm-burst-cap';
    cap.textContent = caption;
    card.appendChild(cap);
  }
  root.appendChild(card);
}

export function showBossIntro(opts = {}) {
  const o = opts || {};
  const id = safeId(o.id);
  const splashUrl = o.splashUrl || (id ? bossSplashUrl(id) : null);
  const barkUrl = o.barkUrl || (id ? bossBarkUrl(id) : null);
  const duration = o.duration == null ? 2500 : o.duration;
  return probeImage(splashUrl).then((ok) => {
    if (!ok || typeof document === 'undefined' || !document.body) return { shown: false, skipped: false };
    try {
      if (o.audio && typeof o.audio.playBossBark === 'function') {
        Promise.resolve(o.audio.playBossBark(barkUrl || id, { speaker: id || '' })).catch(() => {});
      }
    } catch (e) { /* bark is optional */ }
    return openOverlay((root) => framedShot(root, { url: splashUrl, frame: 'stone', shotFrame: 'night', name: o.name || '', title: o.title || '' }), { duration });
  }, () => ({ shown: false, skipped: false }));
}

export function showCutsceneCG(opts = {}) {
  const o = opts || {};
  const id = safeId(o.id);
  const url = o.url || (id ? cgUrl(id) : null);
  const frame = o.frame === 'stone' ? 'stone' : 'night';
  let once = false;
  const tell = (result) => {
    if (once) return result;
    once = true;
    try { if (typeof o.onDone === 'function') o.onDone(result); } catch (e) { /* caller */ }
    return result;
  };
  return probeImage(url).then((ok) => {
    if (!ok || typeof document === 'undefined' || !document.body) return tell({ shown: false, skipped: false });
    return openOverlay((root) => framedShot(root, { url, frame, caption: o.caption || '' }), { duration: 0 }).then(tell, () => tell({ shown: false, skipped: false }));
  }, () => tell({ shown: false, skipped: false }));
}

const api = { showBossIntro, showCutsceneCG, setDialoguePortrait, hideDialoguePortrait, portraitCandidates, bossSplashUrl, bossBarkUrl, cgUrl, probeImage };
if (typeof window !== 'undefined') window.HM_BURST = api;
