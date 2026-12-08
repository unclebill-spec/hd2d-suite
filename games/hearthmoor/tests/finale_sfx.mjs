// Finale SFX stay in the ?finale precache and are hooked only from the finale set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fsfx, fsfxLoop } from '../game/finale_sfx.js';

const root = fileURLToPath(new URL('..', import.meta.url));

const FILES = [
  'finale_warden_shard_throw.ogg',
  'finale_warden_seam_crack.ogg',
  'finale_warden_slow_field_loop.ogg',
  'finale_warden_rainbow_band.ogg',
  'finale_aud_shield_lane_loop.ogg',
  'finale_aud_militia_horn.ogg',
  'finale_aud_shield_kick.ogg',
  'finale_veyra_rime_step.ogg',
  'finale_veyra_clone_split.ogg',
  'finale_veyra_portal_freeze.ogg',
  'finale_veyra_portal_thaw.ogg',
  'finale_veyra_eira_ghost_light.ogg',
  'finale_epilogue_plate_reveal.ogg',
  'finale_epilogue_page_turn.ogg',
  'finale_epilogue_riftborn_unlock.ogg',
];

const ONES = [
  'finale_warden_shard_throw',
  'finale_warden_seam_crack',
  'finale_warden_rainbow_band',
  'finale_aud_militia_horn',
  'finale_aud_shield_kick',
  'finale_veyra_rime_step',
  'finale_veyra_clone_split',
  'finale_veyra_portal_freeze',
  'finale_veyra_portal_thaw',
  'finale_veyra_eira_ghost_light',
  'finale_epilogue_plate_reveal',
  'finale_epilogue_page_turn',
  'finale_epilogue_riftborn_unlock',
];

const LOOPS = ['finale_warden_slow_field_loop', 'finale_aud_shield_lane_loop'];

function listsFromSw() {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const names = ['SHELL_FILES', 'FIRST_FILES', 'LAZY_FILES', 'FINALE_FILES'];
  const decls = {};
  for (const line of sw.split('\n')) {
    if (line.startsWith('//') || line.trim() === '') continue;
    const m = /^const ([A-Z0-9_]+) = (.*);$/.exec(line);
    if (!m) break;
    decls[m[1]] = m[2];
  }
  const body = names.map((n) => `const ${n} = ${decls[n]};`).join('\n');
  return new Function(body + `\nreturn { ${names.join(', ')} };`)();
}

test('the 15 finale oggs exist and are precached only in FINALE_FILES', () => {
  const lists = listsFromSw();
  const finale = new Set(lists.FINALE_FILES.map((e) => e[0]));
  const other = new Set([...lists.SHELL_FILES, ...lists.FIRST_FILES, ...lists.LAZY_FILES].map((e) => e[0]));
  assert.equal(FILES.length, 15);
  for (const name of FILES) {
    const rel = 'audio/sfx/' + name;
    assert.equal(existsSync(join(root, rel)), true, rel);
    assert.equal(finale.has(rel), true, rel);
    assert.equal(other.has(rel), false, rel);
  }
  for (const f of other) assert.equal(f.startsWith('audio/sfx/finale_'), false, f);
});

test('every finale kind is hooked from the finale set', () => {
  const names = readdirSync(join(root, 'game')).filter((n) => n.endsWith('.js') && (n.startsWith('finale') || n === 'riftbreaker.js'));
  const src = names.map((n) => readFileSync(join(root, 'game', n), 'utf8')).join('\n');
  for (const kind of ONES) {
    assert.match(src, new RegExp(String.raw`fsfx\(\s*[^)]*?['"]${kind}['"]`), kind);
  }
  for (const kind of LOOPS) {
    assert.match(src, new RegExp(String.raw`fsfxLoop\(\s*[^)]*?['"]${kind}['"]\s*,\s*true`), kind + ' start');
    assert.match(src, new RegExp(String.raw`fsfxLoop\(\s*[^)]*?['"]${kind}['"]\s*,\s*false`), kind + ' stop');
  }
});

function makeAudio() {
  const sources = [];
  const gains = [];
  const sfxBus = { name: 'sfx' };
  const ctx = {
    currentTime: 10,
    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        started: [],
        stopped: [],
        dest: null,
        connect(n) { src.dest = n; },
        start(t) { src.started.push(t); },
        stop(t) { src.stopped.push(t); },
      };
      sources.push(src);
      return src;
    },
    createGain() {
      const gain = {
        value: 1,
        calls: [],
        setValueAtTime(v, t) { gain.value = v; gain.calls.push(['set', v, t]); },
        linearRampToValueAtTime(v, t) { gain.calls.push(['ramp', v, t]); },
        cancelScheduledValues(t) { gain.calls.push(['cancel', t]); },
      };
      const node = { gain, dest: null, connect(n) { node.dest = n; } };
      gains.push(node);
      return node;
    },
    decodeAudioData(_ab, ok) { ok({ duration: 1 }); },
  };
  return { G: { audio: { ctx, sfxBus, muted: false } }, sources, gains, sfxBus, ctx };
}

async function flush() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
}

test('loop helper starts and stops idempotently on a stub AudioContext', async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer });
  try {
    assert.doesNotThrow(() => {
      fsfx(null, 'finale_epilogue_page_turn');
      fsfx({}, 'finale_epilogue_page_turn');
      fsfx({ audio: {} }, 'finale_warden_shard_throw');
      fsfx({ audio: { muted: false } }, 'finale_aud_shield_kick');
      fsfxLoop(null, 'finale_warden_slow_field_loop', true);
      fsfxLoop(null, 'finale_warden_slow_field_loop', false);
      fsfxLoop({}, 'finale_aud_shield_lane_loop', true);
      fsfxLoop({ audio: {} }, 'finale_aud_shield_lane_loop', false);
      fsfxLoop({ audio: { ctx: null, sfxBus: {} } }, 'finale_warden_slow_field_loop', true);
    });

    const { G, sources, gains, sfxBus } = makeAudio();
    const kind = 'finale_warden_slow_field_loop';
    fsfxLoop(G, kind, true);
    fsfxLoop(G, kind, false);
    await flush();
    assert.equal(sources.length, 0, 'stop before the buffer arrives does not start');

    fsfxLoop(G, kind, true);
    fsfxLoop(G, kind, true);
    await flush();
    assert.equal(sources.length, 1);
    assert.equal(sources[0].loop, true);
    assert.equal(sources[0].playbackRate.value, 1);
    assert.equal(sources[0].started.length, 1);
    assert.equal(sources[0].dest, gains[0]);
    assert.equal(gains[0].dest, sfxBus);
    assert.deepEqual(gains[0].gain.calls[0], ['set', 0.0001, 10]);
    assert.deepEqual(gains[0].gain.calls[1], ['ramp', 0.45, 10.5]);
    fsfxLoop(G, kind, true);
    await flush();
    assert.equal(sources.length, 1, 'starting an already-running loop does nothing');
    assert.equal(sources[0].started.length, 1);

    fsfxLoop(G, kind, false);
    fsfxLoop(G, kind, false);
    assert.equal(sources[0].stopped.length, 1);
    assert.equal(sources[0].stopped[0], 10.55);

    fsfxLoop(G, 'finale_aud_shield_lane_loop', true);
    fsfxLoop(G, 'finale_aud_shield_lane_loop', true);
    await flush();
    assert.equal(sources.length, 2);
    assert.equal(sources[1].loop, true);
    assert.equal(sources[1].playbackRate.value, 1);
    assert.equal(sources[1].started.length, 1);
    fsfxLoop(G, 'finale_aud_shield_lane_loop', false);
    fsfxLoop(G, 'finale_aud_shield_lane_loop', false);
    assert.equal(sources[1].stopped.length, 1);

    const before = sources.length;
    fsfx(G, 'finale_epilogue_page_turn');
    fsfx(G, 'finale_epilogue_riftborn_unlock');
    fsfx(G, 'finale_warden_rainbow_band', Math.pow(2, 12 / 12));
    fsfx(G, 'not_a_kind');
    fsfxLoop(G, 'not_a_kind', true);
    await flush();
    assert.equal(sources.length, before + 3);
    assert.equal(sources[before].loop, false);
    assert.equal(sources[before].playbackRate.value, 1);
    assert.equal(gains[before].gain.value, 0.35);
    assert.equal(gains[before + 1].gain.value, 0.55);
    assert.equal(sources[before + 2].playbackRate.value, 2);
    assert.equal(gains[before + 2].gain.value, 0.45);
  } finally {
    globalThis.fetch = prev;
  }
});
