// node --test tests/keys_gh.mjs : G / H belong to the game (Gear / Factions); the engine's pad toggles on G / H are opted out.
// Before: engine/main.js toggled the on-screen pad on G and flipped it on H while game.js opened Gear / Factions on the same keys.
// It only stayed hidden because game.js registers its keydown listener first and opening the hero screen makes blockInput() true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const engine = readFileSync(new URL('engine/main.js', root), 'utf8');
const game = readFileSync(new URL('game/game.js', root), 'utf8');

test('engine G / H pad toggles are guarded by opts.noPadKeys', () => {
  assert.match(engine, /if \(k === 'g' && !opts\.noPadKeys\) togglePad\(\);/);
  assert.match(engine, /if \(k === 'h' && !opts\.noPadKeys\) toggleHand\(\);/);
  assert.doesNotMatch(engine, /if \(k === 'g'\) togglePad\(\)/);
  assert.doesNotMatch(engine, /if \(k === 'h'\) toggleHand\(\)/);
});

test('Hearthmoor boots the engine with noPadKeys and keeps G = Gear, H = Factions', () => {
  assert.match(game, /boot\(\{[\s\S]*?noPadKeys: true[\s\S]*?\}\)/);
  assert.match(game, /if \(k === 'g'\) \{ HUI\.tab = 3;/);
  assert.match(game, /if \(k === 'h'\) \{ HUI\.tab = 4;/);
});
