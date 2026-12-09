// Moss Ward (Growth II): spell numbers, Burrowmoss lessons, save-safe gr_iii, absorb + knit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three' || specifier.startsWith('three/')) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent('export default {};\nexport class Vector3 { set() { return this; } }\nexport class Color {}\n'),
        shortCircuit: true,
        format: 'module',
      };
    }
    return nextResolve(specifier, context);
  },
});

globalThis.window ??= globalThis;
globalThis.document ??= { getElementById: () => null, head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {} } }, createElement: () => ({ style: {}, appendChild() {}, classList: { add() {} } }) };
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.location ??= { search: '' };

const { SPELLS } = await import('../game/heroes.js');
const { SPELL_NAMES } = await import('../game/data.js');
await import('../game/muspelheim.js');
const { growthLesson } = await import('../game/vanaheim.js');
const { vhMarkerC } = await import('../game/vanaheim_c.js');
const { Combat } = await import('../game/combat.js');

const base = { flags: { alliance: { vanaheim: 'befriend' } }, quests: { vh_hex: 3 }, lv: 1, ranks: {} };
const save = (over) => ({ ...base, ...over, flags: { ...base.flags, ...(over.flags || {}) }, quests: { ...base.quests, ...(over.quests || {}) }, ranks: { ...base.ranks, ...(over.ranks || {}) } });

function teacher(S) {
  const learned = [];
  const g = {
    S, learned,
    learn(id) { learned.push(id); S.spells = S.spells || []; if (!S.spells.includes(id)) S.spells.push(id); },
    toast() {},
    save() {},
  };
  return g;
}

test('SPELLS.moss_ward matches the Growth II spec and the spell cycle keeps the id', () => {
  assert.deepEqual(SPELLS.moss_ward, { name: 'Moss Ward', cd: 16, t: 8, absorb: 30, heal: 12, kind: 'ward', own: 'ward', school: 'nature' });
  assert.equal(SPELL_NAMES.moss_ward, 'Moss Ward');
  assert.equal(SPELLS.flame_ward.take, 0.7);
  assert.equal(SPELLS.flame_ward.refl, 0.1);
  assert.equal(SPELLS.flame_ward.t, 8);
  assert.equal(SPELLS.flame_ward.cd, 16);
  const gameJs = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../game/game.js'), 'utf8');
  assert.match(gameJs, /EXTRA_SPELLS = \[[\s\S]*'moss_ward'/);
});

test('growthLesson withholds Moss Ward below Lv 5 and without Vine Grasp', () => {
  const early = growthLesson(save({ flags: { gr_i: 1 }, lv: 4 }));
  assert.equal(early, null);
  const noVine = growthLesson(save({ lv: 5 }));
  assert.match(noVine.pages[2], /Vine Grasp/);
  assert.equal(noVine.pages.some((p) => /Moss Ward/.test(p)), false);
  assert.equal(growthLesson(save({ flags: { alliance: { vanaheim: 'conquer' }, gr_i: 1 }, lv: 5 })), null);
  assert.equal(growthLesson(save({ flags: { gr_i: 1 }, quests: { vh_hex: 2 }, lv: 5 })), null);
});

test('at Lv 5 with gr_i, Burrowmoss teaches Moss Ward and sets gr_ii', () => {
  const S = save({ flags: { gr_i: 1 }, lv: 5, spells: ['vine_grasp'] });
  const lesson = growthLesson(S);
  assert.match(lesson.pages[0], /coin toss/);
  assert.match(lesson.pages[2], /Moss Ward/);
  assert.match(lesson.pages[2], /bloom shield/);
  const G = teacher(S);
  lesson.then(G);
  assert.equal(S.flags.gr_ii, 1);
  assert.equal(S.flags.gr_i, 1);
  assert.deepEqual(G.learned, ['moss_ward']);
  assert.ok(S.spells.includes('moss_ward'));
});

test('Moss Golem waits for gr_ii, then opens at Lv 10 and Embassy 2', () => {
  const only = growthLesson(save({ flags: { gr_i: 1 }, lv: 10, ranks: { embassy: 2 } }));
  assert.match(only.pages[2], /Moss Ward/);
  assert.equal(only.pages.some((p) => /Moss Golem/.test(p)), false);
  const ready = growthLesson(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 10, ranks: { embassy: 2 } }));
  assert.match(ready.pages[2], /Moss Golem/);
  const G = teacher(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 10, ranks: { embassy: 2 } }));
  ready.then(G);
  assert.equal(G.S.flags.gr_iii, 1);
  assert.deepEqual(G.learned, ['moss_golem']);
  assert.equal(growthLesson(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 10, ranks: { embassy: 1 } })), null);
  assert.equal(growthLesson(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 9, ranks: { embassy: 2 } })), null);
});

test('a save that already has the golem keeps it and can still learn Moss Ward', () => {
  const S = save({ flags: { gr_i: 1, gr_iii: 1 }, lv: 10, ranks: { embassy: 2 }, spells: ['vine_grasp', 'moss_golem'] });
  const lesson = growthLesson(S);
  assert.match(lesson.pages[2], /Moss Ward/);
  const G = teacher(S);
  lesson.then(G);
  assert.equal(S.flags.gr_iii, 1);
  assert.equal(S.flags.gr_ii, 1);
  assert.ok(S.spells.includes('moss_golem'));
  assert.ok(S.spells.includes('moss_ward'));
  assert.equal(growthLesson(S), null);
});

test('the warden mark follows the same gates as growthLesson', () => {
  const mark = (S) => vhMarkerC(S, 'warden');
  assert.equal(mark(save({ lv: 1 })), 'quest_mark');
  assert.equal(mark(save({ flags: { gr_i: 1 }, lv: 4 })), null);
  assert.equal(mark(save({ flags: { gr_i: 1 }, lv: 5 })), 'quest_mark');
  assert.equal(mark(save({ flags: { gr_i: 1 }, lv: 10, ranks: { embassy: 2 } })), 'quest_mark');
  assert.equal(mark(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 9, ranks: { embassy: 2 } })), null);
  assert.equal(mark(save({ flags: { gr_i: 1, gr_ii: 1 }, lv: 10, ranks: { embassy: 2 } })), 'quest_mark');
  assert.equal(mark(save({ flags: { gr_i: 1, gr_iii: 1 }, lv: 10, ranks: { embassy: 2 } })), 'quest_mark');
  assert.equal(mark(save({ flags: { gr_i: 1, gr_ii: 1, gr_iii: 1 }, lv: 12, ranks: { embassy: 2 } })), null);
});

function fighter(hp = 100) {
  const p = { x: 0, y: 0, z: 0, iframes: 0, facing: 'down', act: null, r: 0.4 };
  const G = { S: { hp, mode: 'adventurer', lv: 5, cls: 'seer', gear: {} }, audio: { sfx() {} }, downed: false, toast() {} };
  const c = Object.create(Combat.prototype);
  c.ctx = { player: p };
  c.G = G;
  c.godT = 0;
  c.skin = null;
  c.ward = null;
  c.runeAbs = 0;
  c.runeAbsT = 0;
  c.dmgShieldT = 0;
  c.layer = null;
  c.enemies = [];
  c.magma = [];
  c.motes = [];
  c.swarm = null;
  c.maxHp = () => 500;
  return c;
}

test('Moss Ward absorbs 30, then the rest of the second hit lands, with no NaN', () => {
  const c = fighter(100);
  c.ward = { t: 8, absorb: 30, healLeft: 12, healRate: 1.5, healAcc: 0 };
  assert.equal(c.hurtPlayer(20, {}), true);
  assert.equal(c.G.S.hp, 100);
  assert.equal(c.ward.absorb, 10);
  assert.equal(Number.isNaN(c.G.S.hp), false);
  assert.equal(Number.isNaN(c.ward.absorb), false);
  c.hurtPlayer(20, {});
  assert.equal(c.G.S.hp, 90);
  assert.equal(c.ward, null);
  assert.equal(Number.isNaN(c.G.S.hp), false);
});

test('Flame Ward still cuts fire damage and reflects, and Moss Ward does not', () => {
  const src = { fire: true, x: 0, z: 3 };
  const flame = fighter(200);
  flame.enemies = [{ a: src, state: 'chase', D: { element: 'fire' } }];
  flame.ward = { t: 8, take: 0.7, refl: 0.1 };
  flame.hurtPlayer(100, src);
  assert.equal(flame.G.S.hp, 130);
  assert.equal(flame.enemies[0].burn.left, 10);
  const moss = fighter(200);
  const src2 = { fire: true };
  moss.enemies = [{ a: src2, state: 'chase', D: { element: 'fire' } }];
  moss.ward = { t: 8, absorb: 30, healLeft: 12, healRate: 1.5, healAcc: 0 };
  moss.hurtPlayer(20, src2);
  assert.equal(moss.G.S.hp, 200);
  assert.equal(moss.enemies[0].burn, undefined);
  assert.equal(Number.isNaN(moss.ward.absorb), false);
});

test('Moss Ward knits 12 HP over 8 s and spawns nothing when the atlas has no row', () => {
  const c = fighter(40);
  const spawned = [];
  const glows = [];
  c.calSpawn = (name) => { spawned.push(name); return null; };
  c.ctx.effects = { meta: { effects: { rune_circle: {} } }, spawn: (name) => ({ name }), remove() {} };
  c.ctx.addGlow = (...a) => { glows.push(a); return { kill: false, pos: { set() {} } }; };
  c.ctx.hmfx = null;
  c.doWard(SPELLS.moss_ward);
  assert.deepEqual(spawned, ['moss_ward']);
  assert.equal(c.ward.f, null);
  assert.equal(c.ward.light, undefined);
  assert.equal(glows.length, 0);
  assert.equal(c.ward.absorb, 30);
  assert.equal(c.ward.healLeft, 12);
  assert.equal(c.ward.healRate, 1.5);
  for (let i = 0; i < 8; i++) c.updateCaldera(1, false);
  assert.equal(c.G.S.hp, 52);
  assert.equal(c.ward, null);
  const again = fighter(10);
  const fx = { remove() {} };
  let glowN = 0;
  again.calSpawn = (name) => { spawned.push(name); return [fx, { x: 0, y: 0, z: 0 }]; };
  again.ctx.effects = c.ctx.effects;
  again.ctx.addGlow = () => { glowN += 1; return { kill: false, pos: { set() {} } }; };
  again.doWard(SPELLS.flame_ward);
  assert.equal(again.ward.take, 0.7);
  assert.equal(again.ward.refl, 0.1);
  assert.equal(again.ward.absorb, undefined);
  assert.equal(glowN, 1);
  assert.ok(spawned.includes('flame_ward'));
  again.doWard(SPELLS.moss_ward);
  assert.equal(again.ward.absorb, 30);
  assert.equal(again.ward.take, undefined);
  assert.equal(again.ward.light, undefined);
  assert.equal(glowN, 1);
  assert.equal(again.ward.f[0], fx);
  assert.ok(spawned.includes('moss_ward'));
});

test('Moss Ward does not count as fire protection against the ember storm, Flame Ward still does', async () => {
  const { Muspelheim } = await import('../game/muspelheim.js');
  const mk = (ward) => { const m = Object.create(Muspelheim.prototype); m.G = { S: { inv: {}, flags: {} }, combat: { ward }, hollows: null }; m.teaT = 0; m.qs = () => new Map(); return m; };
  assert.equal(!!mk(null).fireRes(), false);
  assert.equal(!!mk({ t: 8, absorb: 30, healLeft: 12, healRate: 1.5 }).fireRes(), false);
  assert.equal(!!mk({ t: 8, take: 0.7, refl: 0.1 }).fireRes(), true);
});

test('Moss Ward art rows: the shell loops until the ward ends, moss_ward_end plays on break/expiry, moss_ward_hit on an absorbed hit', () => {
  const layer = (rows) => { const spawned = [], removed = []; return { spawned, removed, meta: { effects: Object.fromEntries(rows.map((r) => [r, {}])) },
    spawn(name, x, y, z) { const f = { name, x, y, z }; spawned.push(f); return f; }, remove(f) { removed.push(f.name); } }; };
  const mk = (rows) => {
    const c = fighter(40), L = layer(rows);
    c.calSpawn = (name, x, y, z, o) => (L.meta.effects[name] ? [L, L.spawn(name, x, y, z, o)] : null);
    c.doWard(SPELLS.moss_ward);
    return { c, L };
  };
  // atlas has all three rows
  let { c, L } = mk(['moss_ward', 'moss_ward_end', 'moss_ward_hit']);
  assert.deepEqual(L.spawned.map((f) => f.name), ['moss_ward']);
  c.hurtPlayer(10, {});   // absorbed in part: rim flash
  assert.deepEqual(L.spawned.map((f) => f.name), ['moss_ward', 'moss_ward_hit']);
  for (let i = 0; i < 9; i++) c.updateCaldera(1, false);   // expires
  assert.equal(c.ward, null);
  assert.deepEqual(L.spawned.map((f) => f.name), ['moss_ward', 'moss_ward_hit', 'moss_ward_end']);
  assert.equal(L.spawned[2].x, 0);   // end effect spawns where the shell is (the player)
  assert.deepEqual(L.removed, ['moss_ward']);
  // absorb used up early: break -> moss_ward_end
  ({ c, L } = mk(['moss_ward', 'moss_ward_end', 'moss_ward_hit']));
  c.hurtPlayer(20, {}); c.hurtPlayer(20, {});
  assert.equal(c.ward, null);
  assert.deepEqual(L.spawned.map((f) => f.name), ['moss_ward', 'moss_ward_hit', 'moss_ward_hit', 'moss_ward_end']);
  // atlas without the rows: nothing extra is spawned
  ({ c, L } = mk([]));
  assert.equal(c.ward.f, null);
  c.hurtPlayer(10, {});
  for (let i = 0; i < 9; i++) c.updateCaldera(1, false);
  assert.deepEqual(L.spawned, []);
});
