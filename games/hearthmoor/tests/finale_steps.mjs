// Saver finale steps behind ?finale: Bifrost siege, the plaza ring, the climb, and the Warden's arena.
// niflheim.js (pulled in by finale.js) imports alfheim, which imports the browser package `three`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three' || specifier.startsWith('three/')) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent('export default {};\nexport class Vector3 { set() { return this; } }\n'),
        shortCircuit: true,
        format: 'module',
      };
    }
    return nextResolve(specifier, context);
  },
});

globalThis.window ??= globalThis;
globalThis.document ??= { getElementById: () => null, head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {} } }, createElement: () => ({ style: {}, appendChild() {}, classList: { add() {} }, getContext: () => ({}) }) };
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.location ??= { search: '' };

const root = fileURLToPath(new URL('..', import.meta.url));
const { TALK, QUESTS, MARKER_HOOKS, markerFor } = await import('../game/data.js');

function snapTables() {
  return { quests: Object.keys(QUESTS).sort(), talk: Object.keys(TALK).sort(), hooks: MARKER_HOOKS.length };
}
const { ENEMIES } = await import('../game/heroes.js');
const { CLIMB_DETAIL, FALL_LINES, SIEGE_HELP, FINALE_ENEMIES, foeCaptain } = await import('../game/finale.js');
const {
  FROST_SHADOW, MILITIA_BARK, TURN_LINES, defenceWaves, lessonsKnown, scriptStep,
} = await import('../game/riftbreaker.js');
const beforeSteps = snapTables();
const { installSteps } = await import('../game/finale_steps.js');
const afterSteps = snapTables();
const { FIGHT_DEFS, WARDEN_FRAME, installFights } = await import('../game/finale_fights.js');
const { installFinale } = await import('../game/finale_install.js');

const prevFetch = globalThis.fetch;
const prevImage = globalThis.Image;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ frame: [1, 1], anims: {}, roles: {} }) });
globalThis.Image = class {
  set src(v) { this._src = v; if (this.onload) this.onload(); }
  get src() { return this._src; }
};

const BIFROST_ROLES = ['icegolem', 'wraith', 'skeleton', 'skelmage', 'emberimp'];
const RIFT_ROLES = ['ice_golem', 'frost_wraith', 'emberimp', 'frost_spirit', 'ice_warden', 'skeleton'];
const RING = [0, -0.6];

function shell(S) {
  S = S || {};
  if (!S.flags) S.flags = {};
  if (!S.quests) S.quests = {};
  return S;
}

function wrapSpeed(player, mul) {
  let raw = player.speed;
  Object.defineProperty(player, 'speed', {
    configurable: true, enumerable: true,
    get() { return raw * mul; },
    set(v) { raw = v; },
  });
  Object.defineProperty(player, '_spRaw', { configurable: true, enumerable: false, get() { return raw; } });
  return player;
}

function makeCtx(roles, player, height = 2) {
  const meta = { roles: {} };
  for (const role of roles) meta.roles[role] = { sheet: 'sheet' };
  const glows = [];
  const npcs = [];
  const ctx = {
    glows, npcs,
    actors: {
      meta,
      addSheet() {},
      sheetOf(role) {
        const hit = meta.roles[role];
        if (!hit) return null;
        const row = role.endsWith('p3') ? 8 : role.endsWith('p2') ? 4 : 0;
        return { S: hit.sheet, role: { row, anims: ['idle', 'walk', 'attack', 'die'] } };
      },
    },
    player,
    heightAt() { return height; },
    addGlow(x, y, z, opt) {
      const g = {
        x, y, z,
        color: opt && opt.color,
        intensity: opt && opt.intensity,
        base: opt && opt.intensity,
        range: opt && opt.range,
        kill: false,
      };
      glows.push(g);
      return g;
    },
    addNpc(spec) {
      const a = {
        id: spec.id, role: spec.role, name: spec.name, pos: spec.pos && spec.pos.slice(),
        behavior: spec.behavior, x: spec.pos[0], z: spec.pos[1], y: 0, removed: false,
      };
      npcs.push(a);
      return a;
    },
    removeNpc(a) {
      if (!a) return;
      a.removed = true;
      const i = npcs.indexOf(a);
      if (i >= 0) npcs.splice(i, 1);
    },
    npc(id) { return npcs.find((n) => n && n.id === id && !n.removed) || null; },
  };
  return ctx;
}

function stepsWorld(S, area, roles, player) {
  S = shell(S);
  const ctx = makeCtx(roles, player || { x: 0, z: 0, y: 0, speed: 2.6 });
  const spawns = [];
  const strikes = [];
  const loads = [];
  const G = {
    S, area, spawns, strikes, loads, toasts: [], saves: 0,
    nifl: { area, strike(...args) { strikes.push(args); } },
  };
  G.toast = (m, t) => { G.toasts.push({ m, t }); };
  G.save = () => { G.saves += 1; };
  G.setQuest = (id, stage) => { S.quests[id] = stage; };
  G.loadArea = (id, key, pos) => { loads.push([id, key, pos]); };
  G.combat = {
    enemies: [],
    spawnEnemy(sp) {
      const D = sp.D || ENEMIES[sp.def || sp.role];
      const e = {
        a: { id: sp.id, role: sp.role, x: sp.pos[0], z: sp.pos[1], y: 0, speed: D && D.speed },
        D, sp, id: sp.id, hp: D && D.hp, state: 'idle',
      };
      spawns.push(e);
      G.combat.enemies.push(e);
      return e;
    },
  };
  const steps = installSteps(G);
  return { G, ctx, steps, spawns, strikes, loads };
}

function kill(list) {
  for (const e of list) e.state = 'dead';
}

function msgs(G) {
  return G.toasts.map((t) => t.m);
}

const siegeSave = () => ({
  flags: {
    halvard_fled: 1,
    companions: { lumi: 1 },
    alliance: { alfheim: 'befriend', asgard: 'befriend' },
    vh_thorn_pact: 1,
  },
  quests: {},
});

const keySave = () => ({
  flags: { halvard_key: 1, companions: { lumi: 1 }, alliance: { alfheim: 'befriend' } },
  quests: {},
});

const climbSave = () => ({
  flags: {
    fallen_ally: 'lumi',
    companions: { lumi: 1 },
    alliance: { jotunheim: 'conquer', muspelheim: 'conquer' },
  },
  quests: {},
});

function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}
async function flush() {
  for (let i = 0; i < 8; i++) await settle();
}

test('importing finale_steps.js does not touch QUESTS, TALK or markers', () => {
  assert.deepEqual(afterSteps, beforeSteps);
  assert.equal(afterSteps.quests.includes('finale_siege'), false);
});

test('the siege sets stage 2, barks, and falls the ally after 3 waves of 4', () => {
  const player = { x: 0, z: 4, y: 0, speed: 2.6 };
  const w = stepsWorld(siegeSave(), 'bifrost', BIFROST_ROLES, player);
  const step = scriptStep(w.G.S);
  assert.equal(step.beat, 'siege');
  assert.equal(step.fewerWaves, false);
  assert.equal(w.steps.holdArena(), true);

  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.quests.finale_siege, 2);
  assert.equal(w.G.S.flags.fallen_ally, undefined);
  assert.equal(w.G.saves, 1);
  assert.deepEqual(msgs(w.G), ['Hold the bridge!', 'Wave 1 of 3.']);
  assert.equal(w.spawns.length, 4);
  assert.deepEqual(w.spawns.map((e) => e.sp.role), ['icegolem', 'wraith', 'skeleton', 'skelmage']);
  for (const e of w.spawns) {
    assert.match(e.id, /^fs_/);
    assert.equal(e.sp.noRespawn, true);
    assert.equal(e.sp.once, true);
    assert.ok(e.sp.pos[0] >= -4 && e.sp.pos[0] <= 4);
    assert.ok(e.sp.pos[1] <= -6 && e.sp.pos[1] >= -8);
  }
  assert.equal(new Set(w.spawns.map((e) => e.sp.pos.join(','))).size, 4);

  const help = [SIEGE_HELP.alfheim, SIEGE_HELP.asgard, foeCaptain(w.G.S, 'vanaheim').bark];
  for (let i = 0; i < 3; i++) {
    w.steps.tick(1.5, w.ctx);
    assert.equal(msgs(w.G).at(-1), help[i]);
  }
  assert.equal(w.strikes.length, 0);
  w.steps.tick(1.5, w.ctx);
  assert.equal(w.strikes.length, 3);
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    assert.deepEqual(w.strikes[i - 1], ['ring', 0, player.z + (-7 - player.z) * t, 18, 1.0, 1.2]);
  }

  for (let wave = 1; wave <= 3; wave++) {
    const before = w.strikes.length;
    const live = w.spawns.slice(-4);
    kill(live);
    w.steps.tick(0.05, w.ctx);
    if (wave < 3) {
      assert.equal(w.spawns.length, wave * 4);
      assert.equal(w.G.saves, 1);
      assert.equal(w.G.S.flags.fallen_ally, undefined);
      w.steps.tick(1, w.ctx);
      assert.equal(w.strikes.length, before, 'thorn walls wait while the bridge is clear');
      assert.equal(w.spawns.length, wave * 4);
      w.steps.tick(1, w.ctx);
      assert.equal(w.spawns.length, (wave + 1) * 4);
      assert.equal(msgs(w.G).at(-1), 'Wave ' + (wave + 1) + ' of 3.');
      assert.deepEqual(w.spawns.slice(-4).map((e) => e.sp.role), ['icegolem', 'wraith', 'skeleton', 'skelmage']);
    }
  }

  assert.equal(w.G.S.flags.fallen_ally, 'lumi');
  assert.equal(w.G.S.quests.finale_siege, 3);
  assert.equal(w.G.S.quests.finale_climb, 1);
  assert.equal(w.G.saves, 2);
  assert.equal(scriptStep(w.G.S).beat, 'climb');
  assert.equal(w.steps.state().siege, null);
  const heard = msgs(w.G);
  assert.ok(heard.includes(FALL_LINES.lumi));
  assert.equal(w.G.toasts.find((t) => t.m === FALL_LINES.lumi).t, 3.5);
  assert.ok(heard.includes('Lumi held the bridge.'));
  assert.equal(heard.at(-1), 'The Rift is open above. Step onto the ring to climb.');
  assert.equal(w.steps.holdArena(), true);

  player.x = RING[0];
  player.z = RING[1];
  w.steps.tick(0.6, w.ctx);
  assert.deepEqual(w.loads, [['frozen_rift', undefined, undefined]]);
});

test('halvard_key shortens the siege to 2 waves and a shut second gate', () => {
  const w = stepsWorld(keySave(), 'bifrost', BIFROST_ROLES, { x: 0, z: 4, y: 0, speed: 2.6 });
  const step = scriptStep(w.G.S);
  assert.equal(step.fewerWaves, true);
  assert.equal(step.secondGateShut, true);
  w.steps.tick(0.05, w.ctx);
  assert.deepEqual(msgs(w.G).slice(0, 3), [
    'Hold the bridge!',
    'The second gate stays shut. Fewer of them get through.',
    'Wave 1 of 2.',
  ]);
  assert.equal(w.spawns.length, 4);
  kill(w.spawns);
  w.steps.tick(0.05, w.ctx);
  w.steps.tick(2, w.ctx);
  assert.equal(w.spawns.length, 8);
  assert.equal(msgs(w.G).at(-1), 'Wave 2 of 2.');
  kill(w.spawns.slice(-4));
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.fallen_ally, 'lumi');
  assert.equal(scriptStep(w.G.S).beat, 'climb');
  assert.equal(msgs(w.G).filter((m) => m === 'The second gate stays shut. Fewer of them get through.').length, 1);

  const again = stepsWorld({
    flags: { halvard_fled: 1, companions: { lumi: 1 } },
    quests: { finale_siege: 2 },
  }, 'bifrost', BIFROST_ROLES, { x: 8, z: 8, y: 0, speed: 2.6 });
  again.steps.tick(0.05, again.ctx);
  assert.equal(again.G.S.quests.finale_siege, 2);
  assert.equal(again.G.S.flags.fallen_ally, undefined);
  assert.equal(again.G.saves, 0);
  assert.equal(again.spawns.length, 4);
  again.steps.tick(3, again.ctx);
  assert.equal(again.G.S.flags.fallen_ally, undefined);
});

test('a siege with no usable roles does not fall the ally', () => {
  const w = stepsWorld(siegeSave(), 'bifrost', [], { x: 0, z: 4, y: 0, speed: 2.6 });
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.quests.finale_siege, 2);
  w.steps.tick(30, w.ctx);
  assert.equal(w.spawns.length, 0);
  assert.equal(w.G.S.flags.fallen_ally, undefined);
  assert.equal(w.G.saves, 1);
});

test('the plaza ring loads the Rift only on the climb steps', () => {
  const cases = [
    ['climb', { fallen_ally: 'lumi' }, true],
    ['warden', { fallen_ally: 'lumi', climb_at: 99 }, true],
    ['veyra', { warden_remembered: 1 }, true],
    ['defence', { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1 }, true],
    ['aud', { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1 }, true],
    ['crown', { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1, rb_aud_down: 1 }, true],
    ['fight', { rift_breaker: 1, breaker_end: 'betray' }, true],
    ['halvard', {}, false],
    ['siege', { halvard_fled: 1 }, false],
    ['school', { rift_breaker: 1 }, false],
    ['eve', { rift_breaker: 1, rb_keys_given: 1 }, false],
    ['epilogue', { veyra_redeemed: 1 }, false],
    ['epilogue', { rift_breaker: 1, breaker_end: 'crown' }, false],
  ];
  for (const [beat, flags, go] of cases) {
    const S = { flags, quests: {} };
    assert.equal(scriptStep(S).beat, beat, JSON.stringify(flags));
    const player = { x: RING[0], z: RING[1], y: 0, speed: 2.6 };
    const w = stepsWorld(S, 'bifrost', BIFROST_ROLES, player);
    w.steps.tick(0.59, w.ctx);
    assert.equal(w.loads.length, 0, beat);
    w.steps.tick(0.01, w.ctx);
    if (go) {
      assert.deepEqual(w.loads, [['frozen_rift', undefined, undefined]], beat);
      assert.equal(msgs(w.G).filter((m) => m === 'Step onto the ring to climb.').length, 1, beat);
      w.steps.tick(1, w.ctx);
      assert.equal(w.loads.length, 1, beat);
    } else {
      assert.equal(w.loads.length, 0, beat);
      assert.equal(msgs(w.G).includes('Step onto the ring to climb.'), false, beat);
    }
  }

  const player = { x: 0, z: RING[1] + 4, y: 0, speed: 2.6 };
  const w = stepsWorld({ flags: { fallen_ally: 'lumi' }, quests: {} }, 'bifrost', BIFROST_ROLES, player);
  w.steps.tick(0.2, w.ctx);
  assert.equal(w.loads.length, 0);
  assert.equal(msgs(w.G).filter((m) => m === 'Step onto the ring to climb.').length, 1);
  player.z = 20;
  w.steps.tick(0.2, w.ctx);
  player.z = RING[1] + 4;
  w.steps.tick(0.2, w.ctx);
  assert.equal(msgs(w.G).filter((m) => m === 'Step onto the ring to climb.').length, 1);
  w.G.area = 'town';
  w.G.nifl.area = 'town';
  w.steps.tick(0.2, w.ctx);
  w.G.area = 'bifrost';
  w.G.nifl.area = 'bifrost';
  w.steps.tick(0.2, w.ctx);
  assert.equal(msgs(w.G).filter((m) => m === 'Step onto the ring to climb.').length, 2);
});

test('each climb landing spawns its foes and the last clear reaches the Warden', () => {
  const player = wrapSpeed({ x: 0, z: 14, y: 0, speed: 2.6 }, 1.25);
  const w = stepsWorld(climbSave(), 'frozen_rift', RIFT_ROLES, player);
  const plan = scriptStep(w.G.S).plan;
  assert.deepEqual(plan, ['frost_golems', 'wraith_choir', 'elemental_crossfire', 'conquered_pride', 'rift_warden']);
  assert.equal(w.steps.holdArena(), true);

  const golem = ENEMIES.ice_golem;
  const golemSnap = { scale: golem.scale, hp: golem.hp, name: golem.name };
  const wardenName = ENEMIES.ice_warden.name;
  const skeletonName = ENEMIES.skeleton.name;

  w.steps.tick(1, w.ctx);
  assert.equal(w.spawns.length, 0);

  player.z = 10;
  w.steps.tick(0.05, w.ctx);
  assert.deepEqual(msgs(w.G).slice(0, 2), [CLIMB_DETAIL.frost_golems.name, CLIMB_DETAIL.frost_golems.tell]);
  assert.equal(w.spawns.length, 2);
  for (const e of w.spawns) {
    assert.equal(e.sp.role, 'ice_golem');
    assert.match(e.id, /^fs_/);
    assert.equal(e.sp.once, true);
    assert.equal(e.sp.noRespawn, true);
    assert.notEqual(e.D, golem);
    assert.equal(e.D, e.sp.D);
    assert.equal(e.D.scale, (golemSnap.scale || 1) * 1.5);
    assert.equal(e.D.hp, Math.round(golemSnap.hp * 1.5));
    assert.ok(Math.abs(e.sp.pos[0]) <= 3.5);
    assert.ok(e.sp.pos[1] >= 8.5 && e.sp.pos[1] <= 10.5);
  }
  assert.equal(golem.scale, golemSnap.scale);
  assert.equal(golem.hp, golemSnap.hp);
  assert.equal(player._spRaw, 2.6);
  w.steps.tick(5, w.ctx);
  assert.deepEqual(w.strikes.at(-1), ['ring', player.x, player.z, 20, 1.0, 1.8]);
  assert.equal(w.strikes.length, 1);
  kill(w.spawns);
  const strikes = w.strikes.length;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.strikes.length, strikes);
  assert.equal(w.G.S.flags.climb_at, 1);
  assert.equal(w.G.saves, 1);
  assert.equal(msgs(w.G).at(-1), 'Landing cleared.');
  assert.equal(scriptStep(w.G.S).beat, 'climb');
  assert.ok(w.steps.state().gap > 0);
  assert.equal(w.steps.holdArena(), true);

  player.z = 14;
  w.steps.tick(3, w.ctx);
  assert.equal(w.spawns.length, 2);
  player.z = 10;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 8);
  const wraiths = w.spawns.slice(2);
  assert.equal(wraiths.length, 6);
  for (const e of wraiths) {
    assert.equal(e.sp.role, 'frost_wraith');
    assert.ok(Math.abs(e.sp.pos[0]) <= 3.5);
    assert.ok(e.sp.pos[1] >= 8.5 && e.sp.pos[1] <= 10.5);
  }
  assert.deepEqual(msgs(w.G).slice(-2), [CLIMB_DETAIL.wraith_choir.name, CLIMB_DETAIL.wraith_choir.tell]);
  assert.equal(player._spRaw, 2.6 * 0.7);
  assert.equal(player.speed, 2.6 * 0.7 * 1.25);
  const orbs = w.ctx.glows;
  assert.equal(orbs.length, 2);
  assert.deepEqual(orbs.map((g) => [g.x, g.z]), [[-3, 9.5], [3, 9.5]]);
  for (const g of orbs) {
    assert.equal(g.color, '#7fd4ff');
    assert.equal(g.base, 1.15);
    assert.equal(g.y, 2.8);
  }
  player.x = -3;
  player.z = 9.5;
  w.steps.tick(1, w.ctx);
  player.x = 0;
  player.z = 10;
  w.steps.tick(0.2, w.ctx);
  player.x = -3;
  player.z = 9.5;
  w.steps.tick(1.49, w.ctx);
  assert.equal(orbs[0].base, 1.15);
  w.steps.tick(0.01, w.ctx);
  assert.equal(orbs[0].base, 6.5);
  assert.equal(msgs(w.G).at(-1), 'An orb lights.');
  assert.equal(player._spRaw, 2.6 * 0.7);
  player.x = 3;
  w.steps.tick(1.5, w.ctx);
  assert.equal(orbs[1].base, 6.5);
  assert.equal(msgs(w.G).at(-1), 'The choir is silenced.');
  assert.equal(player._spRaw, 2.6);
  assert.equal(player.speed, 2.6 * 1.25);
  w.steps.tick(2, w.ctx);
  assert.equal(player._spRaw, 2.6);
  kill(wraiths);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.climb_at, 2);
  for (const g of orbs) assert.equal(g.kill, true);

  player.x = 0;
  player.z = 10;
  w.steps.tick(3, w.ctx);
  assert.deepEqual(msgs(w.G).slice(-2), [CLIMB_DETAIL.elemental_crossfire.name, CLIMB_DETAIL.elemental_crossfire.tell]);
  const cross = w.spawns.slice(8);
  assert.equal(cross.length, 4);
  assert.deepEqual(cross.map((e) => e.sp.role), ['emberimp', 'emberimp', 'frost_spirit', 'frost_spirit']);
  assert.deepEqual(cross.map((e) => e.sp.pos[0]), [-3, -3, 3, 3]);
  const mark = w.strikes.length;
  w.steps.tick(4, w.ctx);
  assert.deepEqual(w.strikes.slice(mark), [
    ['beam', -3, 10, 18, 1.2, 1.1],
    ['beam', -1.8, 10, 18, 1.2, 1.1],
    ['beam', -0.6, 10, 18, 1.2, 1.1],
  ]);
  w.steps.tick(4, w.ctx);
  assert.deepEqual(w.strikes.slice(mark + 3), [
    ['beam', 0.6, 10, 18, 1.2, 1.1],
    ['beam', 1.8, 10, 18, 1.2, 1.1],
    ['beam', 3, 10, 18, 1.2, 1.1],
  ]);
  kill(cross);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.climb_at, 3);

  w.steps.tick(3, w.ctx);
  const pride = w.spawns.slice(12);
  assert.equal(pride.length, 3);
  assert.deepEqual(pride.map((e) => e.sp.role), ['ice_warden', 'skeleton', 'ice_warden']);
  for (const e of pride) {
    assert.equal(e.D.name, 'Turned defender');
    assert.notEqual(e.D, ENEMIES[e.sp.role]);
    assert.ok(Math.abs(e.sp.pos[0]) <= 3.5);
    assert.ok(e.sp.pos[1] >= 8.5 && e.sp.pos[1] <= 10.5);
  }
  assert.equal(ENEMIES.ice_warden.name, wardenName);
  assert.equal(ENEMIES.skeleton.name, skeletonName);
  assert.equal(msgs(w.G).filter((m) => m === CLIMB_DETAIL.conquered_pride.bark).length, 1);
  assert.ok(msgs(w.G).includes(CLIMB_DETAIL.conquered_pride.name));
  assert.equal(CLIMB_DETAIL.conquered_pride.tell, undefined);
  kill(pride);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.climb_at, 4);
  assert.equal(w.G.S.quests.finale_climb, 2);
  assert.equal(scriptStep(w.G.S).beat, 'warden');
  assert.equal(scriptStep(w.G.S).landing, 'rift_warden');
  assert.equal(w.steps.state().landing, null);
  assert.equal(w.steps.state().gap, 0);
  assert.equal(w.steps.holdArena(), false);
  const spawned = w.spawns.length;
  player.z = 0;
  w.steps.tick(5, w.ctx);
  assert.equal(w.spawns.length, spawned);
  assert.equal(golem.scale, golemSnap.scale);
  assert.equal(golem.hp, golemSnap.hp);
  assert.equal(w.G.saves, 4);
});

test('crossfire falls back to whichever elemental role the rift has', () => {
  const player = { x: 0, z: 10, y: 0, speed: 2.6 };
  const w = stepsWorld(climbSave(), 'frozen_rift', ['frost_spirit'], player);
  w.G.S.flags.climb_at = 2;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 4);
  assert.deepEqual(w.spawns.map((e) => e.sp.role), ['frost_spirit', 'frost_spirit', 'frost_spirit', 'frost_spirit']);
  assert.deepEqual(w.spawns.map((e) => e.sp.pos[0]), [-3, -3, 3, 3]);
});

test('leaving the area drops the wave and restores walk speed', () => {
  const player = wrapSpeed({ x: 0, z: 10, y: 0, speed: 2.6 }, 1);
  const w = stepsWorld({ flags: { fallen_ally: 'lumi' }, quests: {} }, 'frozen_rift', RIFT_ROLES, player);
  w.G.S.flags.climb_at = 1;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.steps.state().landing.key, 'wraith_choir');
  assert.equal(player._spRaw, 2.6 * 0.7);
  const orbs = w.ctx.glows.slice();
  assert.equal(orbs.length, 2);
  const spawned = w.spawns.length;

  w.G.area = 'town';
  w.G.nifl.area = 'town';
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.steps.state().landing, null);
  assert.equal(w.steps.state().siege, null);
  assert.equal(w.steps.state().slow, false);
  assert.equal(player._spRaw, 2.6);
  assert.equal(player.speed, 2.6);
  for (const g of orbs) assert.equal(g.kill, true);
  assert.equal(w.spawns.length, spawned);

  const siegePlayer = { x: 0, z: 4, y: 0, speed: 2.6 };
  const siege = stepsWorld(siegeSave(), 'bifrost', BIFROST_ROLES, siegePlayer);
  siege.steps.tick(0.05, siege.ctx);
  assert.equal(siege.spawns.length, 4);
  const next = makeCtx(BIFROST_ROLES, { x: 0, z: 4, y: 0, speed: 2.6 });
  siege.steps.tick(0.05, next);
  assert.equal(siege.steps.state().siege.foes, 4);
  assert.equal(siege.spawns.length, 8);
  assert.equal(siege.G.S.flags.fallen_ally, undefined);
  siege.G.area = 'market';
  siege.G.nifl.area = 'market';
  siege.steps.tick(0.05, next);
  assert.equal(siege.steps.state().siege, null);
  const held = siege.spawns.length;
  siege.steps.tick(5, next);
  assert.equal(siege.spawns.length, held);
});

test('dialogue, busy, pause, the title and a downed player freeze the steps', () => {
  const player = { x: 0, z: 4, y: 0, speed: 2.6 };
  const w = stepsWorld(siegeSave(), 'bifrost', BIFROST_ROLES, player);
  for (const flag of ['dlg', 'busy', 'pause', 'title', 'downed']) {
    w.G[flag] = flag === 'dlg' ? { id: 'x' } : true;
    w.steps.tick(5, w.ctx);
    assert.equal(w.spawns.length, 0, flag);
    assert.equal(w.G.S.quests.finale_siege, undefined, flag);
    w.G[flag] = null;
  }
  w.steps.tick(5, { actors: w.ctx.actors });
  assert.equal(w.spawns.length, 0);

  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 4);
  const heard = msgs(w.G).length;
  w.G.dlg = { id: 'x' };
  kill(w.spawns);
  w.steps.tick(5, w.ctx);
  assert.equal(w.spawns.length, 4);
  assert.equal(msgs(w.G).length, heard);
  assert.equal(w.G.S.flags.fallen_ally, undefined);
  w.G.dlg = null;
  w.G.busy = true;
  w.steps.tick(5, w.ctx);
  assert.equal(w.spawns.length, 4);
  w.G.busy = false;
  w.G.pause = true;
  w.steps.tick(5, w.ctx);
  assert.equal(w.spawns.length, 4);
  w.G.pause = false;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.steps.state().siege.gap > 0 || w.spawns.length > 4, true);
});

test('holdArena is true through the siege and the climb, and false on a plain save', () => {
  const open = stepsWorld({ flags: { fs_open: 1 }, quests: {} }, 'bifrost', BIFROST_ROLES);
  assert.equal(scriptStep(open.G.S).beat, 'halvard');
  assert.equal(open.steps.holdArena(), true);

  const plain = stepsWorld({ flags: {}, quests: {} }, 'frozen_rift', RIFT_ROLES);
  assert.equal(plain.steps.holdArena(), false);
  plain.steps.tick(1, plain.ctx);
  assert.equal(plain.spawns.length, 0);
  assert.equal(plain.steps.holdArena(), false);

  const siege = stepsWorld(siegeSave(), 'bifrost', BIFROST_ROLES, { x: 0, z: 4, y: 0, speed: 2.6 });
  assert.equal(siege.steps.holdArena(), true);
  siege.steps.tick(0.05, siege.ctx);
  siege.G.S.flags.veyra_redeemed = 1;
  assert.equal(scriptStep(siege.G.S).beat, 'epilogue');
  assert.equal(siege.steps.holdArena(), true);
  siege.G.area = 'town';
  siege.steps.tick(0.05, siege.ctx);
  assert.equal(siege.steps.holdArena(), false);

  const climb = stepsWorld(climbSave(), 'frozen_rift', RIFT_ROLES, { x: 0, z: 10, y: 0, speed: 2.6 });
  assert.equal(climb.steps.holdArena(), true);
  const warden = stepsWorld({ flags: { fallen_ally: 'lumi', climb_at: 99 }, quests: {} }, 'frozen_rift', RIFT_ROLES);
  assert.equal(scriptStep(warden.G.S).beat, 'warden');
  assert.equal(warden.steps.holdArena(), false);
  const veyra = stepsWorld({ flags: { warden_remembered: 1 }, quests: {} }, 'frozen_rift', RIFT_ROLES);
  assert.equal(veyra.steps.holdArena(), false);

  const apiPlain = installFinale({ S: shell({}), area: 'frozen_rift', toast() {}, save() {} });
  assert.equal(apiPlain.steps.holdArena(), false);
  assert.equal(apiPlain.fights.holdArena(), false);
  assert.equal(apiPlain.holdArena(), false);

  const siegeG = {
    S: shell(siegeSave()), area: 'bifrost', toast() {}, save() {},
    combat: { spawnEnemy() { return null; } },
    nifl: { area: 'bifrost', strike() {} },
  };
  const apiSiege = installFinale(siegeG);
  assert.equal(apiSiege.steps.holdArena(), true);
  assert.equal(apiSiege.fights.holdArena(), false);
  assert.equal(apiSiege.holdArena(), true);

  const apiWarden = installFinale({
    S: shell({ flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} }),
    area: 'frozen_rift', toast() {}, save() {},
  });
  assert.equal(apiWarden.steps.holdArena(), false);
  assert.equal(apiWarden.fights.holdArena(), true);
  assert.equal(apiWarden.holdArena(), true);
});

function fightWorld(S) {
  S = shell(S);
  const player = { x: 0, z: 0, y: 0, speed: 2.6 };
  const ctx = makeCtx(['rift_warden', 'rift_warden_p2', 'rift_warden_p3'], player, 1);
  const spawns = [];
  const strikes = [];
  const G = {
    S, area: 'frozen_rift', spawns, strikes, toasts: [], saves: 0,
    nifl: { area: 'frozen_rift', strike(...args) { strikes.push(args); } },
  };
  G.toast = (m, t) => { G.toasts.push({ m, t }); };
  G.save = () => { G.saves += 1; };
  G.setQuest = (id, stage) => { S.quests[id] = stage; };
  G.combat = {
    spawnEnemy(sp) {
      const src = sp.D || ENEMIES[sp.def || sp.role];
      const e = {
        a: { id: sp.id, role: sp.role, x: sp.pos[0], z: sp.pos[1], y: 0, speed: src.speed, S: 'boss_rift_warden' },
        D: src, sp, id: sp.id, hp: src.hp, state: 'idle',
      };
      spawns.push(e);
      return e;
    },
  };
  const fights = installFights(G);
  return { G, ctx, fights, spawns, strikes, player };
}

test('Warden phase 2 shards and seams, phase 3 slow and bands, and the lights die with him', async () => {
  const shared = ENEMIES.rift_warden || FIGHT_DEFS.rift_warden;
  const snap = { dmg: shared.dmg, speed: shared.speed, hp: shared.hp, phases: shared.phases, frameLift: shared.frameLift, framePull: shared.framePull };
  const w = fightWorld({ flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} });
  w.fights.tick(0.016, w.ctx);
  await flush();
  const e = w.spawns[0];
  assert.ok(e);
  assert.deepEqual(e.sp.pos, [0, WARDEN_FRAME.z]);
  assert.equal(e.D.frameLift, 6);
  assert.equal(e.D.framePull, 2.6);
  assert.notEqual(e.D, ENEMIES.rift_warden);
  assert.equal(ENEMIES.rift_warden.dmg, snap.dmg);
  assert.equal(ENEMIES.rift_warden.speed, snap.speed);

  e.hp = e.D.hp * e.D.phases[0] - 1;
  w.fights.tick(0.05, w.ctx);
  const reds = w.ctx.glows.filter((g) => g.color === '#ff2a2a');
  assert.equal(reds.length, 5);
  assert.equal(w.strikes.length, 0);
  for (let i = 0; i < 5; i++) {
    const ang = -Math.PI / 2 + i * (Math.PI * 2 / 5);
    assert.ok(Math.abs(reds[i].x - (e.a.x + Math.cos(ang) * 4.5)) < 1e-9);
    assert.ok(Math.abs(reds[i].z - (e.a.z + Math.sin(ang) * 4.5)) < 1e-9);
    assert.equal(reds[i].y, 2.5);
    assert.equal(reds[i].base, 2.4);
    assert.equal(reds[i].kill, false);
  }

  w.fights.tick(4, w.ctx);
  assert.equal(reds[0].base, 2.4 * 3);
  assert.equal(w.strikes.length, 4);
  const shard = reds[0];
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    assert.deepEqual(w.strikes[i - 1], [
      'beam', shard.x + (w.player.x - shard.x) * t, shard.z + (w.player.z - shard.z) * t, 18, 1.5, 1.2,
    ]);
  }
  assert.deepEqual(w.strikes[3], ['beam', 0, 0, 26, 1.5, 1.4]);

  w.fights.tick(2, w.ctx);
  const seam = w.strikes.slice(4);
  assert.equal(seam.length, 4);
  for (let i = 0; i < 4; i++) assert.deepEqual(seam[i], ['ring', -2, -4 + (7 * i) / 3, 16, 1.2, 1.0]);

  w.fights.tick(2, w.ctx);
  w.fights.tick(4, w.ctx);
  const rings = w.strikes.filter((s) => s[0] === 'ring' && s[1] === 2);
  assert.equal(rings.length, 4);
  for (let i = 0; i < 4; i++) assert.equal(rings[i][2], -4 + (7 * i) / 3);

  const before = w.strikes.length;
  e.hp = e.D.hp * e.D.phases[1] - 1;
  w.fights.tick(0.05, w.ctx);
  assert.equal(w.strikes.length, before);
  for (const g of reds) assert.equal(g.kill, true);
  assert.equal(e.D.speed, snap.speed * 0.5);
  assert.equal(e.D.dmg, snap.dmg * 0.5);
  assert.equal(e.a.speed, snap.speed * 0.5);
  assert.equal(ENEMIES.rift_warden.dmg, snap.dmg);
  assert.equal(ENEMIES.rift_warden.speed, snap.speed);
  assert.equal(ENEMIES.rift_warden.hp, snap.hp);
  assert.equal(ENEMIES.rift_warden.phases, snap.phases);
  assert.equal(ENEMIES.rift_warden.frameLift, snap.frameLift);
  assert.equal(ENEMIES.rift_warden.framePull, snap.framePull);
  assert.equal(FIGHT_DEFS.rift_warden.dmg, snap.dmg);
  assert.equal(FIGHT_DEFS.rift_warden.speed, snap.speed);

  const line = FINALE_ENEMIES.rift_warden.lines[2];
  const heard = msgs(w.G).length;
  const glowN = w.ctx.glows.length;
  w.fights.tick(2, w.ctx);
  assert.equal(w.strikes.length, before);
  assert.equal(msgs(w.G).length, heard);
  assert.equal(w.ctx.glows.length, glowN + 1);
  assert.equal(w.ctx.glows[glowN].color, '#ff2a2a');
  assert.equal(w.ctx.glows[glowN].y, 1.6);
  w.fights.tick(10, w.ctx);
  const colours = ['#ff2a2a', '#ff8c1a', '#ffe14a', '#3dcc4a', '#3a6dff', '#b44dff'];
  const rainbow = w.ctx.glows.filter((g) => reds.indexOf(g) < 0);
  assert.deepEqual(rainbow.map((g) => g.color), colours);
  for (const g of rainbow) {
    assert.ok(g.z < e.a.z);
    assert.equal(g.y, 1.6);
    assert.equal(g.kill, false);
  }
  assert.equal(msgs(w.G).slice(heard).filter((m) => m === line).length, 1);
  assert.equal(w.strikes.length, before);
  w.fights.tick(1, w.ctx);
  assert.equal(e.D.dmg, snap.dmg * 0.5);
  assert.equal(ENEMIES.rift_warden.dmg, snap.dmg);

  e.onKill(e);
  for (const g of w.ctx.glows) assert.equal(g.kill, true);
  assert.equal(ENEMIES.rift_warden.dmg, snap.dmg);
  assert.equal(ENEMIES.rift_warden.speed, snap.speed);

  const moved = fightWorld({ flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} });
  moved.fights.tick(0.016, moved.ctx);
  await flush();
  const boss = moved.spawns[0];
  boss.hp = boss.D.hp * 0.6 - 1;
  moved.fights.tick(0.05, moved.ctx);
  const floating = moved.ctx.glows.slice();
  assert.equal(floating.length, 5);
  moved.G.area = 'town';
  moved.G.nifl.area = 'town';
  moved.fights.tick(0.05, moved.ctx);
  for (const g of floating) assert.equal(g.kill, true);
  const n = moved.strikes.length;
  moved.fights.tick(4, moved.ctx);
  assert.equal(moved.strikes.filter((s) => s[5] === 1.2).length, 0);
  assert.equal(moved.ctx.glows.length, 5);
  assert.ok(moved.strikes.length >= n);
});

function walkJs(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkJs(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

const ALL_BEFRIEND = {
  alfheim: 'befriend', svartalfheim: 'befriend', asgard: 'befriend', jotunheim: 'befriend',
  muspelheim: 'befriend', niflheim: 'befriend', vanaheim: 'befriend',
};

function ids(ctx) {
  return ctx.npcs.filter((n) => !n.removed).map((n) => n.id);
}

test('breaker NPCs appear only for their area and step, then leave', () => {
  const shore = { flags: { fs_open: 1 }, quests: {} };
  const w = stepsWorld(shore, 'nf_home', ['veyra'], { x: 0, z: 0, y: 0, speed: 2 });
  w.G.dlg = true;
  w.steps.tick(0.05, w.ctx);
  assert.deepEqual(ids(w.ctx), []);
  w.G.dlg = null;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.ctx.npcs.length, 1);
  const mist = w.ctx.npcs[0];
  assert.equal(mist.id, 'veyra_mistmere');
  assert.equal(mist.role, 'veyra');
  assert.equal(mist.name, 'Veyra Ashmantle');
  assert.equal(mist.behavior, 'idle');
  assert.deepEqual(mist.pos, [4.2, -2.4]);
  w.steps.tick(1, w.ctx);
  assert.equal(w.ctx.npcs.length, 1);

  w.G.area = 'town';
  w.steps.tick(0.05, w.ctx);
  assert.equal(mist.removed, true);
  assert.deepEqual(ids(w.ctx), []);
  w.G.area = 'nf_home';
  w.steps.tick(0.05, w.ctx);
  assert.deepEqual(ids(w.ctx), ['veyra_mistmere']);

  const elsewhere = stepsWorld(shore, 'bifrost', ['veyra', 'lumi'], { x: 1.6, z: 0.6, y: 0, speed: 2 });
  elsewhere.steps.tick(0.05, elsewhere.ctx);
  assert.deepEqual(ids(elsewhere.ctx), []);

  for (const flags of [
    { quests: {} },
    { flags: { fs_open: 1, rift_breaker: 1 }, quests: {} },
    { flags: { fs_open: 1, breaker_end: 'crown' }, quests: {} },
    { flags: { fs_open: 1, switched_to_saver: 1 }, quests: {} },
    { flags: { fs_open: 1 }, quests: { finale_siege: 1 } },
  ]) {
    const quiet = stepsWorld(flags, 'nf_home', ['veyra'], { x: 0, z: 0, y: 0, speed: 2 });
    quiet.steps.tick(0.05, quiet.ctx);
    assert.equal(quiet.ctx.npcs.some((n) => n.id === 'veyra_mistmere'), false);
  }

  const school = stepsWorld({ flags: { fs_open: 1, rift_breaker: 1 }, quests: {} }, 'nf_home', ['veyra'], { x: 0, z: 0, y: 0, speed: 2 });
  school.steps.tick(0.05, school.ctx);
  assert.deepEqual(ids(school.ctx), ['veyra_school']);
  assert.equal(school.ctx.npcs[0].role, 'veyra');
  assert.deepEqual(school.ctx.npcs[0].pos, [4.2, -2.4]);
  const taught = [];
  for (const key of ['rime_step', 'hush_lance', 'frost_veil']) {
    const node = TALK.veyra_school(school.G.S);
    assert.deepEqual(node.pages, [FROST_SHADOW[key].teach]);
    const before = school.G.saves;
    node.then(school.G);
    taught.push(FROST_SHADOW[key].name);
    assert.equal(lessonsKnown(school.G.S), taught.length);
    assert.equal(msgs(school.G).at(-1), 'Learned ' + FROST_SHADOW[key].name + ' (' + taught.length + '/3).');
    assert.equal(school.G.saves, before + 1);
  }
  assert.equal(scriptStep(school.G.S).beat, 'keys');
  school.steps.tick(0.05, school.ctx);
  assert.deepEqual(ids(school.ctx), []);
  const schoolTalk = TALK.veyra_school;
  const again = installSteps(school.G);
  assert.equal(TALK.veyra_school, schoolTalk);
  again.tick(0.05, school.ctx);
  assert.deepEqual(ids(school.ctx), []);

  const eve = stepsWorld(
    { flags: { rift_breaker: 1, rb_keys_given: 1 }, quests: {} },
    'bifrost', ['lumi'], { x: 4, z: 4, y: 0, speed: 2 },
  );
  assert.equal(scriptStep(eve.G.S).beat, 'eve');
  eve.steps.tick(0.05, eve.ctx);
  assert.equal(eve.ctx.npcs.length, 1);
  assert.equal(eve.ctx.npcs[0].id, 'lumi_eve');
  assert.equal(eve.ctx.npcs[0].role, 'lumi');
  assert.equal(eve.ctx.npcs[0].name, 'Lumi');
  assert.deepEqual(eve.ctx.npcs[0].pos, [1.6, 0.6]);
  const home = makeCtx(['lumi'], { x: 1.6, z: 0.6, y: 0, speed: 2 });
  eve.G.area = 'nf_home';
  eve.steps.tick(0.05, home);
  assert.equal(eve.ctx.npcs.length, 0);
  assert.equal(home.npcs.length, 0);
  eve.G.area = 'bifrost';
  eve.steps.tick(0.05, eve.ctx);
  assert.deepEqual(ids(eve.ctx), ['lumi_eve']);
  eve.G.S.flags.rb_eve_done = 1;
  eve.steps.tick(0.05, eve.ctx);
  assert.deepEqual(ids(eve.ctx), []);

  const crown = stepsWorld({
    flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1, rb_aud_down: 1 },
    quests: {},
  }, 'frozen_rift', ['veyra'], { x: 0, z: 2, y: 0, speed: 2 });
  assert.equal(scriptStep(crown.G.S).beat, 'crown');
  crown.steps.tick(0.05, crown.ctx);
  assert.equal(crown.ctx.npcs[0].id, 'veyra_crown');
  assert.deepEqual(crown.ctx.npcs[0].pos, [0, -0.8]);
  crown.G.S.flags.breaker_end = 'crown';
  crown.steps.tick(0.05, crown.ctx);
  assert.deepEqual(ids(crown.ctx), []);

  const bare = stepsWorld({ flags: { rift_breaker: 1 }, quests: {} }, 'nf_home', [], { x: 0, z: 0, y: 0, speed: 2 });
  bare.steps.tick(0.05, bare.ctx);
  assert.deepEqual(ids(bare.ctx), []);

  const hub = installFinale({ S: { flags: {}, quests: {} }, toast() {}, save() {}, setQuest() {} });
  assert.equal(markerFor('veyra_mistmere', { flags: { fs_open: 1 }, quests: {} }), 'quest_mark');
  assert.equal(markerFor('veyra_mistmere', { flags: { fs_open: 1, switched_to_saver: 1 }, quests: {} }), null);
  assert.equal(markerFor('veyra_mistmere', { flags: { fs_open: 1 }, quests: { finale_siege: 1 } }), null);
  assert.equal(markerFor('veyra_school', { flags: { rift_breaker: 1 }, quests: {} }), 'quest_mark');
  assert.equal(markerFor('veyra_school', { flags: { rift_breaker: 1, rb_lessons: { rime_step: 1, hush_lance: 1, frost_veil: 1 } }, quests: {} }), null);
  assert.equal(markerFor('lumi_eve', { flags: { rift_breaker: 1, rb_keys_given: 1 }, quests: {} }), 'quest_mark');
  assert.equal(markerFor('lumi_eve', { flags: { switched_to_saver: 1, rb_eve_done: 1 }, quests: {} }), null);
  assert.equal(markerFor('veyra_crown', {
    flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1, rb_aud_down: 1 }, quests: {},
  }), 'quest_mark');
  assert.equal(markerFor('veyra_crown', { flags: { rift_breaker: 1, breaker_end: 'crown' }, quests: {} }), null);
  assert.equal(typeof hub.step, 'function');
  assert.equal(stepsWorld({ flags: { rift_breaker: 1 }, quests: {} }, 'town', [], { x: 0, z: 0, y: 0, speed: 2 }).steps.holdArena(), true);
  assert.equal(stepsWorld({ flags: {}, quests: {} }, 'town', [], { x: 0, z: 0, y: 0, speed: 2 }).steps.holdArena(), false);
});

test('defence waves count, name, bark, and advance into the turned ally', () => {
  const names = {
    ice_warden: ENEMIES.ice_warden.name,
    skeleton: ENEMIES.skeleton.name,
    skelmage: ENEMIES.skelmage.name,
    emberimp: ENEMIES.emberimp.name,
  };
  const flags = { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, companions: { hrefna: 1 }, alliance: ALL_BEFRIEND };
  const S = { flags, quests: {} };
  assert.equal(defenceWaves(S), 2);
  assert.equal(scriptStep(S).beat, 'defence');
  const player = { x: 0, z: 14, y: 0, speed: 2 };
  const w = stepsWorld(S, 'frozen_rift', ['ice_warden', 'skelmage', 'skeleton', 'emberimp', 'mushgolem', 'sapling'], player);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 0);
  player.z = 13;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 0);
  w.G.dlg = true;
  player.z = 10;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 0);
  w.G.dlg = null;
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 5);
  assert.equal(msgs(w.G)[0], 'Wave 1 of 2.');
  assert.equal(msgs(w.G).includes(MILITIA_BARK), false);
  const wave1 = w.spawns.slice();
  assert.deepEqual(wave1.map((e) => e.D.name), [
    'Guild fighter', 'Valkyrie-trained archer', 'Guild fighter', 'Valkyrie-trained archer', 'Fire elemental',
  ]);
  assert.deepEqual(wave1.map((e) => e.sp.role), ['ice_warden', 'skelmage', 'ice_warden', 'skelmage', 'emberimp']);
  for (const e of wave1) {
    assert.match(e.id, /^fs_/);
    assert.ok(e.sp.pos[1] >= 9 && e.sp.pos[1] <= 11);
    assert.notEqual(e.D, ENEMIES[e.sp.role]);
    assert.equal(e.D, e.sp.D);
  }
  kill(wave1);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.rb_wave, 1);
  assert.equal(w.G.S.flags.rb_waves_done, undefined);
  assert.equal(w.G.saves, 1);
  assert.equal(w.spawns.length, 5);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 10);
  const wave2 = w.spawns.slice(5);
  assert.deepEqual(wave2.map((e) => e.D.name), [
    'Guild fighter', 'Valkyrie-trained archer', 'Hearthmoor militia', 'Guild fighter', 'Fire elemental',
  ]);
  assert.deepEqual(wave2.map((e) => e.sp.role), ['ice_warden', 'skelmage', 'skeleton', 'ice_warden', 'emberimp']);
  assert.equal(msgs(w.G).filter((m) => m === 'Wave 2 of 2.').length, 1);
  assert.equal(msgs(w.G).filter((m) => m === MILITIA_BARK).length, 1);
  assert.ok(msgs(w.G).indexOf('Wave 2 of 2.') < msgs(w.G).indexOf(MILITIA_BARK));
  kill(wave2);
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.G.S.flags.rb_waves_done, 1);
  assert.equal(w.G.S.flags.rb_turned, 'hrefna');
  assert.equal(w.G.S.quests.rb_defence, 2);
  assert.equal(w.G.saves, 2);
  assert.equal(scriptStep(w.G.S).beat, 'aud');
  assert.ok(msgs(w.G).includes('Hrefna Frostveil crosses to Aud\'s side.'));
  assert.ok(msgs(w.G).includes(TURN_LINES.hrefna));
  w.steps.tick(0.05, w.ctx);
  assert.equal(w.spawns.length, 10);
  assert.equal(ENEMIES.ice_warden.name, names.ice_warden);
  assert.equal(ENEMIES.skeleton.name, names.skeleton);
  assert.equal(ENEMIES.skelmage.name, names.skelmage);
  assert.equal(ENEMIES.emberimp.name, names.emberimp);

  const cold = { ...ALL_BEFRIEND, muspelheim: 'conquer' };
  const quiet = stepsWorld({
    flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, alliance: cold, companions: { hrefna: 1 } },
    quests: {},
  }, 'frozen_rift', ['ice_warden', 'skelmage', 'skeleton', 'emberimp'], { x: 0, z: 10, y: 0, speed: 2 });
  assert.equal(defenceWaves(quiet.G.S), 2);
  quiet.steps.tick(0.05, quiet.ctx);
  assert.equal(quiet.spawns.length, 4);
  assert.equal(quiet.spawns.some((e) => e.D.name === 'Fire elemental'), false);
  assert.equal(quiet.spawns.some((e) => e.D.name === 'Hearthmoor militia'), false);

  const none = stepsWorld({
    flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1 },
    quests: {},
  }, 'frozen_rift', [], { x: 0, z: 10, y: 0, speed: 2 });
  none.steps.tick(1, none.ctx);
  assert.equal(none.spawns.length, 0);
  assert.equal(none.G.S.flags.rb_wave, undefined);
  assert.equal(none.G.saves, 0);

  const sporeName = 'Mushroom golem';
  ENEMIES.mushgolem = { name: sporeName, hp: 40, dmg: 8, speed: 1, reach: 1, windup: 0.4, cd: 1, aggro: 5, r: 0.3, push: 0.2 };
  try {
    const spore = stepsWorld({
      flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, alliance: { alfheim: 'befriend' } },
      quests: {},
    }, 'frozen_rift', ['ice_warden', 'skelmage', 'mushgolem'], { x: 0, z: 10, y: 0, speed: 2 });
    spore.steps.tick(0.05, spore.ctx);
    assert.equal(spore.spawns.some((e) => e.D.name === 'Spore thrower' && e.sp.role === 'mushgolem'), true);
    assert.equal(ENEMIES.mushgolem.name, sporeName);
    assert.notEqual(spore.spawns.find((e) => e.sp.role === 'mushgolem').D, ENEMIES.mushgolem);
  } finally {
    delete ENEMIES.mushgolem;
  }
});

test('flag-off guards: only finale_install.js imports finale_steps.js', () => {
  const stepsSrc = readFileSync(join(root, 'game/finale_steps.js'), 'utf8');
  assert.equal(stepsSrc.includes('finale_art'), false);
  assert.doesNotMatch(stepsSrc, /finale_fights/);
  assert.match(stepsSrc, /export function installSteps/);
  const bad = [];
  for (const dir of ['game', 'engine']) {
    for (const p of walkJs(join(root, dir))) {
      const name = basename(p);
      if (name === 'finale_install.js') continue;
      const text = readFileSync(p, 'utf8');
      if (text.includes('finale_steps')) bad.push(name);
    }
  }
  assert.deepEqual(bad, []);
  const install = readFileSync(join(root, 'game/finale_install.js'), 'utf8');
  assert.match(install, /from\s+['"]\.\/finale_steps\.js['"]/);
  assert.match(install, /fights\.tick\(dt, ctx\);\s*steps\.tick\(dt, ctx\);/);
  assert.match(install, /fights\.holdArena\(\) \|\| steps\.holdArena\(\)/);
});

test.after(() => {
  globalThis.fetch = prevFetch;
  if (prevImage === undefined) delete globalThis.Image;
  else globalThis.Image = prevImage;
});
