// Saver finale: wave formula, Halvard, the fallen ally, epilogue slides, and the off-by-default flag.
// niflheim.js (pulled in by finale.js for redeemable) imports alfheim, which imports the browser package `three`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

const { TALK, QUESTS, MARKER_HOOKS } = await import('../game/data.js');
await import('../game/niflheim.js');

function snap() {
  return { quests: Object.keys(QUESTS).sort(), talk: Object.keys(TALK).sort(), hooks: MARKER_HOOKS.length, gate: TALK.gatewright };
}
const before = snap();
const plain = { flags: {}, quests: {}, met: {} };
const preGate = TALK.gatewright(plain);

const finale = await import('../game/finale.js');
const rb = await import('../game/riftbreaker.js');
const { installFinale, choose } = await import('../game/finale_install.js');
const after = snap();

const {
  climbWaves, climbPlan, finaleFoes, fallenId, fallTheAlly, epilogueSlides, HEL_EPILOGUE, FINALE_ENEMIES,
  FINALE_QUESTS, FINALE_TALK, companionOrder, originName, saverStep, VEYRA_ENTRY, foeCaptain, siegeHelp,
  finaleAllies, hhWaves, finishEnding, phaseCallouts, recentConquered,
} = finale;

function mock(S = {}) {
  if (!S.flags) S.flags = {};
  if (!S.quests) S.quests = {};
  const g = { S, toasts: [] };
  g.toast = (m) => { g.toasts.push(m); };
  g.setQuest = (id, stage) => { S.quests[id] = stage; };
  return g;
}

const ALL7 = { alfheim: 'conquer', svartalfheim: 'conquer', asgard: 'conquer', jotunheim: 'conquer', muspelheim: 'conquer', niflheim: 'conquer', vanaheim: 'conquer' };
const ALLIES4 = { alfheim: 'befriend', svartalfheim: 'befriend', asgard: 'befriend', jotunheim: 'befriend' };

test('importing finale.js and riftbreaker.js does not touch QUESTS, TALK or markers', () => {
  assert.deepEqual(after.quests, before.quests);
  assert.deepEqual(after.talk, before.talk);
  assert.equal(after.hooks, before.hooks);
  assert.equal(after.gate, before.gate);
  assert.equal(before.quests.includes('finale_siege'), false);
  assert.equal(before.talk.includes('halvard_betray'), false);
});

const hub = mock({});
installFinale(hub);

test('installFinale registers the finale and leaves an ordinary Halvard line alone', () => {
  for (const id of ['finale_siege', 'finale_climb', 'finale', 'rift_breaker', 'rb_defence']) assert.equal(typeof QUESTS[id], 'object');
  assert.equal(TALK.halvard_betray, FINALE_TALK.halvard_betray);
  assert.equal(MARKER_HOOKS.length, before.hooks + 1);
  const post = TALK.gatewright(plain);
  assert.deepEqual(post.pages, preGate.pages);
  assert.deepEqual(post.choice.options.map((o) => o.label), preGate.choice.options.map((o) => o.label));
  const open = TALK.gatewright({ flags: { fs_open: 1 }, quests: {}, met: {} });
  assert.equal(open.choice.id, 'finale_halvard');
  assert.equal(hub.finale.waves(), climbWaves(hub.S));
  assert.deepEqual(hub.finale.plan(), climbPlan(hub.S));
  assert.equal(hub.finale.epilogue().at(-1), 'Riftborn awakens.');
});

test('climbWaves: minimum 2, cap 6, Mordrath -1, rb_fury +1', () => {
  assert.equal(climbWaves({ flags: { alliance: ALLIES4 } }), 2);
  assert.equal(climbWaves({ flags: { alliance: ALLIES4, hh_mordrath: 1 } }), 2);
  assert.equal(climbWaves({ flags: { alliance: ALL7 } }), 6);
  assert.equal(climbWaves({ flags: { alliance: ALL7, hh_mordrath: 1, rb_fury: 1 } }), 6);
  const three = { alfheim: 'conquer', svartalfheim: 'conquer', asgard: 'conquer' };
  assert.equal(hhWaves({ flags: { alliance: three } }, 3 + 3), 6);
  assert.equal(climbWaves({ flags: { alliance: three } }), 6);
  assert.equal(climbWaves({ flags: { alliance: three, hh_mordrath: 1 } }), 5);
  const two = { alfheim: 'conquer', svartalfheim: 'conquer' };
  assert.equal(climbWaves({ flags: { alliance: two } }), 5);
  assert.equal(climbWaves({ flags: { alliance: two, rb_fury: 1 } }), 6);
  assert.equal(climbWaves({ flags: { alliance: two, rb_fury: 1, hh_mordrath: 1 } }), 5);
  assert.equal(climbWaves({}), 3);
});

test('climbPlan always ends on the warden, and conquered_pride only when foes are at least 2', () => {
  const specs = [
    {},
    { flags: { alliance: ALLIES4 } },
    { flags: { alliance: { alfheim: 'conquer' } } },
    { flags: { alliance: { alfheim: 'conquer', vanaheim: 'conquer' } } },
    { flags: { alliance: { ...ALLIES4, niflheim: 'conquer', vanaheim: 'conquer' } } },
    { flags: { alliance: ALL7, hh_mordrath: 1, rb_fury: 1 } },
  ];
  for (const S of specs) {
    const plan = climbPlan(S);
    assert.equal(plan.at(-1), 'rift_warden');
    assert.equal(plan.length, climbWaves(S));
    if (plan.includes('conquered_pride')) assert.ok(finaleFoes(S).length >= 2);
  }
  assert.equal(climbPlan({ flags: { alliance: { alfheim: 'conquer' } } }).includes('conquered_pride'), false);
  assert.equal(climbPlan({ flags: { alliance: { alfheim: 'conquer', vanaheim: 'conquer' } } }).includes('conquered_pride'), true);
  assert.equal(climbPlan({ flags: { alliance: { ...ALLIES4, niflheim: 'conquer', vanaheim: 'conquer' } } }).includes('conquered_pride'), false);
  assert.equal(FINALE_ENEMIES.rift_warden.scale, 5);
  assert.equal(FINALE_ENEMIES.rift_warden.plate, true);
  assert.deepEqual(FINALE_ENEMIES.rift_warden.breaks, [0.6, 0.3]);
  assert.deepEqual(FINALE_ENEMIES.rift_warden.lines, ['None pass the Rift.', 'None... pass...', 'I was... a bridge. For everyone.']);
  assert.equal(FINALE_ENEMIES.rift_warden.dies, 'Keep it open.');
});

test('Halvard\'s choice sets fled or one key, and the first companion falls or else Halla', () => {
  const stop = mock({});
  const stopped = choose(stop, 'halvard_betray', 'Halvard, stop.');
  assert.equal(stop.S.flags.halvard_fled, 1);
  assert.equal(stop.S.flags.halvard_key, undefined);
  assert.equal(stop.S.quests.finale_siege, 1);
  assert.equal(stopped.pages[0], 'I\'ve stopped for everyone my whole life.');

  const grab = mock({});
  const grabbed = choose(grab, 'halvard_betray', 'Grab for the keys.');
  assert.equal(grab.S.flags.halvard_key, 1);
  assert.equal(grab.S.flags.halvard_fled, undefined);
  assert.equal(grab.S.quests.finale_siege, 1);
  assert.equal(grab.toasts[0], 'You took one key. The second gate stays shut.');
  assert.equal(grabbed.pages[1], 'Good hands. I always said so.');
  assert.equal(saverStep(grab.S).fewerWaves, true);
  assert.equal(saverStep(grab.S).secondGateShut, true);

  const ordered = { flags: { companions: {} } };
  ordered.flags.companions.sigrun = 1;
  ordered.flags.companions.lumi = 1;
  assert.deepEqual(companionOrder(ordered), ['sigrun', 'lumi']);
  assert.equal(fallenId(ordered), 'sigrun');
  assert.equal(fallenId({}), 'halla');
  assert.equal(fallenId({ flags: {} }), 'halla');
  const held = mock({ flags: { companions: { hrefna: 1 } } });
  assert.equal(fallTheAlly(held), 'hrefna');
  assert.equal(held.S.flags.fallen_ally, 'hrefna');
  assert.equal(held.toasts[0], 'Hrefna Frostveil held the bridge.');
  assert.equal(fallTheAlly(mock({})), 'halla');
});

test('epilogue slide order, and the redeemed, Hel, Halvard, origin and Riftborn variants', () => {
  const full = {
    flags: {
      veyra_redeemed: 1, hel: 'kind', halvard_key: 1, fallen_ally: 'lumi', aurelion_rest: 1,
      alliance: { alfheim: 'befriend', svartalfheim: 'conquer' },
    },
    origin: 'Rune-reader',
    factions: { embassy: 600, gate: 0 },
  };
  const slides = epilogueSlides(full);
  assert.deepEqual(slides, [
    'The Rainbow Rift burns again, band by band, from the Crown of Ice down to Midgard. Two wardens hold it now.',
    'At Mistmere, Veyra leaves white flowers on Eira\'s grave, and stays until the frost lanterns come on.',
    'The Glimmer Steps glow every night now. The elves leave one orb lit for a wisp who might come home.',
    'Copper Row meets every quota. The anvils ring on time, and nobody hums.',
    'Aurelion sleeps above Goldspire. The sun has been gentler ever since.',
    HEL_EPILOGUE.kind,
    'A blue lantern burns at Hearthmoor\'s gate for Lumi. In Gloamhaven, someone is waiting for you, patiently.',
    'Halvard\'s key hangs in the temple, cold-fire blue. The other one was never found.',
    'You came to Hearthmoor as a Rune-reader. You stayed as its friend.',
    'Hearthmoor holds steady. The bakery opens on time. The lamps stay lit. That is enough.',
    'Riftborn awakens.',
  ]);

  const lost = epilogueSlides({ flags: { veyra_defeated: 1, hel: 'defiant' }, merit: { embassy: 800, gate: 400 } });
  assert.equal(lost[0], 'The Rift shattered, and the realms rebuilt it together, one colour each. It is not quite the same rainbow. It is theirs.');
  assert.equal(lost[1], 'Mistmere thaws slowly. Someone leaves white flowers on Eira\'s grave. Nobody sees who.');
  assert.equal(lost[2], HEL_EPILOGUE.defiant);
  assert.equal(lost[3], 'Halvard was never found. Some storm nights the Rift gate creaks, as if someone is thinking about knocking.');
  assert.equal(lost[4], 'Hearthmoor thrives. Bread every morning, lanterns every night, and a festival nobody can remember starting.');
  assert.equal(lost.at(-1), 'Riftborn awakens.');

  const quiet = epilogueSlides({ flags: { hel: 'nope' } });
  assert.ok(quiet.includes(HEL_EPILOGUE.none));
  assert.equal(quiet.at(-1), 'Riftborn awakens.');
  assert.equal(quiet.at(-2), 'Hearthmoor is tired, and smaller than it was. But the temple\'s cold fire still burns blue.');
  assert.equal(quiet.some((s) => s.startsWith('You came to Hearthmoor')), false);

  const born = epilogueSlides({ hero: 'wildcaller' });
  assert.ok(born.includes('You came to Hearthmoor as a Midgard farmhand. You stayed as its friend.'));
  assert.equal(originName({ cls: 'seer' }), 'Rune-reader');
  assert.equal(originName({ origin: 'shield-warden', hero: 'wildcaller' }), 'shield-warden');
  assert.equal(originName({}), null);

  const kept = { S: { unlock: { mistwalker: 1 } } };
  finishEnding(kept);
  assert.deepEqual(kept.S.unlock, { mistwalker: 1, riftborn: 1 });
});

test('an old save with none of the new fields runs through the pure finale functions', () => {
  const old = {};
  assert.deepEqual(companionOrder(old), []);
  assert.deepEqual(finaleAllies(old), []);
  assert.deepEqual(finaleFoes(old), []);
  assert.equal(climbWaves(old), 3);
  assert.equal(climbPlan(old).at(-1), 'rift_warden');
  assert.equal(fallenId(old), 'halla');
  assert.equal(foeCaptain(old, 'vanaheim'), null);
  assert.deepEqual(siegeHelp(old), []);
  assert.equal(recentConquered(old), null);
  assert.equal(phaseCallouts(old, 'p1').length, 0);
  assert.equal(VEYRA_ENTRY(old).length, 3);
  assert.equal(saverStep(old).beat, 'halvard');
  assert.equal(epilogueSlides(old).at(-1), 'Riftborn awakens.');
  assert.doesNotThrow(() => {
    for (const quest of Object.values(FINALE_QUESTS)) {
      for (const step of Object.values(quest.steps)) if (typeof step === 'function') step(old);
    }
    FINALE_TALK.halvard_betray(old);
    rb.scriptStep(old);
    rb.breakerEpilogue(old);
    rb.lumiGlow(old);
    hub.finale.plan(old);
    hub.finale.waves(old);
    hub.finale.epilogue(old);
    hub.finale.breakerEpilogue(old);
    hub.finale.step(old);
    hub.finale.talk('halvard_betray', old);
    hub.finale.talk('lumi_eve', old);
  });
  const bare = {};
  assert.equal(finishEnding({ S: bare }).riftborn, 1);
  assert.equal(bare.unlock.riftborn, 1);
});

test('game.js installs the finale unless ?finale=0', () => {
  const src = readFileSync(new URL('../game/game.js', import.meta.url), 'utf8');
  const lines = src.split('\n').filter((l) => /finale|riftbreaker/.test(l));
  assert.deepEqual(lines, [
    "if (Q.get('finale') !== '0') import('./finale_install.js').then((m) => m.installFinale(G)).catch((e) => console.error(e));",
    "  if (G.finale && G.finale.tick) G.finale.tick(dt, ctx);",
  ]);
  assert.match(src, /if \(Q\.get\('finale'\) !== '0'\) import\('\.\/finale_install\.js'\)/);
  assert.doesNotMatch(src, /Q\.has\('finale'\)/);
  assert.doesNotMatch(src, /from\s+['"]\.\/finale/);
  assert.doesNotMatch(src, /from\s+['"]\.\/riftbreaker/);
  const installs = (search) => new URLSearchParams(search).get('finale') !== '0';
  assert.equal(installs(''), true);
  assert.equal(installs('?finale'), true);
  assert.equal(installs('?qa&finale'), true);
  assert.equal(installs('?finale=1'), true);
  assert.equal(installs('?finale=0'), false);
  assert.equal(installs('?qa&finale=0'), false);
  assert.equal(installs('?finale=0&area=plaza'), false);
});
