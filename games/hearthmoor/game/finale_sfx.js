// Finale SFX behind ?finale. finale_install.js is the only entry, and game.js loads that only under ?finale.
// Plays through G.audio's sfx bus. Missing audio, or a context that has not started, stays silent and does not throw.
// Loops are buffer sources (loop, playbackRate 1), not sample() (that jitters the rate and does not loop).

const DIR = 'audio/sfx/';
const FADE = 0.5;

const ONE = {
  finale_warden_shard_throw: 0.5,
  finale_warden_seam_crack: 0.5,
  finale_warden_rainbow_band: 0.45,
  finale_aud_militia_horn: 0.5,
  finale_aud_shield_kick: 0.55,
  finale_veyra_rime_step: 0.45,
  finale_veyra_clone_split: 0.5,
  finale_veyra_portal_freeze: 0.5,
  finale_veyra_portal_thaw: 0.5,
  finale_veyra_eira_ghost_light: 0.45,
  finale_epilogue_plate_reveal: 0.5,
  finale_epilogue_page_turn: 0.35,
  finale_epilogue_riftborn_unlock: 0.55,
};

const LOOP = {
  finale_warden_slow_field_loop: 0.45,
  finale_aud_shield_lane_loop: 0.45,
};

const cache = Object.create(null);
const running = new Map();

function arm(G) {
  const a = G && G.audio;
  if (!a || !a.ctx || !a.sfxBus || typeof a.ctx.createBufferSource !== 'function') return null;
  return a;
}

async function fetchSfx(url) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && typeof caches !== 'undefined') {
    const base = typeof location !== 'undefined' && location && location.href ? location.href : 'http://localhost/';
    const href = new URL(url, base).href;
    if (!(await caches.match(href))) throw new Error('offline');
  }
  return fetch(url);
}

function decode(ctx, ab) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (b) => { if (!settled) { settled = true; resolve(b); } };
    const no = (err) => { if (!settled) { settled = true; reject(err || new Error('decode')); } };
    try {
      const ret = ctx.decodeAudioData(ab, ok, no);
      if (ret && typeof ret.then === 'function') ret.then(ok, no);
    } catch (err) {
      no(err);
    }
  });
}

function load(a, kind) {
  if (Object.prototype.hasOwnProperty.call(cache, kind)) return cache[kind];
  const job = (async () => {
    try {
      const r = await fetchSfx(DIR + kind + '.ogg');
      if (!r || !r.ok) throw new Error('load');
      const ab = await r.arrayBuffer();
      if (!a.ctx || typeof a.ctx.decodeAudioData !== 'function') throw new Error('no ctx');
      const b = await decode(a.ctx, ab);
      if (!b || typeof b !== 'object') throw new Error('decode');
      return b;
    } catch (e) {
      return null;
    }
  })();
  cache[kind] = job;
  return job;
}

function spawn(a, buf, vol, rate, loop, fade) {
  const c = a.ctx;
  const src = c.createBufferSource();
  const g = c.createGain();
  const t = c.currentTime || 0;
  src.buffer = buf;
  src.loop = !!loop;
  src.playbackRate.value = rate;
  if (fade) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + FADE);
  } else {
    g.gain.value = vol;
  }
  src.connect(g);
  g.connect(a.sfxBus);
  src.start(t);
  return { src, g, a };
}

function fadeStop(node) {
  if (!node || !node.src) return;
  const c = node.a && node.a.ctx;
  const t = (c && c.currentTime) || 0;
  try {
    if (node.g && node.g.gain && typeof node.g.gain.cancelScheduledValues === 'function') {
      node.g.gain.cancelScheduledValues(t);
      const cur = node.g.gain.value;
      const from = cur > 0.0001 ? cur : 0.0001;
      node.g.gain.setValueAtTime(from, t);
      node.g.gain.linearRampToValueAtTime(0.0001, t + FADE);
    }
    node.src.stop(t + FADE + 0.05);
  } catch (e) { /* already stopped */ }
}

function startLoop(G, kind) {
  if (running.has(kind)) return;
  const vol = LOOP[kind];
  const a = arm(G);
  if (!a) return;
  const token = { a, src: null, g: null };
  running.set(kind, token);
  Promise.resolve(load(a, kind)).then((buf) => {
    if (running.get(kind) !== token) return;
    if (!buf) { running.delete(kind); return; }
    try {
      const node = spawn(a, buf, vol, 1, true, true);
      if (running.get(kind) !== token) { fadeStop(node); return; }
      token.src = node.src;
      token.g = node.g;
    } catch (e) {
      if (running.get(kind) === token) running.delete(kind);
    }
  }).catch(() => {
    if (running.get(kind) === token) running.delete(kind);
  });
}

function stopLoop(kind) {
  const token = running.get(kind);
  if (!token) return;
  running.delete(kind);
  fadeStop(token);
}

export function fsfx(G, kind, rate) {
  try {
    if (!(kind in ONE)) return;
    const a = arm(G);
    if (!a) return;
    const playback = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const vol = ONE[kind];
    Promise.resolve(load(a, kind)).then((buf) => {
      if (!buf || !a.ctx || !a.sfxBus) return;
      try { spawn(a, buf, vol, playback, false, false); } catch (e) { /* silent */ }
    }).catch(() => {});
  } catch (e) { /* audio not started */ }
}

export function fsfxLoop(G, kind, on) {
  try {
    if (!(kind in LOOP)) return;
    if (on) startLoop(G, kind);
    else stopLoop(kind);
  } catch (e) { /* audio not started */ }
}
