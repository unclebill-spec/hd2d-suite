// node --test tests/attract.mjs : title attract demo (40s idle, save lock, one-shot music_attract).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSIC_REALMS, MUSIC_TRACKS } from '../game/audio.js';
import { ATTRACT_CUE, ATTRACT_IDLE_SEC, DEMO_CAPTIONS, captionFor, makeAttract } from '../game/attract.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const game = read('game/game.js');
const attractSrc = read('game/attract.js');
const audioSrc = read('game/audio.js');

const CAPTIONS = {
  midgard: 'Hearthmoor: warm hearths, cold nights, big swords',
  vanaheim: 'Mossbrook: gnomes, fizzing springs, rude mushrooms',
  alfheim: 'Alfheim: violet light and very polite elves',
  svartalfheim: 'Svartalfheim: dwarf forges under the mountain',
  jotunheim: 'Jotunheim: frost giants who hug too hard',
  muspelheim: 'Muspelheim: fire, lava, and a smith named Torka',
  niflheim: "Niflheim: Veyra's frozen home. Bring a scarf",
  asgard: 'Asgard: golden halls, valkyries, strict door rules',
  helheim: 'Helheim: the dead are lovely. They waltz',
};

class MemStorage {
  constructor() { this.map = new Map(); }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}
globalThis.Storage = MemStorage;
const realProto = {
  setItem: MemStorage.prototype.setItem,
  removeItem: MemStorage.prototype.removeItem,
  clear: MemStorage.prototype.clear,
};

const rafs = [];
const listeners = Object.create(null);
const fetched = [];
globalThis.requestAnimationFrame = (fn) => { rafs.push(fn); return rafs.length; };
globalThis.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
globalThis.document = {
  visibilityState: 'visible',
  body: { appendChild() {} },
  createElement() {
    const label = { textContent: '' };
    return { id: '', style: {}, innerHTML: '', querySelector() { return label; }, remove() {}, label };
  },
};
navigator.getGamepads = () => [];
globalThis.fetch = async (url) => {
  fetched.push(String(url));
  const ok = String(url) === ATTRACT_CUE;
  return { ok, arrayBuffer: async () => new ArrayBuffer(8) };
};

function restoreStorage() { Object.assign(MemStorage.prototype, realProto); }

function sliceFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing function ${name}`);
  let i = src.indexOf('{', start);
  let depth = 0;
  let quote = '';
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') { i += 1; continue; }
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  assert.fail(`unclosed function ${name}`);
}

function fakeCtx() {
  const sources = [];
  return {
    currentTime: 0,
    destination: { name: 'dest' },
    sources,
    createGain() { return { gain: { value: 0 }, connect() {} }; },
    createBufferSource() {
      const src = {
        loop: undefined, buffer: null, started: false, stopped: false,
        connect() {},
        start() { src.started = true; },
        stop() { src.stopped = true; },
        disconnect() { src.disconnected = true; },
      };
      sources.push(src);
      return src;
    },
    decodeAudioData(_ab, ok) {
      const buf = { duration: 8 };
      if (typeof ok === 'function') ok(buf);
      return Promise.resolve(buf);
    },
  };
}

function harness(extra = {}) {
  rafs.length = 0;
  fetched.length = 0;
  for (const k of Object.keys(listeners)) listeners[k].length = 0;
  restoreStorage();
  const ctx = fakeCtx();
  const G = {
    S: { flags: {}, hp: 10, cls: 'wildcaller', inv: {} },
    combat: { defeated: { 'plaza:a': 1 }, alive: () => [], maxHp: () => 20 },
    title: true,
    attract: false,
    preview: 'wildcaller',
    introNext: true,
    area: 'plaza',
    ctx: null,
    audio: {
      ctx,
      musicBus: { name: 'music' },
      picked: [],
      started: 0,
      pickMusic(...args) { this.picked.push(args); },
      start() { this.started += 1; this.pickMusic(); },
    },
    ...extra,
  };
  const calls = { hide: 0, show: 0, areas: [] };
  const host = {
    calls,
    eligible: () => true,
    spawns: () => ({ hollows: [{}], rotwood: [{}], vanaheim: [{}], verdant: [{}], mossglen: [{}] }),
    loadArea: async (a) => { calls.areas.push(a); },
    hideTitle() { calls.hide += 1; },
    showTitle() { calls.show += 1; },
  };
  const A = makeAttract(G, host);
  const box = { A, G, host, ctx, t: performance.now() };
  box.pump = (n) => {
    for (let i = 0; i < n; i++) {
      const fn = rafs.shift();
      assert.ok(fn, 'attract frame was not scheduled');
      box.t += 1100;   // over a second, so the frame's 1s cap counts a full second even if the clock drifts
      fn(box.t);
    }
  };
  return box;
}

async function flush() {
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
}

async function unlocked() {
  for (let i = 0; i < 30; i++) {
    const probe = new MemStorage();
    probe.setItem('probe', '1');
    if (probe.getItem('probe') === '1') return;
    await new Promise((r) => setTimeout(r, 40));
  }
  assert.fail('storage write lock stayed on after the demo ended');
}

describe('attract demo', { concurrency: false }, () => {

function poke(type, trusted) {
  const list = listeners[type] || [];
  assert.ok(list.length, type);
  list[list.length - 1]({
    isTrusted: trusted,
    timeStamp: performance.now(),
    preventDefault() {},
    stopImmediatePropagation() {},
  });
}

test('idle threshold is 40 seconds, and motion resets it', async () => {
  assert.equal(ATTRACT_IDLE_SEC, 40);
  const box = harness();
  const store = new MemStorage();
  store.setItem('keep', 'yes');
  box.pump(39);
  assert.equal(box.A.state().active, false);
  assert.equal(box.A.state().idle, 39);
  assert.equal(store.getItem('keep'), 'yes');
  listeners.mousemove[listeners.mousemove.length - 1]();
  assert.equal(box.A.state().idle, 0);
  box.pump(39);
  assert.equal(box.A.state().active, false);
  box.pump(1);
  assert.equal(box.A.state().active, true);
  assert.equal(box.G.attract, true);
  assert.equal(box.G.title, false);
  assert.equal(box.host.calls.hide, 1);
  store.setItem('during', 'nope');
  store.removeItem('keep');
  store.clear();
  assert.equal(store.getItem('during'), null);
  assert.equal(store.getItem('keep'), 'yes');
  assert.ok(box.A.state().dropped >= 3);
  await flush();
  await box.A.end();
  assert.equal(box.A.state().active, false);
  assert.equal(box.G.attract, false);
  assert.equal(box.G.title, true);
  assert.equal(box.host.calls.show, 1);
  store.setItem('after', 'ok');
  assert.equal(store.getItem('after'), 'ok');
  restoreStorage();
});

test('?attractIdle override is honored by the demo timer', async () => {
  const box = harness({ attractIdle: 5 });
  box.pump(4);
  assert.equal(box.A.state().active, false);
  assert.equal(box.A.state().idle, 4);
  box.pump(1);
  assert.equal(box.A.state().active, true);
  await flush();
  await box.A.end();
  restoreStorage();
});

test('ineligible title time does not count, and 0 falls back to 40', async () => {
  const box = harness({ attractIdle: 0 });
  box.host.eligible = () => false;
  box.pump(50);
  assert.equal(box.A.state().active, false);
  assert.equal(box.A.state().idle, 0);
  box.host.eligible = () => true;
  box.pump(39);
  assert.equal(box.A.state().active, false);
  assert.equal(box.A.state().idle, 39);
  box.pump(1);
  assert.equal(box.A.state().active, true);
  await flush();
  await box.A.end();
  restoreStorage();
});

test('a key, click, tap, or pad button ends the demo and returns to the title', async () => {
  const box = harness();
  box.G.attractTestPoke = false;
  box.pump(40);
  await flush();
  assert.equal(box.A.state().active, true);
  assert.equal(box.A.state().busy, false);
  poke('keydown', false);
  await flush();
  assert.equal(box.A.state().active, true, 'untrusted input does not end the demo');
  poke('keydown', true);
  await flush();
  await unlocked();
  assert.equal(box.A.state().active, false);
  assert.equal(box.G.title, true);
  assert.equal(box.host.calls.show, 1);

  await box.A.begin();
  await flush();
  assert.equal(box.A.state().active, true);
  assert.equal(box.A.state().busy, false);
  poke('pointerdown', true);
  await flush();
  await unlocked();
  assert.equal(box.A.state().active, false);

  box.G.attractTestPoke = true;
  await box.A.begin();
  await flush();
  assert.equal(box.A.state().busy, false);
  poke('touchstart', false);
  await flush();
  await unlocked();
  assert.equal(box.A.state().active, false);

  await box.A.begin();
  await flush();
  assert.equal(box.A.state().busy, false);
  navigator.getGamepads = () => [{ buttons: [{ pressed: true }] }];
  box.pump(1);
  await flush();
  await unlocked();
  assert.equal(box.A.state().active, false);
  navigator.getGamepads = () => [];
  restoreStorage();
});

test('DEMO badge uses the nine realm captions', () => {
  assert.deepEqual(DEMO_CAPTIONS, CAPTIONS);
  assert.equal(Object.keys(DEMO_CAPTIONS).length, 9);
  assert.equal(MUSIC_REALMS.hollows, 'midgard');
  assert.equal(MUSIC_REALMS.vanaheim, 'mossbrook');
  assert.equal(captionFor({ area: 'hollows', label: 'Toadstool Hollows' }), CAPTIONS.midgard);
  assert.equal(captionFor({ area: 'rotwood', label: 'the Rotwood' }), CAPTIONS.vanaheim);
  assert.equal(captionFor({ area: 'alfheim', label: 'Alfheim' }), CAPTIONS.alfheim);
  assert.equal(captionFor({ area: 'svartalfheim', label: 'Svartalfheim' }), CAPTIONS.svartalfheim);
  assert.equal(captionFor({ area: 'jotunheim', label: 'Jotunheim' }), CAPTIONS.jotunheim);
  assert.equal(captionFor({ area: 'muspelheim', label: 'Muspelheim' }), CAPTIONS.muspelheim);
  assert.equal(captionFor({ area: 'niflheim', label: 'Niflheim' }), CAPTIONS.niflheim);
  assert.equal(captionFor({ area: 'asgard', label: 'Asgard' }), CAPTIONS.asgard);
  assert.equal(captionFor({ area: 'helheim', label: 'Helheim' }), CAPTIONS.helheim);
  assert.equal(captionFor({ area: 'mossglen', label: 'Mossglen: the Elder Golem', boss: 'eldergolem' }), 'Mossglen: the Elder Golem');
});

test('save() refuses writes while the demo is active and still writes otherwise', () => {
  const fn = sliceFn(game, 'save');
  assert.match(fn, /if \(QA \|\| G\.title \|\| G\.attract\) return false/);
  const store = new Map();
  const sandbox = {
    QA: false,
    toasts: [],
    G: {
      title: false,
      attract: true,
      slot: 1,
      area: 'plaza',
      S: { v: 3, cls: 'wildcaller' },
      ctx: { player: { x: 1.234, z: 5, facing: 'down' } },
      audio: { sfx() { sandbox.sfx += 1; } },
    },
    sfx: 0,
    localStorage: {
      setItem(k, v) { store.set(k, v); },
      getItem(k) { return store.has(k) ? store.get(k) : null; },
    },
  };
  sandbox.toast = () => { sandbox.toasts.push(1); };
  vm.createContext(sandbox);
  vm.runInContext(`
    function slotKey(n) { return 'hearthmoor-slot-' + n + '-v2'; }
    const LAST_SLOT = 'hearthmoor-lastslot';
    ${fn}
    globalThis.__save = save;
  `, sandbox);
  assert.equal(sandbox.__save(true), false);
  assert.equal(store.size, 0);
  assert.equal(sandbox.toasts.length, 0);
  assert.equal(sandbox.G.S.area, undefined);

  sandbox.G.attract = false;
  sandbox.G.title = true;
  assert.equal(sandbox.__save(true), false);
  assert.equal(store.size, 0);

  sandbox.QA = true;
  sandbox.G.title = false;
  assert.equal(sandbox.__save(true), false);
  assert.equal(store.size, 0);

  sandbox.QA = false;
  assert.equal(sandbox.__save(true), true);
  assert.equal(store.size, 2);
  const saved = JSON.parse(store.get('hearthmoor-slot-1-v2'));
  assert.equal(saved.cls, 'wildcaller');
  assert.deepEqual(saved.pos, [1.23, 5, 'down']);
  assert.equal(saved.area, 'plaza');
  assert.equal(store.get('hearthmoor-lastslot'), '1');
  assert.equal(sandbox.toasts.length, 1);
  assert.equal(sandbox.sfx, 1);

  store.clear();
  sandbox.toasts.length = 0;
  sandbox.G.attract = true;
  sandbox.G.title = false;
  assert.equal(sandbox.__save(true), false);
  assert.equal(store.size, 0);
});

test('the title hook keeps ?noattract, the webdriver guard, and ?attractIdle', () => {
  const main = sliceFn(game, 'main');
  const line = main.split('\n').find((l) => l.includes('noattract') && l.includes('webdriver'));
  assert.ok(line, 'attract install guard');
  const expr = line.match(/if \((.*)\) \{/)[1];
  const install = new Function('QA', 'Q', 'navigator', `return (${expr});`);
  const q = (s) => new URLSearchParams(s);
  assert.equal(install(false, q(''), { webdriver: false }), true);
  assert.equal(install(false, q('noattract'), { webdriver: false }), false);
  assert.equal(install(false, q(''), { webdriver: true }), false);
  assert.equal(install(false, q('attract'), { webdriver: true }), true);
  assert.equal(install(false, q('noattract&attract'), { webdriver: false }), false);
  assert.equal(install(true, q('attract'), { webdriver: false }), false);

  const idleLine = main.split('\n').find((l) => l.includes('attractIdle'));
  assert.match(idleLine, /if \(Q\.get\('attractIdle'\)\) G\.attractIdle = \+Q\.get\('attractIdle'\)/);
  const idle = new Function('Q', 'G', `${idleLine}\nreturn G.attractIdle;`);
  assert.equal(idle(q('attractIdle=12'), {}), 12);
  assert.equal(idle(q(''), {}), undefined);
  assert.match(main, /makeAttract\(G,/);
  assert.match(main, /spawns: \(\) => SPAWNS/);
  assert.match(game, /import \{ makeAttract \} from '\.\/attract\.js'/);
});

test('music_attract plays as a non-looping one-shot and is not passed to pickMusic()', async () => {
  assert.equal(ATTRACT_CUE, 'audio/music/music_attract.ogg');
  assert.equal(statSync(join(root, ATTRACT_CUE)).size, 71490);
  assert.equal(/pickMusic\s*\(/.test(attractSrc), false);
  assert.equal(/\.loop\s*=\s*true/.test(attractSrc), false);
  assert.match(attractSrc, /src\.loop = false/);
  assert.match(attractSrc, /createBufferSource\(\)/);
  assert.match(attractSrc, /fetch\(ATTRACT_CUE\)/);
  assert.match(attractSrc, /stopCue\(\)/);
  assert.equal(MUSIC_TRACKS.includes('attract'), false);
  assert.equal(MUSIC_TRACKS.includes('music_attract'), false);
  assert.equal(audioSrc.includes('music_attract'), false);
  assert.match(audioSrc, /src\.loop = true/);

  const box = harness();
  box.pump(40);
  await flush();
  assert.equal(box.A.state().active, true);
  assert.deepEqual(fetched, [ATTRACT_CUE]);
  assert.equal(box.ctx.sources.length, 1);
  const src = box.ctx.sources[0];
  assert.equal(src.loop, false);
  assert.equal(src.started, true);
  assert.equal(src.buffer.duration, 8);
  assert.deepEqual(box.G.audio.picked, []);
  assert.equal(box.G.audio.started, 0);

  await box.A.end();
  assert.equal(src.stopped, true);
  assert.equal(box.ctx.sources.length, 1);
  assert.deepEqual(box.G.audio.picked, []);
  restoreStorage();
});

});