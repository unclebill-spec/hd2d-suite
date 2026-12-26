// A Lamp for the Strays: unlock after bf_done and strays === 3, turn-in, old saves,
// the then-guard on gate steps, and the marker guard for Storm Watch and gate turn-ins.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= globalThis;
globalThis.document ??= { getElementById: () => null, head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {} } }, createElement: () => ({ style: {}, appendChild() {}, classList: { add() {} }, getContext: () => ({}) }) };
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.location ??= { search: '' };

const { TALK, QUESTS, markerFor } = await import('../game/data.js');
const { installSideQuests, signe_lamp, halvard_lamp } = await import('../game/side_quests.js');

function fresh(extra = {}) {
  return {
    t: 0.5,
    gold: 0,
    flags: {}, quests: {}, found: {}, inv: {}, met: {}, pets: {},
    ...extra,
    flags: extra.flags || {},
    quests: extra.quests || {},
    found: extra.found || {},
    inv: extra.inv || {},
    met: extra.met || {},
    pets: extra.pets || {},
  };
}

function mock(S) {
  const g = {
    S, toasts: [],
    toast(m) { g.toasts.push(m); },
    give(id, n = 1) { S.inv = S.inv || {}; S.inv[id] = (S.inv[id] || 0) + n; },
    setQuest(id, stage) { S.quests = S.quests || {}; S.quests[id] = stage; },
    factions: { add(id, n, why) { g.merit.push([id, n, why]); } },
    merit: [],
    openDialogue() {},
  };
  return g;
}

function labels(entry) {
  return (entry.choice && entry.choice.options || []).map((o) => o.label);
}

function opt(entry, label) {
  const found = (entry.choice && entry.choice.options || []).find((o) => o.label === label);
  assert.ok(found, label);
  return found;
}

const LAMP_SIGNE = 'About a lamp for the strays.';
const LAMP_HALVARD = 'Signe asked for a spare gate-lamp.';
const SIGNE_OFFER = [
  'The new strays are brave in the dark, but not in that corner. It stays cold even by the hearth.',
  "The Guild keeps spare gate-lamps. Ask Halvard for one? Tell him it's for the strays. He has a soft spot. He denies it.",
];
const HANG = '(Signe hangs the little brass lamp in the dark corner. It wakes, neon blue, and the corner stops being cold.)';
const REPAIR_LINE = 'A gate repair! Ha. Well, it is a gate of sorts. A little one, for little ones.';
const PAID_LINE = "You paid for it? Oh, you shouldn't have. ...Thank you. Here, biscuits. The strays won't miss three.";

const shell = mock(fresh());
installSideQuests(shell);

function ready(extra = {}) {
  return fresh({
    met: { halvard: 1, signe: 1, ...(extra.met || {}) },
    flags: { bf_done: 1, ...(extra.flags || {}) },
    quests: { harbor: 3, strays: 3, ...(extra.quests || {}) },
    gold: extra.gold ?? 0,
    inv: extra.inv,
    pets: extra.pets,
    storm: extra.storm,
    t: extra.t ?? 0.5,
  });
}

test('quest text is the Story block', () => {
  assert.equal(QUESTS.sq_den_lamp.title, 'A Lamp for the Strays');
  assert.equal(QUESTS.sq_den_lamp.giver, 'Signe Larkspur');
  assert.equal(QUESTS.sq_den_lamp.side, true);
  assert.equal(QUESTS.sq_den_lamp.steps[1], 'Ask Gatewright Halvard for a spare gate-lamp for the Stray Den.');
  assert.equal(QUESTS.sq_den_lamp.steps[2], 'Carry the gate-lamp back to Signe at the Stray Den.');
  assert.equal(QUESTS.sq_den_lamp.steps[3](fresh()), 'The corner lamp glows neon blue. The ledger calls it a gate repair.');
  assert.equal(QUESTS.sq_den_lamp.steps[3](fresh({ flags: { sq_den_lamp: 'paid' } })), 'The corner lamp glows neon blue. Signe thanked you with biscuits.');
  assert.equal(shell.S.quests.sq_den_lamp, undefined);
});

test('unlocks after bf_done and strays === 3, and old saves are not started', () => {
  const closed = fresh({ quests: { strays: 3, harbor: 3 }, met: { halvard: 1 } });
  const closedTalk = TALK.denkeeper(closed);
  assert.equal(labels(closedTalk).includes(LAMP_SIGNE), false);
  assert.equal(closed.quests.sq_den_lamp, undefined);
  assert.equal(markerFor('denkeeper', closed), null);
  assert.equal(markerFor('gatewright', closed), null);

  const mid = fresh({ flags: { bf_done: 1 }, quests: { strays: 2, harbor: 3 }, met: { halvard: 1 } });
  const midTalk = TALK.denkeeper(mid);
  assert.equal(labels(midTalk).includes(LAMP_SIGNE), false);
  assert.equal(mid.quests.sq_den_lamp, undefined);
  assert.notEqual(markerFor('denkeeper', mid), 'quest_mark');

  const early = fresh({ flags: { bf_done: 1 }, quests: { harbor: 2 }, met: { halvard: 1 } });
  const earlyTalk = TALK.denkeeper(early);
  assert.equal(earlyTalk.choice, undefined);
  assert.equal(typeof earlyTalk.then, 'function');
  assert.equal(early.quests.strays, undefined);
  earlyTalk.then(mock(early));
  assert.equal(early.quests.strays, 1);
  assert.equal(early.quests.sq_den_lamp, undefined);

  const old = ready();
  const hub = TALK.denkeeper(old);
  assert.equal(hub.pages[0], 'Strays fed, hearth lit, roof mostly on. What can the Den do for you?');
  assert.equal(labels(hub).at(-1), 'Just visiting.');
  assert.equal(labels(hub).includes(LAMP_SIGNE), true);
  assert.equal(labels(hub).filter((l) => l === LAMP_SIGNE).length, 1);
  assert.equal(old.quests.sq_den_lamp, undefined);
  assert.equal(old.flags.sq_den_lamp, undefined);
  assert.equal(old.flags.sq_den_lamp_got, undefined);
  assert.equal(markerFor('denkeeper', old), 'quest_mark');
  assert.equal(markerFor('gatewright', old), null);

  const offer = opt(hub, LAMP_SIGNE).pick(mock(old));
  assert.deepEqual(offer.pages, SIGNE_OFFER);
  offer.then(mock(old));
  assert.equal(old.quests.sq_den_lamp, 1);
  assert.equal(markerFor('denkeeper', old), null);
  assert.equal(markerFor('gatewright', old), 'quest_turnin');
});

test('Halvard logs a repair or a sale, and Signe turns the lamp in for three biscuits', () => {
  const repairSave = ready({ quests: { sq_den_lamp: 1 }, gold: 19 });
  const hub = TALK.gatewright(repairSave);
  assert.equal(labels(hub).at(-1), 'Just looking.');
  assert.ok(labels(hub).includes('Any storm work?'));
  assert.ok(labels(hub).includes('Any rumours?'));
  assert.equal(labels(hub).filter((l) => l === LAMP_HALVARD).length, 1);
  assert.equal(hub.pages.some((p) => p.includes('spare gate-lamp')), false);

  const ask = opt(hub, LAMP_HALVARD).pick(mock(repairSave));
  assert.equal(ask.choice.id, 'sq_den_lamp');
  assert.deepEqual(ask.choice.options.map((o) => o.label), [
    '"Log it as a gate repair."',
    '"I\'ll pay for it." (20 gold)',
  ]);
  const short = ask.choice.options[1].pick(mock(repairSave));
  assert.match(short.pages[0], /purse says otherwise/);
  assert.equal(repairSave.gold, 19);
  assert.equal(repairSave.flags.sq_den_lamp, 'repair');
  assert.equal(repairSave.flags.sq_den_lamp_got, 1);
  assert.equal(repairSave.quests.sq_den_lamp, 2);
  assert.deepEqual(halvard_lamp(repairSave).pages, ['Signe is waiting on that lamp. Mind the bridge.']);
  assert.equal(markerFor('gatewright', repairSave), null);
  assert.equal(markerFor('denkeeper', repairSave), 'quest_turnin');

  const turnHub = TALK.denkeeper(repairSave);
  assert.equal(labels(turnHub).includes(LAMP_SIGNE), true);
  assert.equal(labels(turnHub).at(-1), 'Just visiting.');
  const turn = opt(turnHub, LAMP_SIGNE).pick(mock(repairSave));
  assert.deepEqual(turn.pages, [HANG, REPAIR_LINE]);
  turn.then(mock(repairSave));
  assert.equal(repairSave.inv.denbiscuit, 3);
  assert.equal(repairSave.quests.sq_den_lamp, 3);
  assert.equal(markerFor('denkeeper', repairSave), null);
  assert.equal(labels(TALK.denkeeper(repairSave)).includes(LAMP_SIGNE), false);
  assert.deepEqual(signe_lamp(repairSave).pages, ["Look at them, all sat in the blue. Knock softer, they're cosy."]);
  assert.deepEqual(halvard_lamp(repairSave).pages, ["That yard gate of the Den's is holding up well."]);

  const paidSave = ready({ quests: { sq_den_lamp: 1 }, gold: 20 });
  const paidAsk = opt(TALK.gatewright(paidSave), LAMP_HALVARD).pick(mock(paidSave));
  const g = mock(paidSave);
  const sold = paidAsk.choice.options[1].pick(g);
  assert.match(sold.pages[0], /writes "sold"/);
  assert.equal(paidSave.gold, 0);
  assert.deepEqual(g.toasts, ['-20 gold']);
  assert.equal(paidSave.flags.sq_den_lamp, 'paid');
  assert.equal(paidSave.quests.sq_den_lamp, 2);
  const paidTurn = opt(TALK.denkeeper(paidSave), LAMP_SIGNE).pick(mock(paidSave));
  assert.deepEqual(paidTurn.pages, [HANG, PAID_LINE]);
  paidTurn.then(mock(paidSave));
  assert.equal(paidSave.inv.denbiscuit, 3);
  assert.equal(paidSave.quests.sq_den_lamp, 3);
  assert.match(QUESTS.sq_den_lamp.steps[3](paidSave), /biscuits/);

  const logged = ready({ quests: { sq_den_lamp: 1 }, gold: 40 });
  const loggedAsk = opt(TALK.gatewright(logged), LAMP_HALVARD).pick(mock(logged));
  const wrote = loggedAsk.choice.options[0].pick(mock(logged));
  assert.match(wrote.pages[0], /yard gate, Stray Den/);
  assert.equal(logged.gold, 40);
  assert.equal(logged.flags.sq_den_lamp, 'repair');
  assert.equal(logged.quests.sq_den_lamp, 2);
});

test('a host entry with then and no choice is not wrapped into a menu', () => {
  const arch = ready({
    quests: { sq_den_lamp: 1 },
    flags: { temple_lit: 1 },
    met: { arch: 0 },
  });
  delete arch.met.arch;
  const archTalk = TALK.gatewright(arch);
  assert.equal(archTalk.choice, undefined);
  assert.equal(typeof archTalk.then, 'function');
  assert.match(archTalk.pages[0], /Midgard's arch is lit/);
  archTalk.then(mock(arch));
  assert.equal(arch.met.arch, 1);
  assert.equal(arch.met.halvard, 1);
  assert.equal(arch.quests.sq_den_lamp, 1);

  const watch = ready({
    quests: { sq_den_lamp: 1, stormwatch: 2 },
    met: { arch: 1 },
    storm: { sealed: 3 },
  });
  const watchTalk = TALK.gatewright(watch);
  assert.equal(watchTalk.choice, undefined);
  assert.equal(typeof watchTalk.then, 'function');
  assert.match(watchTalk.pages[0], /Three sealed in one storm/);
  assert.equal(watch.quests.sq_den_lamp, 1);

  const road = fresh({
    flags: { rh_road: 1 },
    quests: { harbor: 2, strays: 3, sq_den_lamp: 1 },
    met: {},
  });
  const roadTalk = TALK.gatewright(road);
  assert.equal(roadTalk.choice, undefined);
  assert.equal(typeof roadTalk.then, 'function');
  assert.match(roadTalk.pages[0], /Brannoc sent you/);
  roadTalk.then(mock(road));
  assert.equal(road.flags.bf_done, 1);
  assert.equal(road.quests.harbor, 3);
  assert.equal(road.gold, 50);
  assert.equal(road.gems.rift_shard, 1);
  assert.equal(road.quests.sq_den_lamp, 1);

  const pup = ready({
    pets: { mosspup: { atDen: 1 } },
  });
  const pupTalk = TALK.denkeeper(pup);
  assert.equal(pupTalk.choice, undefined);
  assert.equal(typeof pupTalk.then, 'function');
  assert.match(pupTalk.pages[0], /toadstool hat/);
  assert.equal(pup.quests.sq_den_lamp, undefined);
});

test('the lamp marker yields to Storm Watch and to Halvard\'s gate turn-ins', () => {
  const storm = ready({
    quests: { sq_den_lamp: 1 },
    flags: { storm: 'bifrost' },
    met: { arch: 1 },
  });
  assert.equal(markerFor('gatewright', storm), 'quest_mark');

  const bounty = ready({
    quests: { sq_den_lamp: 1, stormwatch: 1 },
    flags: { storm: 'bifrost' },
    met: { arch: 1 },
    storm: { sealed: 3 },
  });
  assert.equal(markerFor('gatewright', bounty), 'quest_turnin');
  assert.match(TALK.gatewright(bounty).pages[0], /Three sealed in one storm/);
  assert.equal(TALK.gatewright(bounty).choice, undefined);

  const posted = ready({
    quests: { sq_den_lamp: 1, stormwatch: 2 },
    met: { arch: 1 },
  });
  assert.equal(markerFor('gatewright', posted), 'quest_turnin');
  assert.equal(TALK.gatewright(posted).choice, undefined);

  const arch = ready({
    quests: { sq_den_lamp: 1 },
    flags: { temple_lit: 1 },
  });
  delete arch.met.arch;
  assert.equal(markerFor('gatewright', arch), 'quest_turnin');
  assert.match(TALK.gatewright(arch).pages[0], /Midgard's arch is lit/);
  assert.equal(TALK.gatewright(arch).choice, undefined);

  const crossing = fresh({
    flags: { rh_road: 1 },
    quests: { harbor: 2, strays: 3, sq_den_lamp: 1 },
  });
  assert.equal(markerFor('gatewright', crossing), 'quest_turnin');
  assert.match(TALK.gatewright(crossing).pages[0], /Brannoc sent you/);

  const lampOnly = ready({ quests: { sq_den_lamp: 1 }, met: { arch: 1 } });
  assert.equal(markerFor('gatewright', lampOnly), 'quest_turnin');
  assert.ok(labels(TALK.gatewright(lampOnly)).includes(LAMP_HALVARD));

  const carried = ready({
    quests: { sq_den_lamp: 2 },
    flags: { sq_den_lamp_got: 1, sq_den_lamp: 'repair' },
    met: { arch: 1 },
  });
  assert.equal(markerFor('denkeeper', carried), 'quest_turnin');
  assert.equal(markerFor('gatewright', carried), null);
});
