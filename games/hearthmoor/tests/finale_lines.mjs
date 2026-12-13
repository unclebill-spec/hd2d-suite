// Held finale lines behind ?finale: Saver entry, ally callouts, Breaker idle barks, Hrefna's word.
// niflheim.js (pulled in by finale.js) imports alfheim, which imports the browser package `three`.
import test from 'node:test';
import assert from 'node:assert/strict';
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

const { VEYRA_ENTRY, FINALE_CALLOUTS, hrefnaDefeatedPages } = await import('../game/finale.js');
const { VEYRA_BARKS } = await import('../game/riftbreaker.js');
const { installFights } = await import('../game/finale_fights.js');
const { installSteps } = await import('../game/finale_steps.js');
const { Niflheim, defeatedPages, DEFEATED_HOOKS } = await import('../game/niflheim.js');

const FIRE = '"You stood with the fire. Did anyone ask them about me? No."';
const HREFNA = 'Hrefna: "We were one word short."';

function crown(flags = {}) {
  const S = { flags: { companions: { lumi: 1 }, ...flags }, quests: {} };
  const opened = [];
  const barks = [];
  const G = {
    S, area: 'frozen_rift', saves: 0, toasts: [],
    nifl: { area: 'frozen_rift', boss: null },
    svart: { follow: { on: true, id: 'lumi', bark(line) { barks.push(line); } } },
    openDialogue(npc, entry) { opened.push({ npc, entry }); },
    save() { G.saves += 1; },
    toast(m, t) { G.toasts.push({ m, t }); },
    combat: { enemies: [] },
  };
  const fights = installFights(G);
  const ctx = { player: { x: 0, z: 0 } };
  return { G, S, fights, opened, barks, ctx };
}

function veyra(extra = {}) {
  return { which: 'veyra', hp: 2800, state: 'chase', a: { x: 0, z: -0.8 }, ...extra };
}

function withZero(fn) {
  const prev = Math.random;
  Math.random = () => 0;
  try { return fn(); } finally { Math.random = prev; }
}

function walk(flags, quests, area = 'niflheim') {
  const S = { flags, quests };
  const G = {
    S, area, toasts: [],
    toast(m, t) { G.toasts.push({ m, t }); },
    combat: {
      enemies: [],
      alive() { return this.enemies.filter((e) => e.state !== 'dead' && e.state !== 'gone'); },
    },
    nifl: { area, boss: null },
  };
  const ctx = { player: { x: 0, z: 30 } };
  const steps = withZero(() => installSteps(G));
  const said = () => G.toasts.filter((t) => typeof t.m === 'string' && t.m.startsWith('Veyra:'));
  return { G, S, steps, ctx, said };
}

// finale on = the hook finale_install.js registers is on DEFEATED_HOOKS (flag off: the list is empty)
function withFinale(finale, fn) {
  if (finale) DEFEATED_HOOKS.push(hrefnaDefeatedPages);
  try { return fn(); } finally { if (finale) DEFEATED_HOOKS.pop(); }
}

function endIt(S, finale) {
  return withFinale(finale, () => {
    const G = { S, openDialogue(_npc, entry) { G.entry = entry; } };
    const n = new Niflheim(G);
    n.p4({});
    const opt = G.entry.choice.options.find((o) => o.label === 'End it.');
    return opt.pick().pages;
  });
}

function fireSave({ hrefna = 0, proof = false, fire = true, befriend = true } = {}) {
  return {
    flags: {
      rivals: fire ? { niflheim: 'locked' } : {},
      alliance: { muspelheim: befriend ? 'befriend' : 'conquer' },
      companions: hrefna ? { hrefna } : {},
    },
    evidence: proof ? { cinderhold: 'ember_witness' } : {},
  };
}

test('VEYRA_ENTRY opens once when the Saver Veyra fight starts, and not again', () => {
  const w = crown({ fallen_ally: 'halla' });
  w.G.nifl.boss = veyra();
  w.fights.tick(0.016, w.ctx);
  assert.equal(w.opened.length, 1);
  assert.deepEqual(w.opened[0].npc, { id: 'veyra', name: 'Veyra Ashmantle' });
  assert.deepEqual(w.opened[0].entry.pages, VEYRA_ENTRY(w.S));
  assert.equal(w.opened[0].entry.pages[2], 'I felt your friend fall on the bridge. I\'m sorry. I mean that. It doesn\'t change anything.');
  assert.equal(w.S.flags.fs_veyra_entry, 1);
  assert.equal(w.G.saves, 1);
  w.fights.tick(0.016, w.ctx);
  w.G.nifl.boss = veyra();
  w.fights.tick(0.016, w.ctx);
  assert.equal(w.opened.length, 1);
  const again = installFights(w.G);
  w.G.nifl.boss = veyra();
  again.tick(0.016, w.ctx);
  assert.equal(w.opened.length, 1);

  const plain = crown();
  plain.G.nifl.boss = veyra();
  plain.fights.tick(0.016, plain.ctx);
  assert.equal(plain.opened[0].entry.pages.length, 3);
  assert.equal(plain.opened[0].entry.pages.some((p) => p.includes('friend fall')), false);
});

test('VEYRA_ENTRY stays shut on the Breaker path, after nf_resolved, and off the Crown', () => {
  const breaker = crown({ rift_breaker: 1 });
  breaker.G.nifl.boss = veyra({ p1: 1 });
  breaker.fights.tick(0.016, breaker.ctx);
  assert.equal(breaker.opened.length, 0);
  assert.equal(breaker.barks.length, 0);
  assert.equal(breaker.S.flags.fs_veyra_entry, undefined);

  const done = crown({ nf_resolved: 1 });
  done.G.nifl.boss = veyra();
  done.fights.tick(0.016, done.ctx);
  assert.equal(done.opened.length, 0);
  assert.equal(done.S.flags.fs_veyra_entry, undefined);

  const away = crown();
  away.G.area = 'plaza';
  away.G.nifl.area = 'plaza';
  away.G.nifl.boss = veyra();
  away.fights.tick(0.016, away.ctx);
  assert.equal(away.opened.length, 0);

  const back = crown({ rift_breaker: 1, switched_to_saver: 1 });
  back.G.nifl.boss = veyra();
  back.fights.tick(0.016, back.ctx);
  assert.equal(back.opened.length, 1);
  assert.deepEqual(back.opened[0].entry.pages, VEYRA_ENTRY(back.S));
});

test('the active companion barks its own callout once per phase, not Hrefna and not a fallen ally', () => {
  const w = crown();
  const lines = FINALE_CALLOUTS.lumi;
  w.G.nifl.boss = veyra({ p1: 1 });
  w.fights.tick(0.016, w.ctx);
  w.fights.tick(0.016, w.ctx);
  assert.deepEqual(w.barks, [lines.p1]);
  w.G.nifl.boss.p2 = 1;
  w.fights.tick(0.016, w.ctx);
  w.G.nifl.boss.p3 = 1;
  w.fights.tick(0.016, w.ctx);
  w.fights.tick(1, w.ctx);
  assert.deepEqual(w.barks, [lines.p1, lines.p2, lines.p3]);

  w.G.nifl.boss = veyra({ p1: 1 });
  w.fights.tick(0.016, w.ctx);
  assert.deepEqual(w.barks, [lines.p1, lines.p2, lines.p3, lines.p1]);

  const sig = crown({ companions: { lumi: 1, sigrun: 1 } });
  sig.G.svart.follow.id = 'sigrun';
  sig.G.nifl.boss = veyra({ p1: 1, p2: 1 });
  sig.fights.tick(0.016, sig.ctx);
  assert.deepEqual(sig.barks, [FINALE_CALLOUTS.sigrun.p1]);

  const hrefna = crown({ companions: { hrefna: 1, lumi: 1 } });
  hrefna.G.svart.follow.id = 'hrefna';
  hrefna.G.nifl.boss = veyra({ p1: 1, p2: 1, p3: 1 });
  hrefna.fights.tick(0.016, hrefna.ctx);
  assert.deepEqual(hrefna.barks, []);

  const fallen = crown({ companions: { lumi: 1 }, fallen_ally: 'lumi' });
  fallen.G.nifl.boss = veyra({ p1: 1, p2: 1, p3: 1 });
  fallen.fights.tick(0.016, fallen.ctx);
  assert.deepEqual(fallen.barks, []);

  const off = crown();
  off.G.svart.follow.on = false;
  off.G.nifl.boss = veyra({ p1: 1 });
  off.fights.tick(0.016, off.ctx);
  assert.deepEqual(off.barks, []);
});

test('VEYRA_BARKS fire on the Breaker walk cadence, and only with no foes', () => {
  const line = `Veyra: "${VEYRA_BARKS[0]}"`;
  const w = withZero(() => {
    const host = walk({ rift_breaker: 1 }, { rift_breaker: 1 }, 'niflheim');
    host.steps.tick(59, host.ctx);
    assert.deepEqual(host.said(), []);
    host.steps.tick(1, host.ctx);
    assert.deepEqual(host.said(), [{ m: line, t: 3 }]);
    host.steps.tick(60, host.ctx);
    assert.deepEqual(host.said(), [{ m: line, t: 3 }, { m: line, t: 3 }]);
    return host;
  });
  assert.equal(w.said().length, 2);

  const bifrost = withZero(() => {
    const host = walk({ rift_breaker: 1 }, { rift_breaker: 2 }, 'bifrost');
    host.steps.tick(60, host.ctx);
    return host.said();
  });
  assert.deepEqual(bifrost, [{ m: line, t: 3 }]);

  const paused = withZero(() => {
    const host = walk({ rift_breaker: 1 }, { rift_breaker: 1 }, 'nf_home');
    host.G.combat.enemies.push({ state: 'chase', hp: 10, a: { x: 1, z: 30 } });
    host.steps.tick(120, host.ctx);
    assert.deepEqual(host.said(), []);
    host.G.combat.enemies.length = 0;
    host.steps.tick(59, host.ctx);
    assert.deepEqual(host.said(), []);
    host.steps.tick(1, host.ctx);
    return host.said();
  });
  assert.deepEqual(paused, [{ m: line, t: 3 }]);

  const far = withZero(() => {
    const host = walk({ rift_breaker: 1 }, { rift_breaker: 1 }, 'iceglow');
    host.G.combat.enemies.push({ state: 'chase', hp: 10, a: { x: 20, z: 30 } });
    host.G.combat.enemies.push({ state: 'idle', hp: 10, a: { x: 0, z: 30 } });
    host.steps.tick(60, host.ctx);
    return host.said();
  });
  assert.deepEqual(far, [{ m: line, t: 3 }]);
});

test('VEYRA_BARKS stay silent off the Breaker walk, in a fight, and outside Niflheim and the Bifrost', () => {
  const quiet = (flags, quests, area, arm) => withZero(() => {
    const host = walk(flags, quests, area);
    if (arm) arm(host);
    host.steps.tick(120, host.ctx);
    return host.said();
  });
  assert.deepEqual(quiet({}, { rift_breaker: 1 }, 'niflheim'), []);
  assert.deepEqual(quiet({ rift_breaker: 1, breaker_end: 'crown' }, { rift_breaker: 2 }, 'niflheim'), []);
  assert.deepEqual(quiet({ rift_breaker: 1 }, { rift_breaker: 3 }, 'niflheim'), []);
  assert.deepEqual(quiet({ rift_breaker: 1 }, {}, 'niflheim'), []);
  assert.deepEqual(quiet({ rift_breaker: 1 }, { rift_breaker: 1 }, 'plaza'), []);
  assert.deepEqual(quiet({ rift_breaker: 1 }, { rift_breaker: 1 }, 'niflheim', (h) => {
    h.G.nifl.boss = { hp: 40, state: 'idle', which: 'kael' };
  }), []);
  assert.deepEqual(quiet({ rift_breaker: 1 }, { rift_breaker: 2 }, 'frozen_rift', (h) => {
    h.G.combat.enemies.push({ D: { boss: true }, hp: 80, state: 'idle', a: { x: 40, z: 40 } });
  }), []);
  assert.deepEqual(quiet(
    { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1 },
    { rift_breaker: 2 },
    'frozen_rift',
  ), []);
  assert.deepEqual(quiet(
    { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1 },
    { rift_breaker: 2 },
    'frozen_rift',
  ), []);
});

test('Hrefna\'s word is only on Ending B when the fire stood unasked, she joined, and the finale install is on', () => {
  const yes = fireSave({ hrefna: 1 });
  const pages = endIt(yes, true);
  const at = pages.indexOf(FIRE);
  assert.equal(pages[0], '(Her rime-plate cracks into white dust. The platform shakes.)');
  assert.equal(pages[1], '"Then ask them first. Next time."');
  assert.ok(at > 1);
  assert.equal(pages[at + 1], HREFNA);
  assert.deepEqual(pages, withFinale(true, () => defeatedPages(yes)));

  const noFlag = endIt(yes, false);
  assert.equal(noFlag.includes(FIRE), true);
  assert.equal(noFlag.includes(HREFNA), false);
  assert.deepEqual(noFlag, withFinale(false, () => defeatedPages(yes)));

  for (const S of [
    fireSave({ hrefna: 0 }),
    fireSave({ hrefna: 1, proof: true }),
    fireSave({ hrefna: 1, fire: false }),
    fireSave({ hrefna: 1, befriend: false }),
  ]) {
    const got = endIt(S, true);
    assert.equal(got.includes(HREFNA), false, JSON.stringify(S));
    assert.deepEqual(got, withFinale(true, () => defeatedPages(S)));
  }
  assert.equal(endIt(fireSave({ hrefna: 0 }), true).includes(FIRE), true);
  assert.equal(endIt(fireSave({ hrefna: 1, proof: true }), true).includes(FIRE), false);
  assert.equal(DEFEATED_HOOKS.length, 0);   // flag off: nothing registered
});

test('finale_install registers Hrefna\'s Ending B hook once', async () => {
  const { installFinale } = await import('../game/finale_install.js');
  const before = DEFEATED_HOOKS.length;
  try {
    for (let i = 0; i < 2; i++) installFinale({ S: { flags: {}, quests: {} }, toast() {}, combat: { enemies: [] } });
    assert.equal(DEFEATED_HOOKS.filter((h) => h === hrefnaDefeatedPages).length, 1);
  } finally { DEFEATED_HOOKS.length = before; }
});
