// node --test tests/burst_hooks.mjs : burst voice gate, portrait/horizon paths, 404 no-op, sw burst lazy
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { BARK_COOLDOWN_MS, dbToGain, BarkGate, barkUrl, bossBarkUrl } from '../game/voice.js';
import { realmForArea, isOutdoorArea, attachHorizon, horizonUrl, HORIZON_INTERIORS } from '../engine/horizon.js';
import { portraitCandidates, bossSplashUrl, cgUrl, probeImage } from '../game/burst_ui.js';
import { BURST_PRESENT } from '../game/burst_present.js';
import { SPEAKER_BY_ID, BOSS_INTROS, CG_BEATS, portraitNpc } from '../game/burst_story.js';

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
  const urls = [];
  globalThis.fetch = async (url) => {
    fetches += 1;
    urls.push(String(url));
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
    // midgard.webp is on BURST_PRESENT, so the 404 is probed once and never mounted.
    assert.deepEqual(urls, ['art/horizons/midgard.webp']);
    const probed = await probeImage('art/portraits/eira_neutral.webp');
    assert.ok(probed === false || probed == null);
    // Unlisted plates are not requested.
    assert.deepEqual(urls, ['art/horizons/midgard.webp']);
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

function hearthUrl(rel) {
  return new URL(`../${rel}`, import.meta.url);
}

function dirNames(rel) {
  return readdirSync(hearthUrl(rel));
}

const BURST_PREFIXES = ['art/portraits/', 'art/cgs/', 'art/horizons/', 'audio/sfx/barks/'];
const AMB_LOOPS = [
  'audio/sfx/amb_niflheim_loop.ogg',
  'audio/sfx/amb_svartalfheim_loop.ogg',
  'audio/sfx/amb_alfheim_loop.ogg',
  'audio/sfx/amb_jotunheim_blizzard_loop.ogg',
];
const SPEAKERS = [
  'alder', 'aud', 'hilde', 'halvard', 'sable', 'lumi', 'dagna', 'ulfar', 'sigrun',
  'hrefna', 'kindle', 'bram', 'ingrith', 'hollis', 'liss', 'tobble', 'hel', 'veyra',
];
const CG_IDS = [
  'cg_01_lantern_eve_rift_crack',
  'cg_02_bifrost_crossing',
  'cg_03_old_temple_cameo',
  'cg_04_vanaheim_fizzing_steps',
  'cg_05_alfheim_moonlit_court',
  'cg_06_ember_witness',
  'cg_07_helheim_lantern_shore',
  'cg_08_crown_of_ice_choice',
];
const BOSS_KEYS = [
  'eldergolem', 'thornmother', 'nettlecrown', 'sylvaine', 'gorrak', 'hrimgard',
  'vharzul', 'kael', 'aurelion', 'mordrath', 'veyra',
];
const REALMS = [
  'midgard', 'vanaheim', 'alfheim', 'svartalfheim', 'jotunheim',
  'muspelheim', 'niflheim', 'asgard', 'helheim',
];

function burstDiskPaths() {
  const paths = [];
  for (const prefix of BURST_PREFIXES) {
    for (const name of dirNames(prefix)) {
      paths.push(prefix + name);
    }
  }
  paths.sort();
  return paths;
}

function entryPath(entry) {
  return Array.isArray(entry) ? entry[0] : entry;
}

test('all 129 burst files exist on disk', () => {
  const portraits = dirNames('art/portraits/').filter((n) => n.endsWith('.webp'));
  const horizons = dirNames('art/horizons/').filter((n) => n.endsWith('.webp'));
  const cgs = dirNames('art/cgs/').filter((n) => n.endsWith('.webp'));
  const barks = dirNames('audio/sfx/barks/').filter((n) => n.startsWith('vo_') && n.endsWith('.ogg'));
  assert.equal(portraits.length, 50);
  assert.equal(horizons.length, 9);
  assert.equal(cgs.length, 18);
  assert.equal(cgs.filter((n) => n.startsWith('cg_')).length, 8);
  assert.equal(cgs.filter((n) => n.startsWith('boss_')).length, 10);
  assert.equal(barks.length, 48);
  for (const rel of AMB_LOOPS) assert.equal(existsSync(hearthUrl(rel)), true, rel);
  assert.equal(portraits.length + horizons.length + cgs.length + barks.length + AMB_LOOPS.length, 129);
});

test('BURST_PRESENT and sw.js BURST_LAZY list the same 125 on-disk burst files', () => {
  const disk = burstDiskPaths();
  assert.equal(disk.length, 125);
  assert.equal(BURST_PRESENT.size, 125);
  const present = [...BURST_PRESENT].sort();
  assert.deepEqual(present, disk);

  const sw = readFileSync(hearthUrl('sw.js'), 'utf8');
  const lazy = constArray(sw, 'BURST_LAZY').map(entryPath).sort();
  assert.deepEqual(lazy, disk);
});

test('shell precache skips burst prefixes and LAZY_FILES keeps the four amb loops', () => {
  const sw = readFileSync(hearthUrl('sw.js'), 'utf8');
  for (const name of ['SHELL_FILES', 'FIRST_FILES', 'LAZY_FILES', 'FINALE_FILES']) {
    for (const entry of constArray(sw, name)) {
      const path = String(entryPath(entry));
      for (const prefix of BURST_PREFIXES) {
        assert.equal(path.startsWith(prefix), false, `${name} ${path}`);
      }
    }
  }
  const lazy = constArray(sw, 'LAZY_FILES').map(entryPath);
  for (const rel of AMB_LOOPS) assert.equal(lazy.includes(rel), true, rel);
});

test('speakers, cg beats, and boss intros resolve to files on disk', () => {
  assert.equal(SPEAKER_BY_ID.aud, 'aud');
  assert.equal(portraitNpc({ id: 'elder', name: 'Grandpa Alder' }, {}).portraitSpeaker, 'alder');
  assert.equal(portraitNpc({ id: 'innkeeper' }, {}).portraitSpeaker, 'bram');
  assert.equal(portraitNpc({ id: 'gatewright' }, {}).portraitSpeaker, 'halvard');
  assert.equal(portraitNpc({ id: 'quartermaster' }, {}).portraitSpeaker, 'sable');
  assert.equal(portraitNpc({ id: 'envoy_as' }, {}).portraitSpeaker, 'ingrith');
  assert.equal(portraitNpc({ id: 'nymph_vh' }, {}).portraitSpeaker, 'liss');
  assert.equal(portraitNpc({ id: 'mg_done', name: 'Guildmaster Aud Rainholt' }, {}).portraitSpeaker, 'aud');
  const witch = portraitNpc({ id: 'veyra', name: 'A frost-witch in grey-blue' }, {});
  assert.equal(witch.expression, 'hooded_silhouette');
  const sprout = portraitNpc({ id: 'mb_kid', name: 'Mossbrook sprout' }, {});
  assert.equal(sprout.portraitSpeaker, undefined);

  assert.equal(SPEAKERS.length, 18);
  for (const speaker of SPEAKERS) {
    const rel = `art/portraits/${speaker}_neutral.webp`;
    assert.equal(existsSync(hearthUrl(rel)), true, rel);
  }

  assert.equal(CG_BEATS.length, 8);
  assert.deepEqual(CG_BEATS.map((b) => b.id), CG_IDS);
  for (const id of CG_IDS) assert.equal(existsSync(hearthUrl(`art/cgs/${id}.webp`)), true, id);

  assert.deepEqual(Object.keys(BOSS_INTROS), BOSS_KEYS);
  assert.equal(BOSS_INTROS.sylvaine.name, 'Lady Sylvaine');
  assert.equal(BOSS_INTROS.sylvaine.title, 'the Light-Drinker');
  assert.equal(BOSS_INTROS.aurelion.name, 'Aurelion');
  assert.equal(BOSS_INTROS.aurelion.title, 'the Light-Drinker');
  assert.equal(BOSS_INTROS.veyra.title, 'the Rift-Warden');
  assert.equal(BOSS_INTROS.thornmother.name, 'The Thornmother');
  assert.equal(BOSS_INTROS.thornmother.title, '');
  assert.equal(BOSS_INTROS.nettlecrown.id, BOSS_INTROS.thornmother.id);
  assert.equal(BOSS_INTROS.nettlecrown.bark, 'vo_boss_02_thornmother');
  assert.equal(BOSS_INTROS.nettlecrown.name, 'The Thornmother');
  assert.equal(BOSS_INTROS.nettlecrown.title, '');
  for (const key of BOSS_KEYS) {
    const entry = BOSS_INTROS[key];
    assert.equal(existsSync(hearthUrl(`art/cgs/${entry.id}.webp`)), true, entry.id);
    assert.equal(existsSync(hearthUrl(`audio/sfx/barks/${entry.bark}.ogg`)), true, entry.bark);
  }
});

test('every bark vo is referenced or a companion clip, and every referenced vo exists', () => {
  const src = readFileSync(hearthUrl('game/burst_story.js'), 'utf8');
  assert.ok(src.includes('vo_comp_'));
  const files = dirNames('audio/sfx/barks/').filter((n) => n.startsWith('vo_') && n.endsWith('.ogg'));
  for (const name of files) {
    const id = name.slice(0, -4);
    const companion = /^vo_comp_[a-z0-9]+_0[1-4]$/.test(id);
    assert.equal(src.includes(id) || companion, true, id);
  }
  const referenced = new Set();
  for (const m of src.matchAll(/\bvo_[a-z0-9_]*[a-z0-9]\b/g)) referenced.add(m[0]);
  assert.ok(referenced.size > 0);
  for (const id of referenced) {
    assert.equal(existsSync(hearthUrl(`audio/sfx/barks/${id}.ogg`)), true, id);
  }
});

test('finaleBlocksBoss keys off a live fight, not the URL', () => {
  const src = readFileSync(hearthUrl('game/burst_story.js'), 'utf8');
  const start = src.indexOf('function finaleBlocksBoss');
  const end = src.indexOf('function bossKey');
  assert.ok(start >= 0 && end > start);
  const fn = src.slice(start, end);
  assert.doesNotMatch(src, /\[\?&\]finale/);
  assert.doesNotMatch(fn, /location\.search/);
  assert.doesNotMatch(fn, /finale(?:[=&]|$)/);
  assert.match(fn, /if \(!fin\) return false/);
  assert.match(fn, /fin\.active\(\)/);
  assert.match(fn, /fin\.holdArena\(\)/);
});

test('audio.js BEDS map the four new realm loops and keep the older realm beds', () => {
  const src = readFileSync(hearthUrl('game/audio.js'), 'utf8');
  const beds = [
    ['niflheim', 'amb_niflheim_loop'],
    ['svartalfheim', 'amb_svartalfheim_loop'],
    ['alfheim', 'amb_alfheim_loop'],
    ['jotunheim', 'amb_jotunheim_blizzard_loop'],
    ['muspelheim', 'amb_muspelheim_loop'],
    ['vanaheim', 'amb_vanaheim_loop'],
    ['asgard', 'amb_asgard_loop'],
    ['helheim', 'amb_helheim_loop'],
  ];
  for (const [area, loop] of beds) {
    assert.ok(src.includes(`${area}: '${loop}'`), `${area} -> ${loop}`);
  }
});

test('horizonUrl points each realm at its on-disk plate', () => {
  assert.equal(typeof horizonUrl, 'function');
  assert.equal(REALMS.length, 9);
  for (const realm of REALMS) {
    const rel = `art/horizons/${realm}.webp`;
    assert.equal(horizonUrl(realm), rel, realm);
    assert.equal(existsSync(hearthUrl(rel)), true, rel);
  }
});

test('mb_kid is never a portrait speaker', () => {
  const src = readFileSync(hearthUrl('game/burst_story.js'), 'utf8');
  assert.equal(SPEAKER_BY_ID.mb_kid, undefined);
  assert.equal(Object.values(SPEAKER_BY_ID).includes('mb_kid'), false);
  assert.doesNotMatch(src, /return ['"]mb_kid['"]/);
  assert.doesNotMatch(src, /portraitSpeaker:\s*['"]mb_kid['"]/);
  for (const name of dirNames('art/portraits/')) {
    assert.equal(name.includes('mb_kid'), false, name);
  }
  assert.equal(portraitNpc({ id: 'mb_kid', name: 'Mossbrook sprout' }, {}).portraitSpeaker, undefined);
});
