// Finale fights behind ?finale: defs, arena trigger, phases, kill resolution, Saver epilogue.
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
const { TALK, QUESTS, MARKER_HOOKS } = await import('../game/data.js');
const { ENEMIES } = await import('../game/heroes.js');
const { PORTALS } = await import('../game/niflheim.js');

function snap() {
  return { quests: Object.keys(QUESTS).sort(), talk: Object.keys(TALK).sort(), hooks: MARKER_HOOKS.length };
}
const before = snap();
const fightsMod = await import('../game/finale_fights.js');
const after = snap();
const { COMPANION_NAME, FINALE_ENEMIES, epilogueSlides } = await import('../game/finale.js');
const { BREAKER_ENEMIES, TURN_LINES, VEYRA_BETRAYED_PHASES, breakerEpilogue, scriptStep, turnAlly } = await import('../game/riftbreaker.js');
const { installFinale } = await import('../game/finale_install.js');
const { FIGHT_DEFS, PLATE_FIRST, WARDEN_FRAME, installFights, showEpilogueSequence } = fightsMod;

assert.deepEqual(after, before, 'importing finale_fights.js touches shared tables');
assert.equal(ENEMIES.rift_warden, undefined);
assert.equal(ENEMIES.aud, undefined);
assert.equal(ENEMIES.veyra_betrayed, undefined);

const prevFetch = globalThis.fetch;
const prevImage = globalThis.Image;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ frame: [1, 1], anims: {}, roles: {} }) });
globalThis.Image = class {
  set src(v) { this._src = v; if (this.onload) this.onload(); }
  get src() { return this._src; }
};

function fakeDoc(w, h) {
  const listeners = {};
  function make(tag) {
    return {
      tag, style: {}, children: [], parentNode: null, _on: {},
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      removeChild(child) {
        const i = this.children.indexOf(child);
        if (i >= 0) this.children.splice(i, 1);
        child.parentNode = null;
      },
      addEventListener(type, fn) { this._on[type] = fn; },
      set src(v) { this._src = v; }, get src() { return this._src; },
      set width(v) { this._w = v; }, get width() { return this._w; },
      set height(v) { this._h = v; }, get height() { return this._h; },
      set alt(v) { this._alt = v; },
      set textContent(v) { this._text = v; }, get textContent() { return this._text; },
    };
  }
  const body = make('body');
  return {
    body,
    documentElement: { clientWidth: w, clientHeight: h },
    defaultView: { innerWidth: w, innerHeight: h },
    createElement: (tag) => make(tag),
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) {
      const list = listeners[type] || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    listeners,
  };
}

function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}
async function flush() {
  for (let i = 0; i < 6; i++) await settle();
}

const wardenSave = () => ({ flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} });
const audSave = () => ({ flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1 }, quests: {} });
const betrayedSave = () => ({ flags: { rift_breaker: 1, breaker_end: 'betray', rb_pending: 'veyra_betrayed' }, quests: {} });
const freshSave = () => ({ flags: {}, quests: {} });

function world(S) {
  if (!S.flags) S.flags = {};
  if (!S.quests) S.quests = {};
  const actors = {
    meta: { roles: {} },
    addSheet() {},
    sheetOf(role) {
      const sheet = actors.meta.roles[role] && actors.meta.roles[role].sheet;
      if (!sheet) return null;
      const row = role.endsWith('p3') ? 8 : role.endsWith('p2') ? 4 : 0;
      return { S: sheet, role: { row, anims: ['idle', 'walk', 'attack', 'die'] } };
    },
  };
  const spawns = [];
  const strikes = [];
  const G = {
    S, spawns, strikes, toasts: [], saves: 0, area: 'frozen_rift',
    nifl: { area: 'frozen_rift', strike(...args) { strikes.push(args); } },
  };
  G.toast = (m, t) => { G.toasts.push({ m, t }); };
  G.setQuest = (id, stage) => { S.quests[id] = stage; };
  G.save = () => { G.saves += 1; };
  G.combat = {
    spawnEnemy(sp, poof) {
      const D = sp.D || ENEMIES[sp.def || sp.role];
      const sheet = actors.meta.roles[sp.role] && actors.meta.roles[sp.role].sheet;
      const e = {
        a: { id: sp.id, role: sp.role, S: sheet, x: sp.pos[0], z: sp.pos[1], y: 0, roleRow: 0, anims: ['idle', 'walk'] },
        D, sp, id: sp.id, hp: D ? D.hp : 0, state: 'idle',
      };
      spawns.push({ sp, poof, e });
      return e;
    },
  };
  const ctx = { actors, player: { x: 0, z: 0, y: 0 } };
  const fights = installFights(G);
  return { G, ctx, fights, spawns, strikes };
}

function phaseAt(def, hp) {
  const fr = hp / def.hp;
  return 1 + def.phases.filter((t) => fr < t).length;
}

test('FIGHT_DEFS match the story enemies', () => {
  const rows = [
    ['rift_warden', FINALE_ENEMIES.rift_warden, { dmg: 26, speed: 0.9, reach: 5.0, xp: 1000, glow: '#a6ecff', hp: 2200 }],
    ['aud', BREAKER_ENEMIES.aud, { dmg: 24, speed: 0.9, reach: 5.2, xp: 1100, glow: '#5ab4f0', hp: 2640 }],
    ['veyra_betrayed', BREAKER_ENEMIES.veyra_betrayed, { dmg: 30, speed: 1.0, reach: 5.4, xp: 1400, glow: '#3fb8ff', hp: 3080 }],
  ];
  for (const [id, story, stats] of rows) {
    const def = FIGHT_DEFS[id];
    assert.equal(def.name, story.name);
    assert.equal(def.scale, story.scale);
    assert.equal(def.plate, true);
    assert.equal(def.element, story.element);
    assert.equal(def.framed, true);
    assert.equal(def.boss, true);
    assert.equal(def.heavy, true);
    assert.equal(def.push, 0.05);
    assert.equal(def.r, 1.8);
    assert.equal(def.aggro, 14);
    assert.equal(def.respawn, 1e9);
    assert.equal(def.windup, 0.9);
    assert.equal(def.cd, 2.4);
    assert.equal(def.hp, stats.hp);
    assert.equal(def.hp, Math.round(story.hpMul * 220));
    assert.equal(def.dmg, stats.dmg);
    assert.equal(def.speed, stats.speed);
    assert.equal(def.reach, stats.reach);
    assert.equal(def.xp, stats.xp);
    assert.equal(def.glow, stats.glow);
    assert.deepEqual(def.phases, story.breaks);
    assert.equal(def.phases.length + 1, story.phases);
    assert.equal(phaseAt(def, def.hp), 1);
    assert.equal(phaseAt(def, def.hp * def.phases[0]), 1);
    assert.equal(phaseAt(def, def.hp * def.phases[0] - 1), 2);
    assert.equal(phaseAt(def, def.hp * def.phases[1]), 2);
    assert.equal(phaseAt(def, def.hp * def.phases[1] - 1), 3);
  }
});

test('installFights registers each def into ENEMIES once', () => {
  const first = installFights({ S: freshSave() });
  assert.equal(ENEMIES.rift_warden, FIGHT_DEFS.rift_warden);
  assert.equal(ENEMIES.aud, FIGHT_DEFS.aud);
  assert.equal(ENEMIES.veyra_betrayed, FIGHT_DEFS.veyra_betrayed);
  assert.equal(ENEMIES.rift_warden.xp, 1000);
  const marker = { hp: 1 };
  ENEMIES.rift_warden = marker;
  try {
    const second = installFights({ S: freshSave() });
    assert.equal(ENEMIES.rift_warden, marker);
    assert.notEqual(first, second);
    assert.equal(typeof second.start, 'function');
    assert.equal(typeof second.active, 'function');
    assert.equal(typeof second.holdArena, 'function');
    assert.equal(typeof second.tick, 'function');
    assert.equal(typeof second.done, 'function');
  } finally {
    ENEMIES.rift_warden = FIGHT_DEFS.rift_warden;
  }
});

test('installFinale exposes fights, holdArena and tick', async () => {
  const w = world(wardenSave());
  const api = installFinale(w.G);
  assert.equal(w.G.finale, api);
  assert.equal(api.fights.holdArena(), true);
  assert.equal(api.holdArena(), true);
  api.tick(0.016, w.ctx);
  await flush();
  assert.equal(w.spawns.length, 1);
  assert.equal(w.spawns[0].sp.id, 'fin_rift_warden');
  w.G.finale.tick(0.016, w.ctx);
  await flush();
  assert.equal(w.spawns.length, 1);
});

async function begin(w) {
  w.fights.tick(0.016, w.ctx);
  await flush();
  return w.spawns[0] && w.spawns[0].e;
}

test('the rift line starts the encounter for the current step, and only that step', async () => {
  const cases = [
    [wardenSave, 'rift_warden', 'warden', 'None pass the Rift.'],
    [audSave, 'aud', 'aud', 'I checked your sword at the Armed Crossing. I should have kept it.'],
    [betrayedSave, 'veyra_betrayed', 'fight', 'I taught you that. Did you think I wouldn\'t remember?'],
  ];
  for (const [make, enc, beat, line] of cases) {
    const S = make();
    const step = scriptStep(S);
    assert.equal(step.beat, beat);
    assert.equal(step.encounter, enc);
    const w = world(S);
    assert.equal(w.fights.active(), false);
    const e = await begin(w);
    assert.ok(e);
    assert.equal(w.spawns.length, 1);
    assert.equal(w.spawns[0].poof, true);
    const sp = w.spawns[0].sp;
    assert.equal(sp.id, 'fin_' + enc);
    assert.equal(sp.role, enc);
    assert.equal(sp.def, enc);
    assert.equal(sp.once, true);
    assert.equal(sp.noRespawn, true);
    assert.notEqual(sp.D, ENEMIES[enc]);
    assert.equal(e.D, sp.D);
    assert.notEqual(sp.D.phases, ENEMIES[enc].phases);
    assert.deepEqual(sp.D.phases, ENEMIES[enc].phases);
    if (enc === 'rift_warden') {
      assert.deepEqual(sp.pos, [0, WARDEN_FRAME.z]);
      assert.equal(sp.D.frameLift, WARDEN_FRAME.lift);
      assert.equal(sp.D.framePull, WARDEN_FRAME.pull);
      assert.deepEqual(WARDEN_FRAME, { lift: 6, pull: 2.6, z: 1.5 });
    } else {
      assert.deepEqual(sp.pos, [0, -0.8]);
      assert.equal(sp.D.frameLift, undefined);
    }
    assert.equal(e.state, 'chase');
    assert.equal(typeof e.onKill, 'function');
    assert.deepEqual(w.G.toasts[0], { m: line, t: 3 });
    assert.equal(w.fights.active(), true);
    assert.equal(w.fights.holdArena(), true);
    w.fights.tick(0.016, w.ctx);
    await flush();
    assert.equal(w.spawns.length, 1);
  }

  const fresh = world(freshSave());
  await begin(fresh);
  assert.equal(fresh.spawns.length, 0);
  assert.equal(fresh.fights.holdArena(), false);

  const far = world(wardenSave());
  far.ctx.player.z = 8.6;
  await begin(far);
  assert.equal(far.spawns.length, 0);
  far.ctx.player.z = 8.599;
  await begin(far);
  assert.equal(far.spawns.length, 1);

  const elsewhere = world(wardenSave());
  elsewhere.G.area = 'niflheim';
  elsewhere.G.nifl.area = 'niflheim';
  await begin(elsewhere);
  assert.equal(elsewhere.spawns.length, 0);

  const viaNifl = world(audSave());
  viaNifl.G.area = '';
  viaNifl.G.nifl.area = 'frozen_rift';
  await begin(viaNifl);
  assert.equal(viaNifl.spawns.length, 1);
  assert.equal(viaNifl.spawns[0].sp.def, 'aud');

  for (const flag of ['dlg', 'busy', 'title', 'pause']) {
    const blocked = world(betrayedSave());
    blocked.G[flag] = flag === 'dlg' ? { id: 'x' } : true;
    await begin(blocked);
    assert.equal(blocked.spawns.length, 0, flag);
  }
});

test('holdArena tracks the fight, the cooldown, the breaker path, and a plain save', async () => {
  const plain = world(freshSave());
  plain.ctx.player.z = 0;
  plain.fights.tick(1, plain.ctx);
  assert.equal(plain.fights.holdArena(), false);

  const warden = world(wardenSave());
  warden.G.area = 'plaza';
  warden.G.nifl.area = 'plaza';
  assert.equal(warden.fights.holdArena(), true);
  assert.equal(warden.fights.active(), false);

  const early = world({ flags: { rift_breaker: 1 }, quests: {} });
  assert.equal(scriptStep(early.G.S).beat, 'school');
  assert.equal(early.fights.holdArena(), true);
  await begin(early);
  assert.equal(early.spawns.length, 0);

  const fought = world(wardenSave());
  const e = await begin(fought);
  assert.equal(fought.fights.holdArena(), true);
  e.onKill(e);
  e.onKill(e);
  assert.equal(fought.fights.active(), false);
  assert.equal(fought.fights.done('rift_warden'), true);
  assert.equal(fought.fights.holdArena(), true);
  fought.fights.tick(3, fought.ctx);
  assert.equal(fought.fights.holdArena(), true);
  fought.fights.tick(3, fought.ctx);
  assert.equal(fought.fights.holdArena(), false);
  assert.equal(fought.spawns.length, 1);

  const breaker = world(audSave());
  const aud = await begin(breaker);
  aud.onKill(aud);
  breaker.fights.tick(6, breaker.ctx);
  assert.equal(breaker.fights.holdArena(), true);
});

const STRIKE = {
  rift_warden: [
    { every: 5, kind: 'ring', dmg: 22, delay: 1.0, r: 1.6, line: 'None pass the Rift.', arena: null, role: 'rift_warden' },
    { every: 4, kind: 'beam', dmg: 26, delay: 1.5, r: 1.4, line: 'None... pass...', arena: 'The landing breaks into 3 floating ice islands.', role: 'rift_warden_p2' },
    { every: 0, kind: null, line: 'I was... a bridge. For everyone.', arena: 'The Rift colour comes back to the landing, one band at a time.', role: 'rift_warden_p3' },
  ],
  aud: [
    { every: 5, kind: 'ring', dmg: 22, delay: 1.0, r: 1.6, line: 'I checked your sword at the Armed Crossing. I should have kept it.', arena: null, role: 'aud' },
    { every: 4, kind: 'ring', dmg: 22, delay: 1.0, r: 1.6, line: 'Hearthmoor! To me!', arena: 'Lanterns from Hearthmoor are set around the rim; they melt your ice walls.', role: 'aud' },
    { every: 4, kind: 'beam', dmg: 26, delay: 1.5, r: 1.4, line: 'I\'m not angry. I\'m tired. Come on, then.', arena: 'If the turned ally still stands, they fight beside her.', role: 'aud_p3' },
  ],
  veyra_betrayed: [
    { every: 5, kind: 'ring', dmg: 22, delay: 1.0, r: 1.6, line: 'I taught you that. Did you think I wouldn\'t remember?', arena: null, role: 'veyra_betrayed' },
    { every: 4, kind: 'beam', dmg: 26, delay: 1.5, r: 1.4, line: 'Everyone uses me up. You too. Of course you too.', arena: 'The portals freeze one by one; thaw them by standing on runes for 3 s.', role: 'veyra_betrayed_p2' },
    { every: 0, kind: null, line: 'Eira. I\'m sorry. I tried.', arena: 'The aurora goes from red to white; snow falls straight down.', role: 'veyra_betrayed_p3' },
  ],
};

test('phase changes swap the sheet and toast the line and the arena', async () => {
  const saves = { rift_warden: wardenSave, aud: audSave, veyra_betrayed: betrayedSave };
  for (const enc of Object.keys(STRIKE)) {
    const w = world(saves[enc]());
    const e = await begin(w);
    const plan = STRIKE[enc];
    const breaks = FIGHT_DEFS[enc].phases;
    assert.equal(e.a.role, plan[0].role);
    assert.deepEqual(e.a.anims, ['idle', 'walk']);
    w.fights.tick(plan[0].every, w.ctx);
    assert.deepEqual(w.strikes.at(-1), [plan[0].kind, 0, 0, plan[0].dmg, plan[0].delay, plan[0].r]);

    for (let ph = 2; ph <= 3; ph++) {
      const beforeStrikes = w.strikes.length;
      const beforeToasts = w.G.toasts.length;
      e.hp = e.D.hp * breaks[ph - 2];
      w.fights.tick(0.05, w.ctx);
      assert.equal(e.a.role, plan[ph - 2].role, enc + ' stays through ' + breaks[ph - 2]);
      assert.equal(w.strikes.length, beforeStrikes);
      e.hp = e.D.hp * breaks[ph - 2] - 1;
      w.fights.tick(0.05, w.ctx);
      assert.equal(e.a.role, plan[ph - 1].role, enc + ' phase ' + ph);
      assert.ok(e.a.anims.includes('attack'));
      const added = w.G.toasts.slice(beforeToasts).map((t) => t.m);
      const want = [plan[ph - 1].line];
      if (plan[ph - 1].arena) want.push(plan[ph - 1].arena);
      assert.deepEqual(added, want, enc + ' phase ' + ph);
      assert.equal(w.strikes.length, beforeStrikes);
      if (plan[ph - 1].kind) {
        w.fights.tick(plan[ph - 1].every, w.ctx);
        assert.deepEqual(w.strikes.at(-1), [plan[ph - 1].kind, 0, 0, plan[ph - 1].dmg, plan[ph - 1].delay, plan[ph - 1].r]);
      } else {
        w.fights.tick(20, w.ctx);
        assert.equal(w.strikes.length, beforeStrikes);
      }
    }
  }

  const quiet = world(wardenSave());
  quiet.G.nifl = {};
  const boss = await begin(quiet);
  assert.doesNotThrow(() => quiet.fights.tick(5, quiet.ctx));
  boss.a.x = 0;
  quiet.ctx.player.z = 40;
  quiet.G.nifl = { strike(...args) { quiet.strikes.push(args); } };
  quiet.fights.tick(5, quiet.ctx);
  assert.equal(quiet.strikes.length, 0);
  quiet.ctx.player.z = 0;
  quiet.fights.tick(0.05, quiet.ctx);
  assert.equal(quiet.strikes.length, 1);
});

test('a kill resolves the encounter and toasts the dies line', async () => {
  const warden = world(wardenSave());
  const e = await begin(warden);
  e.onKill(e);
  assert.equal(warden.G.S.flags.warden_remembered, 1);
  assert.equal(warden.G.S.quests.finale_climb, 3);
  assert.equal(warden.G.S.quests.finale, 1);
  assert.deepEqual(warden.G.toasts.map((t) => t.m), ['None pass the Rift.', 'Keep it open.', 'The Warden remembers.']);
  assert.equal(scriptStep(warden.G.S).beat, 'veyra');

  const aud = world(audSave());
  const a = await begin(aud);
  a.onKill(a);
  assert.equal(aud.G.S.flags.rb_aud_down, 1);
  assert.equal(aud.G.S.quests.rb_defence, 3);
  assert.equal(aud.G.toasts.at(-1).m, 'Look after them. Somebody has to.');
  assert.equal(aud.G.toasts.some((t) => t.m === 'The Warden remembers.'), false);
  assert.equal(scriptStep(aud.G.S).beat, 'crown');

  const betrayed = world(betrayedSave());
  const v = await begin(betrayed);
  v.onKill(v);
  assert.equal(betrayed.G.S.flags.rb_betray_done, 1);
  assert.equal(betrayed.G.S.flags.rb_pending, 0);
  assert.equal(betrayed.G.toasts.at(-1).m, 'Hold it, then. It\'s heavier than it looks.');
  assert.equal(scriptStep(betrayed.G.S).beat, 'epilogue');
  assert.equal(scriptStep(betrayed.G.S).end, 'betray');
});

function closeTop(doc) {
  const el = doc.body.children[0];
  assert.ok(el);
  el._on.click();
}

test('showEpilogueSequence puts the plate first, then each slide, then finishEnding', () => {
  assert.equal(PLATE_FIRST, true);
  const doc = fakeDoc(800, 600);
  const S = { flags: { veyra_redeemed: 1, alliance: { alfheim: 'befriend' } }, quests: {} };
  const slides = epilogueSlides(S);
  const order = [];
  const G = { S, toast(m) { order.push(m); } };
  showEpilogueSequence(G, S, { doc, onDone() { order.push('done'); } });
  const plate = doc.body.children[0];
  assert.equal(plate.children[0].tag, 'img');
  assert.equal(plate.style.background, '#000');
  assert.ok(Number(plate.style.zIndex) >= 50);
  plate._on.click();
  assert.equal(doc.body.children[0].children[0].tag, 'p');
  assert.equal(doc.body.children[0].children[0].textContent, slides[0]);
  assert.equal(doc.body.children[0].style.background, '#000');
  assert.equal(doc.body.children[0].style.display, 'flex');
  assert.equal(doc.body.children[0].children[0].style.color, '#f4ead0');
  assert.equal(doc.body.children[0].children[0].style.textAlign, 'center');
  doc.listeners.keydown[0]({ key: 'Enter' });
  assert.equal(doc.body.children[0].children[0].textContent, slides[1]);
  doc.body.children[0]._on.touchend();
  assert.equal(doc.body.children[0].children[0].textContent, slides[2]);
  doc.listeners.keydown[0]({ key: 'Escape' });
  for (let i = 3; i < slides.length; i++) {
    assert.equal(doc.body.children[0].children[0].textContent, slides[i]);
    closeTop(doc);
  }
  assert.equal(doc.body.children.length, 0);
  assert.equal(S.unlock.riftborn, 1);
  assert.deepEqual(order, ['Riftborn unlocked', 'done']);
});

test('the Saver epilogue plays once for redeemed and defeated, and stays quiet mid-game', () => {
  function play(flags) {
    const doc = fakeDoc(900, 700);
    globalThis.document = doc;
    const S = { flags: { ...flags }, quests: {} };
    const G = { S, area: 'plaza', toasts: [], saves: 0 };
    G.toast = (m, t) => { G.toasts.push({ m, t }); };
    G.save = () => { G.saves += 1; };
    const fights = installFights(G);
    const ctx = { player: { x: 0, z: 0 } };
    fights.tick(2, ctx);
    assert.equal(S.flags.finale_epilogue_seen, undefined);
    assert.equal(doc.body.children.length, 0);
    fights.tick(1, ctx);
    assert.equal(S.flags.finale_epilogue_seen, 1);
    assert.equal(G.saves, 1);
    assert.equal(doc.body.children[0].children[0].tag, 'img');
    fights.tick(5, ctx);
    assert.equal(doc.body.children.length, 1);
    assert.equal(G.saves, 1);
    const slides = epilogueSlides(S);
    closeTop(doc);
    for (let i = 0; i < slides.length; i++) {
      assert.equal(doc.body.children[0].children[0].textContent, slides[i]);
      closeTop(doc);
    }
    assert.equal(S.unlock.riftborn, 1);
    fights.tick(4, ctx);
    assert.equal(doc.body.children.length, 0);
    return { S, G, fights, ctx, doc };
  }

  play({ veyra_redeemed: 1 });
  play({ veyra_defeated: 1 });

  const seen = { flags: { veyra_redeemed: 1, finale_epilogue_seen: 1 }, quests: {} };
  const again = installFights({ S: seen, area: 'frozen_rift', toast() {}, save() { throw new Error('saved twice'); } });
  const doc = fakeDoc(800, 600);
  globalThis.document = doc;
  again.tick(10, { player: { x: 0, z: 0 } });
  assert.equal(doc.body.children.length, 0);
  assert.equal(seen.unlock, undefined);

  for (const flags of [
    {},
    { fallen_ally: 'halla', climb_at: 1 },
  ]) {
    const quiet = fakeDoc(800, 600);
    globalThis.document = quiet;
    const S = { flags: { ...flags }, quests: {} };
    const G = { S, toast() {}, save() { G.saved = 1; } };
    installFights(G).tick(10, { player: { x: 0, z: 0 } });
    assert.equal(S.flags.finale_epilogue_seen, undefined);
    assert.equal(S.unlock, undefined);
    assert.equal(G.saved, undefined);
    assert.equal(quiet.body.children.length, 0);
  }

  const waited = { flags: { veyra_defeated: 1 }, quests: {} };
  const host = { S: waited, dlg: { id: 'shop' }, toast() {}, saves: 0, save() { host.saves += 1; } };
  const hold = installFights(host);
  const overlay = fakeDoc(800, 600);
  globalThis.document = overlay;
  hold.tick(2, { player: { z: 0 } });
  hold.tick(5, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, undefined);
  host.dlg = null;
  host.busy = true;
  hold.tick(3, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, undefined);
  host.busy = false;
  hold.tick(2, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, undefined);
  hold.tick(1, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, 1);
  assert.equal(host.saves, 1);
  assert.equal(overlay.body.children.length, 1);
});

function walkJs(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkJs(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

function dress(w, roles) {
  const meta = w.ctx.actors.meta;
  for (const role of roles) meta.roles[role] = { sheet: 'sheet' };
  w.ctx.glows = [];
  w.ctx.npcs = [];
  w.ctx.heightAt = () => 1;
  w.ctx.addGlow = (x, y, z, opt) => {
    const g = { x, y, z, color: opt && opt.color, intensity: opt && opt.intensity, range: opt && opt.range, kill: false };
    w.ctx.glows.push(g);
    return g;
  };
  w.ctx.addNpc = (spec) => {
    const pos = spec.pos || [0, 0];
    const a = {
      id: spec.id, role: spec.role, name: spec.name, pos: pos.slice(), behavior: spec.behavior,
      x: pos[0], z: pos[1], y: 0, removed: false,
    };
    w.ctx.npcs.push(a);
    return a;
  };
  w.ctx.removeNpc = (a) => {
    if (!a) return;
    a.removed = true;
    const i = w.ctx.npcs.indexOf(a);
    if (i >= 0) w.ctx.npcs.splice(i, 1);
  };
  w.ctx.npc = (id) => w.ctx.npcs.find((n) => n && n.id === id && !n.removed) || null;
  w.fx = [];
  w.G.nifl.fxAt = (ctx, name, x, y, z, o) => { w.fx.push({ name, x, y, z, o }); };
}

function foeSpawns(w) {
  return w.spawns.map((row) => row.e);
}

test('Aud plants a lane, musters a capped militia, and staggers once when the shield is kicked', async () => {
  const audSpeed = ENEMIES.aud.speed;
  const skeletonName = ENEMIES.skeleton.name;
  const w = world(audSave());
  dress(w, ['skeleton', 'hrefna']);
  w.G.S.flags.rb_turned = 'hrefna';
  w.ctx.player.x = 0;
  w.ctx.player.z = 4;
  const e = await begin(w);
  w.fights.tick(6, w.ctx);
  const lane = w.strikes.filter((s) => s[0] === 'ring' && s[5] === 1.2 && s[4] === 1.0 && s[3] === 18);
  assert.equal(lane.length, 4);
  assert.deepEqual(lane[3], ['ring', 0, 4, 18, 1.0, 1.2]);
  assert.equal(e.a.x, 0);
  assert.equal(e.a.z, 4);
  const plant = w.ctx.glows.filter((g) => g.color === '#5ab4f0' && !g.kill);
  assert.equal(plant.length, 1);
  assert.equal(w.strikes.at(-1)[5], 1.6);

  e.a.x = 0;
  e.a.z = -0.8;
  e.hp = e.D.hp * 0.65 - 1;
  w.fights.tick(0.05, w.ctx);
  const lanterns = w.ctx.glows.filter((g) => g.color === '#ffb24a');
  assert.equal(lanterns.length, 6);
  for (const g of lanterns) {
    assert.ok(Math.abs(Math.hypot(g.x - 0, g.z - (-0.8)) - 6) < 1e-6);
    assert.equal(g.y, 2.5);
  }
  w.fights.tick(12, w.ctx);
  const militia = foeSpawns(w).filter((foe) => foe.kind === 'militia');
  assert.equal(militia.length, 3);
  for (const foe of militia) {
    assert.equal(foe.D.name, 'Hearthmoor militia');
    assert.equal(foe.sp.role, 'skeleton');
    assert.match(foe.id, /^fs_mil/);
    assert.notEqual(foe.D, ENEMIES.skeleton);
  }
  const horn = w.strikes.filter((s) => s[5] === 3 && s[4] === 1.2);
  assert.ok(horn.length >= 1);
  assert.equal(horn[0][0], 'ring');
  assert.equal(horn[0][1], e.a.x);
  assert.equal(horn[0][2], e.a.z);
  w.fights.tick(12, w.ctx);
  assert.equal(foeSpawns(w).filter((foe) => foe.kind === 'militia' && foe.state !== 'dead' && foe.state !== 'gone').length, 3);
  for (const foe of militia) foe.state = 'dead';
  w.fights.tick(12, w.ctx);
  assert.equal(foeSpawns(w).filter((foe) => foe.kind === 'militia' && foe.state !== 'dead' && foe.state !== 'gone').length, 3);

  w.ctx.player.x = 30;
  w.ctx.player.z = 30;
  const speedSnap = ENEMIES.aud.speed;
  e.hp = e.D.hp * 0.3 - 1;
  const beforeKick = w.G.toasts.length;
  w.fights.tick(0.05, w.ctx);
  assert.equal(e.D.speed, audSpeed * 1.3);
  assert.equal(ENEMIES.aud.speed, speedSnap);
  assert.equal(FIGHT_DEFS.aud.speed, audSpeed);
  assert.equal(w.G.toasts.slice(beforeKick).some((t) => t.m === 'You kick the shield back. She staggers.'), false);
  const turned = foeSpawns(w).find((foe) => foe.id === 'fs_turned');
  assert.ok(turned);
  assert.equal(turned.sp.role, 'hrefna');
  assert.equal(turned.D.name, COMPANION_NAME.hrefna);
  assert.notEqual(turned.D, ENEMIES.skeleton);
  assert.deepEqual(turned.sp.pos, [1.5, -0.4]);
  assert.equal(w.G.toasts.some((t) => t.m === TURN_LINES.hrefna), false);
  w.ctx.player.x = 0;
  w.ctx.player.z = -0.8;
  w.fights.tick(0.05, w.ctx);
  assert.equal(e.frozenT >= 2, true);
  assert.equal(e.rootT >= 2, true);
  assert.equal(e.state, 'idle');
  assert.equal(e.t, 0);
  assert.equal(w.G.toasts.filter((t) => t.m === 'You kick the shield back. She staggers.').length, 1);
  w.fights.tick(0.05, w.ctx);
  assert.equal(w.G.toasts.filter((t) => t.m === 'You kick the shield back. She staggers.').length, 1);
  assert.equal(ENEMIES.skeleton.name, skeletonName);

  const missed = world({ flags: { ...audSave().flags, rb_turned: 'lumi' }, quests: {} });
  dress(missed, ['skeleton']);
  const aud2 = await begin(missed);
  aud2.hp = aud2.D.hp * 0.3 - 1;
  missed.fights.tick(0.05, missed.ctx);
  assert.equal(missed.G.toasts.some((t) => t.m === TURN_LINES.lumi), true);
  assert.equal(foeSpawns(missed).some((foe) => foe.id === 'fs_turned'), false);

  const floating = w.ctx.glows.slice();
  const adds = foeSpawns(w).filter((foe) => foe.kind === 'militia' || foe.id === 'fs_turned');
  w.G.area = 'town';
  w.G.nifl.area = 'town';
  const spawned = w.spawns.length;
  w.fights.tick(12, w.ctx);
  for (const g of floating) assert.equal(g.kill, true);
  for (const foe of adds) assert.equal(foe.state, 'gone');
  assert.equal(w.spawns.length, spawned);
  assert.equal(ENEMIES.aud.speed, audSpeed);
});

test('Lumi as the turned ally never stands or fights at Aud\'s side, even when her sprite is in the atlas (Story Dec 9; canon: she won\'t fight you)', async () => {
  const w = world({ flags: { ...audSave().flags, rb_turned: 'lumi' }, quests: {} });
  dress(w, ['skeleton', 'lumi']);
  const aud = await begin(w);
  aud.hp = aud.D.hp * 0.3 - 1;
  w.fights.tick(0.05, w.ctx);
  assert.equal(foeSpawns(w).some((foe) => foe.id === 'fs_turned' || (foe.sp && foe.sp.role === 'lumi')), false);
  assert.equal(w.G.toasts.some((t) => t.m === TURN_LINES.lumi), true);
  const G = { S: { flags: { companions: { lumi: 1 } } }, toasts: [], toast(m) { this.toasts.push(m); } };
  assert.equal(turnAlly(G), 'lumi');
  assert.equal(G.toasts.some((m) => /crosses to Aud's side/.test(m)), false);
});

test('Veyra Betrayed steps behind you, freezes portals, and is shielded only while the ghost-light is up', async () => {
  const wraithName = ENEMIES.frost_wraith.name;
  const w = world(betrayedSave());
  dress(w, ['veyra_clone', 'frost_wraith']);
  const e = await begin(w);
  assert.equal(w.ctx.npcs.length, 2);
  assert.deepEqual(w.ctx.npcs.map((n) => n.id), ['fs_clone0', 'fs_clone1']);
  assert.equal(w.ctx.npcs[0].role, 'veyra_clone');
  assert.equal(w.ctx.npcs[0].name, 'Mist clone');
  e.a.x = 0;
  e.a.z = -0.8;
  w.ctx.player.x = 0;
  w.ctx.player.z = 0;
  w.fights.tick(7, w.ctx);
  assert.equal(e.a.x, 0);
  assert.equal(e.a.z, 2);
  assert.deepEqual(w.strikes.find((s) => s[5] === 0.8), ['ring', 0, 2, 14, 0.8, 0.8]);
  assert.ok(w.strikes.some((s) => s[0] === 'beam' && s[4] === 1.2 && s[5] === 1.0));

  e.hp = e.D.hp * 0.6 - 1;
  w.fights.tick(0.05, w.ctx);
  assert.equal(w.ctx.npcs.length, 0);
  assert.equal(w.fx.filter((f) => f.name === 'mist_clone_puff').length, 2);
  assert.equal(w.fx.some((f) => f.name === 'portal_freeze'), false);
  w.ctx.player.x = 20;
  w.ctx.player.z = 20;
  w.fights.tick(5, w.ctx);
  assert.equal(w.fx.filter((f) => f.name === 'portal_freeze').length, 1);
  assert.equal(w.fx[w.fx.length - 1].x, PORTALS[0][0]);
  assert.equal(w.fx[w.fx.length - 1].z, PORTALS[0][1]);
  w.fights.tick(5, w.ctx);
  w.fights.tick(5, w.ctx);
  w.fights.tick(5, w.ctx);
  assert.equal(w.fx.filter((f) => f.name === 'portal_freeze').length, 4);
  assert.deepEqual(PORTALS.map(([x, z]) => [x, z]), [[0, -4.2], [4.2, 0], [-4.2, 0], [-3.0, 4.0]]);
  const capped = foeSpawns(w).filter((foe) => foe.kind === 'wraith');
  w.fights.tick(8, w.ctx);
  const wraiths = foeSpawns(w).filter((foe) => foe.kind === 'wraith');
  assert.equal(wraiths.length, 4);
  for (const foe of wraiths) {
    assert.match(foe.id, /^fs_pw/);
    assert.equal(foe.sp.role, 'frost_wraith');
    assert.notEqual(foe.D, ENEMIES.frost_wraith);
  }
  assert.ok(capped.length <= 4);
  w.fights.tick(8, w.ctx);
  assert.equal(foeSpawns(w).filter((foe) => foe.kind === 'wraith' && foe.hp > 0 && foe.state !== 'gone').length, 4);
  wraiths[0].state = 'gone';
  w.fights.tick(8, w.ctx);
  assert.equal(foeSpawns(w).filter((foe) => foe.kind === 'wraith' && foe.state !== 'gone' && foe.hp > 0).length, 4);

  const thaw = world(betrayedSave());
  dress(thaw, ['frost_wraith']);
  const boss = await begin(thaw);
  boss.hp = boss.D.hp * 0.6 - 1;
  thaw.fights.tick(0.05, thaw.ctx);
  thaw.ctx.player.x = 30;
  thaw.ctx.player.z = 30;
  thaw.fights.tick(5, thaw.ctx);
  thaw.ctx.player.x = PORTALS[0][0];
  thaw.ctx.player.z = PORTALS[0][1];
  thaw.fights.tick(2, thaw.ctx);
  thaw.ctx.player.x = 30;
  thaw.fights.tick(1, thaw.ctx);
  thaw.ctx.player.x = PORTALS[0][0];
  thaw.fights.tick(2.9, thaw.ctx);
  assert.equal(thaw.fx.some((f) => f.name === 'portal_thaw'), false);
  thaw.fights.tick(0.2, thaw.ctx);
  assert.equal(thaw.fx.filter((f) => f.name === 'portal_thaw').length, 1);
  assert.equal(thaw.G.toasts.some((t) => t.m === 'A portal thaws.'), true);
  const thawN = thaw.fx.filter((f) => f.name === 'portal_thaw').length;
  thaw.fights.tick(3, thaw.ctx);
  assert.equal(thaw.fx.filter((f) => f.name === 'portal_thaw').length, thawN);

  const eira = world(betrayedSave());
  dress(eira, []);
  const v = await begin(eira);
  v.hp = v.D.hp * 0.25 - 1;
  const mark = eira.G.toasts.length;
  eira.fights.tick(0.05, eira.ctx);
  const tell = VEYRA_BETRAYED_PHASES[2].tell;
  assert.equal(eira.G.toasts.slice(mark).some((t) => t.m === tell), false);
  const strikes = eira.strikes.length;
  eira.fights.tick(0.1, eira.ctx);
  assert.equal(eira.G.toasts.filter((t) => t.m === tell).length, 1);
  const shieldHp = v.hp;
  const white = eira.ctx.glows.filter((g) => g.color === '#ffffff' && !g.kill);
  assert.equal(white.length, 1);
  v.hp = shieldHp - 40;
  eira.fights.tick(0.1, eira.ctx);
  assert.equal(v.hp, shieldHp);
  eira.fights.tick(2.3, eira.ctx);
  assert.equal(white[0].kill, true);
  const openHp = v.hp;
  v.hp = openHp - 25;
  eira.fights.tick(0.2, eira.ctx);
  assert.equal(v.hp, openHp - 25);
  eira.fights.tick(1.8, eira.ctx);
  const next = v.hp;
  v.hp = next - 10;
  eira.fights.tick(0.1, eira.ctx);
  assert.equal(v.hp, next);
  assert.ok(v.hp < shieldHp);
  assert.equal(eira.strikes.length, strikes);
  assert.equal(eira.G.toasts.filter((t) => t.m === tell).length, 1);
  assert.equal(ENEMIES.frost_wraith.name, wraithName);

  const clones = w.ctx.npcs.slice();
  w.G.area = 'plaza';
  w.G.nifl.area = 'plaza';
  w.fights.tick(0.05, w.ctx);
  assert.equal(clones.length, 0);
  for (const foe of foeSpawns(w)) if (foe.kind === 'wraith') assert.equal(foe.state, 'gone');
  e.onKill(e);
  for (const g of w.ctx.glows) assert.equal(g.kill, true);
});

test('the Breaker epilogue shows its plate first, then text, plays once, and still unlocks Riftborn', () => {
  function play(flags) {
    const doc = fakeDoc(900, 700);
    globalThis.document = doc;
    const S = { flags: { ...flags }, quests: {} };
    const pages = breakerEpilogue(S);
    const G = { S, area: 'frozen_rift', toasts: [], saves: 0 };
    G.toast = (m, t) => { G.toasts.push({ m, t }); };
    G.save = () => { G.saves += 1; };
    const fights = installFights(G);
    const ctx = { player: { x: 0, z: 0 } };
    fights.tick(2, ctx);
    assert.equal(S.flags.finale_epilogue_seen, undefined);
    assert.equal(doc.body.children.length, 0);
    fights.tick(1, ctx);
    assert.equal(S.flags.finale_epilogue_seen, 1);
    assert.equal(G.saves, 1);
    const plateName = flags.breaker_end === 'crown'
      ? 'epilogue_plate_breaker_crown_frozen_kingdom.png'
      : 'epilogue_plate_breaker_betray_rule_the_rift.png';
    assert.equal(doc.body.children[0].children[0].tag, 'img');
    assert.equal(doc.body.children[0].children[0].src, 'art/finale/epilogue/' + plateName);
    closeTop(doc);
    assert.equal(doc.body.children[0].children[0].tag, 'p');
    assert.equal(doc.body.children[0].children[0].textContent, pages[0]);
    assert.equal(doc.body.children[0].style.background, '#000');
    assert.equal(doc.body.children[0].children[0].style.color, '#f4ead0');
    assert.equal(doc.body.children[0].children[0].style.textAlign, 'center');
    assert.equal(doc.body.children[0].children.some((child) => child.tag === 'img'), false);
    for (let i = 0; i < pages.length; i++) {
      assert.equal(doc.body.children[0].children[0].tag, 'p');
      assert.equal(doc.body.children[0].children[0].textContent, pages[i]);
      closeTop(doc);
    }
    assert.equal(doc.body.children.length, 0);
    assert.equal(S.unlock.riftborn, 1);
    assert.equal(G.toasts.some((t) => t.m === 'Riftborn unlocked'), true);
    fights.tick(5, ctx);
    assert.equal(doc.body.children.length, 0);
    assert.equal(G.saves, 1);
  }
  play({ rift_breaker: 1, breaker_end: 'crown' });
  play({ rift_breaker: 1, breaker_end: 'betray', rb_betray_done: 1 });

  const waited = { flags: { rift_breaker: 1, breaker_end: 'crown' }, quests: {} };
  const host = { S: waited, dlg: { id: 'crown' }, toast() {}, saves: 0, save() { host.saves += 1; } };
  const hold = installFights(host);
  const doc = fakeDoc(800, 600);
  globalThis.document = doc;
  hold.tick(10, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, undefined);
  assert.equal(doc.body.children.length, 0);
  host.dlg = null;
  hold.tick(3, { player: { z: 0 } });
  assert.equal(waited.flags.finale_epilogue_seen, 1);
  assert.equal(doc.body.children[0].children[0].tag, 'img');
  assert.equal(doc.body.children[0].children[0].src, 'art/finale/epilogue/epilogue_plate_breaker_crown_frozen_kingdom.png');
  closeTop(doc);
  assert.equal(doc.body.children[0].children[0].tag, 'p');
});

test('Veyra\'s crown NPC is removed once, before Veyra Betrayed spawns', async () => {
  const S = {
    flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1, rb_aud_down: 1 },
    quests: {},
  };
  const w = world(S);
  dress(w, ['veyra']);
  const removes = [];
  const orig = w.ctx.removeNpc;
  w.ctx.removeNpc = (a) => { removes.push(a && a.id); orig(a); };
  const api = installFinale(w.G);
  api.tick(0.05, w.ctx);
  assert.deepEqual(w.ctx.npcs.map((n) => n.id), ['veyra_crown']);
  S.flags.breaker_end = 'betray';
  S.flags.rb_pending = 'veyra_betrayed';
  api.tick(0.05, w.ctx);
  assert.deepEqual(removes, ['veyra_crown']);
  await flush();
  assert.equal(w.ctx.npcs.length, 0);
  assert.equal(w.spawns.filter((row) => row.sp.def === 'veyra_betrayed').length, 1);
  assert.equal(removes.length, 1);
});

test('flag-off guards: G.finale is only reached through the guards, and finale modules stay lazy', () => {
  const allowImport = new Set(['finale_install.js', 'finale_fights.js']);
  const bad = [];
  for (const dir of ['game', 'engine']) {
    for (const p of walkJs(join(root, dir))) {
      if (allowImport.has(basename(p))) continue;
      const text = readFileSync(p, 'utf8');
      if (/from\s+['"]\.\/finale_fights\.js['"]/.test(text) || /from\s+['"]\.\/finale_art\.js['"]/.test(text)) bad.push(basename(p));
    }
  }
  assert.deepEqual(bad, []);

  const game = readFileSync(join(root, 'game/game.js'), 'utf8');
  assert.deepEqual(game.split('\n').filter((l) => l.includes('G.finale')).map((l) => l.trim()), [
    'if (G.finale && G.finale.tick) G.finale.tick(dt, ctx);',
  ]);
  assert.match(game, /if \(Q\.get\('finale'\) !== '0'\) import\('\.\/finale_install\.js'\)/);
  assert.doesNotMatch(game, /Q\.has\('finale'\)/);
  const installs = (search) => new URLSearchParams(search).get('finale') !== '0';
  assert.equal(installs(''), true);
  assert.equal(installs('?finale'), true);
  assert.equal(installs('?finale=0'), false);
  assert.doesNotMatch(game, /from\s+['"]\.\/finale/);

  const nifl = readFileSync(join(root, 'game/niflheim.js'), 'utf8');
  const hits = nifl.split('\n').filter((l) => l.includes('G.finale'));
  assert.equal(hits.length, 1);
  assert.match(hits[0], /!\(G\.finale && G\.finale\.holdArena && G\.finale\.holdArena\(\)\)/);
  assert.doesNotMatch(nifl, /finale_fights|finale_art/);
});

test.after(() => {
  globalThis.fetch = prevFetch;
  if (prevImage === undefined) delete globalThis.Image;
  else globalThis.Image = prevImage;
});

test('a fight whose actor left the combat list is forgotten, so the arena is not held for good', async () => {
  const w = world(wardenSave());
  const spawn = w.G.combat.spawnEnemy;
  w.G.combat.enemies = [];
  w.G.combat.spawnEnemy = (sp, poof) => { const x = spawn(sp, poof); w.G.combat.enemies.push(x); return x; };
  const e = await begin(w);
  w.fights.tick(0.016, w.ctx);
  assert.equal(w.fights.holdArena(), true);
  w.G.combat.enemies.length = 0;
  w.fights.tick(0.016, w.ctx);
  assert.equal(w.fights.active(), false);
  assert.equal(w.fights.holdArena(), true, 'the pending Warden step still holds the arena');
  await flush();
  w.fights.tick(0.016, w.ctx);
  await flush();
  assert.equal(w.spawns.length, 2, 'the encounter starts again when the player walks back in');
});

test('the Warden is framed to fit the frozen_rift view without touching the art', () => {
  assert.deepEqual(WARDEN_FRAME, { lift: 6, pull: 2.6, z: 1.5 });
  assert.equal(FIGHT_DEFS.rift_warden.frameLift, 6);
  assert.equal(FIGHT_DEFS.rift_warden.framePull, 2.6);
  assert.equal(FIGHT_DEFS.rift_warden.scale, 5, 'scale stays as delivered');
  for (const id of ['aud', 'veyra_betrayed']) {
    assert.equal(FIGHT_DEFS[id].frameLift, undefined);
    assert.equal(FIGHT_DEFS[id].framePull, undefined);
  }
});
