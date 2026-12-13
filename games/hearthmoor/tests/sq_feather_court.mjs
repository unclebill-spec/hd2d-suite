// Feathers and Pride: idle start on both alliance paths, as_sigrun lines stay hers,
// Eydis then Ragna, one reward, markers, and the asvalk sheet on the Goldspire actors.
// asgard.js is loaded so the real TALK.sigrun (Sigrun's Wings) is what installSideQuests captures.
// It pulls alfheim, which imports the browser package `three`. The stub is test-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

const { TALK, QUESTS, ITEMS, markerFor } = await import('../game/data.js');
await import('../game/asgard.js');
const { installSideQuests, sigrun_feathers, captain_ragna, captain_eydis, SQ_HOST_REACT } = await import('../game/side_quests.js');
const { Collide } = await import('../engine/collide.js');

function fresh(extra = {}) {
  return {
    flags: {}, quests: {}, found: {}, inv: {}, met: {},
    ...extra,
    flags: extra.flags || {},
    quests: extra.quests || {},
    found: extra.found || {},
    inv: extra.inv || {},
    met: extra.met || {},
  };
}

function mock(S) {
  const g = {
    S, toasts: [],
    toast(m) { g.toasts.push(m); },
    give(id, n = 1) { S.inv = S.inv || {}; S.inv[id] = (S.inv[id] || 0) + n; },
    setQuest(id, stage) { S.quests = S.quests || {}; S.quests[id] = stage; },
  };
  return g;
}

installSideQuests(mock(fresh()));

const START = [
  'Two of my captains have not spoken in a month. Over a storm. Who saw it first.',
  'I cannot order them to make up. You, though, are a stranger, and strangers carry letters. Start with Ragna.',
];
const STILL = ['Still at it? Captains, honestly.'];
const DONE = ['They are flying patrol together again. I never worried. Not even slightly.'];
const IDLE = "Stay low. I'll go high.";
const GROUNDED = '"Grounded. Don\'t ask."';
const LOCKED = '"The giants\' friend. I don\'t fly for you."';
const OFFER = '"The Dimming dulled my wings. I can\'t find my light."';
const COUNT = '"Feather, raven, storm. 0/3."';
const DOOR = '"The Reliquary door. Fly me there."';

const befriend = (extra = {}) => fresh({
  ...extra,
  flags: { alliance: { asgard: 'befriend' }, ...(extra.flags || {}) },
  quests: extra.quests || {},
});

test('quest text is the Story block, including the conquer step', () => {
  assert.equal(QUESTS.sq_feather_court.title, 'Feathers and Pride');
  assert.equal(QUESTS.sq_feather_court.giver, 'Sigrun Stormwing');
  assert.equal(QUESTS.sq_feather_court.side, true);
  assert.equal(QUESTS.sq_feather_court.steps[1], 'Carry Captain Ragna\'s apology to Captain Eydis.');
  assert.equal(QUESTS.sq_feather_court.steps[2], 'Carry Eydis\'s reply back to Ragna. It is short.');
  assert.equal(QUESTS.sq_feather_court.steps[3](befriend()), 'They shake hands. Sigrun pretends she was never worried.');
  assert.equal(QUESTS.sq_feather_court.steps[3](fresh({ flags: { alliance: { asgard: 'conquer' } } })), 'They shake hands, stiffly. Goldspire bows to you, and no one in it smiles.');
  assert.equal(QUESTS.as_sigrun.title, "Sigrun's Wings");
  assert.equal(QUESTS.as_sigrun.story, true);
  assert.equal(ITEMS.tonic.name, 'Hearth tonic');
  assert.deepEqual(sigrun_feathers(fresh()).pages, START);
  assert.equal(TALK.captain_ragna, captain_ragna);
  assert.equal(TALK.captain_eydis, captain_eydis);
});

test('the side quest starts from Sigrun\'s idle on befriend and on conquer', () => {
  const hello = befriend();
  const helloTalk = TALK.sigrun(hello);
  assert.deepEqual(helloTalk.pages, START);
  helloTalk.then(mock(hello));
  assert.equal(hello.quests.sq_feather_court, 1);
  assert.equal(hello.quests.as_sigrun, undefined);

  const joined = befriend({ quests: { as_sigrun: 3 }, flags: { companions: { sigrun: 1 } } });
  const joinedTalk = TALK.sigrun(joined);
  assert.deepEqual(joinedTalk.pages, START);
  joinedTalk.then(mock(joined));
  assert.equal(joined.quests.sq_feather_court, 1);
  assert.equal(joined.quests.as_sigrun, 3);

  const won = fresh({ flags: { alliance: { asgard: 'conquer' } } });
  const wonTalk = TALK.sigrun(won);
  assert.deepEqual(wonTalk.pages, START);
  assert.doesNotMatch(wonTalk.pages[0], /Grounded/);
  wonTalk.then(mock(won));
  assert.equal(won.quests.sq_feather_court, 1);
  assert.equal(won.flags.alliance.asgard, 'conquer');
});

test('Sigrun\'s own as_sigrun lines are not hijacked, including while the side quest is open', () => {
  const offer = befriend({ quests: { as_temple: 3 } });
  const offerTalk = TALK.sigrun(offer);
  assert.equal(offerTalk.pages[0], OFFER);
  assert.match(offerTalk.pages[1], /gold feather on a high roof/);
  offerTalk.then(mock(offer));
  assert.equal(offer.quests.as_sigrun, 1);
  assert.equal(offer.quests.sq_feather_court, undefined);

  const count = befriend({ quests: { as_sigrun: 1, as_temple: 3, sq_feather_court: 1 } });
  assert.equal(TALK.sigrun(count).pages[0], COUNT);
  assert.equal(count.quests.sq_feather_court, 1);
  assert.equal(count.quests.as_sigrun, 1);

  const door = befriend({ quests: { as_sigrun: 2, sq_feather_court: 2 } });
  assert.equal(TALK.sigrun(door).pages[0], DOOR);
  assert.equal(door.quests.sq_feather_court, 2);

  const locked = fresh({ flags: { rivals: { asgard: 'locked' } }, quests: { sq_feather_court: 1 } });
  assert.equal(TALK.sigrun(locked).pages[0], LOCKED);
  assert.equal(locked.quests.sq_feather_court, 1);

  const idle = befriend({ quests: { sq_feather_court: 1 } });
  assert.deepEqual(TALK.sigrun(idle).pages, STILL);
  assert.notEqual(TALK.sigrun(idle).pages[0], IDLE);

  const grounded = fresh({ flags: { alliance: { asgard: 'conquer' } }, quests: { sq_feather_court: 2 } });
  assert.deepEqual(TALK.sigrun(grounded).pages, STILL);
  assert.notEqual(TALK.sigrun(fresh({ flags: { alliance: { asgard: 'conquer' } } })).pages[0], GROUNDED);

  const doneBf = befriend({ quests: { as_sigrun: 3, sq_feather_court: 3 } });
  assert.deepEqual(TALK.sigrun(doneBf).pages, [SQ_HOST_REACT.sigrun.befriend[0]]);
  const doneWon = fresh({ flags: { alliance: { asgard: 'conquer' } }, quests: { sq_feather_court: 3 } });
  assert.deepEqual(TALK.sigrun(doneWon).pages, [SQ_HOST_REACT.sigrun.conquer[0]]);
  assert.equal(QUESTS.sq_feather_court.steps[3](doneWon), 'They shake hands, stiffly. Goldspire bows to you, and no one in it smiles.');
});

test('Eydis advances 1 to 2, and both of Ragna\'s choices pay once', () => {
  const letter = fresh({ quests: { sq_feather_court: 1 } });
  const ragna = TALK.captain_ragna(letter);
  assert.match(ragna.pages[0], /blue feather pressed in it/);
  assert.match(ragna.pages[1], /whoever saw it first/);
  assert.equal(ragna.then, undefined);
  assert.equal(letter.quests.sq_feather_court, 1);

  const eydis = TALK.captain_eydis(letter);
  assert.match(eydis.pages[0], /without any expression/);
  assert.equal(eydis.pages[1], 'Tell her I saw it first.');
  eydis.then(mock(letter));
  assert.equal(letter.quests.sq_feather_court, 2);
  const again = TALK.captain_eydis(letter);
  assert.deepEqual(again.pages, ['I did see it first.']);
  assert.equal(again.then, undefined);
  assert.equal(letter.quests.sq_feather_court, 2);

  function pay(label, flag) {
    const S = fresh({ quests: { sq_feather_court: 2 }, inv: { tonic: 0 } });
    const talk = TALK.captain_ragna(S);
    assert.equal(talk.choice.id, 'sq_feather');
    assert.deepEqual(talk.choice.options.map((o) => o.label), ['"Tell her I saw it first."', '"She misses you." (soften it)']);
    const G = mock(S);
    const picked = talk.choice.options.find((o) => o.label === label).pick(G);
    assert.equal(S.flags.sq_feather, flag);
    assert.equal(S.quests.sq_feather_court, 3);
    assert.equal(S.inv.tonic, 3);
    assert.equal(S.gems.rift_shard, 1);
    assert.equal(talk.choice.options.length, 2);
    if (flag === 'honest') assert.match(picked.pages[0], /laughs until she has to sit down/);
    else assert.match(picked.pages[1], /bigger valkyrie/);
    const after = TALK.captain_ragna(S);
    assert.deepEqual(after.pages, ['Fair skies, stranger.']);
    assert.equal(after.choice, undefined);
    assert.equal(S.inv.tonic, 3);
    assert.equal(S.gems.rift_shard, 1);
    assert.equal(S.quests.sq_feather_court, 3);
  }
  pay('"Tell her I saw it first."', 'honest');
  pay('"She misses you." (soften it)', 'soft');
});

test('markers: no start mark on Sigrun, turn-in on Eydis then Ragna', () => {
  assert.equal(markerFor('sigrun', fresh()), null);
  assert.equal(markerFor('sigrun', befriend()), null);
  assert.equal(markerFor('sigrun', fresh({ flags: { alliance: { asgard: 'conquer' } } })), null);
  assert.equal(markerFor('sigrun', befriend({ quests: { as_temple: 3 } })), 'quest_mark');
  assert.equal(markerFor('sigrun', befriend({ quests: { sq_feather_court: 1 } })), null);
  assert.equal(markerFor('captain_eydis', fresh()), null);
  assert.equal(markerFor('captain_ragna', fresh()), null);
  assert.equal(markerFor('captain_eydis', fresh({ quests: { sq_feather_court: 1 } })), 'quest_turnin');
  assert.equal(markerFor('captain_ragna', fresh({ quests: { sq_feather_court: 1 } })), null);
  assert.equal(markerFor('captain_ragna', fresh({ quests: { sq_feather_court: 2 } })), 'quest_turnin');
  assert.equal(markerFor('captain_eydis', fresh({ quests: { sq_feather_court: 2 } })), null);
  assert.equal(markerFor('captain_ragna', fresh({ quests: { sq_feather_court: 3 }, flags: { sq_feather: 'honest' } })), null);
  assert.equal(markerFor('captain_eydis', fresh({ quests: { sq_feather_court: 3 }, flags: { sq_feather: 'soft' } })), null);
  assert.equal(markerFor('sigrun', fresh({ quests: { sq_feather_court: 3 } })), null);
});

test('asvalk sheet and the two Goldspire actors', () => {
  const root = new URL('../', import.meta.url);
  const artPng = readFileSync(new URL('art/asgard/sprite/as_valkyries.png', root));
  const pubPng = readFileSync(new URL('areas/asgard/public/art/sprite/asvalk.png', root));
  assert.equal(createHash('sha256').update(artPng).digest('hex'), createHash('sha256').update(pubPng).digest('hex'));
  assert.equal(artPng.readUInt32BE(16), 480);
  assert.equal(artPng.readUInt32BE(20), 352);
  const art = JSON.parse(readFileSync(new URL('art/asgard/sprite/as_valkyries.json', root), 'utf8'));
  const pub = JSON.parse(readFileSync(new URL('areas/asgard/public/art/sprite/asvalk.json', root), 'utf8'));
  assert.deepEqual(art.size, [480, 352]);
  assert.deepEqual(pub.size, [480, 352]);
  assert.equal(art.image, 'as_valkyries.png');
  assert.equal(pub.image, 'asvalk.png');
  assert.equal(art.roles.ragna.row, 0);
  assert.equal(art.roles.eydis.row, 4);
  assert.deepEqual(art.roles.ragna.anims, ['idle', 'walk']);
  assert.deepEqual(art.roles.eydis.anims, ['idle', 'walk']);
  const meta = JSON.parse(readFileSync(new URL('areas/asgard/public/art/sprite/actors.json', root), 'utf8'));
  assert.equal(meta.roles.captain_ragna.sheet, 'asvalk');
  assert.equal(meta.roles.captain_ragna.row, 0);
  assert.equal(meta.roles.captain_ragna.kind, 'human');
  assert.deepEqual(meta.roles.captain_ragna.anims, ['idle', 'walk']);
  assert.equal(meta.roles.captain_eydis.sheet, 'asvalk');
  assert.equal(meta.roles.captain_eydis.row, 4);
  assert.equal(meta.roles.captain_eydis.kind, 'human');
  assert.deepEqual(meta.roles.captain_eydis.anims, ['idle', 'walk']);
  assert.deepEqual(meta.sheets.asvalk, { json: 'asvalk.json', image: 'asvalk.png' });

  const src = JSON.parse(readFileSync(new URL('areas/src/asgard.json', root), 'utf8'));
  const built = JSON.parse(readFileSync(new URL('areas/asgard/scene.json', root), 'utf8'));
  const byId = (list, id) => list.find((a) => a.id === id);
  for (const id of ['captain_ragna', 'captain_eydis']) {
    const a = byId(src.actors, id);
    const b = byId(built.actors, id);
    assert.equal(a.role, id);
    assert.equal(a.behavior, 'idle');
    assert.equal(a.talkable, true);
    assert.equal(a.name, id === 'captain_ragna' ? 'Captain Ragna' : 'Captain Eydis');
    assert.deepEqual(a.pos, b.pos);
    assert.equal(a.facing, b.facing);
  }
  assert.deepEqual(byId(src.actors, 'captain_ragna').pos, [3.2, -1.6]);
  assert.deepEqual(byId(src.actors, 'captain_eydis').pos, [5.6, -1.6]);
  assert.deepEqual(byId(src.actors, 'sigrun').pos, [-4.2, -3.2]);
  assert.deepEqual(byId(built.actors, 'sigrun').pos, [-4.2, -3.2]);

  const scene = built;
  const col = new Collide(scene.collision);
  const spawn = scene.player.pos;
  const cell = scene.collision.cell;
  const h0 = col.canStand(spawn[0], spawn[1], col.height(spawn[0], spawn[1]), 0.28);
  assert.notEqual(h0, null);
  const key = (x, z) => `${Math.round(x / cell)}:${Math.round(z / cell)}`;
  const seen = new Set([key(spawn[0], spawn[1])]);
  const q = [[spawn[0], spawn[1], h0]];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (q.length) {
    const [x, z, h] = q.shift();
    for (const [dx, dz] of dirs) {
      const nx = Math.round((x + dx * cell) * 4) / 4;
      const nz = Math.round((z + dz * cell) * 4) / 4;
      const k = key(nx, nz);
      if (seen.has(k)) continue;
      const nh = col.canStand(nx, nz, h, 0.28);
      if (nh == null) continue;
      seen.add(k);
      q.push([nx, nz, nh]);
    }
  }
  for (const id of ['captain_ragna', 'captain_eydis']) {
    const [x, z] = byId(src.actors, id).pos;
    assert.notEqual(col.canStand(x, z, col.height(x, z), 0.28), null, id);
    assert.ok(seen.has(key(x, z)), id + ' walks from the spawn');
    const ds = Math.hypot(x - spawn[0], z - spawn[1]);
    assert.ok(ds > 3, id + ' stays out of the player crop');
    const sig = byId(src.actors, 'sigrun').pos;
    assert.ok(Math.hypot(x - sig[0], z - sig[1]) > 3, id + ' is clear of Sigrun');
  }
  const rp = byId(src.actors, 'captain_ragna').pos;
  const ep = byId(src.actors, 'captain_eydis').pos;
  const apart = Math.hypot(rp[0] - ep[0], rp[1] - ep[1]);
  assert.ok(apart > 2 && apart < 8);
});
