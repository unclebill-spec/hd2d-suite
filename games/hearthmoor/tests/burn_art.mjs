// node --test tests/burn_art.mjs : burn art is a byte copy, tables name real rows, frost minis force frost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const staging = '/workspace/hearthmoor-staging/art/burn-v3';   // v3 (HA-8 readability, Dec 12) replaces v2 burn-20261207
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

const pairs = [
  ['fx/burn_fx.png', 'art/burn/burn_fx.png'],
  ['fx/burn_fx.json', 'art/burn/burn_fx.json'],
  ['props/burn_props.png', 'art/burn/burn_props.png'],
  ['props/burn_props.json', 'art/burn/burn_props.json'],
  ['creatures/burn_minis.png', 'art/burn/burn_minis.png'],
  ['creatures/burn_minis.json', 'art/burn/burn_minis.json'],
];
for (const area of ['niflheim']) {
  pairs.push(['creatures/burn_minis.png', `areas/${area}/public/art/sprite/burn_minis.png`]);
  pairs.push(['creatures/burn_minis.json', `areas/${area}/public/art/sprite/burn_minis.json`]);
}

test('copied burn files hash-equal the staging masters', () => {
  for (const [src, dst] of pairs) {
    const a = join(staging, src), b = join(root, dst);
    assert.equal(existsSync(b), true, dst);
    assert.equal(sha(b), sha(a), dst);
  }
});

const { PLACES, SPELL_FX, linked } = await import('../game/burn.js');
const { BASES, RARE_AREAS, ROAM_CHANCE, makeRare } = await import('../game/rares.js');

const fxNames = new Set(Object.keys(JSON.parse(readFileSync(join(root, 'art/burn/burn_fx.json'), 'utf8')).effects));
const propNames = new Set(Object.keys(JSON.parse(readFileSync(join(root, 'art/burn/burn_props.json'), 'utf8')).effects));

test('burn tables only name effects that exist, and every area exists', () => {
  const areas = Object.keys(PLACES);
  assert.deepEqual(areas.sort(), ['glowmines', 'helheim', 'hollows', 'niflheim', 'ravenhold', 'rift', 'rimecaves']);
  for (const area of areas) {
    assert.equal(existsSync(join(root, 'areas', area, 'scene.json')), true, area);
    let props = 0;
    for (const row of PLACES[area]) {
      assert.equal(fxNames.has(row.name) || propNames.has(row.name), true, row.name);
      if (propNames.has(row.name)) props++;
      for (const extra of linked(row.name)) assert.equal(fxNames.has(extra.name), true, extra.name);
    }
    assert.ok(props >= 4 && props <= 8, area + ' props ' + props);
  }
  for (const name of Object.values(SPELL_FX)) assert.equal(fxNames.has(name), true, name);
  assert.equal(/finale|riftbreaker/.test(readFileSync(join(root, 'game/burn.js'), 'utf8')), false);
});

const FROST = ['niflheim'];   // Mistmere only: iceglow / rimecaves keep their own daily rares unchanged
const wantRole = (row) => ({ sheet: 'burnminis', row, kind: 'enemy', anims: ['idle', 'walk'], enemy: true });

test('mini bases exist, force frost, and each frost area registers the roles', () => {
  assert.equal(ROAM_CHANCE, 0.3);
  assert.deepEqual(RARE_AREAS.mossglen.bases, ['elderwraith', 'deathlord']);
  assert.deepEqual(RARE_AREAS.hollows.bases, ['elderwraith', 'deathlord']);
  assert.deepEqual(RARE_AREAS.vanaheim.bases, ['sporemother']);
  assert.deepEqual(RARE_AREAS.niflheim.bases, ['mini_frost_moth', 'mini_shard_hound']);
  assert.deepEqual(RARE_AREAS.niflheim.els, ['frost']);
  for (const base of ['mini_frost_moth', 'mini_shard_hound']) {
    assert.equal(BASES[base].els.length, 1);
    assert.equal(BASES[base].els[0], 'frost');
    assert.equal(BASES[base].boss, undefined);
    assert.equal(BASES[base].minion, undefined);
    for (let seed = 1; seed <= 12; seed++) {
      const R = makeRare({ base, seed });
      assert.equal(R.el, 'frost', base + ' ' + seed);
      assert.equal(R.D.els, undefined);
      assert.equal(R.D.boss, undefined);
    }
  }
  assert.equal(makeRare({ base: 'mini_frost_moth', el: 'blood', seed: 1 }).el, 'blood');   // an explicit element still wins
  const seen = new Set();
  for (let seed = 1; seed <= 24; seed++) seen.add(makeRare({ base: 'elderwraith', seed }).el);
  assert.ok(seen.size > 1, 'elderwraith element list changed');
  const nifl = readFileSync(join(root, 'game/niflheim.js'), 'utf8');
  const jot = readFileSync(join(root, 'game/jotunheim.js'), 'utf8');
  assert.match(nifl, /RARE_AREAS\.iceglow = \{ bases: \['mistalpha', 'spiritprime'\], spots: \[\[6\.0, -3\.0\], \[-2\.4, 3\.4\]\] \}/);   // unchanged
  assert.match(jot, /RARE_AREAS\.rimecaves = \{ bases: \['frostmother', 'avalanche'\], spots: \[\[5\.2, -3\.2\], \[-4\.6, 2\.6\]\] \}/);   // unchanged
  for (const area of ['iceglow', 'rimecaves']) assert.equal(existsSync(join(root, 'areas', area, 'public/art/sprite/burn_minis.png')), false, area);
  for (const area of FROST) {
    const actors = JSON.parse(readFileSync(join(root, 'areas', area, 'public/art/sprite/actors.json'), 'utf8'));
    assert.deepEqual(actors.sheets.burnminis, { json: 'burn_minis.json', image: 'burn_minis.png' });
    assert.deepEqual(actors.roles.mini_shard_hound, wantRole(0));
    assert.deepEqual(actors.roles.mini_frost_moth, wantRole(4));
  }
  // existing roles in those files still resolve (a sheet key the area already had)
  const nf = JSON.parse(readFileSync(join(root, 'areas/niflheim/public/art/sprite/actors.json'), 'utf8'));
  assert.equal(nf.roles.mist_stalker.enemy, true);
  assert.ok(nf.sheets.nfenemy);
});
