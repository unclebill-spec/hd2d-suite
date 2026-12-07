// A mid-opening exit must still start Lanterns Down. abandon() (area change) and Continue of a
// save whose flags.intro is still 'playing' used to mark the opening 'skipped' without eveGrant(),
// so Marla and Tib showed ! immediately and Grandpa Alder had none.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { getElementById: () => ({ hidden: true }) };
const { markerFor } = await import('../game/data.js');
const { Intro, settlePlayingIntro } = await import('../game/intro.js');

function world(flags) {
  const S = { quests: { bread: 0, tea: 0, cat: 0 }, flags: { ...flags }, inv: {}, met: {} };
  const G = { S, toasts: [], give(i, n = 1) { S.inv[i] = (S.inv[i] || 0) + n; } };
  G.intro = new Intro(G);
  return G;
}

test('mid-opening abandon and Continue grant Lanterns Down; old saves keep Marla and Tib', () => {
  const ok = (c, m) => assert.ok(c, m);

  // (a) an active opening ended by abandon()
  const a = world({ intro: 'playing' });
  a.intro.active = true;
  a.intro.abandon();
  ok(a.S.flags.ew_on === 1, 'abandon sets ew_on');
  ok(a.S.flags.intro === 'skipped', 'abandon marks skipped');
  ok(a.S.inv.eve_sigil === 1, 'abandon gives one sigil');
  ok(markerFor('elder', a.S) === 'quest_mark', 'Alder ! after abandon');
  ok(markerFor('baker', a.S) === null, 'Marla waits after abandon');
  ok(markerFor('kid', a.S) === null, 'Tib waits after abandon');
  a.intro.active = true;
  a.intro.abandon();
  ok(a.S.inv.eve_sigil === 1, 'second abandon does not give another sigil');
  const idle = world({ intro: 'playing' });
  idle.intro.abandon();
  ok(idle.S.flags.ew_on == null, 'abandon while inactive does not start Lanterns Down');

  // (b) Continue of a save made mid-opening (intro not active this session; the load path helper)
  const b = world({ intro: 'playing' });
  ok(b.intro.active === false, 'loaded save has not started the opening');
  ok(settlePlayingIntro(b) === true, 'load path settles a playing save');
  ok(b.S.flags.intro === 'skipped', 'Continue marks skipped');
  ok(b.S.flags.ew_on === 1, 'Continue sets ew_on');
  ok(b.S.inv.eve_sigil === 1, 'Continue gives one sigil');
  ok(markerFor('elder', b.S) === 'quest_mark', 'Alder ! after Continue');
  ok(markerFor('baker', b.S) === null && markerFor('kid', b.S) === null, 'Marla and Tib wait after Continue');
  ok(settlePlayingIntro(b) === false && b.S.inv.eve_sigil === 1, 'second Continue does not grant again');

  // (c) old save: intro already done, no ew_on
  const old = world({ intro: 'done' });
  ok(settlePlayingIntro(old) === false, 'done save is left alone');
  ok(old.S.flags.ew_on == null && old.S.inv.eve_sigil == null, 'old save gains no flag and no sigil');
  ok(markerFor('baker', old.S) === 'quest_mark' && markerFor('kid', old.S) === 'quest_mark', 'old Marla and Tib keep !');
  ok(markerFor('elder', old.S) === null, 'old Alder has no Lanterns Down mark');
  old.S.flags.intro = 'skipped';
  ok(settlePlayingIntro(old) === false && markerFor('baker', old.S) === 'quest_mark' && markerFor('kid', old.S) === 'quest_mark',
    'already-skipped save without ew_on keeps the errand marks');
});
