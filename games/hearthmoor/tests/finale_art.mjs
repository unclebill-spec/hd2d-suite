// Finale art behind ?finale: sheet paths, phase roles, fx meta, epilogue plate, and the flag-off guard.
// niflheim.js (pulled in by finale.js) imports alfheim, which imports the browser package `three`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three' || specifier.startsWith('three/')) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent('export default {};\nexport class Vector3 { set() { return this; } }\n'),
        shortCircuit: true,
        format: 'module',
      };
    }
    return nextResolve(specifier, context);
  },
});

globalThis.window ??= globalThis;
globalThis.document ??= { getElementById: () => null, head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {} } }, createElement: () => ({ style: {}, appendChild() {}, classList: { add() {} }, getContext: () => ({}) }) };
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.location ??= { search: '' };

const root = fileURLToPath(new URL('..', import.meta.url));
const { TALK, QUESTS, MARKER_HOOKS } = await import('../game/data.js');

function snap() {
  return { quests: Object.keys(QUESTS).sort(), talk: Object.keys(TALK).sort(), hooks: MARKER_HOOKS.length, gate: TALK.gatewright };
}
const globalsBefore = new Set(Object.keys(globalThis));
const before = snap();
const art = await import('../game/finale_art.js');
const after = snap();
const newGlobals = Object.keys(globalThis).filter((k) => !globalsBefore.has(k));

const { scriptStep } = await import('../game/riftbreaker.js');
const { installFinale } = await import('../game/finale_install.js');

const {
  ART_BASE, SHEETS, ENCOUNTER_ART, FX, FX_FILES, EPILOGUE_ART,
  EPILOGUE_ART_DEFEATED_PLATE, BREAKER_EPILOGUE_ART, EPILOGUE_CAPTION_DEFEATED,
  roleFor, artForStep, normalizeFxMeta, epilogueArtSlide, breakerEpilogueArtSlide,
  loadSheets, spawnBoss, setBossPhase, loadFx, spawnFx, showEpilogueSlide, showBreakerEpilogueSlide,
} = art;

function pngSize(buf) {
  assert.equal(buf.toString('ascii', 1, 4), 'PNG');
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function artPath(rel) {
  return join(root, rel);
}

test('importing finale_art.js does not touch QUESTS, TALK, markers or globalThis', () => {
  assert.deepEqual(after.quests, before.quests);
  assert.deepEqual(after.talk, before.talk);
  assert.equal(after.hooks, before.hooks);
  assert.equal(after.gate, before.gate);
  assert.deepEqual(newGlobals, []);
});

test('finale art files exist and each sheet matches its PNG', () => {
  for (const [name, spec] of Object.entries(SHEETS)) {
    const jsonPath = artPath(ART_BASE + spec.json);
    const pngPath = artPath(ART_BASE + spec.image);
    assert.equal(existsSync(jsonPath), true, spec.json);
    assert.equal(existsSync(pngPath), true, spec.image);
    assert.equal(spec.json, 'sprites/' + name + '.json');
    assert.equal(spec.image, 'sprites/' + name + '.png');
    const meta = JSON.parse(readFileSync(jsonPath, 'utf8'));
    const png = pngSize(readFileSync(pngPath));
    assert.equal(meta.image, basename(pngPath));
    assert.deepEqual(meta.size, [png.w, png.h]);
    const fh = meta.frame[1];
    for (const roleName of spec.roles) {
      const role = meta.roles[roleName];
      assert.ok(role, name + ' ' + roleName);
      assert.equal(role.kind, 'enemy');
      assert.ok(role.row * fh < png.h, roleName);
      assert.ok((role.row + 3) * fh < png.h, roleName + ' facings');
      for (const anim of ['idle', 'walk', 'die']) assert.ok(role.anims.includes(anim), roleName + ' ' + anim);
      // Phase 3 EIRA is drawn without an attack (the sheet says "No attack.").
      if (roleName === 'veyra_betrayed_p3') assert.equal(role.anims.includes('attack'), false);
      else assert.ok(role.anims.includes('attack'), roleName);
    }
    for (const anim of ['idle', 'walk', 'attack', 'die']) assert.ok(meta.anims[anim], name + ' ' + anim);
  }
  const fxJson = artPath(ART_BASE + FX_FILES.json);
  const fxPng = artPath(ART_BASE + FX_FILES.image);
  assert.equal(existsSync(fxJson), true);
  assert.equal(existsSync(fxPng), true);
  const fxMeta = JSON.parse(readFileSync(fxJson, 'utf8'));
  const fxPx = pngSize(readFileSync(fxPng));
  assert.deepEqual(fxMeta.size, [fxPx.w, fxPx.h]);
  for (const name of Object.keys(FX)) assert.ok(fxMeta.effects[name], name);
  const epi = artPath(EPILOGUE_ART.image);
  assert.equal(existsSync(epi), true);
  const epiPx = pngSize(readFileSync(epi));
  assert.equal(epiPx.w, EPILOGUE_ART.w);
  assert.equal(epiPx.h, EPILOGUE_ART.h);
});

test('encounter roles belong to their sheet, and roleFor clamps', () => {
  for (const [id, spec] of Object.entries(ENCOUNTER_ART)) {
    const sheet = SHEETS[spec.sheet];
    assert.ok(sheet, id);
    for (const role of spec.roles) assert.ok(sheet.roles.includes(role), id + ' ' + role);
  }
  assert.equal(roleFor('rift_warden', 0), 'rift_warden');
  assert.equal(roleFor('rift_warden', 1), 'rift_warden_p2');
  assert.equal(roleFor('rift_warden', 2), 'rift_warden_p3');
  assert.equal(roleFor('rift_warden', 9), 'rift_warden_p3');
  assert.equal(roleFor('rift_warden', -4), 'rift_warden');
  assert.equal(roleFor('aud', 0), 'aud');
  assert.equal(roleFor('aud', 1), 'aud');
  assert.equal(roleFor('aud', 2), 'aud_p3');
  assert.equal(roleFor('aud', 1.9), 'aud');
  assert.equal(roleFor('veyra_betrayed', 2), 'veyra_betrayed_p3');
  assert.equal(roleFor('no_such', 0), null);
  assert.equal(roleFor(null, 0), null);
  assert.equal(roleFor(undefined, 1), null);
});

test('artForStep reads the warden, Aud and betrayed beats, and ignores other steps', () => {
  const wardenS = { flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} };
  const warden = scriptStep(wardenS);
  assert.equal(warden.beat, 'warden');
  assert.equal(warden.encounter, 'rift_warden');
  assert.deepEqual(artForStep(warden), {
    encounter: 'rift_warden', sheet: 'boss_rift_warden', role: 'rift_warden',
    roles: ['rift_warden', 'rift_warden_p2', 'rift_warden_p3'],
  });

  const audS = { flags: { rift_breaker: 1, rb_keys_given: 1, rb_eve_done: 1, rb_waves_done: 1 }, quests: {} };
  const aud = scriptStep(audS);
  assert.equal(aud.beat, 'aud');
  assert.equal(aud.encounter, 'aud');
  assert.deepEqual(artForStep(aud), {
    encounter: 'aud', sheet: 'boss_aud', role: 'aud', roles: ['aud', 'aud', 'aud_p3'],
  });

  const betrayedS = { flags: { breaker_end: 'betray' }, quests: {} };
  const fight = scriptStep(betrayedS);
  assert.equal(fight.beat, 'fight');
  assert.equal(fight.encounter, 'veyra_betrayed');
  assert.deepEqual(artForStep(fight), {
    encounter: 'veyra_betrayed', sheet: 'boss_veyra_betrayed', role: 'veyra_betrayed',
    roles: ['veyra_betrayed', 'veyra_betrayed_p2', 'veyra_betrayed_p3'],
  });

  const plain = scriptStep({ flags: {}, quests: {} });
  assert.equal(plain.beat, 'halvard');
  assert.equal(plain.encounter, undefined);
  assert.equal(artForStep(plain), null);
  assert.equal(artForStep({ encounter: 'veyra' }), null);
  assert.equal(artForStep(null), null);
  assert.equal(artForStep(undefined), null);
});

test('normalizeFxMeta makes the pool a decal, keeps the other fields, and does not mutate', () => {
  const raw = JSON.parse(readFileSync(artPath(ART_BASE + FX_FILES.json), 'utf8'));
  const beforeJson = JSON.stringify(raw);
  const norm = normalizeFxMeta(raw);
  assert.equal(JSON.stringify(raw), beforeJson);
  assert.equal(raw.effects.frost_shadow_pool.kind, 'decal+billboard');
  assert.equal(norm.effects.frost_shadow_pool.kind, 'decal');
  assert.equal(norm.effects.frost_shadow_veil.kind, 'billboard');
  assert.equal(norm.cell, raw.cell);
  assert.notEqual(norm, raw);
  assert.notEqual(norm.effects.frost_shadow_pool, raw.effects.frost_shadow_pool);
  for (const name of Object.keys(raw.effects)) {
    const src = raw.effects[name];
    const out = norm.effects[name];
    assert.equal(out.duration, 1);
    for (const key of ['row', 'frames', 'fps', 'loop', 'glow']) assert.equal(out[key], src[key], name + ' ' + key);
    assert.deepEqual(out.pivot, src.pivot);
    assert.deepEqual(out.light, src.light);
    assert.notEqual(out.light, src.light);
  }
  const held = {
    cell: 48,
    effects: {
      frost_shadow_pool: { kind: 'decal+billboard', row: 0, frames: 8, fps: 10, loop: true, pivot: [1, 2], glow: true, light: { color: '#fff' }, duration: 4 },
      other: { kind: 'billboard', row: 2 },
    },
  };
  const next = normalizeFxMeta(held);
  assert.equal(held.effects.frost_shadow_pool.kind, 'decal+billboard');
  assert.equal(held.effects.frost_shadow_pool.duration, 4);
  assert.equal(next.effects.frost_shadow_pool.kind, 'decal');
  assert.equal(next.effects.frost_shadow_pool.duration, 4);
  assert.equal(next.effects.other.duration, 1);
  assert.equal(next.effects.other.kind, 'billboard');
  next.effects.frost_shadow_pool.light.color = '#000';
  assert.equal(held.effects.frost_shadow_pool.light.color, '#fff');
});

test('epilogueArtSlide is only the Saver endings', () => {
  assert.equal(epilogueArtSlide({ flags: { veyra_redeemed: 1 } }), EPILOGUE_ART);
  assert.equal(epilogueArtSlide({ flags: { veyra_defeated: 1 } }), EPILOGUE_ART);
  assert.equal(epilogueArtSlide({ flags: { breaker_end: 'crown' } }), null);
  assert.equal(epilogueArtSlide({ flags: { breaker_end: 'betray', rb_betray_done: 1 } }), null);
  assert.equal(epilogueArtSlide({ flags: { rift_breaker: 1 } }), null);
  assert.equal(epilogueArtSlide({ flags: {} }), null);
  assert.equal(epilogueArtSlide({}), null);
  assert.equal(epilogueArtSlide(null), null);
  assert.equal(epilogueArtSlide(undefined), null);
  assert.equal(epilogueArtSlide('nope'), null);
  assert.equal(EPILOGUE_ART.caption, 'The Rift burns again, band by band.');
  assert.equal(EPILOGUE_ART.scale, 6);
});

function fakeDoc(w, h) {
  const listeners = {};
  function make(tag) {
    return {
      tag, style: {}, children: [], parentNode: null, _on: {},
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      removeChild(child) {
        const i = this.children.indexOf(child);
        if (i >= 0) this.children.splice(i, 1);
        child.parentNode = null;
      },
      addEventListener(type, fn) { this._on[type] = fn; },
      set src(v) { this._src = v; }, get src() { return this._src; },
      set width(v) { this._w = v; }, get width() { return this._w; },
      set height(v) { this._h = v; }, get height() { return this._h; },
      set alt(v) { this._alt = v; }, get alt() { return this._alt; },
      set textContent(v) { this._text = v; }, get textContent() { return this._text; },
    };
  }
  const body = make('body');
  return {
    body,
    documentElement: { clientWidth: w, clientHeight: h },
    defaultView: { innerWidth: w, innerHeight: h },
    createElement: (tag) => make(tag),
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) {
      const list = listeners[type] || [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    listeners,
  };
}

test('showEpilogueSlide fits an integer scale and closes on click, tap and Esc', () => {
  let made = 0;
  const quiet = fakeDoc(800, 600);
  const orig = quiet.createElement;
  quiet.createElement = (tag) => { made += 1; return orig(tag); };
  assert.equal(showEpilogueSlide({ flags: { breaker_end: 'crown' } }, { doc: quiet }), null);
  assert.equal(showEpilogueSlide({ flags: {} }, { doc: quiet }), null);
  assert.equal(showEpilogueSlide(null), null);
  assert.equal(made, 0);

  const doc = fakeDoc(800, 600);
  let closed = 0;
  const opened = showEpilogueSlide({ flags: { veyra_redeemed: 1 } }, { doc, onClose() { closed += 1; } });
  assert.equal(opened.el.style.position, 'fixed');
  assert.equal(opened.el.style.background, '#000');
  assert.equal(opened.el.style.display, 'flex');
  assert.equal(opened.el.style.flexDirection, 'column');
  assert.equal(opened.el.style.alignItems, 'center');
  assert.equal(opened.el.style.justifyContent, 'center');
  assert.ok(Number(opened.el.style.zIndex) >= 50);
  assert.equal(opened.el.parentNode, doc.body);
  const img = opened.el.children[0];
  const caption = opened.el.children[1];
  assert.equal(img.tag, 'img');
  assert.equal(img.src, EPILOGUE_ART.image);
  assert.equal(img.style.imageRendering, 'pixelated');
  assert.equal(img._w, 640);
  assert.equal(img._h, 360);
  assert.equal(img.style.width, '640px');
  assert.equal(img.style.height, '360px');
  assert.equal(caption._text, EPILOGUE_ART.caption);
  assert.equal(caption.style.textAlign, 'center');
  assert.ok(caption.style.color);
  opened.el._on.click();
  assert.equal(closed, 1);
  assert.equal(opened.el.parentNode, null);
  assert.equal(doc.listeners.keydown.length, 0);
  opened.close();
  assert.equal(closed, 1);

  const docE = fakeDoc(1920, 1080);
  let esc = 0;
  const full = showEpilogueSlide({ flags: { veyra_defeated: 1 } }, { doc: docE, onClose() { esc += 1; } });
  assert.equal(full.el.children[0]._w, 1600);
  assert.equal(full.el.children[0]._h, 900);
  docE.listeners.keydown[0]({ key: 'Escape' });
  assert.equal(esc, 1);
  assert.equal(docE.listeners.keydown.length, 0);

  const docN = fakeDoc(1920, 1080);
  let ent = 0;
  showEpilogueSlide({ flags: { veyra_defeated: 1 } }, { doc: docN, onClose() { ent += 1; } });
  docN.listeners.keydown[0]({ key: 'Enter' });
  assert.equal(ent, 1, 'Enter closes the epilogue plate like the text pages');
  assert.equal(docN.listeners.keydown.length, 0);

  const tall = showEpilogueSlide({ flags: { veyra_defeated: 1 } }, { doc: fakeDoc(2000, 1000) });
  assert.equal(tall.el.children[0]._w, 1600);
  tall.el._on.touchend();
  assert.equal(tall.el.parentNode, null);

  const tiny = showEpilogueSlide({ flags: { veyra_redeemed: 1 } }, { doc: fakeDoc(100, 80) });
  assert.equal(tiny.el.children[0]._w, 320);
  assert.equal(tiny.el.children[0]._h, 180);
  tiny.close();
});

test('the Saver plate caption fits the ending: the defeated (united realms) ending gets its own line (Story Dec 9)', () => {
  const cap = (flags) => showEpilogueSlide({ flags }, { doc: fakeDoc(800, 600) }).el.children[1]._text;
  assert.equal(cap({ veyra_defeated: 1 }), 'The realms rebuilt it together, one colour each.');
  assert.equal(cap({ veyra_redeemed: 1 }), 'The Rift burns again, band by band.');
  assert.equal(EPILOGUE_ART.caption, 'The Rift burns again, band by band.');
});

test('approved epilogue plates exist on disk as 320x180 PNGs', () => {
  assert.equal(EPILOGUE_ART_DEFEATED_PLATE.caption, EPILOGUE_CAPTION_DEFEATED);
  const plates = [EPILOGUE_ART_DEFEATED_PLATE, BREAKER_EPILOGUE_ART.crown, BREAKER_EPILOGUE_ART.betray];
  for (const plate of plates) {
    assert.equal(plate.w, 320);
    assert.equal(plate.h, 180);
    assert.equal(plate.scale, 6);
    const buf = readFileSync(artPath(plate.image));
    const px = pngSize(buf);
    assert.equal(px.w, 320, plate.image);
    assert.equal(px.h, 180, plate.image);
  }
});

test('breakerEpilogueArtSlide is only crown and betray', () => {
  assert.equal(breakerEpilogueArtSlide({ flags: { breaker_end: 'crown' } }), BREAKER_EPILOGUE_ART.crown);
  assert.equal(breakerEpilogueArtSlide({ flags: { breaker_end: 'betray' } }), BREAKER_EPILOGUE_ART.betray);
  assert.equal(breakerEpilogueArtSlide({ flags: { breaker_end: 'none' } }), null);
  assert.equal(breakerEpilogueArtSlide({ flags: {} }), null);
  assert.equal(breakerEpilogueArtSlide({ flags: { veyra_redeemed: 1 } }), null);
  assert.equal(breakerEpilogueArtSlide({ flags: { veyra_defeated: 1 } }), null);
  assert.equal(breakerEpilogueArtSlide({ flags: { rift_breaker: 1 } }), null);
  assert.equal(breakerEpilogueArtSlide({}), null);
  assert.equal(breakerEpilogueArtSlide(null), null);
  assert.equal(breakerEpilogueArtSlide(undefined), null);
  assert.equal(breakerEpilogueArtSlide('nope'), null);
  assert.equal(breakerEpilogueArtSlide({ flags: null }), null);
  assert.equal(breakerEpilogueArtSlide({ flags: 'crown' }), null);
});

test('showEpilogueSlide uses the broken bridge when defeated and the rift plate when redeemed', () => {
  const defeated = showEpilogueSlide({ flags: { veyra_defeated: 1 } }, { doc: fakeDoc(800, 600) });
  assert.equal(defeated.el.children[0].tag, 'img');
  assert.equal(defeated.el.children[0].src, EPILOGUE_ART_DEFEATED_PLATE.image);
  assert.equal(defeated.el.children[0].alt, EPILOGUE_CAPTION_DEFEATED);
  assert.equal(defeated.el.children[1]._text, EPILOGUE_CAPTION_DEFEATED);
  assert.equal(epilogueArtSlide({ flags: { veyra_defeated: 1 } }), EPILOGUE_ART);

  const redeemed = showEpilogueSlide({ flags: { veyra_redeemed: 1 } }, { doc: fakeDoc(800, 600) });
  assert.equal(redeemed.el.children[0].src, 'art/finale/epilogue/epilogue_rift.png');
  assert.equal(redeemed.el.children[0].alt, EPILOGUE_ART.caption);
  assert.equal(redeemed.el.children[1]._text, EPILOGUE_ART.caption);
  assert.equal(epilogueArtSlide({ flags: { veyra_redeemed: 1 } }), EPILOGUE_ART);

  const both = showEpilogueSlide({ flags: { veyra_defeated: 1, veyra_redeemed: 1 } }, { doc: fakeDoc(800, 600) });
  assert.equal(both.el.children[0].src, EPILOGUE_ART.image);
  assert.equal(both.el.children[1]._text, EPILOGUE_ART.caption);
});

test('showBreakerEpilogueSlide renders the crown and betray plates', () => {
  function open(end) {
    const doc = fakeDoc(800, 600);
    let closed = 0;
    const opened = showBreakerEpilogueSlide({ flags: { breaker_end: end } }, { doc, onClose() { closed += 1; } });
    const img = opened.el.children[0];
    const caption = opened.el.children[1];
    const plate = BREAKER_EPILOGUE_ART[end];
    assert.equal(opened.el.children.length, 2);
    assert.equal(img.tag, 'img');
    assert.equal(caption.tag, 'p');
    assert.equal(img.src, plate.image);
    assert.equal(img.alt, plate.caption);
    assert.equal(caption._text, plate.caption);
    assert.equal(opened.el.style.position, 'fixed');
    assert.equal(opened.el.style.inset, '0');
    assert.equal(opened.el.style.background, '#000');
    assert.equal(opened.el.style.zIndex, '1000');
    assert.equal(opened.el.style.display, 'flex');
    assert.equal(opened.el.style.flexDirection, 'column');
    assert.equal(opened.el.style.alignItems, 'center');
    assert.equal(opened.el.style.justifyContent, 'center');
    assert.equal(img.style.imageRendering, 'pixelated');
    assert.equal(img.style.flexShrink, '0');
    assert.equal(caption.style.color, '#f4ead0');
    assert.equal(caption.style.textAlign, 'center');
    assert.equal(caption.style.margin, '12px 16px 0');
    assert.equal(caption.style.font, '16px sans-serif');
    assert.equal(opened.el.parentNode, doc.body);
    opened.el._on.click();
    assert.equal(closed, 1);
    assert.equal(opened.el.parentNode, null);
    assert.equal(doc.listeners.keydown.length, 0);
    return doc;
  }
  open('crown');
  open('betray');
  for (const key of ['Escape', 'Esc', 'Enter']) {
    const doc = fakeDoc(800, 600);
    let n = 0;
    const opened = showBreakerEpilogueSlide({ flags: { breaker_end: 'crown' } }, { doc, onClose() { n += 1; } });
    doc.listeners.keydown[0]({ key });
    assert.equal(n, 1);
    assert.equal(opened.el.parentNode, null);
    assert.equal(doc.listeners.keydown.length, 0);
  }
  const tap = showBreakerEpilogueSlide({ flags: { breaker_end: 'betray' } }, { doc: fakeDoc(800, 600) });
  tap.el._on.touchend();
  assert.equal(tap.el.parentNode, null);

  const quiet = fakeDoc(800, 600);
  let made = 0;
  const orig = quiet.createElement;
  quiet.createElement = (tag) => { made += 1; return orig(tag); };
  assert.equal(showBreakerEpilogueSlide({ flags: { breaker_end: 'none' } }, { doc: quiet }), null);
  assert.equal(showBreakerEpilogueSlide({ flags: { veyra_redeemed: 1 } }, { doc: quiet }), null);
  assert.equal(showBreakerEpilogueSlide(null, { doc: quiet }), null);
  assert.equal(made, 0);
});

test('loadSheets, spawnBoss, setBossPhase, loadFx and spawnFx use the ctx stubs once', async () => {
  const prevFetch = globalThis.fetch;
  const prevImage = globalThis.Image;
  const fetched = [];
  try {
    globalThis.fetch = async (url) => {
      fetched.push(String(url));
      const u = String(url);
      if (u.includes('frost_shadow_fx.json')) {
        return { ok: true, json: async () => JSON.parse(readFileSync(artPath(ART_BASE + FX_FILES.json), 'utf8')) };
      }
      return { ok: true, json: async () => ({ frame: [144, 200], anims: { idle: { start: 0 } }, roles: {} }) };
    };
    globalThis.Image = class {
      set src(v) { this._src = v; if (this.onload) this.onload(); }
      get src() { return this._src; }
    };
    const added = [];
    const actors = {
      meta: { roles: { hero: { row: 0 } } },
      addSheet(name, sh) { added.push({ name, path: sh.path, image: sh.image, meta: sh.meta }); return { name }; },
      sheetOf(role) {
        const sheet = actors.meta.roles[role] && actors.meta.roles[role].sheet;
        if (!sheet) return null;
        const row = role.endsWith('p3') ? 8 : role.endsWith('p2') ? 4 : 0;
        return { S: sheet, role: { row, anims: ['idle', 'walk', 'attack', 'die'], sheet } };
      },
    };
    const ctx = {
      actors,
      addNpc(spec) { return { ...spec, S: actors.meta.roles[spec.role].sheet }; },
      addFxLayer(img, meta) {
        const layer = { img, meta, spawn: (name, x, y, z, opts) => ({ name, x, y, z, opts }) };
        ctx.layer = layer;
        return layer;
      },
    };
    const roles = await loadSheets(ctx);
    assert.deepEqual(roles, [
      'rift_warden', 'rift_warden_p2', 'rift_warden_p3',
      'aud', 'aud_p3',
      'veyra_betrayed', 'veyra_betrayed_p2', 'veyra_betrayed_p3',
    ]);
    assert.deepEqual(added.map((s) => s.name), ['boss_rift_warden', 'boss_aud', 'boss_veyra_betrayed']);
    assert.equal(added[1].path, 'art/finale/sprites/boss_aud.png');
    assert.ok(added[0].image);
    assert.deepEqual(actors.meta.roles.aud, { sheet: 'boss_aud' });
    assert.deepEqual(actors.meta.roles.rift_warden_p3, { sheet: 'boss_rift_warden' });
    assert.deepEqual(actors.meta.roles.hero, { row: 0 });
    const fetches = fetched.length;
    assert.deepEqual(await loadSheets(ctx), roles);
    assert.equal(fetched.length, fetches);
    assert.equal(added.length, 3);

    const audFetches = () => fetched.filter((u) => u.endsWith('boss_aud.json')).length;
    const actors2 = { meta: { roles: {} }, addSheet(name, sh) { actors2.path = sh.path; actors2.metaIn = sh.meta; } };
    const beforeSubset = audFetches();
    const only = await loadSheets({ actors: actors2 }, ['boss_aud', 'missing', 'boss_aud']);
    assert.deepEqual(only, ['aud', 'aud_p3']);
    assert.equal(actors2.path, ART_BASE + 'sprites/boss_aud.png');
    assert.equal(audFetches(), beforeSubset + 1);

    const beforeSpawn = audFetches();
    const boss = await spawnBoss(ctx, 'aud', 2, [3, 4], { id: 'aud-boss', name: 'Aud Rainholt', facing: 'left' });
    assert.equal(boss.role, 'aud_p3');
    assert.equal(boss.id, 'aud-boss');
    assert.equal(boss.name, 'Aud Rainholt');
    assert.equal(boss.behavior, 'idle');
    assert.equal(boss.turn, false);
    assert.equal(boss.facing, 'left');
    assert.deepEqual(boss.pos, [3, 4]);
    assert.equal(boss.S, 'boss_aud');
    const p1 = await spawnBoss(ctx, 'veyra_betrayed', 0, [1, 2]);
    assert.equal(p1.id, 'veyra_betrayed');
    assert.equal(p1.role, 'veyra_betrayed');
    assert.equal(p1.name, undefined);
    assert.equal(await spawnBoss(ctx, 'not_a_boss', 0, [0, 0]), null);
    assert.equal(audFetches(), beforeSpawn);

    const actor = { S: 'boss_aud', role: 'aud', roleRow: 0, anims: ['idle'] };
    assert.equal(setBossPhase(ctx, actor, 'aud', 2), true);
    assert.equal(actor.role, 'aud_p3');
    assert.equal(actor.roleRow, 8);
    assert.deepEqual(actor.anims, ['idle', 'walk', 'attack', 'die']);
    const other = { S: 'boss_rift_warden', role: 'rift_warden', roleRow: 0, anims: ['idle', 'walk'] };
    assert.equal(setBossPhase(ctx, other, 'aud', 0), false);
    assert.equal(other.role, 'rift_warden');
    assert.equal(other.roleRow, 0);
    assert.deepEqual(other.anims, ['idle', 'walk']);
    assert.equal(setBossPhase(ctx, actor, 'frost_golems', 0), false);
    assert.equal(actor.role, 'aud_p3');
    assert.equal(setBossPhase({ actors: { sheetOf() { return null; } } }, actor, 'aud', 0), false);

    const layer = await loadFx(ctx);
    assert.equal(ctx.ffx, layer);
    assert.equal(layer.meta.effects.frost_shadow_pool.kind, 'decal');
    assert.equal(layer.meta.effects.frost_shadow_veil.kind, 'billboard');
    assert.equal(layer.meta.effects.frost_shadow_pool.duration, 1);
    assert.equal(layer.meta.cell, 48);
    assert.ok(layer.img);
    const fxFetches = fetched.filter((u) => u.includes('frost_shadow')).length;
    assert.equal(await loadFx(ctx), layer);
    assert.equal(fetched.filter((u) => u.includes('frost_shadow')).length, fxFetches);
    const mark = await spawnFx(ctx, 'frost_shadow_pool', 1, 2, 3, { fadeIn: 0.2 });
    assert.deepEqual(mark, { name: 'frost_shadow_pool', x: 1, y: 2, z: 3, opts: { duration: Infinity, fadeIn: 0.2 } });
    const short = await spawnFx(ctx, 'frost_shadow_veil', 0, 0, 0, { duration: 3 });
    assert.equal(short.opts.duration, 3);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevImage === undefined) delete globalThis.Image;
    else globalThis.Image = prevImage;
  }
});

function walkJs(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkJs(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('the finale installs unless ?finale=0, and still gates every new module', () => {
  const game = readFileSync(join(root, 'game/game.js'), 'utf8');
  const lines = game.split('\n').filter((l) => /finale|riftbreaker/.test(l));
  assert.deepEqual(lines, [
    "if (Q.get('finale') !== '0') import('./finale_install.js').then((m) => m.installFinale(G)).catch((e) => console.error(e));",
    "  if (G.finale && G.finale.tick) G.finale.tick(dt, ctx);",
  ]);
  assert.doesNotMatch(game, /Q\.has\('finale'\)/);
  const installs = (search) => new URLSearchParams(search).get('finale') !== '0';
  assert.equal(installs(''), true);
  assert.equal(installs('?finale'), true);
  assert.equal(installs('?finale=0'), false);
  assert.equal(game.includes('finale_art'), false);
  const allow = new Set([join(root, 'game/finale_art.js'), join(root, 'game/finale_install.js'), join(root, 'game/finale_fights.js')]);
  const mentions = [];
  for (const dir of ['game', 'engine']) {
    for (const p of walkJs(join(root, dir))) {
      if (allow.has(p)) continue;
      if (readFileSync(p, 'utf8').includes('finale_art')) mentions.push(p);
    }
  }
  assert.deepEqual(mentions, []);
  const install = readFileSync(join(root, 'game/finale_install.js'), 'utf8');
  assert.match(install, /from\s+['"]\.\/finale_art\.js['"]/);
});

test('installFinale exposes art on the finale api', () => {
  const hub = installFinale({
    S: { flags: { fallen_ally: 'halla', climb_at: 99 }, quests: {} },
  });
  assert.equal(hub.art.forStep().encounter, 'rift_warden');
  assert.equal(hub.art.forStep().role, 'rift_warden');
  assert.equal(hub.art.roleFor('aud', 8), 'aud_p3');
  assert.equal(hub.art.epilogue({ flags: { veyra_defeated: 1 } }), EPILOGUE_ART);
  assert.equal(hub.art.epilogue({ flags: { breaker_end: 'crown' } }), null);
  const audStep = scriptStep({ flags: { rift_breaker: 1, rb_keys_self: 1, rb_eve_done: 1, rb_waves_done: 1 }, quests: {} });
  assert.equal(hub.art.forStep(audStep).role, 'aud');
  assert.equal(hub.art.forStep({ beat: 'halvard' }), null);
});
