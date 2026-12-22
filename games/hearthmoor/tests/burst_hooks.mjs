// node --test tests/burst_hooks.mjs : burst voice gate, portrait/horizon paths, 404 no-op, sw burst lazy
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BARK_COOLDOWN_MS, dbToGain, BarkGate, barkUrl, bossBarkUrl } from '../game/voice.js';
import { realmForArea, isOutdoorArea, attachHorizon, HORIZON_INTERIORS } from '../engine/horizon.js';
import { portraitCandidates, bossSplashUrl, cgUrl, probeImage } from '../game/burst_ui.js';

const BANNED = ['art/portraits/', 'art/cgs/', 'art/horizons/', 'audio/sfx/barks/'];

test('bark cooldown and boss duck gain', () => {
  assert.equal(typeof BARK_COOLDOWN_MS, 'number');
  assert.ok(BARK_COOLDOWN_MS >= 2500 && BARK_COOLDOWN_MS <= 3000);
  const gain = dbToGain(-4);
  assert.ok(Number.isFinite(gain));
  assert.ok(Math.abs(gain - 0.630957) < 1e-6, `dbToGain(-4) = ${gain}`);
});

test('BarkGate admits combat barks on a fake clock', () => {
  let t = 0;
  const gate = new BarkGate(() => t);

  const first = gate.request({ speaker: 'eira', priority: 'combat' });
  assert.deepEqual(first, { play: true, interrupt: false, reason: 'ok' });
  gate.started({ speaker: 'eira', priority: 'combat' });

  t += 100;
  const overlap = gate.request({ speaker: 'bryn', priority: 'combat' });
  assert.deepEqual(overlap, { play: false, interrupt: false, reason: 'playing' });
  const overlapSame = gate.request({ speaker: 'eira', priority: 'combat' });
  assert.equal(overlapSame.play, false);
  assert.equal(overlapSame.reason, 'playing');

  gate.ended();
  const second = gate.request({ speaker: 'bryn', priority: 'combat' });
  assert.deepEqual(second, { play: false, interrupt: false, reason: 'cooldown' });
  const same = gate.request({ speaker: 'eira', priority: 'combat' });
  assert.equal(same.play, false);
  assert.ok(same.reason === 'cooldown' || same.reason === 'speaker');

  t += BARK_COOLDOWN_MS;
  const later = gate.request({ speaker: 'bryn', priority: 'combat' });
  assert.deepEqual(later, { play: true, interrupt: false, reason: 'ok' });
});

test('BarkGate same-speaker cooldown refuses only that speaker', () => {
  let t = 5000;
  const gate = new BarkGate(() => t);
  gate.started('eira', 'combat');
  gate.ended();
  // Global window is open; the speaker stamp from started() is still inside the cooldown.
  gate.lastStart = t - BARK_COOLDOWN_MS;
  const same = gate.request({ speaker: 'eira', priority: 'combat' });
  assert.deepEqual(same, { play: false, interrupt: false, reason: 'speaker' });
  const other = gate.request({ speaker: 'bryn', priority: 'combat' });
  assert.deepEqual(other, { play: true, interrupt: false, reason: 'ok' });
});

test('BarkGate boss priority plays during cooldown and interrupts combat', () => {
  let t = 0;
  const gate = new BarkGate(() => t);
  gate.started('eira', 'combat');
  t += 50;
  const during = gate.request({ speaker: 'warden', priority: 'boss' });
  assert.deepEqual(during, { play: true, interrupt: true, reason: 'boss' });
  assert.equal(gate.request({ speaker: 'bryn', priority: 'combat' }).play, false);

  gate.ended();
  const quiet = gate.request({ speaker: 'warden', priority: 'boss' });
  assert.deepEqual(quiet, { play: true, interrupt: false, reason: 'boss' });
  const stillCooled = gate.request({ speaker: 'bryn', priority: 'combat' });
  assert.deepEqual(stillCooled, { play: false, interrupt: false, reason: 'cooldown' });
});

test('barkUrl and bossBarkUrl keep bark paths and reject invalid ids', () => {
  assert.equal(barkUrl('strike'), 'audio/sfx/barks/strike.ogg');
  assert.equal(barkUrl('audio/sfx/barks/strike.ogg'), 'audio/sfx/barks/strike.ogg');
  assert.equal(barkUrl('boss_01_glenheart'), 'audio/sfx/barks/boss_01_glenheart.ogg');
  assert.equal(bossBarkUrl('glenheart'), 'audio/sfx/barks/boss_glenheart.ogg');
  assert.equal(bossBarkUrl('boss_01_glenheart'), 'audio/sfx/barks/boss_01_glenheart.ogg');

  for (const bad of ['Strike', 'has space', 'has-dash', 'a/b', '../x', 'foo.ogg', '', null, 3]) {
    assert.equal(barkUrl(bad), null, `barkUrl ${JSON.stringify(bad)}`);
  }
  assert.equal(barkUrl('audio/sfx/barks/Strike.ogg'), null);
  assert.equal(barkUrl('audio/sfx/barks/../strike.ogg'), null);
  assert.equal(barkUrl('audio/music/strike.ogg'), null);
  for (const bad of ['Glenheart', 'glen heart', 'a/b', '../x', null, 3]) {
    assert.equal(bossBarkUrl(bad), null, `bossBarkUrl ${JSON.stringify(bad)}`);
  }
});

test('portrait candidates: expression, neutral fallback, dedupe, invalid rejection', () => {
  assert.deepEqual(portraitCandidates('Eira', 'angry'), [
    'art/portraits/eira_angry.webp',
    'art/portraits/eira_neutral.webp',
  ]);
  assert.deepEqual(portraitCandidates('eira', null), ['art/portraits/eira_neutral.webp']);
  assert.deepEqual(portraitCandidates('eira', ''), ['art/portraits/eira_neutral.webp']);
  const neutral = portraitCandidates('  Eira  ', 'Neutral');
  assert.deepEqual(neutral, ['art/portraits/eira_neutral.webp']);
  assert.equal(new Set(neutral).size, neutral.length);

  assert.deepEqual(portraitCandidates('Eira Face', 'angry'), []);
  assert.deepEqual(portraitCandidates('../eira', 'angry'), []);
  assert.deepEqual(portraitCandidates('eira', 'not ok'), []);
  assert.deepEqual(portraitCandidates('eira', 'angry!'), []);
  assert.deepEqual(portraitCandidates('', 'angry'), []);
  assert.deepEqual(portraitCandidates(null, 'angry'), []);
});

test('realmForArea maps one area of each realm; vanaheim areas rename; interiors stay out', () => {
  const oneEach = {
    midgard: 'plaza',
    vanaheim: 'vh_garden',
    alfheim: 'wispwood',
    svartalfheim: 'svartalfheim',
    jotunheim: 'jotunheim',
    muspelheim: 'lavafalls',
    niflheim: 'nf_home',
    asgard: 'asgard',
    helheim: 'hh_shore',
  };
  assert.equal(Object.keys(oneEach).length, 9);
  for (const [realm, area] of Object.entries(oneEach)) {
    assert.equal(realmForArea(area), realm, area);
    assert.equal(isOutdoorArea(area), true, area);
  }
  for (const area of ['vanaheim', 'vh_village', 'vh_garden', 'rotwood', 'verdant']) {
    assert.equal(realmForArea(area), 'vanaheim', area);
  }
  assert.ok(HORIZON_INTERIORS.length > 0);
  for (const area of HORIZON_INTERIORS) {
    assert.equal(isOutdoorArea(area), false, area);
  }
  assert.equal(isOutdoorArea('lumen_court'), true);
  assert.equal(realmForArea('nope-id'), null);
  assert.equal(realmForArea('not a place'), null);
  assert.equal(realmForArea(''), null);
  assert.equal(realmForArea(null), null);
});

test('boss splash and cg urls', () => {
  assert.equal(bossSplashUrl('boss_01_glenheart'), 'art/cgs/boss_01_glenheart.webp');
  assert.equal(bossSplashUrl('glenheart'), 'art/cgs/boss_glenheart.webp');
  assert.equal(bossSplashUrl('glen heart'), null);
  assert.equal(bossSplashUrl('glenheart!'), null);
  assert.equal(bossSplashUrl(null), null);
  assert.equal(cgUrl('dawn_meeting'), 'art/cgs/dawn_meeting.webp');
  assert.equal(cgUrl('dawn meeting'), null);
  assert.equal(cgUrl(''), null);
  assert.equal(cgUrl(null), null);
});

test('missing burst assets are a silent no-op with no request', async () => {
  const errors = [];
  const origError = console.error;
  const origWarn = console.warn;
  const origFetch = globalThis.fetch;
  const hadImage = Object.prototype.hasOwnProperty.call(globalThis, 'Image');
  const origImage = globalThis.Image;
  console.error = (...args) => { errors.push(args); };
  console.warn = (...args) => { errors.push(args); };
  let fetches = 0;
  globalThis.fetch = async () => {
    fetches += 1;
    return { ok: false, status: 404 };
  };
  globalThis.Image = class {
    constructor() {
      this.onload = null;
      this.onerror = null;
    }
    set src(_value) {
      queueMicrotask(() => {
        if (typeof this.onerror === 'function') this.onerror();
      });
    }
  };
  try {
    const ctx = { effects: { sharp: { add() { throw new Error('horizon mounted a missing webp'); } } } };
    const interior = await attachHorizon(ctx, 'temple');
    assert.equal(interior, null);
    assert.equal(fetches, 0);
    const missing = await attachHorizon(ctx, 'plaza');
    assert.equal(missing, null);
    // Absent burst files are not on the generated game/burst_present.js list, so no request is made (no 404).
    assert.equal(fetches, 0);
    const probed = await probeImage('art/portraits/eira_neutral.webp');
    assert.ok(probed === false || probed == null);
    const blank = await probeImage('');
    assert.ok(blank === false || blank == null);
    assert.deepEqual(errors, []);
  } finally {
    console.error = origError;
    console.warn = origWarn;
    globalThis.fetch = origFetch;
    if (hadImage) globalThis.Image = origImage;
    else delete globalThis.Image;
  }
});

function constArray(src, name) {
  const line = src.split('\n').find((l) => l.startsWith(`const ${name} = `));
  assert.ok(line, `missing const ${name}`);
  const open = line.indexOf('[');
  const close = line.lastIndexOf(']');
  assert.ok(open >= 0 && close > open, name);
  const parsed = JSON.parse(line.slice(open, close + 1));
  assert.ok(Array.isArray(parsed), name);
  return parsed;
}

test('sw.js precache lists omit burst paths and cache on HASH.has', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const name of ['SHELL_FILES', 'FIRST_FILES', 'LAZY_FILES', 'FINALE_FILES']) {
    const entries = constArray(sw, name);
    assert.ok(entries.length > 0, name);
    for (const entry of entries) {
      const path = Array.isArray(entry) ? entry[0] : entry;
      for (const prefix of BANNED) {
        assert.equal(String(path).startsWith(prefix), false, `${name} ${path}`);
      }
    }
  }
  assert.ok(sw.split('\n').some((line) => line.startsWith('const BURST_LAZY')));
  const hashLine = sw.split('\n').find((line) => line.startsWith('const HASH'));
  assert.ok(hashLine && hashLine.includes('BURST_LAZY'));
  const fetchAt = sw.indexOf("self.addEventListener('fetch'");
  assert.ok(fetchAt > 0);
  const handler = sw.slice(fetchAt);
  assert.match(handler, /r\.ok && HASH\.has\(f\)/);
  assert.match(handler, /caches\.open/);
  assert.match(handler, /\.put\(/);

  const build = readFileSync(new URL('../build.py', import.meta.url), 'utf8');
  assert.ok(build.includes('BURST_LAZY_PREFIXES'));
});
