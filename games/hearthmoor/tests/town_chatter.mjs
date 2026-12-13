// node --test tests/town_chatter.mjs : Pack 12 (town and shop chatter). Run after the block is pasted at the end of game/data.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TALK, stormTalk } from '../game/data.js';

const mk = (o = {}) => ({ quests: {}, flags: {}, met: {}, inv: {}, found: {}, day: 3, t: 0.4, ...o });
// [id, state builder, old pages (the pool's first entry), page index]
const CASES = [
  ['hilde', () => mk({ met: { hilde: 1 } }), ["Lamps are lit, roads are walkable. Your standing is in the Factions tab (H). Wear a title if you have earned one."], 0],
  ['hilde', () => mk({ met: { hilde: 1 }, quests: { gate: 3, altar: 3 }, flags: { bf_done: 1, temple_lit: 1 } }), ["Mother Ilse writes that you've a steady hand. From her, that's a medal."], 0],
  ['elder', () => mk({ quests: { cat: 3, tea: 3, bread: 3 } }), ["Bread delivered, tea brewed, cat home. That's a proper day's work in Hearthmoor.", "Sit a while. The lamps will be on soon, and the fireflies always come to see them."], 0],
  ['elder', () => mk(), ["That old gate up on the terrace hums when the moss is happy. Today it's practically singing.", "Step into the swirl and you'll come out in Mossglen. Mind your manners with the owl."], 0],
  ['elder', () => mk({ flags: { temple_lit: 1 } }), ["The Temple's lit, and by a Hearthmoor hand. Aldis would have been insufferable about it. Proudly."], 0],
  ['harbormaster', () => mk({ quests: { harbor: 3 }, flags: { bf_done: 1 } }), ["Back from the Crossing in one piece? Good. The Guild keeps a better ledger than I do, and that is saying something."], 0],
  ['harbormaster', () => mk({ quests: { harbor: 3 }, flags: { bf_done: 1, temple_lit: 1 } }), ["See that blue at the top of the hill? The Temple's lit. I've watched that light forty years. I missed it."], 0],
  ['quartermaster', () => mk({ met: { sable: 1 } }), ["Back again. Business, or just admiring the boats?"], 0],
  ['gatewright', () => mk({ met: { halvard: 1 }, quests: { harbor: 3 }, flags: { bf_done: 1 } }), ["The ledger is open. What do you need?"], 0],
  ['innkeeper', () => mk(), ["Welcome to the Kettle & Key. We're waiting on Marla's bread for supper, if you're heading up to the plaza."], 0],
  ['innkeeper', () => mk({ quests: { bread: 3 }, flags: { lantern: 'family' } }), ["The laundry over the stairs? That's mine. Mind the socks."], 1],
  ['baker', () => mk({ quests: { bread: 3 } }), ["Bram says it was the best loaf of the week. He says that every week, but I like hearing it.", "If you ever want to watch the oven at dusk, the crust goes the colour of lamplight."], 0],
  ['kid', () => mk({ quests: { cat: 3 } }), ["Pudding is asleep on the bread crate again. Marla pretends to mind.", "Race you to the top of the stairs!"], 0],
  ['herbalist', () => mk({ quests: { tea: 3 } }), ["The tea is steeping beautifully. The whole lane smells like a summer night."], 0],
  ['musician', () => mk(), ["Requests? I know three songs and all of them are about bread.", "This one's called \"Crust\". It's about bread."], 0],
  ['gardener', () => mk(), ["The geraniums like the dusk best. So do I.", "If you see Wren, tell her the mint is trying to escape again."], 0],
  ['dog', () => mk(), ["Biscuit wags so hard his whole back half wags too."], 0],
  ['chicken', () => mk(), ["Bawk.", "Mrs. Cluck regards you with one eye, then the other. You pass inspection."], 0],
  ['dockkid', () => mk({ found: { rh_spring: 1 } }), ["You found the fizzy spring! Don't tell the gulls."], 0],
  ['cat', () => mk({ cat: 'home' }), ["Pudding blinks slowly at you. That means friend."], 0],
  ['cat', () => mk({ cat: 'follow' }), ["Pudding bumps her head against your boot. Onward, apparently."], 0],
  ['owl', () => mk(), ["Hoo. Hoo-hoo.", "(The owl looks at the shrine, then at you, then at the shrine. You feel welcome.)"], 0],
  ['keeper', () => mk(), ["The moss remembers every footstep. Walk kindly and it will hum for you.", "The gate will always take you home. Hearthmoor is only a swirl away."], 0],
];

test('every town idle pool: same page count, only known lines, more than one variant shows', () => {
  for (const [id, st, old, at] of CASES) {
    const seen = new Set();
    for (let i = 0; i < 300; i++) {
      const e = TALK[id](st());
      assert.ok(e && Array.isArray(e.pages), id + ' has pages');
      const got = e.pages.slice(at, at + old.length);
      assert.equal(got.length, old.length, id + ' keeps its page count');
      for (const p of got) assert.ok(p.length > 0 && p.length <= 190, id + ' line length: ' + p);
      seen.add(got.join(' | '));
    }
    assert.ok(seen.size >= 2, id + ' rotates (saw ' + seen.size + ')');
    assert.ok(seen.has(old.join(' | ')), id + ' still shows its original line');
  }
});

test('quests, offers, hubs and storm lines pass through untouched', () => {
  const q0 = TALK.baker(mk({ quests: { bread: 0, cat: 0, tea: 0 } }));                       // first meeting: Marla's offer, the loaf, the quest
  assert.ok(typeof q0.then === 'function' && q0.pages[0].startsWith('Oh, a new face!'));
  assert.ok(TALK.innkeeper(mk({ quests: { bread: 1 } })).pages[0].startsWith('Is that... a hearthloaf'));
  assert.ok(TALK.quartermaster(mk({ met: { sable: 1 } })).choice.options.length >= 2, 'Sable keeps her hub');
  assert.ok(TALK.gatewright(mk({ met: { halvard: 1 }, flags: { bf_done: 1 }, quests: { harbor: 3 } })).choice.options.length >= 3, 'Halvard keeps his hub');
  const sS = mk({ flags: { storm: 'here' }, quests: { bread: 3, cat: 3, tea: 3 } });
  const st = stormTalk('baker', sS, TALK.baker(sS), 'plaza');
  assert.ok(st.storm === true && st.pages[0].startsWith('Storm over the Rift again.') && st.pages.length === 2, 'the storm lead still wins, page count kept');
});

test('no gross words, no "plate", Guild rank never Rift Warden in the new lines', () => {
  const bad = /slime|slimy|snot|vomit|puke|poop|\bplate\b|Rift Warden/i;
  for (const [id, st] of CASES) for (let i = 0; i < 60; i++) for (const p of TALK[id](st()).pages) assert.ok(!bad.test(p), p);
});
