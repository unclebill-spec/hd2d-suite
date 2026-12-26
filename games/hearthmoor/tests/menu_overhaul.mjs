// node --test tests/menu_overhaul.mjs : menu overhaul guardrails (manifest, fullscreen, 6-tab hub, sw shell).
// Run after `python3 -c "import build; build.write_pwa()"` so sw.js matches disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachHub } from '../game/hub.js';
import { gearDetailHTML, shopDetailHTML } from '../game/menu_fit.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const html = read('index.html');
const manifestText = read('manifest.webmanifest');
const game = read('game/game.js');
const hub = read('game/hub.js');
const pauseSrc = read('game/pause.js');
const menuFit = read('game/menu_fit.js');
const runeglass = read('game/menu-runeglass.css');
const classic = read('game/menu-classic.css');

const TABS = [
  ['hero', 'Hero'],
  ['gear', 'Gear & Bag'],
  ['spells', 'Spells'],
  ['journal', 'Journal'],
  ['almanac', 'Almanac'],
  ['camp', 'Camp'],
];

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

function constLine(src, name) {
  const m = src.match(new RegExp(`^const ${name} = .*$`, 'm'));
  assert.ok(m, `missing const ${name}`);
  return m[0];
}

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

function pngSize(buf, rel) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', rel);
  assert.equal(buf.readUInt32BE(8), 13, rel);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', rel);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function buttonLabels(fragment) {
  return [...fragment.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)].map((m) => m[1].trim());
}

function between(src, from, to) {
  const i = src.indexOf(from);
  const j = src.indexOf(to, i + from.length);
  assert.ok(i >= 0 && j > i, `${from} .. ${to}`);
  return src.slice(i, j);
}

test('manifest is fullscreen landscape and index.html points at real icons', () => {
  const man = JSON.parse(manifestText);
  assert.equal(man.display, 'fullscreen');
  assert.equal(man.orientation, 'landscape');
  assert.equal(typeof man.theme_color, 'string');
  assert.ok(man.theme_color.length > 0);
  const sizes = new Set((man.icons || []).map((icon) => icon.sizes));
  assert.ok(sizes.has('192x192'), '192x192 icon');
  assert.ok(sizes.has('512x512'), '512x512 icon');
  assert.ok(Array.isArray(man.icons) && man.icons.length > 0);
  for (const icon of man.icons) {
    assert.equal(typeof icon.src, 'string');
    const path = join(root, icon.src);
    assert.equal(existsSync(path), true, icon.src);
    if (icon.type === 'image/png' || icon.src.endsWith('.png')) {
      const { w, h } = pngSize(readFileSync(path), icon.src);
      const pairs = String(icon.sizes).split(/\s+/).map((s) => s.split('x').map(Number));
      assert.ok(pairs.some(([pw, ph]) => pw === w && ph === h), `${icon.src} IHDR ${w}x${h} vs ${icon.sizes}`);
    }
  }
  const link = html.match(/<link\b[^>]*\brel="manifest"[^>]*>/);
  assert.ok(link, 'rel=manifest');
  assert.match(link[0], /href="manifest\.webmanifest"/);
  const theme = html.match(/<meta\b[^>]*\bname="theme-color"[^>]*>/);
  assert.ok(theme, 'theme-color');
  assert.match(theme[0], new RegExp(`content="${man.theme_color}"`));
  const capable = html.match(/<meta\b[^>]*\bname="mobile-web-app-capable"[^>]*>/);
  assert.ok(capable, 'mobile-web-app-capable');
  assert.match(capable[0], /content="yes"/);
});

test('fullscreen helpers stay quiet when the Fullscreen API is missing or rejects', async () => {
  const btn = html.match(/<button\b[^>]*\bid="btnFullHud"[^>]*>/);
  assert.ok(btn, '#btnFullHud');
  assert.match(btn[0], /\bhidden\b/);
  assert.match(game, /if \(\$\('btnFullHud'\)\) \$\('btnFullHud'\)\.onclick = toggleFull;/);
  assert.match(game, /\['btnFull', 'btnFullT', 'btnFullHud'\]/);

  const buttons = {};
  for (const id of ['btnFull', 'btnFullT', 'btnFullHud']) {
    buttons[id] = {
      id,
      hidden: false,
      title: '',
      textContent: '',
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
    };
  }
  const document = {
    fullscreenElement: null,
    webkitFullscreenElement: null,
    documentElement: {
      requestFullscreen() { return Promise.resolve(); },
    },
    exitFullscreen() { return Promise.resolve(); },
    getElementById(id) { return buttons[id] || null; },
  };
  const screen = { orientation: { lock: () => Promise.resolve() } };
  const sandbox = {
    document,
    screen,
    navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux', maxTouchPoints: 0 },
  };
  vm.createContext(sandbox);
  const script = [
    constLine(game, 'isIOS'),
    constLine(game, 'canFull'),
    constLine(game, '\\$'),
    sliceFn(game, 'isFull'),
    sliceFn(game, 'swallow'),
    sliceFn(game, 'syncFullBtn'),
    sliceFn(game, 'syncFullAvail'),
    sliceFn(game, 'toggleFull'),
    'globalThis.api = { isFull, swallow, syncFullBtn, syncFullAvail, toggleFull, canFull };',
  ].join('\n');
  vm.runInContext(script, sandbox);
  const api = sandbox.api;
  const flush = () => new Promise((r) => setImmediate(r));

  assert.equal(api.canFull(), true);
  api.toggleFull();
  await flush();
  assert.equal(buttons.btnFullHud.hidden, false);

  document.documentElement.requestFullscreen = () => Promise.reject(new Error('denied'));
  document.fullscreenElement = null;
  assert.doesNotThrow(() => api.toggleFull());
  await flush();

  let calls = 0;
  document.documentElement.requestFullscreen = (opts) => {
    calls += 1;
    if (opts) throw new Error('navigationUI');
    return Promise.reject(new Error('still denied'));
  };
  assert.doesNotThrow(() => api.toggleFull());
  assert.equal(calls, 2);
  await flush();

  document.documentElement.requestFullscreen = () => { throw new Error('missing'); };
  delete document.documentElement.webkitRequestFullscreen;
  assert.doesNotThrow(() => api.toggleFull());

  document.fullscreenElement = { tag: 'html' };
  document.exitFullscreen = () => Promise.reject(new Error('exit'));
  assert.doesNotThrow(() => api.toggleFull());
  await flush();
  document.exitFullscreen = () => { throw new Error('exit'); };
  assert.doesNotThrow(() => api.toggleFull());

  document.fullscreenElement = null;
  document.documentElement.requestFullscreen = () => Promise.resolve();
  screen.orientation.lock = () => Promise.reject(new Error('lock'));
  assert.doesNotThrow(() => api.toggleFull());
  await flush();
  screen.orientation.lock = () => { throw new Error('lock'); };
  assert.doesNotThrow(() => api.toggleFull());
  await flush();

  sandbox.screen = undefined;
  document.documentElement.requestFullscreen = () => Promise.resolve();
  assert.doesNotThrow(() => api.toggleFull());
  await flush();
  sandbox.screen = screen;

  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get() { throw new Error('no fullscreen'); },
  });
  assert.equal(api.isFull(), false);
  assert.doesNotThrow(() => api.syncFullBtn());
  assert.doesNotThrow(() => api.toggleFull());
  delete document.fullscreenElement;
  document.fullscreenElement = null;

  document.documentElement = null;
  assert.doesNotThrow(() => api.syncFullAvail());
  assert.doesNotThrow(() => api.toggleFull());
  assert.equal(buttons.btnFullHud.hidden, true);
});

test('hub rail is the six menus and hotkeys open that hub tab', () => {
  const rail = between(html, 'id="hubRail"', 'id="hubMain"');
  const found = [...rail.matchAll(/<button\b[^>]*\bdata-hub="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({
    id: m[1],
    label: m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(),
  }));
  assert.deepEqual(found, TABS.map(([id, label]) => ({ id, label })));
  assert.match(hub, /const ORDER = \['hero', 'gear', 'spells', 'journal', 'almanac', 'camp'\]/);
  assert.match(html, /<div\b[^>]*\bid="heroui"[^>]*\bdata-hub="hero"/);

  const mapSrc = [...game.matchAll(/const map = (\[[^\]]+\])/g), ...hub.matchAll(/const map = (\[[^\]]+\])/g)];
  assert.equal(mapSrc.length, 2);
  for (const m of mapSrc) {
    assert.deepEqual(JSON.parse(m[1].replaceAll("'", '"')), ['hero', 'hero', 'spells', 'gear', 'almanac']);
  }
  assert.match(sliceFn(game, 'setHeroUI'), /G\.openHub\(map\[HUI\.tab\] \|\| 'hero', \{ keepTab: true \}\)/);
  assert.match(sliceFn(game, 'setOpts'), /G\.openHub\('camp', \{ opts: true \}\)/);
  assert.match(sliceFn(game, 'setLog'), /G\.openHub\('journal'\)/);

  assert.match(game, /if \(k === 'i'\) \{ if \(HUI\.tab !== 0 && HUI\.tab !== 1\) \{ HUI\.tab = 0; HUI\.i = 0; \} setHeroUI\(true\); return; \}/);
  assert.match(game, /if \(k === 'b'\) \{ HUI\.tab = 2; HUI\.i = 0; setHeroUI\(true\); return; \}/);
  assert.match(game, /if \(k === 'g'\) \{ HUI\.tab = 3; HUI\.i = 0; setHeroUI\(true\); return; \}/);
  assert.match(game, /if \(k === 'h'\) \{ HUI\.tab = 4; HUI\.i = 0; setHeroUI\(true\); return; \}/);
  assert.match(game, /if \(k === 'o'\) \{ setOpts\(!G\.opts\); return; \}/);
  assert.match(game, /if \(k === 'j' \|\| k === 'l'\) setLog\(!G\.log\)/);

  const heroKey = sliceFn(game, 'heroKey');
  assert.match(heroKey, /if \(k === 'g'\) \{[\s\S]*?HUI\.tab = 3;[\s\S]*?setHeroUI\(true\)/);
  assert.match(heroKey, /if \(k === 'h'\) \{[\s\S]*?HUI\.tab = 4;[\s\S]*?setHeroUI\(true\)/);
  assert.match(heroKey, /if \(k === 'j' \|\| k === 'l'\) \{ if \(G\.openHub\) G\.openHub\('journal'\); return; \}/);
  assert.match(heroKey, /if \(k === 'o'\) \{ if \(G\.openHub\) G\.openHub\('camp', \{ opts: true \}\); return; \}/);

  assert.match(pauseSrc, /k === 'i' && G\.openHub\)[\s\S]{0,240}openHub\('hero'/);
  assert.match(pauseSrc, /k === 'g' && G\.openHub\)[\s\S]{0,160}openHub\('gear'/);
  assert.match(pauseSrc, /k === 'h' && G\.openHub\)[\s\S]{0,160}openHub\('almanac'/);
  assert.match(pauseSrc, /\(k === 'j' \|\| k === 'l'\) && G\.openHub\) G\.openHub\('journal'\)/);
  assert.match(pauseSrc, /k === 'o' && G\.openHub\) G\.openHub\('camp', \{ opts: true \}\)/);
});

function makeEl(tag) {
  const el = { tag, id: '', hidden: false, className: '', dataset: {}, children: [], parentNode: null };
  const classes = () => el.className.split(/\s+/).filter(Boolean);
  el.classList = {
    add(c) { if (!classes().includes(c)) el.className = [...classes(), c].join(' '); },
    remove(c) { el.className = classes().filter((x) => x !== c).join(' '); },
    toggle(c, on) {
      const has = classes().includes(c);
      const next = on == null ? !has : !!on;
      if (next) el.classList.add(c);
      else el.classList.remove(c);
      return next;
    },
    contains(c) { return classes().includes(c); },
  };
  el.appendChild = (child) => {
    if (child.parentNode) child.parentNode.children = child.parentNode.children.filter((n) => n !== child);
    child.parentNode = el;
    el.children.push(child);
    return child;
  };
  el.querySelectorAll = (sel) => {
    const out = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (sel === '[data-hub]' && c.dataset.hub) out.push(c);
        if (sel === '[data-j]' && c.dataset.j) out.push(c);
        if (sel === '[data-al]' && c.dataset.al) out.push(c);
        walk(c);
      }
    };
    walk(el);
    return out;
  };
  el.contains = (n) => n === el || el.children.some((c) => c.contains(n));
  el.addEventListener = () => {};
  return el;
}

function findId(node, id) {
  if (node.id === id) return node;
  for (const child of node.children) {
    const hit = findId(child, id);
    if (hit) return hit;
  }
  return null;
}

test('opening the hub closes the other menus, and dialogue does not stack on them', () => {
  for (const id of ['dlg', 'log', 'opts', 'heroui', 'pause']) {
    const tag = html.match(new RegExp(`<div\\b[^>]*\\bid="${id}"[^>]*>`));
    assert.ok(tag, id);
    assert.match(tag[0], /\bhidden\b/, id);
  }
  const hubBlock = between(html, 'id="heroui"', 'id="shopui"');
  for (const id of ['dlg', 'log', 'opts', 'pause']) assert.equal(hubBlock.includes(`id="${id}"`), false, id);
  assert.ok(html.indexOf('id="dlg"') < html.indexOf('id="log"'));
  assert.ok(html.indexOf('id="log"') < html.indexOf('id="heroui"'));

  assert.match(runeglass, /#log\.hosted,\s*#pause\.hosted\s*\{[^}]*position:\s*static/);
  assert.match(classic, /#pause #opts\s*\{[^}]*position:\s*static/);
  const parked = runeglass.match(/#pause #opts\s*\{[^}]*\}/g);
  assert.ok(parked && parked.length);
  for (const rule of parked) assert.doesNotMatch(rule, /position:\s*fixed/);

  const openDlg = sliceFn(game, 'openDialogue');
  assert.ok(openDlg.indexOf('G.closeHub') < openDlg.indexOf('G.dlg ='), 'dialogue closes the hub before it starts');
  assert.ok(openDlg.indexOf('G.closeHub') < openDlg.indexOf("$('dlg').hidden = false"));
  assert.match(sliceFn(game, 'setHeroUI'), /G\.title \|\| G\.busy \|\| G\.dlg/);
  assert.match(hub, /if \(G\.title \|\| G\.busy \|\| G\.dlg \|\| G\.picking \|\| G\.shop \|\| G\.asking \|\| G\.downed\) return true/);
  assert.match(pauseSrc, /function canOpen\(\) \{[\s\S]*?G\.dlg/);
  assert.match(hub, /if \(G\.opts && !\(id === 'camp' && opt\.opts\)\)/);
  assert.match(hub, /if \(id !== 'journal'\) clearLog\(\)/);
  assert.match(hub, /if \(G\.pause && \(id !== 'camp' \|\| opt\.opts\) && G\.setPause\) G\.setPause\(false\)/);
  assert.match(game, /attachPause\(G\);\s*attachHub\(G\)/);

  const body = makeEl('body');
  const heroui = makeEl('div');
  heroui.id = 'heroui';
  heroui.hidden = true;
  heroui.dataset.hub = 'hero';
  heroui.dataset.journal = 'main';
  heroui.dataset.almanac = 'factions';
  const rail = makeEl('nav');
  rail.id = 'hubRail';
  for (const [id] of TABS) {
    const b = makeEl('button');
    b.dataset.hub = id;
    rail.appendChild(b);
  }
  const play = makeEl('div');
  play.id = 'hubPlay';
  const journal = makeEl('div');
  journal.id = 'hubJournal';
  journal.hidden = true;
  const journalTabs = makeEl('div');
  journalTabs.id = 'journalTabs';
  for (const name of ['main', 'errands', 'hunts']) {
    const b = makeEl('button');
    b.dataset.j = name;
    journalTabs.appendChild(b);
  }
  journal.appendChild(journalTabs);
  const almanac = makeEl('div');
  almanac.id = 'hubAlmanac';
  almanac.hidden = true;
  const almanacTabs = makeEl('div');
  almanacTabs.id = 'almanacTabs';
  for (const name of ['factions', 'lore']) {
    const b = makeEl('button');
    b.dataset.al = name;
    almanacTabs.appendChild(b);
  }
  almanac.appendChild(almanacTabs);
  const camp = makeEl('div');
  camp.id = 'hubCamp';
  camp.hidden = true;
  heroui.appendChild(rail);
  heroui.appendChild(play);
  heroui.appendChild(journal);
  heroui.appendChild(almanac);
  heroui.appendChild(camp);
  const log = makeEl('div');
  log.id = 'log';
  log.hidden = true;
  const pause = makeEl('div');
  pause.id = 'pause';
  pause.hidden = true;
  const opts = makeEl('div');
  opts.id = 'opts';
  opts.hidden = true;
  const btnLog = makeEl('button');
  btnLog.id = 'btnLog';
  body.appendChild(heroui);
  body.appendChild(log);
  body.appendChild(pause);
  body.appendChild(opts);
  body.appendChild(btnLog);

  const prev = globalThis.document;
  globalThis.document = {
    getElementById: (id) => findId(body, id),
    querySelectorAll: (sel) => {
      const m = sel.match(/^#([\w-]+)\s+\[data-(\w+)\]$/);
      if (!m) return [];
      const host = findId(body, m[1]);
      return host ? host.querySelectorAll(`[data-${m[2]}]`) : [];
    },
  };
  try {
    const G = { hui: { tab: 0, i: 0 }, drawHero() {}, drawLog() {} };
    // Same hide rules as setOpts / setPause / hostCamp / unhostCamp: a paused options card
    // stays put until pause itself closes, and camp options are parked inside #pause.
    G.setOpts = (open) => {
      if (!G._hubInner && G.openHub) {
        if (open) { G.openHub('camp', { opts: true }); return; }
        if (G.opts || (G.hub === 'camp' && !G.pause)) { G.closeHub(); return; }
      }
      if (open && G.pause && G.setPause) G.setPause(false);
      G.opts = !!open;
      if (!(G.pause && !open)) opts.hidden = !open;
    };
    G.setPause = (open) => {
      open = !!open;
      if (open === !!G.pause) return;
      if (!G._hubInner && G.openHub) {
        if (open) { G.openHub('camp'); return; }
        if (G.hub) { G.closeHub(); return; }
      }
      if (open && G.dlg) return;
      if (open && G.opts && G.setOpts) G.setOpts(false);
      G.pause = open;
      pause.hidden = !open;
      if (open) {
        pause.appendChild(opts);
        opts.hidden = false;
        opts.classList.add('parked');
      } else {
        opts.classList.remove('parked');
        opts.hidden = true;
      }
    };
    G.hostCamp = () => {
      pause.appendChild(opts);
      opts.hidden = false;
      opts.classList.add('parked');
      pause.hidden = false;
    };
    G.unhostCamp = () => {
      if (G.pause) return;
      opts.classList.remove('parked');
      opts.hidden = true;
      pause.hidden = true;
    };
    attachHub(G);
    assert.equal(log.parentNode, journal);
    assert.equal(pause.parentNode, camp);
    assert.equal(log.classList.contains('hosted'), true);
    assert.equal(pause.classList.contains('hosted'), true);

    const showLoose = () => {
      G.pause = true;
      pause.hidden = false;
      G.log = true;
      log.hidden = false;
      G.opts = true;
      opts.hidden = false;
    };
    for (const id of ['hero', 'gear', 'spells', 'almanac']) {
      G.closeHub();
      showLoose();
      assert.equal(G.openHub(id), true, id);
      assert.equal(heroui.hidden, false, id);
      assert.equal(heroui.dataset.hub, id);
      assert.equal(pause.hidden, true, `${id} pause`);
      assert.equal(log.hidden, true, `${id} log`);
      assert.equal(opts.hidden, true, `${id} opts`);
      assert.equal(G.pause, false, id);
      assert.equal(G.opts, false, id);
      assert.equal(G.log, false, id);
    }

    G.closeHub();
    showLoose();
    assert.equal(G.openHub('journal'), true);
    assert.equal(log.hidden, false);
    assert.equal(log.parentNode, journal);
    assert.equal(pause.hidden, true);
    assert.equal(opts.hidden, true);
    assert.equal(G.hub, 'journal');

    G.closeHub();
    showLoose();
    assert.equal(G.openHub('camp'), true);
    assert.equal(log.hidden, true);
    assert.equal(pause.hidden, false);
    assert.equal(pause.parentNode, camp);
    assert.equal(pause.classList.contains('hosted'), true);
    assert.equal(G.hub, 'camp');

    G.closeHub();
    assert.equal(G.openHub('camp', { opts: true }), true);
    assert.equal(log.hidden, true);
    assert.equal(G.opts, true);
    assert.equal(opts.hidden, false);
    assert.equal(opts.parentNode, pause);
    assert.equal(opts.classList.contains('parked'), true);
    assert.equal(pause.hidden, false);

    G.closeHub();
    heroui.hidden = true;
    G.dlg = { npc: { id: 'bram' } };
    showLoose();
    const pauseBefore = pause.hidden;
    const logBefore = log.hidden;
    const optsBefore = opts.hidden;
    assert.equal(G.openHub('gear'), false);
    assert.equal(heroui.hidden, true);
    assert.equal(pause.hidden, pauseBefore);
    assert.equal(log.hidden, logBefore);
    assert.equal(opts.hidden, optsBefore);
  } finally {
    if (prev === undefined) delete globalThis.document;
    else globalThis.document = prev;
  }
});

test('sw.js shell lists menu-runeglass.css, skips burst paths, and every listed file exists', () => {
  const sw = read('sw.js');
  const names = ['SHELL_FILES', 'FIRST_FILES', 'LAZY_FILES', 'FINALE_FILES', 'BURST_LAZY'];
  const lists = Object.fromEntries(names.map((name) => [name, constArray(sw, name)]));
  assert.equal(lists.SHELL_FILES.some((e) => e[0] === 'game/menu-runeglass.css'), true);
  assert.equal(existsSync(join(root, 'game/menu-runeglass.css')), true);
  const burst = new Set(lists.BURST_LAZY.map((e) => e[0]));
  assert.ok(burst.size > 0);
  for (const name of ['SHELL_FILES', 'FIRST_FILES']) {
    for (const entry of lists[name]) assert.equal(burst.has(entry[0]), false, `${name} ${entry[0]}`);
  }
  const missing = [];
  for (const name of names) {
    for (const entry of lists[name]) {
      const rel = entry[0];
      if (!existsSync(join(root, rel))) missing.push(`${name} ${rel}`);
    }
  }
  assert.equal(missing.length, 0, missing.slice(0, 12).join('\n'));
});

test('gear detail has no Compare button, and finale installs unless ?finale=0', () => {
  const S = { gear: { chest: { slot: 'chest', name: 'Old Coat', rar: 0, mods: { hpAdd: 4 }, gems: [], up: 0 } } };
  const it = { slot: 'chest', name: 'Rune Coat', rar: 2, mods: { hpAdd: 12 }, gems: [], up: 0 };
  const bag = gearDetailHTML(S, it, { worn: false, action: 'Equip' });
  assert.deepEqual(buttonLabels(bag), ['Back', 'Equip']);
  assert.match(bag, /<b class="up">\+8<\/b>/);
  const worn = gearDetailHTML(S, S.gear.chest, { worn: true, action: 'Take off' });
  assert.deepEqual(buttonLabels(worn), ['Back', 'Take off']);
  assert.deepEqual(buttonLabels(gearDetailHTML(S, null)), ['Back']);
  const shop = shopDetailHTML(S, { it, kind: 'buy', price: 12, cant: false }, false);
  assert.deepEqual(buttonLabels(shop), ['Back', 'Buy']);
  for (const fragment of [bag, worn, shop]) {
    assert.equal(buttonLabels(fragment).some((label) => label.toLowerCase() === 'compare'), false);
  }
  assert.doesNotMatch(sliceFn(menuFit, 'gearDetailHTML'), /<button\b[^>]*>\s*Compare\s*<\/button>/);
  assert.match(menuFit, /compareLines\(S, it\)/);

  const gate = game.split('\n').find((line) => line.includes('finale_install'));
  assert.match(gate, /if \(Q\.get\('finale'\) !== '0'\) import\('\.\/finale_install\.js'\)/);
  assert.doesNotMatch(game, /Q\.has\('finale'\)/);
  const installs = (search) => new URLSearchParams(search).get('finale') !== '0';
  assert.equal(installs(''), true);
  assert.equal(installs('?finale'), true);
  assert.equal(installs('?finale=0'), false);
  assert.equal((game.match(/import\(\s*['"]\.\/finale_install\.js['"]\s*\)/g) || []).length, 1);
  assert.doesNotMatch(game, /from\s+['"]\.\/finale/);
  assert.match(game, /const Q = new URLSearchParams\(location\.search\)/);
  assert.equal(html.toLowerCase().includes('finale'), false);
  assert.equal(manifestText.toLowerCase().includes('finale'), false);
});
