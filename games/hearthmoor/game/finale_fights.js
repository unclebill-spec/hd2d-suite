// Finale boss triggers and the Saver epilogue. Nothing runs at import.
// finale_install.js is the only importer, and game.js loads that only under ?finale.
import { ENEMIES } from './heroes.js';
import { FINALE_ENEMIES, epilogueSlides, finishEnding } from './finale.js';
import { BREAKER_ENEMIES, scriptStep, resolveEncounter, isBreaker } from './riftbreaker.js';
import {
  ENCOUNTER_ART, roleFor, loadSheets, setBossPhase, epilogueArtSlide, showEpilogueSlide,
} from './finale_art.js';

// Crown of Ice arena centre (niflheim.js BOSS_AT.veyra). The walk-in line is player.z < 8.6.
const ARENA = [0, -0.8];
const TRIGGER_Z = 8.6;
const COOLDOWN = 6;
const EPILOGUE_WAIT = 3;
const STRIKE_RANGE = 16;

// 16:9 desktop crop: the 5x Warden's head is cut off at the top of frozen_rift. Tune from screenshots.
export const WARDEN_FRAME = { lift: 6, pull: 2.6, z: 1.5 };

const SHARD_R = 4.5;
const SHARD_EVERY = 4;
const SEAM_EVERY = 6;
const BAND_EVERY = 2;
const MURMUR_EVERY = 8;
const BAND_COLORS = ['#ff2a2a', '#ff8c1a', '#ffe14a', '#3dcc4a', '#3a6dff', '#b44dff'];

// Plate before the text pages. Flip this to put the text first.
export const PLATE_FIRST = true;

const STORY = {
  rift_warden: FINALE_ENEMIES.rift_warden,
  aud: BREAKER_ENEMIES.aud,
  veyra_betrayed: BREAKER_ENEMIES.veyra_betrayed,
};

// beat on scriptStep must match, as well as step.encounter.
const BEAT = { rift_warden: 'warden', aud: 'aud', veyra_betrayed: 'fight' };

const RING = { kind: 'ring', dmg: 22, delay: 1.0, r: 1.6 };
const BEAM = { kind: 'beam', dmg: 26, delay: 1.5, r: 1.4 };

// Repeat period per phase. null = no telegraphed strike (P3 slows and murmurs, or the last stand has no ring).
const PATTERNS = {
  rift_warden: [{ ...RING, every: 5 }, { ...BEAM, every: 4 }, null],
  aud: [{ ...RING, every: 5 }, { ...RING, every: 4 }, { ...BEAM, every: 4 }],
  veyra_betrayed: [{ ...RING, every: 5 }, { ...BEAM, every: 4 }, null],
};

const STATS = {
  rift_warden: { dmg: 26, speed: 0.9, reach: 5.0, xp: 1000, glow: '#a6ecff' },
  aud: { dmg: 24, speed: 0.9, reach: 5.2, xp: 1100, glow: '#5ab4f0' },
  veyra_betrayed: { dmg: 30, speed: 1.0, reach: 5.4, xp: 1400, glow: '#3fb8ff' },
};

function fightDef(id) {
  const story = STORY[id];
  const stats = STATS[id];
  return {
    name: story.name,
    scale: story.scale,
    plate: !!story.plate,
    element: story.element,
    framed: true,
    boss: true,
    heavy: true,
    push: 0.05,
    r: 1.8,
    aggro: 14,
    respawn: 1e9,
    glow: stats.glow,
    hp: Math.round(story.hpMul * 220),
    dmg: stats.dmg,
    speed: stats.speed,
    reach: stats.reach,
    windup: 0.9,
    cd: 2.4,
    phases: (story.breaks || []).slice(),
    xp: stats.xp,
    ...(id === 'rift_warden' ? { frameLift: WARDEN_FRAME.lift, framePull: WARDEN_FRAME.pull } : {}),
  };
}

export const FIGHT_DEFS = {
  rift_warden: fightDef('rift_warden'),
  aud: fightDef('aud'),
  veyra_betrayed: fightDef('veyra_betrayed'),
};

let registered = false;
function registerDefs() {
  if (registered) return;
  registered = true;
  Object.assign(ENEMIES, FIGHT_DEFS);
}

// Same rule as niflheim phaseOf: phase 1 until hp/maxHp drops strictly below a break.
function phaseOf(e) {
  const max = e && e.D && e.D.hp;
  if (!max) return 1;
  const fr = e.hp / max;
  const th = e.D.phases || [];
  return 1 + th.filter((t) => fr < t).length;
}

function alive(e) {
  return !!(e && e.state !== 'dead' && e.state !== 'gone' && e.hp > 0);
}

function dueEncounter(S) {
  const step = scriptStep(S);
  const enc = step && step.encounter;
  if (!enc || !BEAT[enc]) return null;
  if (step.beat !== BEAT[enc]) return null;
  return enc;
}

function inFrozenRift(G) {
  if (!G) return false;
  if (G.area === 'frozen_rift') return true;
  return !!(G.nifl && G.nifl.area === 'frozen_rift');
}

function docOf(opts) {
  if (opts && opts.doc) return opts.doc;
  if (typeof document !== 'undefined') return document;
  return globalThis.document;
}

function showTextPage(doc, text, onClose) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  const parent = doc.body || doc.documentElement;
  if (!parent || typeof parent.appendChild !== 'function') return null;
  const el = doc.createElement('div');
  el.style.position = 'fixed';
  el.style.inset = '0';
  el.style.background = '#000';
  el.style.zIndex = '1000';
  el.style.display = 'flex';
  el.style.flexDirection = 'column';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.overflow = 'auto';
  const p = doc.createElement('p');
  p.textContent = text;
  p.style.color = '#f4ead0';
  p.style.textAlign = 'center';
  p.style.margin = '12px 16px';
  p.style.font = '16px sans-serif';
  el.appendChild(p);
  parent.appendChild(el);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    if (doc.removeEventListener) doc.removeEventListener('keydown', onKey);
    if (el.parentNode && el.parentNode.removeChild) el.parentNode.removeChild(el);
    if (typeof onClose === 'function') onClose();
  }
  function onKey(ev) {
    if (ev && (ev.key === 'Escape' || ev.key === 'Esc' || ev.key === 'Enter')) close();
  }
  el.addEventListener('click', close);
  el.addEventListener('touchend', close);
  if (doc.addEventListener) doc.addEventListener('keydown', onKey);
  return { el, close };
}

export function showEpilogueSequence(G, S, opts) {
  const o = opts || {};
  const doc = docOf(o);
  const texts = epilogueSlides(S).map((text) => ({ kind: 'text', text }));
  const plate = { kind: 'plate' };
  const pages = PLATE_FIRST ? [plate, ...texts] : [...texts, plate];
  let i = 0;
  function advance() {
    if (i >= pages.length) {
      finishEnding(G);
      if (typeof o.onDone === 'function') o.onDone();
      return;
    }
    const page = pages[i++];
    if (page.kind === 'plate') {
      const opened = showEpilogueSlide(S, { doc, onClose: advance });
      if (!opened) advance();
      return;
    }
    const opened = showTextPage(doc, page.text, advance);
    if (!opened) advance();
  }
  advance();
}

export function installFights(G) {
  registerDefs();
  const game = G && typeof G === 'object' ? G : {};
  let fight = null;
  let starting = false;
  let cool = 0;
  let latestCtx = null;
  let epiT = 0;
  const finished = new Set();

  function toast(msg, t) {
    if (msg && typeof game.toast === 'function') game.toast(msg, t);
  }

  function done(enc) {
    return finished.has(enc);
  }

  function active() {
    return !!(fight && alive(fight.e));
  }

  function holdArena() {
    if (starting || fight) return true;
    if (cool > 0) return true;
    const S = game.S || {};
    if (isBreaker(S)) return true;
    if (dueEncounter(S)) return true;
    return false;
  }

  function killGlowList(list) {
    if (!list) return;
    for (const item of list) {
      const g = item && item.g;
      if (g) g.kill = true;
    }
    list.length = 0;
  }

  function clearWardenFx(f) {
    if (!f || !f.fx || f.fx.cleared) return;
    if (f.fx.flash && f.fx.flash.g) f.fx.flash.g.base = f.fx.flash.dim;
    f.fx.flash = null;
    killGlowList(f.fx.shards);
    killGlowList(f.fx.bands);
    f.fx.cleared = true;
  }

  function strikeAt(kind, x, z, dmg, delay, r) {
    const nifl = game.nifl;
    if (nifl && typeof nifl.strike === 'function') nifl.strike(kind, x, z, dmg, delay, r);
  }

  function ownDef(enc) {
    const src = FIGHT_DEFS[enc];
    return { ...src, phases: (src.phases || []).slice() };
  }

  function spawnShards(f, ctx) {
    const fx = f.fx;
    if (!fx || fx.shardSpawned || fx.cleared) return;
    fx.shardSpawned = true;
    const a = f.e && f.e.a;
    if (!a) return;
    const y = (a.y || 0) + 2.5;
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI / 2 + i * (Math.PI * 2 / 5);
      const x = a.x + Math.cos(ang) * SHARD_R;
      const z = a.z + Math.sin(ang) * SHARD_R;
      let g = null;
      if (ctx && typeof ctx.addGlow === 'function') {
        g = ctx.addGlow(x, y, z, { color: '#ff2a2a', intensity: 2.4, range: 3.4 });
        if (g && g.base == null) g.base = 2.4;
        if (g) g._dim = g.base;
      }
      fx.shards.push({ g, x, z });
    }
    fx.shardT = SHARD_EVERY;
    fx.seamT = SEAM_EVERY;
  }

  function fireShard(ctx) {
    const fx = fight.fx;
    const shards = fx.shards;
    if (!shards.length) return;
    const shard = shards[fx.shardI % shards.length];
    fx.shardI++;
    const g = shard.g;
    if (g) {
      if (fx.flash && fx.flash.g && fx.flash.g !== g) fx.flash.g.base = fx.flash.dim;
      const dim = g._dim != null ? g._dim : g.base;
      g._dim = dim;
      g.base = dim * 3;
      fx.flash = { g, t: 0.5, dim };
    }
    const p = ctx && ctx.player;
    if (!p) return;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      strikeAt('beam', shard.x + (p.x - shard.x) * t, shard.z + (p.z - shard.z) * t, 18, 1.5, 1.2);
    }
  }

  function fireSeam() {
    const fx = fight.fx;
    const x = fx.seamSide === 0 ? -2 : 2;
    fx.seamSide = fx.seamSide === 0 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const z = -4 + (7 * i) / 3;
      strikeAt('ring', x, z, 16, 1.2, 1.0);
    }
  }

  function spawnBand(i, ctx) {
    const fx = fight.fx;
    const a = fight.e && fight.e.a;
    if (!a) return;
    const ang = -Math.PI / 2 + (i - 2.5) * 0.24;
    const x = a.x + Math.cos(ang) * 4;
    const z = a.z + Math.sin(ang) * 4;
    const ground = ctx && typeof ctx.heightAt === 'function' ? ctx.heightAt(x, z) : (a.y || 0);
    const y = (ground || 0) + 0.6;
    let g = null;
    if (ctx && typeof ctx.addGlow === 'function') {
      g = ctx.addGlow(x, y, z, { color: BAND_COLORS[i], intensity: 3.2, range: 4.5 });
    }
    fx.bands.push({ g, x, z, color: BAND_COLORS[i] });
  }

  function enterWardenPhase(f, ph, ctx) {
    const fx = f.fx;
    if (!fx || fx.cleared) return;
    if (ph === 2) spawnShards(f, ctx);
    if (ph >= 3 && !fx.remember) {
      fx.remember = true;
      if (fx.flash && fx.flash.g) fx.flash.g.base = fx.flash.dim;
      fx.flash = null;
      killGlowList(fx.shards);
      fx.murmurT = MURMUR_EVERY;
      fx.bandT = BAND_EVERY;
      const e = f.e;
      if (e && e.D && !fx.slowed) {
        fx.slowed = true;
        e.D.speed *= 0.5;
        e.D.dmg *= 0.5;
        if (e.a) e.a.speed = e.D.speed;
      }
    }
  }

  function tickWarden(dt, ctx) {
    const fx = fight && fight.fx;
    if (!fx || fx.cleared || fight.enc !== 'rift_warden') return;
    if (fight.ph >= 3) {
      if (!fx.remember) return;
      const line = STORY.rift_warden.lines && STORY.rift_warden.lines[2];
      fx.murmurT -= dt;
      while (fx.murmurT <= 0) {
        if (line) toast(line, 3);
        fx.murmurT += MURMUR_EVERY;
      }
      fx.bandT -= dt;
      while (fx.bandN < BAND_COLORS.length && fx.bandT <= 0) {
        spawnBand(fx.bandN, ctx);
        fx.bandN++;
        fx.bandT += BAND_EVERY;
      }
      return;
    }
    if (fight.ph !== 2 || !fx.shardSpawned) return;
    if (fx.flash) {
      fx.flash.t -= dt;
      if (fx.flash.t <= 0) {
        if (fx.flash.g) fx.flash.g.base = fx.flash.dim;
        fx.flash = null;
      }
    }
    fx.shardT -= dt;
    while (fx.shardT <= 0) {
      fireShard(ctx);
      fx.shardT += SHARD_EVERY;
    }
    fx.seamT -= dt;
    while (fx.seamT <= 0) {
      fireSeam();
      fx.seamT += SEAM_EVERY;
    }
  }

  function kill(enc) {
    if (finished.has(enc)) return;
    finished.add(enc);
    const story = STORY[enc];
    if (story && story.dies) toast(story.dies, 3);
    resolveEncounter(game, enc);
    if (enc === 'rift_warden') toast('The Warden remembers.', 3);
    if (fight && fight.enc === enc) {
      clearWardenFx(fight);
      fight = null;
    }
    cool = COOLDOWN;
  }

  async function start(enc) {
    if (starting || fight) return;
    const ctx = latestCtx || game.ctx;
    if (!ctx || !ctx.player) return;
    const art = ENCOUNTER_ART[enc];
    if (!art) return;
    starting = true;
    try {
      await loadSheets(ctx, [art.sheet]);
      if (finished.has(enc) || fight) return;
      const combat = game.combat;
      if (!combat || typeof combat.spawnEnemy !== 'function') return;
      const D = ownDef(enc);
      const pos = enc === 'rift_warden' ? [ARENA[0], WARDEN_FRAME.z] : ARENA.slice();
      const e = combat.spawnEnemy({
        id: 'fin_' + enc,
        role: roleFor(enc, 0),
        def: enc,
        D,
        pos,
        once: true,
        noRespawn: true,
      }, true);
      if (!e) return;
      e.D = D;
      e.state = 'chase';
      e.onKill = () => kill(enc);
      const story = STORY[enc];
      if (story && story.lines && story.lines[0]) toast(story.lines[0], 3);
      const pattern = (PATTERNS[enc] || [])[0];
      fight = {
        enc, e, ph: 1, bt: pattern ? pattern.every : 1e9,
        fx: enc === 'rift_warden' ? {
          shards: [], bands: [], shardT: SHARD_EVERY, shardI: 0, seamT: SEAM_EVERY, seamSide: 0,
          flash: null, bandT: BAND_EVERY, bandN: 0, slowed: false, murmurT: MURMUR_EVERY,
          shardSpawned: false, remember: false, cleared: false,
        } : null,
      };
    } catch (err) {
      console.error(err);
    } finally {
      starting = false;
    }
  }

  function drive(dt, ctx) {
    if (!fight || !alive(fight.e)) return;
    const enc = fight.enc;
    const e = fight.e;
    const ph = phaseOf(e);
    if (ph !== fight.ph) {
      fight.ph = ph;
      if (ctx) setBossPhase(ctx, e.a, enc, ph - 1);
      const story = STORY[enc];
      const line = story && story.lines && story.lines[ph - 1];
      if (line) toast(line, 3);
      const row = story && story.phaseTable && story.phaseTable[ph - 1];
      const arena = row && row.arena;
      if (arena && arena !== 'none') toast(arena, 3);
      const next = (PATTERNS[enc] || [])[ph - 1];
      fight.bt = next ? next.every : 1e9;
      if (enc === 'rift_warden') enterWardenPhase(fight, ph, ctx);
      return;
    }
    if (enc === 'rift_warden') tickWarden(dt, ctx);
    const pattern = (PATTERNS[enc] || [])[fight.ph - 1];
    if (!pattern) return;
    fight.bt -= dt;
    const p = ctx && ctx.player;
    if (fight.bt > 0 || !p || !e.a) return;
    if (!(Math.hypot(e.a.x - p.x, e.a.z - p.z) < STRIKE_RANGE)) return;
    fight.bt = pattern.every;
    const nifl = game.nifl;
    if (nifl && typeof nifl.strike === 'function') nifl.strike(pattern.kind, p.x, p.z, pattern.dmg, pattern.delay, pattern.r);
  }

  function maybeStart() {
    if (starting || fight || cool > 0) return;
    if (game.dlg || game.busy || game.title || game.pause) return;
    const ctx = latestCtx || game.ctx;
    if (!ctx || !ctx.player || !(ctx.player.z < TRIGGER_Z)) return;
    if (!inFrozenRift(game)) return;
    const enc = dueEncounter(game.S || {});
    if (!enc || finished.has(enc)) return;
    start(enc);
  }

  function epilogueReady() {
    const S = game.S;
    if (!S || !S.flags || S.flags.finale_epilogue_seen) return false;
    if (game.dlg || game.busy) return false;
    const step = scriptStep(S);
    if (!step || step.beat !== 'epilogue') return false;
    if (step.end !== 'redeemed' && step.end !== 'defeated') return false;
    if (!epilogueArtSlide(S)) return false;
    return true;
  }

  function driveEpilogue(dt) {
    if (!epilogueReady()) { epiT = 0; return; }
    epiT += dt;
    if (epiT < EPILOGUE_WAIT) return;
    epiT = 0;
    const S = game.S;
    S.flags.finale_epilogue_seen = 1;
    if (game.save) game.save();
    showEpilogueSequence(game, S, {});
  }

  let areaSeen = null;
  function tick(dt, ctx) {
    if (ctx) latestCtx = ctx;
    const area = game.area || (game.nifl && game.nifl.area) || '';
    if (areaSeen !== null && area !== areaSeen && fight) clearWardenFx(fight);
    areaSeen = area;
    if (fight && !alive(fight.e)) clearWardenFx(fight);
    // the fight actor is gone (area change, respawn): forget it so the arena is not held for good
    if (fight && game.combat && Array.isArray(game.combat.enemies) && !game.combat.enemies.includes(fight.e)) {
      clearWardenFx(fight);
      fight = null;
    }
    if (cool > 0) cool = Math.max(0, cool - dt);
    drive(dt, ctx || latestCtx);
    maybeStart();
    driveEpilogue(dt);
  }

  return { start, active, holdArena, tick, done };
}
