// Breaker route: the join, the eve switch, crown and betray, the ally cap, and Lumi's dim.
// Same `three` stub as the other realm tests: niflheim.js pulls alfheim.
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

const { TALK, QUESTS, MARKER_HOOKS } = await import('../game/data.js');
const { redeemable } = await import('../game/niflheim.js');

function snap() {
  return { quests: Object.keys(QUESTS).sort(), talk: Object.keys(TALK).sort(), hooks: MARKER_HOOKS.length, gate: TALK.gatewright };
}
const before = snap();
const rb = await import('../game/riftbreaker.js');
const { finaleAllies } = await import('../game/finale.js');
const { installFinale, choose } = await import('../game/finale_install.js');
const after = snap();

const {
  isBreaker, breakerAllies, sabotaged, lumiDim, lumiGlow, defenceWaves, turnCandidate, turnAlly, TURN_LINES,
  BREAKER_ENEMIES, BREAKER_TALK, BREAKER_QUESTS, FROST_SHADOW, lessonsKnown, learnLesson, breakerEpilogue,
  breakerStep, scriptStep, advance, resolveEncounter, LUMI_PLEAD,
} = rb;

function mock(S = {}) {
  if (!S.flags) S.flags = {};
  if (!S.quests) S.quests = {};
  const g = { S, toasts: [], bosses: 0 };
  g.toast = (m) => { g.toasts.push(m); };
  g.setQuest = (id, stage) => { S.quests[id] = stage; };
  g.startBoss = () => { g.bosses += 1; };
  return g;
}

const redeemBase = {
  flags: { alliance: { niflheim: 'befriend' }, nf_vigil: 3 },
  evidence: { a: 1, b: 1, c: 1 },
};

test('breaker modules do not register themselves on import', () => {
  assert.deepEqual(after.quests, before.quests);
  assert.deepEqual(after.talk, before.talk);
  assert.equal(after.hooks, before.hooks);
  assert.equal(after.gate, before.gate);
  assert.equal(before.quests.includes('rift_breaker'), false);
  assert.equal(before.talk.includes('veyra_mistmere'), false);
});

installFinale(mock({}));

test('rb_join sets the breaker flag, Veyra, and the unallied realms', () => {
  const S = { flags: { alliance: { alfheim: 'befriend', muspelheim: 'conquer' }, companions: { lumi: 1 } }, quests: {} };
  const G = mock(S);
  const node = BREAKER_TALK.veyra_mistmere(S);
  assert.equal(node.choice.id, 'rb_join');
  assert.equal(node.pages[0], 'You found her. Most people walk past. It\'s only a stone.');
  const joined = node.choice.options[0].pick(G);
  assert.equal(S.flags.rift_breaker, 1);
  assert.equal(S.flags.companions.veyra, 1);
  assert.equal(S.flags.companions.lumi, 1);
  assert.deepEqual(S.flags.rb_sabotage, ['svartalfheim', 'asgard', 'jotunheim', 'muspelheim', 'niflheim', 'vanaheim']);
  assert.deepEqual(sabotaged(S), S.flags.rb_sabotage);
  assert.equal(isBreaker(S), true);
  assert.equal(S.flags.rb_lumi_dim, 1);
  assert.equal(joined.pages[2], 'Lumi: "...Oh. Oh, we\'re doing this. Okay. I\'m still here. I\'m still here."');
  assert.equal(redeemable({ ...redeemBase, flags: { ...redeemBase.flags, rift_breaker: 1 } }), false);

  const stay = { flags: { companions: { lumi: 1 }, alliance: {} }, quests: {} };
  const refused = BREAKER_TALK.veyra_mistmere(stay).choice.options[1].pick(mock(stay));
  assert.equal(stay.flags.rift_breaker, undefined);
  assert.equal(stay.flags.companions.veyra, undefined);
  assert.equal(refused.pages[0], 'Then I\'ll see you at the top.');
  assert.equal(redeemable(redeemBase), true);
});

test('Veyra is not counted in the 4-ally cap', () => {
  const alliance = { alfheim: 'befriend', svartalfheim: 'befriend', asgard: 'befriend', jotunheim: 'befriend', muspelheim: 'befriend' };
  const S = { flags: { alliance, companions: { veyra: 1, lumi: 1, dagna: 1, sigrun: 1, ulfar: 1, kindle: 1 } } };
  assert.equal(breakerAllies(S).length, 4);
  assert.deepEqual(breakerAllies(S), ['alfheim', 'svartalfheim', 'asgard', 'jotunheim']);
  assert.equal(finaleAllies(S).length, 4);
  assert.ok(!breakerAllies(S).includes('veyra'));
  assert.equal(Object.keys(S.flags.companions).length, 6);
});

test('the eve switch is once, sets fury, and locks redeemable', () => {
  const S = { flags: { rift_breaker: 1, companions: {}, alliance: { alfheim: 'befriend', svartalfheim: 'befriend' } }, quests: {} };
  S.flags.companions.lumi = 1;
  S.flags.companions.dagna = 1;
  S.flags.companions.veyra = 1;
  assert.equal(turnCandidate(S), 'dagna');
  const G = mock(S);
  const eve = BREAKER_TALK.lumi_eve(S);
  assert.equal(eve.choice.id, 'rb_switch');
  const back = eve.choice.options[0].pick(G);
  assert.equal(S.flags.switched_to_saver, 1);
  assert.equal(S.flags.rift_breaker, 0);
  assert.equal(S.flags.rb_fury, 1);
  assert.equal(S.flags.rb_eve_done, 1);
  assert.equal(S.flags.rb_left, 'dagna');
  assert.equal(S.flags.companions.dagna, 0);
  assert.equal(S.flags.companions.veyra, 0);
  assert.equal(S.flags.companions.lumi, 1);
  assert.equal(S.flags.alliance.svartalfheim, 'conquer');
  assert.equal(S.flags.rb_lumi_dim, 0);
  assert.equal(lumiGlow(S), 1.25);
  assert.equal(isBreaker(S), false);
  assert.match(back.pages.at(-1), /I should have guessed/);
  assert.equal(BREAKER_TALK.lumi_eve(S).choice, undefined);
  eve.choice.options[0].pick(G);
  assert.equal(S.flags.rb_fury, 1);
  assert.equal(S.flags.rb_left, 'dagna');
  assert.equal(redeemable({ ...redeemBase, flags: { ...redeemBase.flags, switched_to_saver: 1 } }), false);
  assert.equal(scriptStep(S).path, 'saver');

  const stayS = { flags: { rift_breaker: 1, companions: { veyra: 1 } }, quests: {} };
  choose(mock(stayS), 'lumi_eve', 'Stay with Veyra.');
  assert.equal(stayS.flags.rb_eve_done, 1);
  assert.equal(stayS.flags.rb_lumi_dim, 3);
  assert.equal(stayS.flags.rb_fury, undefined);
  assert.equal(stayS.flags.rift_breaker, 1);
  assert.equal(BREAKER_TALK.lumi_eve(stayS).choice, undefined);
  assert.equal(BREAKER_TALK.lumi_eve(stayS).pages[0], LUMI_PLEAD[3]);
});

test('crown and betray are the two breaker endings, and the betray fight is not a combat call', () => {
  const ready = () => ({ flags: { rift_breaker: 1, rb_eve_done: 1, rb_keys_given: 1, rb_waves_done: 1, rb_aud_down: 1, companions: { veyra: 1 }, hel: 'kind' }, quests: {} });
  const crownS = ready();
  const crowned = choose(mock(crownS), 'veyra_crown', 'Crown her.');
  assert.equal(crownS.flags.breaker_end, 'crown');
  assert.equal(crownS.flags.lumi_left, 1);
  assert.match(crowned.pages[0], /Nine Realms freeze in neon blue/);
  const cSlides = breakerEpilogue(crownS);
  assert.equal(cSlides[0], 'The Nine Realms freeze in neon blue under a still aurora. Nothing burns. Nothing grows. Nothing is used up.');
  assert.equal(cSlides[2], 'Lumi drifted down the Rift and was gone. "I can\'t be a lamp in a place that doesn\'t want light. I love you. Goodbye."');
  assert.equal(cSlides.at(-3), 'Kael Frostfang was seen in Gloamhaven, lighting frost lanterns for nobody.');
  assert.equal(cSlides.at(-2), 'Halvard rules a small cold hold at the edge of the ice. It is his. It is very quiet.');
  assert.equal(cSlides.at(-1), 'Riftborn awakens.');
  assert.equal(scriptStep(crownS).end, 'crown');

  const betrayS = ready();
  const G = mock(betrayS);
  const betrayed = choose(G, 'veyra_crown', 'Betray her.');
  assert.equal(G.bosses, 0);
  assert.equal(betrayS.flags.breaker_end, 'betray');
  assert.equal(betrayed.encounter, 'veyra_betrayed');
  assert.equal(betrayed.pages[0], '...There it is. I wondered which of us would.');
  assert.equal(scriptStep(betrayS).beat, 'fight');
  assert.equal(scriptStep(betrayS).enemy, BREAKER_ENEMIES.veyra_betrayed);
  assert.equal(BREAKER_ENEMIES.veyra_betrayed.scale, 6);
  assert.equal(BREAKER_ENEMIES.veyra_betrayed.plate, true);
  assert.equal(BREAKER_ENEMIES.veyra_betrayed.hpMul, 14);
  assert.deepEqual(BREAKER_ENEMIES.veyra_betrayed.breaks, [0.6, 0.25]);
  assert.equal(BREAKER_ENEMIES.aud.scale, 5);
  assert.equal(BREAKER_ENEMIES.aud.plate, true);
  assert.equal(BREAKER_ENEMIES.aud.element, 'light');
  assert.equal(BREAKER_ENEMIES.aud.hpMul, 12);
  assert.deepEqual(BREAKER_ENEMIES.aud.breaks, [0.65, 0.3]);
  assert.equal(BREAKER_ENEMIES.aud.dies, 'Look after them. Somebody has to.');
  assert.equal(BREAKER_ENEMIES.kael_duel.scale, 5.5);
  const bSlides = breakerEpilogue(betrayS);
  assert.equal(bSlides[0], 'You stand alone at the Crown of Ice. The realms obey you. None of them sing.');
  assert.equal(bSlides[2], 'Lumi is dim, but she is still here. "I\'ll keep being here until you\'re you again."');
  assert.equal(bSlides.at(-2), 'Halvard\'s small cold hold thawed with everything else. He is a gatewright again, somewhere far away.');
  assert.equal(bSlides.at(-1), 'Riftborn awakens.');
  resolveEncounter(G, 'veyra_betrayed');
  assert.equal(scriptStep(betrayS).beat, 'epilogue');
  assert.equal(scriptStep(betrayS).end, 'betray');
});

test('Lumi dims by 15% a step, lessons are flags, and the turned ally is the newest one who is not Veyra', () => {
  assert.equal(lumiDim({}), 0);
  assert.equal(lumiGlow({}), 1);
  assert.equal(lumiGlow({ flags: { rb_lumi_dim: 1 } }), 1 - 0.15 * 1);
  assert.equal(lumiGlow({ flags: { rb_lumi_dim: 2 } }), 1 - 0.15 * 2);
  assert.equal(lumiGlow({ flags: { rb_lumi_dim: 3 } }), 1 - 0.15 * 3);
  assert.equal(lumiDim({ flags: { rb_lumi_dim: 9 } }), 3);
  assert.equal(lumiGlow({ flags: { rb_lumi_dim: 9, switched_to_saver: 1 } }), 1.25);
  assert.equal(FROST_SHADOW.rime_step.teach, 'Don\'t push through the cold. Let it carry you.');
  assert.equal(FROST_SHADOW.hush_lance.teach, 'Loud magic is for people who want to be stopped.');
  assert.equal(FROST_SHADOW.frost_veil.teach, 'Eira taught me this one. Use it kindly.');

  const pupil = mock({ flags: { rift_breaker: 1 } });
  assert.equal(lessonsKnown(pupil.S), 0);
  learnLesson(pupil, 'rime_step');
  learnLesson(pupil, 'hush_lance');
  assert.equal(lessonsKnown(pupil.S), 2);
  assert.equal(pupil.S.spells, undefined);
  assert.match(BREAKER_QUESTS.rift_breaker.steps[1](pupil.S), /2\/3/);
  pupil.S.spells = ['frost_veil'];
  assert.equal(lessonsKnown(pupil.S), 3);

  const party = { flags: { companions: {}, alliance: { alfheim: 'befriend', jotunheim: 'befriend' } } };
  party.flags.companions.lumi = 1;
  party.flags.companions.veyra = 1;
  party.flags.companions.ulfar = 1;
  assert.equal(turnCandidate(party), 'ulfar');
  const G = mock(party);
  assert.equal(turnAlly(G), 'ulfar');
  assert.equal(party.flags.rb_turned, 'ulfar');
  assert.equal(TURN_LINES.ulfar, 'Hills don\'t move for crowns. Neither do I.');
  assert.equal(turnCandidate({ flags: { companions: { veyra: 1 } } }), null);
  assert.equal(turnAlly(mock({ flags: { companions: { veyra: 1 } } })), null);

  const waves = defenceWaves({ flags: { alliance: { alfheim: 'befriend' }, hh_mordrath: 1 } });
  const raw = 3 + (7 - 1) - 1;
  assert.equal(waves, Math.max(2, Math.min(6, raw - 1)));
  assert.equal(defenceWaves({}), 6);
});

test('an old save drives the breaker step machine without the new fields', () => {
  const old = {};
  assert.equal(isBreaker(old), false);
  assert.deepEqual(breakerAllies(old), []);
  assert.equal(sabotaged(old).length, 7);
  assert.equal(defenceWaves(old), 6);
  assert.equal(turnCandidate(old), null);
  assert.equal(lessonsKnown(old), 0);
  assert.equal(breakerStep(old).beat, 'mistmere');
  assert.equal(scriptStep(old).path, 'saver');
  assert.equal(breakerEpilogue(old).at(-1), 'Riftborn awakens.');
  assert.equal(BREAKER_TALK.halvard_keys(old), null);
  assert.equal(BREAKER_TALK.veyra_crown(old), null);
  assert.equal(BREAKER_TALK.lumi_eve(old).choice, undefined);
  assert.doesNotThrow(() => {
    for (const quest of Object.values(BREAKER_QUESTS)) {
      for (const step of Object.values(quest.steps)) if (typeof step === 'function') step(old);
    }
    BREAKER_TALK.veyra_mistmere(old);
    advance(mock({}));
    resolveEncounter({ S: {} }, 'aud');
  });
  const api = installFinale(mock({}));
  assert.equal(api.step({}).beat, 'halvard');
  assert.equal(api.glow({}).toFixed(2), '1.00');
  assert.equal(api.breakerEpilogue({}).at(-1), 'Riftborn awakens.');
  assert.equal(TALK.gatewright({ flags: { rift_breaker: 1 }, quests: {}, met: {} }).choice.id, 'rb_keys');
});
