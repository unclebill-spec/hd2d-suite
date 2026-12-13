// Finale boss triggers and the Saver epilogue. Nothing runs at import.
// finale_install.js is the only importer, and game.js loads that only under ?finale.
import { ENEMIES } from './heroes.js';
import { PORTALS } from './niflheim.js';
import { COMPANION_NAME, FINALE_ENEMIES, VEYRA_ENTRY, epilogueSlides, finishEnding, phaseCallouts } from './finale.js';
import {
  BREAKER_ENEMIES, TURN_LINES, VEYRA_BETRAYED_PHASES, breakerEpilogue, scriptStep, resolveEncounter, isBreaker,
} from './riftbreaker.js';
import {
  ENCOUNTER_ART, roleFor, loadSheets, setBossPhase, epilogueArtSlide, showEpilogueSlide, showBreakerEpilogueSlide,
} from './finale_art.js';
import { fsfx, fsfxLoop } from './finale_sfx.js';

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

function showTextPage(doc, text, onClose, G) {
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
    fsfx(G, 'finale_epilogue_page_turn');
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

function showBreakerEpilogue(G, S, opts) {
  const o = opts || {};
  const doc = docOf(o);
  const texts = breakerEpilogue(S).map((text) => ({ kind: 'text', text }));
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
      const opened = showBreakerEpilogueSlide(S, { doc, onClose: advance });
      if (opened && opened.el) fsfx(G, 'finale_epilogue_plate_reveal');
      if (!opened) advance();
      return;
    }
    const opened = showTextPage(doc, page.text, advance, G);
    if (!opened) advance();
  }
  advance();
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
      if (opened && opened.el) fsfx(G, 'finale_epilogue_plate_reveal');
      if (!opened) advance();
      return;
    }
    const opened = showTextPage(doc, page.text, advance, G);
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
  let seenVeyra = null;
  let barkedPhase = new Set();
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
    fsfxLoop(game, 'finale_warden_slow_field_loop', false);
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

  function fxAt(ctx, name, x, z, duration) {
    const nifl = game.nifl;
    if (!nifl || typeof nifl.fxAt !== 'function') return;
    const y = (ctx && typeof ctx.heightAt === 'function' ? ctx.heightAt(x, z) : 0) + 1;
    nifl.fxAt(ctx, name, x, y, z, { duration: duration == null ? 1 : duration, fadeIn: 0 });
  }

  function atlasHas(ctx, role) {
    if (!role) return false;
    const actors = ctx && ctx.actors;
    if (!actors) return false;
    if (typeof actors.sheetOf === 'function') return !!actors.sheetOf(role);
    const roles = actors.meta && actors.meta.roles;
    return !!(roles && roles[role]);
  }

  function roleOk(ctx, role) {
    return !!(role && ENEMIES[role] && atlasHas(ctx, role));
  }

  function pickRole(ctx, prefs) {
    for (const role of prefs) if (roleOk(ctx, role)) return role;
    return null;
  }

  function glowAt(ctx, x, y, z, color, intensity, range) {
    if (!ctx || typeof ctx.addGlow !== 'function') return null;
    const g = ctx.addGlow(x, y, z, { color, intensity, range });
    if (g && g.base == null && intensity != null) g.base = intensity;
    return g;
  }

  function freshExtra() {
    return {
      glows: [], plantT: 6, plantGlow: null, plantLeft: 0,
      hornT: 8, musterT: 12, milN: 0, lanterns: false,
      dropped: false, dropAt: null, dropGlow: null, kicked: false, hastened: false, turned: false,
      adds: [], rimeT: 7, hushT: 5, clones: [], clonesOn: false, grief: false,
      portals: null, freezeT: 5, freezeI: 0, pwN: 0,
      shieldOn: false, shieldT: 2.5, shieldHp: 0, shieldGlow: null, told: false, eira: false,
      cleared: false,
    };
  }

  function upAdd(e) {
    return !!(e && e.state !== 'dead' && e.state !== 'gone' && e.hp > 0);
  }

  function spawnRaw(role, D, id, x, z) {
    const combat = game.combat;
    if (!combat || typeof combat.spawnEnemy !== 'function') return null;
    const e = combat.spawnEnemy({ id, role, pos: [x, z], noRespawn: true, once: true, D }, true);
    if (!e) return null;
    if (D) e.D = D;
    return e;
  }

  function dropActor(ctx, actor) {
    if (!actor || actor.removed) return;
    try { if (ctx && typeof ctx.removeNpc === 'function') ctx.removeNpc(actor); } catch (err) { /* already gone */ }
    actor.removed = true;
    if (ctx && Array.isArray(ctx.npcs)) {
      const i = ctx.npcs.indexOf(actor);
      if (i >= 0) ctx.npcs.splice(i, 1);
    }
  }

  function dropNpc(ctx, id) {
    if (!ctx || !id) return;
    let actor = typeof ctx.npc === 'function' ? ctx.npc(id) : null;
    if (!actor && Array.isArray(ctx.npcs)) actor = ctx.npcs.find((n) => n && n.id === id) || null;
    dropActor(ctx, actor);
  }

  function clearExtra(f) {
    if (!f || !f.extra || f.extra.cleared) return;
    fsfxLoop(game, 'finale_aud_shield_lane_loop', false);
    const ex = f.extra;
    ex.cleared = true;
    const killG = (g) => { if (g) g.kill = true; };
    killG(ex.plantGlow);
    killG(ex.dropGlow);
    killG(ex.shieldGlow);
    for (const g of ex.glows) killG(g);
    const ctx = latestCtx;
    for (const a of ex.clones) {
      if (a && !a.removed) fxAt(ctx, 'mist_clone_puff', a.x, a.z, 0.8);
      dropActor(ctx, a);
    }
    ex.clones = [];
    for (const e of ex.adds) {
      if (!e) continue;
      e.state = 'gone';
      if (e.a) dropActor(ctx, e.a);
    }
  }

  function pastPlayer(ax, az, px, pz, dist) {
    let dx = px - ax;
    let dz = pz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) { dx = 0; dz = 1; }
    else { dx /= len; dz /= len; }
    return { x: px + dx * dist, z: pz + dz * dist };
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
    fsfx(game, 'finale_warden_shard_throw');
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
    fsfx(game, 'finale_warden_seam_crack');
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
    fsfx(game, 'finale_warden_rainbow_band', Math.pow(2, i / 12));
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
        fsfxLoop(game, 'finale_warden_slow_field_loop', true);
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

  function pushGlow(g) {
    if (g && fight && fight.extra) fight.extra.glows.push(g);
    return g;
  }

  function plantShield(ctx) {
    const ex = fight.extra;
    const e = fight.e;
    const a = e && e.a;
    const p = ctx && ctx.player;
    if (ex.plantGlow) ex.plantGlow.kill = true;
    const y = ((a && a.y) || 0) + 1.6;
    ex.plantGlow = pushGlow(glowAt(ctx, a ? a.x : ARENA[0], y, a ? a.z : ARENA[1], '#5ab4f0', 2.2, 3.2));
    ex.plantLeft = 1;
    fsfxLoop(game, 'finale_aud_shield_lane_loop', true);
    if (!a || !p) return;
    let endX = a.x;
    let endZ = a.z;
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const x = a.x + (p.x - a.x) * t;
      const z = a.z + (p.z - a.z) * t;
      endX = x;
      endZ = z;
      strikeAt('ring', x, z, 18, 1.0, 1.2);
    }
    a.x = endX;
    a.z = endZ;
  }

  function musterArena(ctx) {
    const ex = fight.extra;
    if (ex.lanterns) return;
    ex.lanterns = true;
    ex.hornT = 8;
    ex.musterT = 12;
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI / 2 + i * (Math.PI * 2 / 6);
      const x = ARENA[0] + Math.cos(ang) * 6;
      const z = ARENA[1] + Math.sin(ang) * 6;
      const ground = ctx && typeof ctx.heightAt === 'function' ? ctx.heightAt(x, z) : 0;
      pushGlow(glowAt(ctx, x, (ground || 0) + 1.5, z, '#ffb24a', 1.8, 3.6));
    }
  }

  function callMilitia(ctx) {
    const ex = fight.extra;
    const role = pickRole(ctx, ['skeleton']);
    const src = role && ENEMIES[role];
    if (!src) return;
    const a = fight.e && fight.e.a;
    const ax = a ? a.x : ARENA[0];
    const az = a ? a.z : ARENA[1];
    const spots = [[-2, 1.2], [0, 1.6], [2, 1.2]];
    let aliveN = ex.adds.filter((e) => e.kind === 'militia' && upAdd(e)).length;
    for (let i = 0; i < 3 && aliveN < 3; i++) {
      const spot = spots[i % spots.length];
      const e = spawnRaw(role, { ...src, name: 'Hearthmoor militia' }, 'fs_mil' + (++ex.milN), ax + spot[0], az + spot[1]);
      if (!e) break;
      e.kind = 'militia';
      ex.adds.push(e);
      aliveN++;
    }
  }

  function spawnTurned(ctx) {
    const ex = fight.extra;
    if (ex.turned) return;
    ex.turned = true;
    const id = game.S && game.S.flags && game.S.flags.rb_turned;
    if (!id) return;
    const src = ENEMIES.skeleton;
    const a = fight.e && fight.e.a;
    if (id !== 'lumi' && src && atlasHas(ctx, id)) {   // Lumi never stands or fights at Aud's side (canon, as breakerEpilogue's comp !== 'lumi'): only her line
      const e = spawnRaw(id, { ...src, name: COMPANION_NAME[id] || id }, 'fs_turned', (a ? a.x : ARENA[0]) + 1.5, (a ? a.z : ARENA[1]) + 0.4);
      if (e) { e.kind = 'turned'; ex.adds.push(e); return; }
    }
    if (TURN_LINES[id]) toast(TURN_LINES[id]);
  }

  function dropShield(ctx) {
    const ex = fight.extra;
    if (ex.dropped) return;
    ex.dropped = true;
    const e = fight.e;
    const a = e && e.a;
    const x = a ? a.x : ARENA[0];
    const z = a ? a.z : ARENA[1];
    ex.dropAt = { x, z };
    const ground = ctx && typeof ctx.heightAt === 'function' ? ctx.heightAt(x, z) : ((a && a.y) || 0);
    ex.dropGlow = pushGlow(glowAt(ctx, x, (ground || 0) + 0.35, z, '#5ab4f0', 1.7, 2.6));
    if (e && e.D && !ex.hastened) {
      ex.hastened = true;
      e.D.speed *= 1.3;
      if (a) a.speed = e.D.speed;
    }
    spawnTurned(ctx);
  }

  function kickShield(ctx) {
    const ex = fight.extra;
    if (!ex.dropped || ex.kicked || !ex.dropAt) return;
    const p = ctx && ctx.player;
    if (!p || Math.hypot(p.x - ex.dropAt.x, p.z - ex.dropAt.z) > 1) return;
    ex.kicked = true;
    fsfx(game, 'finale_aud_shield_kick');
    const e = fight.e;
    if (e) {
      e.frozenT = Math.max(e.frozenT || 0, 2);
      e.rootT = Math.max(e.rootT || 0, 2);
      e.state = 'idle';
      e.t = 0;
      e.fired = false;
      if (e.a) e.a.act = null;
      if (e.cd != null) e.cd = Math.max(e.cd, 2);
    }
    if (ex.dropGlow) { ex.dropGlow.kill = true; ex.dropGlow = null; }
    toast('You kick the shield back. She staggers.');
  }

  function tickAud(dt, ctx) {
    const ex = fight.extra;
    if (ex.plantGlow) {
      ex.plantLeft -= dt;
      if (ex.plantLeft <= 0) { ex.plantGlow.kill = true; ex.plantGlow = null; fsfxLoop(game, 'finale_aud_shield_lane_loop', false); }
    }
    if (fight.ph === 1) {
      ex.plantT -= dt;
      let n = 0;
      while (ex.plantT <= 0 && n < 4) {
        plantShield(ctx);
        ex.plantT += 6;
        n++;
      }
      return;
    }
    if (fight.ph >= 2) {
      ex.hornT -= dt;
      let horns = 0;
      while (ex.hornT <= 0 && horns < 4) {
        const a = fight.e && fight.e.a;
        strikeAt('ring', a ? a.x : ARENA[0], a ? a.z : ARENA[1], 18, 1.2, 3.0);
        fsfx(game, 'finale_aud_militia_horn');
        ex.hornT += 8;
        horns++;
      }
      ex.musterT -= dt;
      let calls = 0;
      while (ex.musterT <= 0 && calls < 4) {
        callMilitia(ctx);
        ex.musterT += 12;
        calls++;
      }
    }
    if (fight.ph >= 3) kickShield(ctx);
  }

  function veilClones(ctx) {
    const ex = fight.extra;
    if (ex.clonesOn || ex.grief) return;
    ex.clonesOn = true;
    fsfx(game, 'finale_veyra_clone_split');
    if (!atlasHas(ctx, 'veyra_clone') || !ctx || typeof ctx.addNpc !== 'function') return;
    const a = fight.e && fight.e.a;
    const ax = a ? a.x : ARENA[0];
    const az = a ? a.z : ARENA[1];
    [[-1.5, 0.6], [1.5, 0.6]].forEach((off, i) => {
      try {
        const npc = ctx.addNpc({
          id: 'fs_clone' + i, role: 'veyra_clone', name: 'Mist clone',
          pos: [ax + off[0], az + off[1]], behavior: 'idle',
        });
        if (npc) {
          if (npc.x == null) npc.x = ax + off[0];
          if (npc.z == null) npc.z = az + off[1];
          ex.clones.push(npc);
        }
      } catch (err) { /* sheet missing */ }
    });
  }

  function dismissClones(ctx) {
    const ex = fight.extra;
    for (const a of ex.clones) {
      if (a && !a.removed) fxAt(ctx, 'mist_clone_puff', a.x, a.z, 0.8);
      dropActor(ctx, a);
    }
    ex.clones = [];
    ex.clonesOn = true;
  }

  function beginGrief(ctx) {
    const ex = fight.extra;
    if (ex.grief) return;
    dismissClones(ctx);
    ex.grief = true;
    ex.portals = PORTALS.map(([x, z]) => ({ x, z, frozen: false, thaw: 0, spitT: 8 }));
    ex.freezeT = 5;
    ex.freezeI = 0;
  }

  function beginEira(ctx) {
    const ex = fight.extra;
    if (ex.eira) return;
    ex.eira = true;
    fsfx(game, 'finale_veyra_eira_ghost_light');
    ex.shieldOn = true;
    ex.shieldT = 2.5;
    ex.shieldHp = fight.e ? fight.e.hp : 0;
    const a = fight.e && fight.e.a;
    ex.shieldGlow = pushGlow(glowAt(ctx, a ? a.x : ARENA[0], ((a && a.y) || 0) + 1.8, a ? a.z : ARENA[1], '#ffffff', 2.4, 3.4));
  }

  function livingWraiths() {
    return fight.extra.adds.filter((e) => e.kind === 'wraith' && upAdd(e)).length;
  }

  function tickPortals(dt, ctx) {
    const ex = fight.extra;
    const portals = ex.portals;
    if (!portals) return;
    ex.freezeT -= dt;
    let froze = 0;
    const just = new Set();
    while (ex.freezeT <= 0 && ex.freezeI < portals.length && froze < 4) {
      const p = portals[ex.freezeI++];
      p.frozen = true;
      p.spitT = 8;
      just.add(p);
      fxAt(ctx, 'portal_freeze', p.x, p.z, 1);
      fsfx(game, 'finale_veyra_portal_freeze');
      ex.freezeT += 5;
      froze++;
    }
    for (const p of portals) {
      if (!p.frozen || just.has(p)) continue;
      p.spitT -= dt;
    }
    const role = pickRole(ctx, ['frost_wraith']);
    const src = role && ENEMIES[role];
    let spins = 0;
    while (spins++ < 8) {
      let any = false;
      for (const p of portals) {
        if (!p.frozen || p.spitT > 0) continue;
        if (src && livingWraiths() < 4) {
          const e = spawnRaw(role, { ...src }, 'fs_pw' + (++ex.pwN), p.x, p.z);
          if (e) { e.kind = 'wraith'; ex.adds.push(e); }
        }
        p.spitT += 8;
        any = true;
      }
      if (!any) break;
    }
    const player = ctx && ctx.player;
    for (const p of portals) {
      if (!p.frozen) continue;
      const near = player && Math.hypot(player.x - p.x, player.z - p.z) <= 1.3;
      if (!near) { p.thaw = 0; continue; }
      p.thaw += dt;
      if (p.thaw >= 3) {
        p.frozen = false;
        p.thaw = 0;
        fxAt(ctx, 'portal_thaw', p.x, p.z, 1);
        fsfx(game, 'finale_veyra_portal_thaw');
        toast('A portal thaws.');
      }
    }
  }

  function tickEira(dt, ctx) {
    const ex = fight.extra;
    const e = fight.e;
    if (!ex.told) {
      ex.told = true;
      const tell = VEYRA_BETRAYED_PHASES[2] && VEYRA_BETRAYED_PHASES[2].tell;
      if (tell) toast(tell);
    }
    if (ex.shieldOn && e && e.hp < ex.shieldHp) e.hp = ex.shieldHp;
    let left = dt;
    let guard = 0;
    while (left > 1e-6 && guard++ < 24) {
      if (ex.shieldT > left) { ex.shieldT -= left; left = 0; break; }
      left -= ex.shieldT;
      if (ex.shieldOn) {
        ex.shieldOn = false;
        ex.shieldT = 2;
        if (ex.shieldGlow) { ex.shieldGlow.kill = true; ex.shieldGlow = null; }
      } else {
        ex.shieldOn = true;
        ex.shieldT = 2.5;
        ex.shieldHp = e ? e.hp : ex.shieldHp;
        const a = e && e.a;
        ex.shieldGlow = pushGlow(glowAt(ctx, a ? a.x : ARENA[0], ((a && a.y) || 0) + 1.8, a ? a.z : ARENA[1], '#ffffff', 2.4, 3.4));
      }
    }
    if (ex.shieldOn && e && e.hp < ex.shieldHp) e.hp = ex.shieldHp;
  }

  function enterBreakerPhase(f, ph, ctx) {
    if (!f.extra || f.extra.cleared) return;
    if (f.enc === 'aud') {
      if (ph >= 2) musterArena(ctx);
      if (ph >= 3) dropShield(ctx);
    } else if (f.enc === 'veyra_betrayed') {
      if (ph >= 2) beginGrief(ctx);
      if (ph >= 3) beginEira(ctx);
    }
  }

  function tickBreaker(dt, ctx) {
    const ex = fight && fight.extra;
    if (!ex || ex.cleared) return;
    if (fight.enc === 'aud') { tickAud(dt, ctx); return; }
    if (fight.enc !== 'veyra_betrayed') return;
    if (fight.ph === 1) {
      veilClones(ctx);
      const a = fight.e && fight.e.a;
      const p = ctx && ctx.player;
      ex.rimeT -= dt;
      let rimes = 0;
      while (ex.rimeT <= 0 && rimes < 4) {
        if (a && p) {
          const at = pastPlayer(a.x, a.z, p.x, p.z, 2);
          strikeAt('ring', at.x, at.z, 14, 0.8, 0.8);
          a.x = at.x;
          a.z = at.z;
          fsfx(game, 'finale_veyra_rime_step');
        }
        ex.rimeT += 7;
        rimes++;
      }
      ex.hushT -= dt;
      let hush = 0;
      while (ex.hushT <= 0 && hush < 4) {
        if (p) strikeAt('beam', p.x, p.z, 18, 1.2, 1.0);
        ex.hushT += 5;
        hush++;
      }
      return;
    }
    if (fight.ph >= 2) tickPortals(dt, ctx);
    if (fight.ph >= 3) tickEira(dt, ctx);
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
      clearExtra(fight);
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
    if (enc === 'veyra_betrayed') dropNpc(ctx, 'veyra_crown');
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
        extra: enc === 'aud' || enc === 'veyra_betrayed' ? freshExtra() : null,
      };
      if (enc === 'veyra_betrayed') veilClones(ctx);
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
      else enterBreakerPhase(fight, ph, ctx);
      return;
    }
    if (enc === 'rift_warden') tickWarden(dt, ctx);
    else tickBreaker(dt, ctx);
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

  function saverEpilogueReady() {
    const S = game.S;
    if (!S || !S.flags || S.flags.finale_epilogue_seen) return false;
    if (game.dlg || game.busy) return false;
    const step = scriptStep(S);
    if (!step || step.beat !== 'epilogue') return false;
    if (step.end !== 'redeemed' && step.end !== 'defeated') return false;
    if (!epilogueArtSlide(S)) return false;
    return true;
  }

  function breakerEpilogueReady() {
    const S = game.S;
    if (!S || !S.flags || S.flags.finale_epilogue_seen) return false;
    if (game.dlg || game.busy) return false;
    const step = scriptStep(S);
    if (!step || step.path !== 'breaker' || step.beat !== 'epilogue') return false;
    if (step.end !== 'crown' && step.end !== 'betray') return false;
    return true;
  }

  function onBreakerPath(S) {
    if (isBreaker(S)) return true;
    const step = scriptStep(S || {});
    return !!(step && step.path === 'breaker');
  }

  function liveSaverVeyra() {
    if (!inFrozenRift(game)) return null;
    const e = game.nifl && game.nifl.boss;
    if (!e || e.which !== 'veyra') return null;
    if (e.state === 'dead' || e.state === 'gone' || !(e.hp > 0)) return null;
    const S = game.S || {};
    const f = S.flags || {};
    if (f.nf_resolved || onBreakerPath(S)) return null;
    return e;
  }

  // Saver Crown fight only: VEYRA_ENTRY once per save, ally callouts once per phase. Hrefna's lines stay in niflheim.
  function showVeyraEntry() {
    const S = game.S || (game.S = {});
    const f = S.flags || (S.flags = {});
    if (f.fs_veyra_entry) return;
    f.fs_veyra_entry = 1;
    if (typeof game.save === 'function') game.save();
    if (typeof game.openDialogue !== 'function') return;
    game.openDialogue({ id: 'veyra', name: 'Veyra Ashmantle' }, { pages: VEYRA_ENTRY(S) });
  }

  function barkPhase(phase) {
    const follow = game.svart && game.svart.follow;
    if (!follow || !follow.on || !follow.id || follow.id === 'hrefna' || typeof follow.bark !== 'function') return;
    const row = phaseCallouts(game.S || {}, phase).find((r) => r.id === follow.id);
    if (!row || !row.line) return;
    follow.bark(row.line);
  }

  function tickSaverVeyra() {
    const e = liveSaverVeyra();
    if (e !== seenVeyra) {
      seenVeyra = e;
      barkedPhase = new Set();
      if (e) showVeyraEntry();
    }
    if (!e) return;
    for (const phase of ['p1', 'p2', 'p3']) {
      if (!e[phase] || barkedPhase.has(phase)) continue;
      barkedPhase.add(phase);
      barkPhase(phase);
    }
  }

  function driveEpilogue(dt) {
    const saver = saverEpilogueReady();
    const breaker = !saver && breakerEpilogueReady();
    if (!saver && !breaker) { epiT = 0; return; }
    epiT += dt;
    if (epiT < EPILOGUE_WAIT) return;
    epiT = 0;
    const S = game.S;
    S.flags.finale_epilogue_seen = 1;
    if (game.save) game.save();
    if (breaker) showBreakerEpilogue(game, S, {});
    else showEpilogueSequence(game, S, {});
  }

  let areaSeen = null;
  function tick(dt, ctx) {
    if (ctx) latestCtx = ctx;
    const area = game.area || (game.nifl && game.nifl.area) || '';
    if (areaSeen !== null && area !== areaSeen && fight) {
      clearWardenFx(fight);
      clearExtra(fight);
    }
    areaSeen = area;
    if (fight && !alive(fight.e)) {
      clearWardenFx(fight);
      clearExtra(fight);
    }
    // the fight actor is gone (area change, respawn): forget it so the arena is not held for good
    if (fight && game.combat && Array.isArray(game.combat.enemies) && !game.combat.enemies.includes(fight.e)) {
      clearWardenFx(fight);
      clearExtra(fight);
      fight = null;
    }
    if (cool > 0) cool = Math.max(0, cool - dt);
    drive(dt, ctx || latestCtx);
    maybeStart();
    driveEpilogue(dt);
    tickSaverVeyra();
  }

  return { start, active, holdArena, tick, done };
}
