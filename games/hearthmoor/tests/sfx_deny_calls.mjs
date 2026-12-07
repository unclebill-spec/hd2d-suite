// Source check (no DOM): gate_locked plays in sealedLook, and error plays on the shop
// buy denies and the forge blocked returns. The audio table itself is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../game/${name}`, import.meta.url), 'utf8');
const SFX = (kind) => `G.audio && G.audio.sfx('${kind}')`;

function between(src, start, end) {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `missing ${start}`);
  const j = end ? src.indexOf(end, i + start.length) : src.length;
  assert.ok(j > i, `missing ${end} after ${start}`);
  return src.slice(i, j);
}

function count(src, needle) {
  return src.split(needle).length - 1;
}

test('sealedLook plays gate_locked once in each dialogue branch', () => {
  const fn = between(read('game.js'), 'function sealedLook(ctx)', 'async function go(');
  const guard = fn.indexOf('if (!g) return false');
  assert.ok(guard >= 0, 'sealedNear miss still returns false');
  assert.equal(count(fn.slice(0, guard), SFX('gate_locked')), 0, 'no gate_locked before a gate is found');

  const district = between(fn, 'if (g.district)', 'if (g.arch)');
  const arch = between(fn, 'if (g.arch)', 'openDialogue(');
  const hue = fn.slice(fn.indexOf('openDialogue(', fn.indexOf('if (g.arch)')));
  for (const [name, part] of [['district', district], ['arch', arch], ['hue', hue]]) {
    assert.equal(count(part, SFX('gate_locked')), 1, `${name} plays gate_locked once`);
  }
  assert.ok(district.indexOf(SFX('gate_locked')) < district.indexOf('return true'));
  assert.ok(arch.indexOf(SFX('gate_locked')) < arch.indexOf('return G.crossing.look(g)'));
  assert.ok(hue.indexOf(SFX('gate_locked')) < hue.lastIndexOf('return true'));
  assert.equal(count(fn, SFX('gate_locked')), 3);
});

test('shop buy denies play error next to Not enough gold and Bag full', () => {
  const shop = read('shop.js');
  const act = between(shop, '  act() {', '  setTab(');
  const gold = act.split('\n').find((l) => l.includes("toast('Not enough gold'"));
  const bag = act.split('\n').find((l) => l.includes("toast('Bag full'"));
  assert.ok(gold && gold.includes(SFX('error')) && gold.includes('return false'), gold);
  assert.ok(bag && bag.includes(SFX('error')) && bag.includes('return false'), bag);
  assert.equal(count(act, SFX('error')), 2);
  const bank = shop.split('\n').find((l) => l.includes('The vault is full'));
  assert.ok(bank && !bank.includes("sfx('error')"), 'bank deny stays silent');
});

test('forge blocked temper, punch, and reroll play error before the return', () => {
  const forge = read('forge.js');
  const temper = between(forge, '  doTemper(slot, rnd)', '  orri()');
  const punch = between(forge, '  doPunch(slot)', '  doReroll(');
  const reroll = between(forge, '  doReroll(slot, stat, rnd)', '');
  for (const [name, fn] of [['doTemper', temper], ['doPunch', punch], ['doReroll', reroll]]) {
    const line = fn.split('\n').find((l) => l.includes('if (r.blocked)'));
    assert.ok(line, `${name} missing r.blocked`);
    const sfxAt = line.indexOf(SFX('error'));
    const retAt = line.indexOf('return');
    assert.ok(sfxAt >= 0 && retAt > sfxAt, `${name} plays error before return: ${line}`);
  }
  assert.match(temper, /Short on gold\. The forge eats coal and coal costs coin\. I'll keep the fire warm for you\./);
  assert.match(temper, /Short on iron\. Scrap something you've outgrown, and I'll sort the bits\./);
  assert.match(temper, /That's as far as this piece goes\. A Common can't carry a Legendary's fire\. Bring me something rarer\./);
  assert.match(temper, /Not today: \$\{r\.blocked\}\./);
  assert.match(temper, /G\.audio && G\.audio\.sfx\(r\.ok \? 'craft_rare' : 'error'\)/);
});
