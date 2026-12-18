// hd2d runtime: locked 3/4 diorama camera, lit kit world (+tilt-shift/haze post), sharp pixel actors on top.
import * as THREE from 'three';
import { Clock, NAMED_TIMES } from './clock.js';
import { Collide } from './collide.js';
import { Post } from './post.js';
import { Actors } from './sprites.js';
import { Particles, mulberry } from './particles.js';
import { loadGLB, loadImage, litify, buildTrees, swayTrees } from './world.js';
import { Pad } from './pad.js';
import { Effects } from './effects.js';
import { Nav } from './nav.js';
import { GamepadInput } from './gamepad.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const API = (window.__hd2d = window.__hd2d || { ready: false, frames: 0, errors: [] });

// ---------------------------------------------------------------- page-level input guards (installed once)
// 1) loading gate: from the start of boot() until the first frames of the area are on screen, every pointer,
//    touch, mouse, key and wheel event is swallowed (capture phase on window, before any game listener), so an
//    early tap can't queue a walk or skip the title. body.loading + the #boot overlay show the state.
// 2) no page scroll / zoom: iOS gesture* events, double-tap zoom, pull-to-refresh / overscroll, ctrl+wheel
//    page zoom and long-press menus are blocked; pinch stays an in-game camera zoom (pointer events).
// 3) input scheme: any touch brings the on-screen pad back (drops body.ctrl, set while a controller is used).
const GATE = (window.__hd2dGate = window.__hd2dGate || { loading: true, swallowed: 0 });
if (!window.__hd2dGuards) {
  window.__hd2dGuards = true;
  document.body && document.body.classList.add('loading');
  const swallow = (e) => {
    if (!GATE.loading) return;
    GATE.swallowed++;
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup',
                   'click', 'dblclick', 'keydown', 'keyup', 'wheel', 'contextmenu']) {
    addEventListener(t, swallow, { capture: true, passive: false });
  }
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && document.body.classList.contains('ctrl')) setCtrl(false); }, { capture: true });
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
  const scrollable = (t) => t && t.closest && t.closest('[data-scroll]');
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !scrollable(e.target)) stop(e); }, { passive: false });
  let lastEnd = -1e9;
  document.addEventListener('touchend', (e) => {
    // a second tap within 320 ms would be a double-tap zoom on older iOS; buttons keep their click
    if (e.timeStamp - lastEnd < 320 && !(e.target.closest && e.target.closest('button,a,input,select,textarea,[data-scroll]'))) stop(e);
    lastEnd = e.timeStamp;
  }, { passive: false });
  addEventListener('wheel', (e) => { if (e.ctrlKey) stop(e); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('input,textarea'))) stop(e); });
}
function setGate(loading) {
  GATE.loading = loading;
  document.body.classList.toggle('loading', loading);
  const b = document.getElementById('boot');
  if (b && !loading) b.classList.add('gone');
}
// controller mode: hide the on-screen pad while a gamepad drives the game; the hint shows the controller keys
function setCtrl(on) {
  const body = document.body;
  if (body.classList.contains('ctrl') === on) return;
  body.classList.toggle('ctrl', on);
  const h = document.getElementById('hint');
  if (h) {
    if (on) { h.dataset.keys = h.dataset.keys || h.textContent; h.textContent = h.dataset.pad || '🎮 stick walk · A talk / jump · B close / dodge · X attack · Y cast · LB / RB spell · LT guard · RT summon · R-stick zoom · Start menu'; }
    else if (h.dataset.keys) h.textContent = h.dataset.keys;
  }
}
// display presets (remembered per device; ?display= overrides): the canvas buffer size, never the art. Sprites keep
// their integer pixel scale inside whatever buffer the preset picks.
//   auto    native (devicePixelRatio, capped at 2)        phone   full screen, DPR capped at 1.5 (cooler, longer battery)
//   720p    buffer 720 px tall, upscaled nearest           1080p   buffer 1080 px tall + TV HUD (bigger chips, overscan margin)
//   retro   a 320x240 4:3 buffer, pillarboxed, nearest upscale (integer when the screen allows 2x or more)
export const DISPLAY_PRESETS = {
  auto: { label: 'Auto' }, phone: { label: 'Phone', maxDpr: 1.5 }, '720p': { label: '720p', h: 720 },
  '1080p': { label: '1080p TV', h: 1080, tv: true }, retro: { label: 'Retro 320×240', w: 320, h: 240, fixed: true },
};
let displayPreset = (() => { let v = Q.get('display'); try { v = v || localStorage.getItem('hd2d-display'); } catch (e) { /* private mode */ } return DISPLAY_PRESETS[v] ? v : 'auto'; })();
export function getDisplay() { return displayPreset; }
export function setDisplay(p, remember = true) {
  if (!DISPLAY_PRESETS[p]) return displayPreset;
  displayPreset = p;
  if (remember) { try { localStorage.setItem('hd2d-display', p); } catch (e) { /* private mode */ } }
  if (document.body) { document.body.dataset.display = p; document.body.classList.toggle('tv', !!DISPLAY_PRESETS[p].tv); }
  dispatchEvent(new Event('resize'));
  return p;
}
window.__hd2dDisplay = { presets: DISPLAY_PRESETS, get: getDisplay, set: setDisplay };
if (document.body) { document.body.dataset.display = displayPreset; document.body.classList.toggle('tv', !!DISPLAY_PRESETS[displayPreset].tv); }

// a small parchment toast for engine messages (a game can pass opts.toast to use its own)
function engineToast(msg, s = 2.4) {
  let el = document.getElementById('etoast');
  if (!el) { el = document.createElement('div'); el.id = 'etoast'; el.className = 'chip etoast'; (document.getElementById('hud') || document.body).appendChild(el); }
  el.textContent = msg; el.hidden = false;
  clearTimeout(engineToast.t); engineToast.t = setTimeout(() => { el.hidden = true; }, s * 1000);
}

// boot(opts): one area. Demos autoboot with defaults; a game calls boot() per area and dispose()s the handle.
//   opts.base        URL prefix for scene.json and every asset path inside it ('' = page folder)
//   opts.canvas      canvas element (default #view)
//   opts.spawn       {x, z, facing} player start override;  opts.player: player spec overrides (role, ...)
//   opts.startT      clock time 0..1;  opts.clockSpeed: cycles per second
//   opts.spellCycle  spells the player can cast (default: scene.spell_cycle or the spells atlas cycle)
//   opts.hooks       { onLampFlare(lamp, ctx) + allowFlash() (night lamp catch: sound / flashes toggle), onInteract(ctx), onTalk(npc, ctx), onTap(hit, ctx), onFrame(dt, ctx), blockInput(),
//                      onCast(name, ctx) -> false vetoes, onSummon(ctx), onDodge(ctx) -> false vetoes, onAct(name, ctx),
//                      onPad(name, ctx), onPadRelease(name, ctx) }
//   opts.castAdvance cast moves to the next spell (default true; a slot-based game passes false)
//   opts.noPadKeys   the G / H keyboard toggles (on-screen pad, left-hand flip) are off; the pad buttons and the controller's Select still work
export async function boot(opts = {}) {
  const base = opts.base ?? '';
  const R = (u) => (u && !/^(https?:|data:|blob:|\/|shared\/)/.test(u) ? base + u : u);
  const hooks = opts.hooks || {};
  const ac = new AbortController(), sig = { signal: ac.signal };
  let alive = true;
  setGate(true);
  const toast = opts.toast || engineToast;
  const scene = await (await fetch(R(Q.get('scene') || 'scene.json'))).json();
  const biome = await (await fetch(R(scene.palette))).json();
  const atlasMeta = await (await fetch(R(scene.atlas.json))).json();
  const atlasImg = await loadImage(R(scene.atlas.image));
  // extra sprite sheets (boss roles drawn natively at their own frame size), paths relative to the atlas json
  const sheetDir = scene.atlas.json.replace(/[^/]*$/, '');
  const sheets = {};
  const shPath = (u) => (u && /^(https?:|data:|blob:|\/|shared\/)/.test(u) ? u : sheetDir + u);
  for (const [n, sh] of Object.entries(atlasMeta.sheets || {})) {
    sheets[n] = { meta: await (await fetch(R(shPath(sh.json)))).json(), image: await loadImage(R(shPath(sh.image))), path: shPath(sh.image) };
  }
  const pMeta = scene.particles ? await (await fetch(R(scene.particles.json))).json() : null;
  const pImg = pMeta ? await loadImage(R(scene.particles.image)) : null;
  const treesMeta = scene.trees_meta ? await (await fetch(R(scene.trees_meta))).json() : { trees: {} };
  const sMeta = scene.spells ? await (await fetch(R(scene.spells.json))).json() : null;
  const sImg = sMeta ? await loadImage(R(scene.spells.image)) : null;
  const gMeta = scene.gamefx ? await (await fetch(R(scene.gamefx.json))).json() : null;
  const gImg = gMeta ? await loadImage(R(scene.gamefx.image)) : null;
  // [HMFX48] the shared fx-library atlas (art/fx/hm_fx48, 48 px cells, gamefx entry style), loaded for every area beside gamefx
  const hMeta = await fetch('art/fx/hm_fx48.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const hImg = hMeta ? await loadImage('art/fx/hm_fx48.png').catch(() => null) : null;
  if (!opts.keepTitle) document.title = scene.name;
  if ($('title')) $('title').textContent = scene.name;
  const canvas = opts.canvas || $('view');

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  const ss = Number(Q.get('ss') || (Math.min(innerWidth, innerHeight) < 600 ? 1.0 : 1.5));
  const post = new Post(renderer, ss);

  const world = new THREE.Scene();
  const sharp = new THREE.Scene();   // sprites + particles: never blurred

  // ---------------------------------------------------------------- camera (locked 3/4)
  const C = scene.camera;
  const camera = new THREE.PerspectiveCamera(C.fov, 1, 1, 260);
  const pitch = THREE.MathUtils.degToRad(C.pitch);
  const camDir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));   // from target toward camera
  let dist = C.distance;
  const zoomRange = C.zoom;
  const target = new THREE.Vector3(...(C.target || [0, 0, 0]));
  const bounds = C.bounds; // [x0, z0, x1, z1] for the target
  const look = new THREE.Vector3(...(C.look || [0, 0, -3]));   // frame ahead of the player (the terrace)
  function aspectScale() { const a = cssW / cssH; return a < 1.25 ? Math.min(1.9, 1.25 / a) : 1; }
  // framing pull-back for big foes (style lock boss scale): games call ctx.framePull(f) while a boss is engaged;
  // eased so the camera breathes out / in instead of jumping. frameLook lifts the aim for one boss (Mordrath) without raising the 2.4 clamp.
  let pull = 1, pullTo = 1, lookLift = 0, lookLiftTo = 0;
  function placeCamera() {
    pull += (pullTo - pull) * 0.05; if (Math.abs(pullTo - pull) < 1e-3) pull = pullTo;
    lookLift += (lookLiftTo - lookLift) * 0.05; if (Math.abs(lookLiftTo - lookLift) < 1e-3) lookLift = lookLiftTo;
    const d = dist * aspectScale() * pull;
    camera.position.copy(target).addScaledVector(camDir, d);
    camera.position.y += lookLift;
    camera.userData.hazeOff = d - C.distance;   // portrait / zoom pull-back does not add fog
    camera.quaternion.setFromEuler(new THREE.Euler(-pitch, 0, 0, 'YXZ'));   // fixed: no orbit, no yaw
    camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  world.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  const sb = scene.shadow_box || 24;
  Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 1, far: 120 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  world.add(sun, sun.target);

  // per-scene grade tweaks on top of the biome palette (e.g. a lamp-dense lane wants a slightly darker night)
  for (const [gname, over] of Object.entries(scene.grades || {})) Object.assign(biome.grades[gname] || {}, over);
  const clock = new Clock(biome, opts.startT ?? startTime(scene), opts.clockSpeed ?? scene.time?.speed ?? 1 / 480);
  if (Q.has('freeze') || scene.time?.freeze) clock.paused = true;

  // ---------------------------------------------------------------- world objects
  const slots = { windows: [], lamps: [] };
  const occluders = [];
  const pzObjs = {};   // [SVARTALFHEIM] puzzle pieces (scene object field `pz`): the game moves / shows / hides them (cogs, levers, the cart, gates)
  await Promise.all(scene.objects.map(async (ob) => {
    const g = litify(await loadGLB(R(ob.glb)), slots);
    g.position.set(...ob.pos);
    g.rotation.y = THREE.MathUtils.degToRad(ob.rot || 0);
    if (ob.scale) g.scale.setScalar(ob.scale);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = ob.cast !== false; o.receiveShadow = ob.receive !== false; } });
    if (ob.walkable) g.userData.walkable = true;
    if (ob.pz) { g.userData.pz = ob.pz; pzObjs[ob.pz] = g; if (ob.hidden) g.visible = false; }
    if (ob.occluder) occluders.push(g);
    world.add(g);
  }));
  const rnd = mulberry(scene.seed || 1);
  const trees = await buildTrees(world, R(scene.trees_base || ''), treesMeta, scene.trees || [], rnd);
  for (const t of trees) occluders.push(t);
  world.updateMatrixWorld(true);

  // lamps: point lights (capped) + 4-frame flicker glow sprites
  const lampDefs = scene.lamps || [];
  const lamps = lampDefs.map((L, i) => {
    const light = L.light !== false && i < (sMeta ? 7 : 8) ? new THREE.PointLight(new THREE.Color(L.color || biome.colors.lamp), 0, L.range || 7, 2.0) : null;
    if (light) { light.position.set(...L.pos); world.add(light); }
    const c = new THREE.Color(L.color || biome.colors.lamp);
    return { kind: L.kind, pos: new THREE.Vector3(...L.pos), range: L.range || 9, light, power: 0, phase: i * 0.37, srgb: c.clone().convertLinearToSRGB(), glow: L.glow !== false, tint: L.color ? c : null, fixed: L.fixed ?? null, ignite: !!L.fix1028, flare: 0, lit: false };
  });

  // glows: game-placed point lights (spell light pools, glowing toadstools). A small fixed pool of real
  // PointLights (made once, so no shader recompiles) goes to the strongest glows near the camera; every glow
  // also warms the sprites around it the same way lamps do. ctx.addGlow(x, y, z, {color, intensity, range,
  // life, fadeIn}) -> handle (set .kill = true, or .scale 0..1, to fade it); life Infinity = until killed.
  const GLOW_N = Number(opts.glowLights ?? 3);
  const glowLights = [], glows = [];
  for (let i = 0; i < GLOW_N; i++) { const L = new THREE.PointLight(0xffffff, 0, 4, 2); world.add(L); glowLights.push(L); }
  function addGlow(x, y, z, o = {}) {
    const c = new THREE.Color(o.color || biome.colors.lamp);
    const g = { pos: new THREE.Vector3(x, y, z), range: o.range || 4, color: c, srgb: c.clone().convertLinearToSRGB(),
                base: o.intensity ?? 5, life: o.life ?? Infinity, fadeIn: o.fadeIn ?? 0.15, t: 0, power: 0, scale: 1, kill: false, lift: o.lift ?? 0.55 };
    glows.push(g); return g;
  }
  function updateGlows(dt) {
    for (let i = glows.length - 1; i >= 0; i--) {
      const g = glows[i];
      g.t += dt;
      if (g.kill) g.scale = Math.max(0, g.scale - dt * 2.5);
      const tail = Number.isFinite(g.life) ? THREE.MathUtils.clamp((g.life - g.t) / (g.life * 0.45), 0, 1) : 1;
      g.power = Math.min(1, g.t / Math.max(0.01, g.fadeIn)) * tail * g.scale;
      if ((Number.isFinite(g.life) && g.t >= g.life) || (g.kill && g.scale <= 0)) glows.splice(i, 1);
    }
    const ranked = glows.filter((g) => g.power > 0.02)
      .map((g) => [g, g.power * g.base / (1 + Math.hypot(g.pos.x - target.x, g.pos.z - target.z) * 0.25)])
      .sort((a, b) => b[1] - a[1]);
    glowLights.forEach((L, i) => {
      const g = ranked[i] && ranked[i][0];
      if (!g) { L.intensity = 0; return; }
      L.color.copy(g.color); L.intensity = g.base * g.power; L.distance = g.range;
      L.position.set(g.pos.x, g.pos.y + g.lift, g.pos.z);
    });
  }

  // ---------------------------------------------------------------- collision + actors
  const collide = scene.collision ? new Collide(scene.collision) : null;
  const actors = new Actors(world, sharp, atlasImg, atlasMeta, collide, sheets);
  const nav = collide ? new Nav(collide, 0.3) : null;
  const npcs = (scene.actors || []).filter((s) => !(hooks.skipActor && hooks.skipActor(s))).map((s) => actors.add(s));
  const pspec = { ...scene.player, ...(opts.player || {}) };
  if (opts.spawn) { pspec.pos = [opts.spawn.x, opts.spawn.z]; if (opts.spawn.facing) pspec.facing = opts.spawn.facing; }
  const silC = new THREE.Color(biome.colors.plaster_hi || '#f4ead0');
  const player = actors.add({ ...pspec, id: 'player', behavior: 'player', turn: false, xray: scene.xray !== false,
                              xrayColor: new THREE.Vector3(silC.r, silC.g, silC.b) });
  player.speed = 2.6;

  // particles
  let particles = null;
  const showcase = Q.get('showcase');
  if (pMeta) {
    particles = new Particles(sharp, pImg, pMeta, 900);
    if (showcase !== 'particles') for (const e of scene.emitters || []) particles.addEmitter(e);
    const weather = Q.get('weather') ?? scene.weather;
    if (weather && weather !== 'none' && showcase !== 'particles') particles.addEmitter({ preset: weather === 'snow' ? 'snowfall' : weather });
    particles.followPos = { x: 0, z: 0 };
    particles.groundAt = (x, z) => (collide ? (collide.height(x, z) ?? 0) : 0);
  }
  // spell effects (sharp pass) + the player's spell cycle
  const effects = sMeta ? new Effects(world, sharp, sImg, sMeta) : null;
  // game art (portal vortex, ground rings, pickups): persistent looping billboards/decals, no extra lights
  const gamefx = gMeta ? new Effects(world, sharp, gImg, gMeta, 0) : null;
  const hmfx = hMeta && hImg ? new Effects(world, sharp, hImg, hMeta, 0) : null;   // [HMFX48]
  const extraFx = [];   // per boot; empty unless addFxLayer is called
  const addFxLayer = (img, meta) => {
    const layer = new Effects(world, sharp, img, meta, 0);
    extraFx.push(layer);
    return layer;
  };
  const fxPlaced = {};
  if (gamefx) for (const f of scene.fx || []) fxPlaced[f.id || f.name] = gamefx.spawn(f.name, f.pos[0], f.pos[1], f.pos[2], { duration: Infinity });
  // spells the game draws itself (hooks.onCast returns false and combat spawns the fx from the game-fx atlas): they have no spells-atlas entry
  const extraSpell = (n) => (opts.extraSpells || []).includes(n);
  let spellCycle = sMeta ? (opts.spellCycle || scene.spell_cycle || sMeta.cycle).filter((n) => sMeta.cast_sets[n] || sMeta.effects[n] || extraSpell(n)) : [];
  let spellIdx = 0;
  function facingVec(a) { return { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[a.facing] || [0, 1]; }
  function castSpell(a, name) {
    if (!effects) return;
    const set = sMeta.cast_sets[name] || [[name, 'front']];
    if (!a.act) a.castT = a.castDur;   // mid-jump / mid-swing casts still fire, without restarting the pose
    const [fx, fz] = facingVec(a);
    for (const [fxName, where] of set) {
      if (where === 'feet') effects.spawn(fxName, a.x, a.y, a.z + 0.05);
      else if (where === 'hands') {
        const tx = a.x + fx * 4.5, tz = a.z + fz * 4.5;
        const ty = collide ? (collide.height(tx, tz) ?? a.y) : a.y;
        effects.spawn(fxName, a.x + fx * 0.4, a.y, a.z + fz * 0.4 + 0.05, { to: [tx, ty, tz] });
      } else effects.spawn(fxName, a.x + fx * 0.95, a.y, a.z + fz * 0.95 + 0.05);
    }
  }
  function playerCast(advance = opts.castAdvance ?? true) {
    if (!spellCycle.length || blocked()) return;
    if (hooks.onCast && hooks.onCast(spellCycle[spellIdx], ctx) === false) return;
    castSpell(player, spellCycle[spellIdx]);
    if (advance) spellIdx = (spellIdx + 1) % spellCycle.length;
    showSpell();
  }
  function selectSpell(i) { if (i >= 0 && i < spellCycle.length) { spellIdx = i; showSpell(); } }
  function cycleSpell(dir = 1) { if (spellCycle.length) { spellIdx = (spellIdx + dir + spellCycle.length) % spellCycle.length; showSpell(); } }
  function showSpell() { const b = $('btnSpell'); if (b) b.textContent = '✦ ' + (spellCycle[spellIdx] || '').replace(/_/g, ' '); }

  // hero action states (R attack, C hold to guard, Z jump; controller RS attack, LS jump, LT short guard)
  function actorAct(name, a = player, opts = {}) {
    if (a === player && blocked()) return false;
    if (a === player && player.roll) return false;
    const ok = actors.act(a, name, opts);
    if (ok && a === player && name !== 'jump') walkTo = null;
    if (ok && a === player && hooks.onAct) hooks.onAct(name, ctx);
    return ok;
  }
  // dodge roll: a quick dash in the stick / facing direction with a pixel-exact tumble (the crouch frame turned in
  // quarter steps) and invulnerability frames for the first ~0.26 s. hooks.onDodge can veto (stamina).
  const ROLL = { dur: 0.36, speed: 7.2, iframes: 0.26 };
  function dodge(dirX, dirZ) {
    if (blocked() || player.roll || (player.act && player.act.name === 'jump')) return false;
    let dx = dirX, dz = dirZ;
    if (dx === undefined) {
      const st = pad.stick();
      if (gp.mag > 0) { dx = gp.x; dz = gp.y; } else if (st.active && st.mag > 0) { dx = st.x; dz = st.y; }
      else {
        dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        dz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      }
      if (!dx && !dz) [dx, dz] = facingVec(player);
    }
    if (hooks.onDodge && hooks.onDodge(ctx) === false) return false;
    const L = Math.hypot(dx, dz) || 1;
    if (player.act) player.act = null;
    walkTo = null;
    actors.setFacingFromVec(player, dx, dz);
    const rm = hooks.rollMods ? hooks.rollMods() : null;   // game stats: { speed: x, iframes: +s }
    player.roll = { t: 0, dx: dx / L, dz: dz / L, spin: (dx < 0 || (dx === 0 && dz < 0)) ? 1 : -1, sp: ROLL.speed * (rm ? rm.speed : 1) };
    player.iframes = ROLL.iframes + (rm ? rm.iframes : 0);
    return true;
  }
  function summon() { if (!blocked() && hooks.onSummon) hooks.onSummon(ctx); }
  let timeScale = 1;

  // ---------------------------------------------------------------- input
  const keys = new Set();
  let walkTo = null;   // { pts: [[x, z], ...], i, talk?, arrive? }
  const blocked = () => !!(hooks.blockInput && hooks.blockInput());
  // walk along an A* path (falls back to a straight line when there is no heightfield)
  function walkPath(x, z, extra = {}) {
    const pts = nav ? nav.path(player.x, player.z, x, z) : [[x, z]];
    if (!pts || !pts.length) { walkTo = null; return false; }
    walkTo = { pts, i: 0, ...extra };
    return true;
  }
  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (['e', ' ', 'enter'].includes(k)) { e.preventDefault(); if (!e.repeat) interact(); }
    if (blocked()) return;
    if (k === 't' && !opts.noTimeKeys) stepTime();
    if (k === 'f' && !e.repeat) playerCast();
    if (k === 'q' && !e.repeat) cycleSpell();
    if (/^[1-4]$/.test(k) && !e.repeat) selectSpell(Number(k) - 1);
    if (k === 'x' && !e.repeat) dodge();
    if (k === 'v' && !e.repeat) summon();
    if (k === 'r' && !e.repeat) actorAct('attack');
    if (k === 'c' && !e.repeat) actorAct('defend', player, { hold: true });
    if (k === 'z' && !e.repeat) actorAct('jump');
    if (k === 'p' && !opts.noTimeKeys) togglePause();
    if (k === 'g' && !opts.noPadKeys) togglePad();   // a game that owns G / H (Hearthmoor: Gear / Factions) passes noPadKeys
    if (k === 'h' && !opts.noPadKeys) toggleHand();
    if (e.key === '+' || e.key === '=') zoomBy(0.92);
    if (e.key === '-') zoomBy(1.08);
  }, sig);
  addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'c') actors.release(player, 'defend'); }, sig);
  addEventListener('blur', () => { keys.clear(); actors.release(player, 'defend'); }, sig);
  // taps on the canvas (event time, not handler time: a janky frame must not turn a tap into a hold)
  const pointers = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp });
  }, sig);
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    // a one-finger drag does nothing on purpose: the camera is locked
  }, sig);
  const endPointer = (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    pointers.delete(e.pointerId);
    const moved = Math.hypot(p.x - p.x0, p.y - p.y0);
    if (moved < 12 && e.timeStamp - p.t0 < 600 && pointers.size === 0 && !pinchUsed) tapAt(p.x, p.y);
    if (pointers.size === 0 && touches.size === 0) pinchUsed = false;
  };
  canvas.addEventListener('pointerup', endPointer, sig);
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); }, sig);
  // pinch = camera zoom: two touches anywhere on the canvas or the stick zone (window capture phase, so a finger
  // that lands in the floating-stick zone still counts). A stick the thumb has only just put down (not dragged,
  // < 300 ms) gives way to the pinch; a thumb already steering keeps the stick.
  const touches = new Map();
  let pinch0 = null, pinchUsed = false;
  const onPlayfield = (t) => t === canvas || !!(t && t.closest && t.closest('#stickZone'));
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !onPlayfield(e.target)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, zone: e.target !== canvas });
    if (touches.size === 2 && [...touches.values()].every((p) => !p.zone || pad.fresh(e.timeStamp))) {
      const [a, b] = [...touches.values()];
      pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), dist }; pinchUsed = true;
      pad.release();
    }
  }, { capture: true, signal: ac.signal });
  addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pinch0 && touches.size === 2) {
      const [a, b] = [...touches.values()];
      dist = THREE.MathUtils.clamp(pinch0.dist * pinch0.d / Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), zoomRange[0], zoomRange[1]);
    }
  }, { capture: true, signal: ac.signal });
  const endTouch = (e) => { if (touches.delete(e.pointerId) && touches.size < 2) pinch0 = null; if (touches.size === 0 && pointers.size === 0) setTimeout(() => { if (!touches.size) pinchUsed = false; }, 0); };
  addEventListener('pointerup', endTouch, { capture: true, signal: ac.signal });
  addEventListener('pointercancel', endTouch, { capture: true, signal: ac.signal });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 1.06 : 0.94); }, { passive: false, signal: ac.signal });
  function zoomBy(f) { dist = THREE.MathUtils.clamp(dist * f, zoomRange[0], zoomRange[1]); }

  const ray = new THREE.Raycaster();
  const walkables = [];
  world.traverse((o) => { if (o.isMesh) { let p = o; while (p) { if (p.userData.walkable) { walkables.push(o); break; } p = p.parent; } } });
  function tapAt(cx, cy) {
    if (blocked()) { if (hooks.onInteract) hooks.onInteract(ctx, 'tap'); return; }
    // talk if the tap lands on an NPC sprite (buffer px; the rects are in drawing-buffer pixels)
    const cr = canvas.getBoundingClientRect();
    const u = (cx - cr.left) / cr.width, v = (cy - cr.top) / cr.height;
    if (u < 0 || v < 0 || u > 1 || v > 1) return;   // letterbox bars (retro preset)
    const bx = u * bufW, by = v * bufH;
    for (const a of npcs) {
      if (a.noTalk) continue;
      const r = a.rect;
      if (a.quad.visible && r && bx >= r.x && bx < r.x + r.w && by >= r.y && by < r.y + r.h) {
        if (Math.hypot(a.x - player.x, a.z - player.z) < 2.4) { talk(a); return; }
        const dx = player.x - a.x, dz = player.z - a.z, L = Math.hypot(dx, dz) || 1;
        walkPath(a.x + dx / L * 1.1, a.z + dz / L * 1.1, { talk: a });
        return;
      }
    }
    ray.setFromCamera(new THREE.Vector2(u * 2 - 1, -v * 2 + 1), camera);
    const hit = ray.intersectObjects(walkables, false)[0];
    if (!hit) return;
    if (hooks.onTap && hooks.onTap({ x: hit.point.x, y: hit.point.y, z: hit.point.z }, ctx)) return;
    walkPath(hit.point.x, hit.point.z);
  }

  // ---------------------------------------------------------------- talk (parchment bubble)
  let sayTimer = 0;
  function talk(a) {
    actors.setFacingFromVec(player, a.x - player.x, a.z - player.z);
    if (hooks.onTalk && hooks.onTalk(a, ctx)) { actors.setFacingFromVec(a, player.x - a.x, player.z - a.z); a.wait = 4; a.target = null; return; }
    if (!a.say) return;
    const lines = Array.isArray(a.say) ? a.say : [a.say];
    a.sayIdx = ((a.sayIdx ?? -1) + 1) % lines.length;
    $('say').innerHTML = `<b>${a.name || a.role}</b> — ${lines[a.sayIdx]}`;
    $('say').hidden = false;
    sayTimer = 4.5;
    actors.setFacingFromVec(a, player.x - a.x, player.z - a.z);
    a.wait = 3; a.target = null;
    actors.setFacingFromVec(player, a.x - player.x, a.z - player.z);
  }
  function nearestNpc(maxd = 2.2) {
    let best = null, bd = maxd;
    for (const a of npcs) { const d = Math.hypot(a.x - player.x, a.z - player.z); if (d < bd && (a.say || a.talkable) && !a.noTalk && a.quad.visible) { bd = d; best = a; } }
    return best;
  }
  function interact(kind = 'key') {
    if (hooks.onInteract && hooks.onInteract(ctx, kind)) return;
    if (blocked()) return;
    const n = nearestNpc(); if (n) { talk(n); return; }
    // the pad's MAIN verb: talk when someone is near, otherwise swing (heroes)
    if (kind === 'pad' && !(hooks.nearThing && hooks.nearThing(ctx)) && player.anims.includes('attack')) actorAct('attack');
  }

  // ---------------------------------------------------------------- HUD
  const pad = new Pad({ onMain: () => interact('pad'), near: () => !!nearestNpc(), onSpell: sMeta ? () => playerCast() : null,
                       onSpellHold: sMeta ? () => cycleSpell(1) : null, onTap: (x, y) => tapAt(x, y), blockStart: () => !!pinch0, signal: ac.signal });
  if (sMeta && !$('btnSpell') && document.querySelector('#hud .btns')) {
    const b = document.createElement('button');
    b.className = 'chip btn'; b.id = 'btnSpell'; b.title = 'Cast the spell (F), next spell (Q)';
    document.querySelector('#hud .btns').appendChild(b);
    if ($('hint') && !$('hint').textContent.includes('F cast')) $('hint').textContent += ' · F cast · Q next spell';
  }
  if ($('hint') && player.anims.includes('attack') && !$('hint').textContent.includes('R attack')) $('hint').textContent += ' · R attack · C guard · Z jump · X dodge';
  if ($('btnSpell')) { $('btnSpell').onclick = () => playerCast(); $('btnSpell').hidden = !spellCycle.length; }
  showSpell();
  // left-handed pad: ?hand=left, the 'hand' HUD chip or H; remembered per device
  function setHand(left) {
    document.body.classList.toggle('lefthand', left);
    try { localStorage.setItem('hd2d-hand', left ? 'left' : 'right'); } catch (e) { /* private mode */ }
    if ($('btnHand')) { $('btnHand').textContent = left ? 'hand: L' : 'hand: R'; $('btnHand').classList.toggle('on', left); }
  }
  function toggleHand() { setHand(!document.body.classList.contains('lefthand')); }
  function togglePad() { pad.toggle(); if ($('btnPad')) $('btnPad').classList.toggle('on', pad.on); }
  let handPref = null;
  try { handPref = localStorage.getItem('hd2d-hand'); } catch (e) { /* private mode */ }
  setHand((Q.get('hand') || handPref) === 'left');
  function stepTime() {
    const order = [NAMED_TIMES.golden, NAMED_TIMES.dusk, NAMED_TIMES.night, NAMED_TIMES.dawn, NAMED_TIMES.day];
    const next = order.find((t) => t > clock.t + 0.01) ?? order[0];
    clock.set(next < clock.t ? next : next);
  }
  function togglePause() { clock.paused = !clock.paused; if ($('btnPause')) $('btnPause').classList.toggle('on', clock.paused); }
  if ($('btnTime')) $('btnTime').onclick = stepTime;
  if ($('btnPause')) $('btnPause').onclick = togglePause;
  if ($('btnPad')) $('btnPad').onclick = togglePad;
  if ($('btnHand')) $('btnHand').onclick = toggleHand;
  if (Q.has('pad') && !pad.on && !opts.padHandled) togglePad();
  if ($('btnPad')) $('btnPad').classList.toggle('on', pad.on);
  if (Q.get('hud') === '0' && $('hud')) $('hud').style.display = 'none';

  // ---------------------------------------------------------------- controller (Gamepad API, standard mapping)
  function cancel() { const had = ($('say') && !$('say').hidden) || !!walkTo; if ($('say')) $('say').hidden = true; sayTimer = 0; walkTo = null; return had; }
  // controller map: A talk (jump when nobody is near), B close (dodge roll when there is nothing to close), X attack,
  // Y cast, LB / RB spell, LT hold guard, RT summon, LS click jump, RS click attack, Start menu, Select pad
  function padButton(name) {
    API.padPresses = (API.padPresses || 0) + 1; API.lastPad = name;   // QA: presses seen by the engine
    if (hooks.onPad && hooks.onPad(name, ctx)) return;
    switch (name) {
      case 'a': if (blocked() || nearestNpc() || (hooks.nearThing && hooks.nearThing(ctx)) || !player.anims.includes('jump')) interact(); else actorAct('jump'); break;
      case 'b': if (!cancel() && !blocked()) dodge(); break;
      case 'x': case 'rs': actorAct('attack'); break;
      case 'y': if (!blocked()) playerCast(); break;
      case 'rb': if (!blocked()) cycleSpell(1); break;
      case 'lb': if (!blocked()) cycleSpell(-1); break;
      case 'ls': actorAct('jump'); break;
      case 'lt': actorAct('defend', player, { hold: true }); break;
      case 'rt': summon(); break;
      case 'start': if (!opts.noTimeKeys) togglePause(); break;
      case 'select': togglePad(); document.body.classList.toggle('padpin', pad.on); break;
      default: break;
    }
  }
  function padRelease(name) {
    if (hooks.onPadRelease && hooks.onPadRelease(name, ctx)) return;
    if (name === 'lt') actors.release(player, 'defend');
  }
  const gamepads = new GamepadInput({
    onButton: (name) => padButton(name),
    onRelease: (name) => padRelease(name),
    onConnect: (on, gp) => { toast(on ? '🎮 controller connected' : 'controller disconnected', 2.4); if (!on) setCtrl(false); },
    signal: ac.signal,
  });
  let gp = { x: 0, y: 0, mag: 0, zoom: 0, used: false };
  if ($('btnPause')) $('btnPause').classList.toggle('on', clock.paused);

  // ---------------------------------------------------------------- sizing
  let bufW = 1, bufH = 1, cssW = innerWidth, cssH = innerHeight;
  function resize() {
    const P = DISPLAY_PRESETS[displayPreset] || DISPLAY_PRESETS.auto;
    let cw = innerWidth, ch = innerHeight, left = 0, top = 0;
    if (P.fixed) {   // retro: 4:3 pillarbox, integer upscale when it fits 2x or more
      const sc = Math.min(innerWidth / P.w, innerHeight / P.h);
      const si = sc >= 2 ? Math.floor(sc) : sc;
      cw = Math.round(P.w * si); ch = Math.round(P.h * si);
      left = Math.floor((innerWidth - cw) / 2); top = Math.floor((innerHeight - ch) / 2);
      dpr = P.h / ch;
    } else if (P.h) dpr = P.h / innerHeight;
    else dpr = Math.min(window.devicePixelRatio || 1, P.maxDpr || 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(cw, ch, false);
    if (P.fixed) { renderer.domElement.width = P.w; renderer.domElement.height = P.h; renderer.setViewport(0, 0, cw, ch); }
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    canvas.style.left = left + 'px'; canvas.style.top = top + 'px'; canvas.style.right = 'auto'; canvas.style.bottom = 'auto';
    cssW = cw; cssH = ch;
    bufW = renderer.domElement.width; bufH = renderer.domElement.height;
    camera.aspect = bufW / bufH; camera.updateProjectionMatrix();
    post.setSize(bufW, bufH);
  }
  addEventListener('resize', resize, sig);
  resize();

  // ---------------------------------------------------------------- simulation
  const sunDir = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const shadeRay = new THREE.Raycaster();
  let shadeClock = 0;
  if (Q.get('t')) clock.set(NAMED_TIMES[Q.get('t')] ?? Number(Q.get('t')));
  target.set(player.x, player.y, player.z).add(look);
  if (bounds) clampTarget();
  function clampTarget() { target.x = THREE.MathUtils.clamp(target.x, bounds[0], bounds[2]); target.z = THREE.MathUtils.clamp(target.z, bounds[1], bounds[3]); }

  function moveActor(a, dx, dz, dt) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return false;
    const sp = a.speed * (a.running ? 1.6 : 1) * (a.speedScale ?? 1) * dt;
    const mx = dx / len * sp, mz = dz / len * sp;
    actors.setFacingFromVec(a, dx, dz);
    if (!collide) { a.x += mx; a.z += mz; return true; }
    const [nx, nz, nh, ok] = collide.move(a.x, a.z, a.y, mx, mz, a.r);
    const movedAny = Math.hypot(nx - a.x, nz - a.z) > sp * 0.2;
    a.x = nx; a.z = nz; a.y = nh;
    return movedAny ? true : false;
  }

  function updatePlayer(dt) {
    if (player.iframes > 0) player.iframes -= dt;
    if (player.roll) {   // dodge roll owns the frame: dash + quarter-turn tumble of the crouch frame
      const R = player.roll;
      R.t += dt;
      if (collide) { const [nx, nz, nh] = collide.move(player.x, player.z, player.y, R.dx * R.sp * dt, R.dz * R.sp * dt, player.r); player.x = nx; player.z = nz; player.y = nh; }
      else { player.x += R.dx * R.sp * dt; player.z += R.dz * R.sp * dt; }
      const q = Math.min(3, Math.floor(R.t / ROLL.dur * 4));
      player.rot = ((q * R.spin) % 4 + 4) % 4;
      player.anim = player.anims.includes('jump') ? 'jump' : 'idle'; player.frame = 0;
      if (R.t >= ROLL.dur) { player.roll = null; player.rot = 0; if (particles) particles.burst('footstep_dust', player.x, player.y + 0.05, player.z + 0.05); }
      return;
    }
    let dx = 0, dz = 0;
    if (keys.has('w') || keys.has('arrowup')) dz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dz += 1;
    if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    player.running = keys.has('shift');
    player.speedScale = 1;
    // analog walk: walk speed ramps with the tilt, the outer rim runs (touch stick and controller alike)
    const analog = (mag, run) => { player.running = run; player.speedScale = run ? 1 : Math.max(0.35, Math.min(1, mag / 0.8)); };
    if (gp.mag > 0) { dx = gp.x; dz = gp.y; analog(gp.mag, gp.mag > 0.92); }
    const st = pad.stick();
    if (st.active) { dx = st.x; dz = st.y; analog(st.mag || 0, st.run); }
    if (blocked()) { dx = 0; dz = 0; walkTo = null; }
    // planted actions: no walking during attack / guard / cast-by-act; a jump keeps its momentum
    if (player.act && player.act.name !== 'jump') { dx = 0; dz = 0; walkTo = null; }
    if (dx || dz) walkTo = null;
    let moving = false;
    if (walkTo) {
      const [wx, wz] = walkTo.pts[walkTo.i];
      const ex = wx - player.x, ez = wz - player.z;
      const d = Math.hypot(ex, ez);
      const last = walkTo.i === walkTo.pts.length - 1;
      if (d < (last ? 0.12 : 0.22)) {
        if (!last) walkTo.i++;
        else { const w = walkTo; walkTo = null; if (w.talk) talk(w.talk); if (w.arrive) w.arrive(ctx); }
      } else {
        moving = moveActor(player, ex, ez, dt);
        if (!moving) { walkTo.stuck = (walkTo.stuck || 0) + dt; if (walkTo.stuck > 0.5) walkTo = null; } else walkTo.stuck = 0;
      }
    } else if (dx || dz) moving = moveActor(player, dx, dz, dt);
    if (player.castT > 0) moving = false;
    actors.animate(player, dt, moving);
    if (player.act && player.act.justLanded) {   // landing: one dust kick per foot, on the ground
      player.act.justLanded = false;
      if (particles) { particles.burst('footstep_dust', player.x - 0.18, player.y + 0.05, player.z + 0.05); particles.burst('footstep_dust', player.x + 0.18, player.y + 0.05, player.z + 0.05); }
    }
    // footstep dust: a small kick on each planted foot (walk frames 0 and 2)
    if (particles && player.anim === 'walk' && player.frame !== player._lastStep && (player.frame === 0 || player.frame === 2)) {
      particles.burst('footstep_dust', player.x, player.y + 0.05, player.z + 0.05);
    }
    player._lastStep = player.anim === 'walk' ? player.frame : -1;
  }

  function updateNpc(a, dt) {
    if (a.ai) return;   // driven by the game (enemies, summons): it moves and animates them itself
    let moving = false;
    if (a.behavior === 'wander' || a.behavior === 'stroll') {
      if (a.target) {
        const ex = a.target[0] - a.x, ez = a.target[1] - a.z;
        if (Math.hypot(ex, ez) < 0.15) { a.target = null; a.wait = 1.5 + rnd() * 3; }
        else { moving = moveActor(a, ex, ez, dt); if (!moving) { a.target = null; a.wait = 0.8; } }
      } else {
        a.wait -= dt;
        if (a.wait <= 0) {
          const ang = rnd() * Math.PI * 2, r = a.radius * (0.3 + rnd() * 0.7);
          a.target = [a.home[0] + Math.cos(ang) * r, a.home[1] + Math.sin(ang) * r];
        }
      }
    } else if (a.behavior === 'follow') {
      // a pet or friend tagging along: keep ~followGap (1.3 m) behind the player. More than 3 m behind it hurries (the
      // catch-up gait) and its speed scales with the gap (1.5x at 3 m up to 2.6x at 5.4 m), so it closes in even behind a
      // running hero; past 7 m, or stuck on a blocker for 1.2 s while behind, it hops over to the hero's heel.
      const ex = player.x - a.x, ez = player.z - a.z, d = Math.hypot(ex, ez), gap = a.followGap || 1.3;
      a.hurry = d > 3;
      if (d > 7 || (a.stuckT || 0) > 1.2) { a.x = player.x - 0.8; a.z = player.z + 0.4; a.y = player.y; a.stuckT = 0; }
      else if (d > gap) {
        moving = moveActor(a, ex, ez, dt * (d > 3 ? Math.min(2.6, 1.5 + (d - 3) * 0.45) : 1));
        a.stuckT = moving ? 0 : (a.stuckT || 0) + dt;
      } else a.stuckT = 0;
    } else if (a.behavior === 'caster' && a.spell) {
      a.castClock -= dt;
      if (a.castClock <= 0) { a.castClock = a.every; a.facing = a.castFacing || 'down'; castSpell(a, a.spell); }
    } else if (a.idleTurn) {
      a.wait -= dt;
      if (a.wait <= 0) { a.wait = 3 + rnd() * 4; const f = ['down', 'left', 'right', 'down']; a.facing = f[Math.floor(rnd() * f.length)]; }
    }
    actors.animate(a, dt, moving);
  }

  function updateShade() {
    // cheap: one ray per actor toward the sun against buildings/trees (sprites dim in a cottage's shadow)
    for (const a of actors.list) {
      shadeRay.set(tmpV.set(a.x, a.y + 1.0, a.z), sunDir);
      shadeRay.far = 40;
      a.shadeTarget = shadeRay.intersectObjects(occluders, true).length ? 1 : 0;
    }
  }

  // ---------------------------------------------------------------- grade -> world
  function applyGrade(g, time) {
    const el = THREE.MathUtils.degToRad(g.sun_elevation), az = THREE.MathUtils.degToRad(g.sun_azimuth);
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    sun.color.copy(g.sun_color); sun.intensity = g.sun_intensity;
    sun.position.copy(target).addScaledVector(sunDir, 50);
    sun.target.position.copy(target); sun.target.updateMatrixWorld();
    hemi.color.copy(g.hemi_sky); hemi.groundColor.copy(g.hemi_ground); hemi.intensity = g.hemi_intensity;
    for (const m of slots.windows) {
      m.emissive.copy(g.window_emissive).multiplyScalar(g.window_intensity);
      m.color.setRGB(0.22, 0.26, 0.34).lerp(g.sky_top, 0.25);
    }
    const lampOn = g.lamp_intensity;
    for (const L of lamps) {
      const fl = particles ? particles.flickerFrame(time, L.phase) : { intensity: 1 };
      L.power = lampOn * fl.intensity;
      L.frame = fl.frame;
      // fun pass (2026-10-29): a night warm lamp (fix1028) catches with a short swell + a few embers the first time
      // the hero walks up to it; the steady light/grade afterwards is unchanged. Re-arms when the hero walks away.
      let boost = 1; const now = performance.now();   // wall clock: the swell fades even when QA freezes game time
      if (L.ignite) {
        const near = lampOn > 0.2 && Math.hypot(player.x - L.pos.x, player.z - L.pos.z) < 2.6;
        if (near && !L.lit) { L.lit = true; L.flare = hooks.allowFlash && !hooks.allowFlash() ? 0 : 1; if (particles) particles.burst('embers', L.pos.x, L.pos.y, L.pos.z + 0.05, 6); if (hooks.onLampFlare) { try { hooks.onLampFlare(L, ctx); } catch (e) { /* game audio hook */ } } }
        else if (!near && L.lit && Math.hypot(player.x - L.pos.x, player.z - L.pos.z) > 4.5) L.lit = false;
        if (L.flare > 0) { boost = 1 + 0.6 * L.flare; L.flare = Math.max(0, L.flare - (now - (L.lastT ?? now)) / 900); }
        L.lastT = now;
      }
      if (L.light) { L.light.intensity = (L.fixed != null ? Math.max(L.fixed, L.power) : L.power) * (L.kind === 'lamp_post' ? 26 : 12) * boost; L.light.color.copy(L.tint || g.lamp_color); }
    }
    for (const m of slots.lamps) m.emissive.copy(g.lamp_color).multiplyScalar(0.25 + lampOn * 1.6);
    post.setGrade(g);
  }

  // ---------------------------------------------------------------- particles showcase (?showcase=particles)
  const showLabels = [];
  function setupShowcase() {
    for (const a of actors.list) { a.quad.visible = false; a.caster.visible = false; }
    // three rows, tall risers at the back so their plumes don't cover the rows in front
    const rows = [['chimney_wisp', 'oven_steam', 'embers', 'fountain_spray', 'lamp_bugs'],
                  ['fireflies', 'petals', 'pollen', 'butterflies', 'leaf_bits'],
                  ['dust_motes', 'snowfall', 'rain', 'rain_splash', 'footstep_dust']];
    const known = new Set(rows.flat());
    const extra = Object.keys(pMeta.presets).filter((n) => n !== 'lamp_flicker' && !known.has(n));
    if (extra.length) rows.push(extra);
    const cells = [];
    rows.forEach((r, ri) => r.forEach((n, ci) => { if (pMeta.presets[n]) cells.push([n, ci - (r.length - 1) / 2, ri]); }));
    cells.forEach(([n, cx, ri]) => {
      const p = pMeta.presets[n];
      const x = player.x + cx * 3.4;
      const z = player.z - 0.5 - (2 - ri) * 2.8;
      const y = collide ? (collide.height(x, z) ?? 0) : 0;
      const e = { preset: n, pos: [x, y + (p.weather ? 1.8 : n === 'fountain_spray' ? 0.2 : n.includes('steam') || n.includes('ember') || n.includes('wisp') ? 0.3 : 0.9), z],
                  area: p.weather ? [1.8, 0.3, 1.0] : n === 'rain_splash' || n === 'footstep_dust' ? [0.4, 0, 0.3] : [1.6, 0.7, 0.9],
                  follow: false, every: p.manual ? 0.3 : 0, floor: p.weather ? y + 0.02 : (n === 'fountain_spray' ? y + 0.1 : undefined),
                  rate_scale: p.weather ? (n === 'rain' ? 0.3 : 0.15) : (p.rate < 1 ? 6 : 1) };
      particles.addEmitter(e);
      const el = document.createElement('div');
      el.className = 'fxlabel'; el.textContent = n.replace(/_/g, ' ');
      el.style.cssText = 'position:fixed;font:600 12px/1 system-ui;color:#3a2a1e;background:#f3e6c6;border:1px solid #6a4a30;padding:2px 5px;border-radius:3px;transform:translate(-50%,0);pointer-events:none;z-index:5';
      document.body.appendChild(el);
      showLabels.push({ el, pos: new THREE.Vector3(x, y, z + 0.7) });
    });
  }
  function updateShowcase() {
    for (const L of showLabels) {
      const p = project(L.pos.x, L.pos.y, L.pos.z);
      L.el.style.left = p.x + 'px';
      L.el.style.top = (p.y + 4) + 'px';
    }
  }
  if (showcase === 'particles' && particles) {
    setupShowcase();
    for (const a of npcs) if (a.behavior === 'caster') a.behavior = 'idle';   // keep the showcase about particles
  }
  // pre-warm emitters (~6 s of simulation) so fireflies, steam and weather are already in the air on frame one
  if (particles) {
    const g0 = clock.grade(), gate = showcase === 'particles' ? { motes: 1, bugs: 1 } : { motes: g0.motes, bugs: g0.bugs };
    for (let i = 0; i < 60; i++) particles.update(0.1, gate, []);
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), time = 0;
  const fixedDt = Q.has('shot') ? 1 / 30 : null;
  const simScale = Math.max(1, Math.min(12, Number(Q.get('simscale')) || 1));   // QA: extra sim sub-steps per frame
  function simulate(dt) {
    dt *= timeScale;
    for (const a of actors.list) if (a.flashT > 0) a.flashT -= dt;
    time += dt;
    clock.tick(dt);
    updatePlayer(dt);
    for (const a of npcs) updateNpc(a, dt);
    if (effects) effects.update(dt);
    if (gamefx) gamefx.update(dt);
    if (hmfx) hmfx.update(dt);
    for (const layer of extraFx) layer.update(dt);
    if (hooks.onFrame) hooks.onFrame(dt, ctx);
  }
  const SIM_STEP = 0.05;
  function frame() {
    if (!alive) return;
    const now = performance.now();
    const wall = Math.max(0, (now - last) / 1000); last = now;
    // ?simscale=N is a QA multiplier. At >= 20 fps this is the old clamp: min(50 ms, wall) once per sub-step.
    // Under that, SwiftShader draws well below 1 fps, so 4 * 50 ms never finishes a long walk inside the
    // smoke timeout. Catch up toward wall * simScale, but stay under one attack (0.42 s): input is polled
    // once before the sub-steps, and smoke reads that one-shot act when the frame returns.
    // Play (simScale 1) keeps the 50 ms clamp. Particles stay on the short step so a hitch cannot spiral.
    let n, dt;
    if (API.held) { n = simScale; dt = 0; } // QA: freeze simulation, keep rendering
    else if (fixedDt) { n = simScale; dt = fixedDt; }
    else if (simScale > 1 && wall > SIM_STEP) {
      const simBudget = Math.min(0.4, wall * simScale);
      n = Math.max(simScale, Math.ceil(simBudget / SIM_STEP));
      dt = simBudget / n;
    } else { dt = Math.min(SIM_STEP, wall); n = simScale; }
    gp = gamepads.poll(!GATE.loading);
    API.padPolls = (API.padPolls || 0) + 1;
    if (gp.used && !GATE.loading) setCtrl(true);
    if (gp.zoom) zoomBy(1 - gp.zoom * Math.min(0.05, (now - (frame.lastNow || now)) / 1000) * 0.6);
    frame.lastNow = now;
    for (let s = 0; s < n; s++) { if (!alive) return; simulate(dt); }
    if (particles && simScale > 1) for (let s = 1; s < simScale; s++) particles.update(dt, { motes: 0, bugs: 0 }, []);
    // camera follows (translation only; orientation is locked)
    tmpV.set(player.x, player.y, player.z).add(look);
    target.lerp(tmpV, 1 - Math.exp(-dt * 4));
    if (bounds) clampTarget();
    placeCamera();
    const g = clock.grade();
    applyGrade(g, time);
    shadeClock -= dt;
    if (shadeClock <= 0) { updateShade(); shadeClock = 0.25; }
    for (const a of actors.list) a.shade += (a.shadeTarget * Math.min(1, g.sun_intensity / 2) - a.shade) * Math.min(1, dt * 5);
    swayTrees(trees, time);
    tmpV.copy(target); tmpV.y += lookLift;
    const k = Number(Q.get('k')) || actors.pixelScale(camera, tmpV, bufH);
    updateGlows(dt);
    actors.sync(camera, bufW, bufH, k, g, glows.length ? lamps.concat(glows) : lamps, sunDir);
    if (particles && !API._fxQuiet) {   // QA effects lineup: ambient particles frozen + hidden (see effectLineup)
      const statics = lamps.filter((L) => L.glow && L.power > 0.15).map((L) => ({ x: L.pos.x, y: L.pos.y, z: L.pos.z + 0.02, frame: L.frame, row: pMeta.presets.lamp_flicker.row }));
      particles.followPos.x = target.x; particles.followPos.z = target.z + 2;
      if (showcase === 'particles') updateShowcase(dt);
      particles.update(dt, showcase === 'particles' ? { motes: 1, bugs: 1 } : { motes: g.motes, bugs: g.bugs }, statics);
      particles.sync(k, bufW, bufH, g.sprite_tint.clone().convertLinearToSRGB());
    }
    if (effects) effects.sync(camera, bufW, bufH, k, g.sprite_tint.clone().convertLinearToSRGB());
    if (gamefx) gamefx.sync(camera, bufW, bufH, k, g.sprite_tint.clone().convertLinearToSRGB());
    if (hmfx) hmfx.sync(camera, bufW, bufH, k, g.sprite_tint.clone().convertLinearToSRGB());
    for (const layer of extraFx) layer.sync(camera, bufW, bufH, k, g.sprite_tint.clone().convertLinearToSRGB());
    // focus band follows the player's screen row (the walk band)
    const pf = tmpV.set(player.x, player.y + 0.8, player.z).project(camera);
    post.mat.uniforms.uFocusY.value = THREE.MathUtils.clamp(pf.y * 0.5 + 0.5, 0.3, 0.7);
    post.render(world, camera);          // world: lit, shadowed, tilt-shift + haze + grade
    renderer.render(sharp, camera);      // sprites + particles: sharp, depth-tested against the world
    if (sayTimer > 0) { sayTimer -= dt; if (sayTimer <= 0 && $('say')) $('say').hidden = true; }
    if ($('clocktxt')) $('clocktxt').textContent = clock.label();
    if ($('dial')) $('dial').style.background = '#' + g.sky_top.clone().lerp(g.sun_color, 0.5).getHexString();
    pad.update(!!nearestNpc() || !!(hooks.nearThing && hooks.nearThing(ctx)), player.anims.includes('attack'));
    API.frames++;
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- game context (hooks get this)
  // world -> CSS px of the page (the canvas may be letterboxed by a display preset)
  const projV = new THREE.Vector3();
  const project = (x, y, z) => { const cr = canvas.getBoundingClientRect(); const p = projV.set(x, y, z).project(camera); return { x: cr.left + (p.x * 0.5 + 0.5) * cr.width, y: cr.top + (-p.y * 0.5 + 0.5) * cr.height, z: p.z }; };
  const ctx = {
    scene, clock, camera, actors, player, npcs, collide, nav, effects, gamefx, hmfx, fx: fxPlaced, particles, keys, project,
    walkTo: (x, z, extra) => walkPath(x, z, extra), stopWalk: () => { walkTo = null; }, walking: () => !!walkTo,
    castSpell, setSpellCycle: (c) => { spellCycle = (c || []).filter((n) => sMeta && (sMeta.cast_sets[n] || sMeta.effects[n] || extraSpell(n))); spellIdx = Math.min(spellIdx, Math.max(0, spellCycle.length - 1)); if ($('btnSpell')) $('btnSpell').hidden = !spellCycle.length; showSpell(); },
    spellCycle: () => spellCycle.slice(),
    addNpc: (spec) => { const a = actors.add(spec); npcs.push(a); return a; },
    addFxLayer,
    removeNpc: (a) => { const i = npcs.indexOf(a); if (i >= 0) npcs.splice(i, 1); actors.remove(a); },
    npc: (id) => npcs.find((a) => a.id === id) || null,
    burst: (name, x, y, z, n) => particles && particles.burst(name, x, y, z, n),
    heightAt: (x, z) => (collide ? (collide.height(x, z) ?? 0) : 0),
    zoom: () => dist,
    framePull: (f) => { pullTo = THREE.MathUtils.clamp(f || 1, 1, 2.4); }, pull: () => pull,   // pull up to 2.4x for 7-8x bosses (5-6x stay ~1.7-1.9)
    frameLook: (y) => { lookLiftTo = Math.max(0, y || 0); },
    moveActor, act: (name, a, o) => actorAct(name, a || player, o || {}), release: (name, a) => actors.release(a || player, name),
    dodge, summon, playerCast, cycleSpell, selectSpell, spellIndex: () => spellIdx,
    setTimeScale: (s) => { timeScale = Math.max(0, Math.min(1, s)); }, timeScale: () => timeScale,
    pixelK: () => actors.k, bufSize: () => [bufW, bufH], canvasRect: () => canvas.getBoundingClientRect(),
    nearestNpc: (d) => nearestNpc(d), blocked,
    addGlow, glows, glowN: GLOW_N, lamps, pz: (id) => pzObjs[id] || null, pzIds: () => Object.keys(pzObjs),
  };

  // ---------------------------------------------------------------- debug / QA API
  Object.assign(API, {
    scene, clock, camera, actors, player, ctx, nav,
    setTime: (t) => clock.set(NAMED_TIMES[t] ?? t),
    pause: (p = true) => { clock.paused = p; },
    camState: () => ({ quat: camera.quaternion.toArray().map((v) => +v.toFixed(6)), fov: camera.fov,
      offset: camera.position.clone().sub(target).normalize().toArray().map((v) => +v.toFixed(5)), dist,
      pitch: C.pitch, pos: camera.position.toArray() }),
    actorRects: () => actors.list.map((a) => ({ id: a.id, role: a.role, facing: a.facing, anim: a.anim, frame: a.frame, ...a.rect, buf: [bufW, bufH], dpr })),
    stats: () => {
      const box = new THREE.Box3();
      world.traverse((o) => { if (o.isMesh && o.geometry && !o.userData.noBounds && o.material.colorWrite !== false) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (b.max.y < 30) box.union(b); } });
      return { heightRange: collide ? collide.range : null, worldMinY: box.min.y, worldMaxY: box.max.y,
        calls: renderer.info.render.calls, tris: renderer.info.render.triangles, lamps: lamps.length, k: actors.k,
        particles: particles ? particles.count : 0, phase: clock.grade()._names, t: clock.t };
    },
    walk: (x, z) => walkPath(x, z), walking: () => !!walkTo, path: (x, z) => (nav ? nav.path(player.x, player.z, x, z) : null),
    tap: (cx, cy) => tapAt(cx, cy), pad, setHand, toggleHand, gamefxRects: () => (gamefx ? gamefx.rects().map((r) => ({ ...r, buf: [bufW, bufH] })) : []),
    effects, castSpell: (id, name) => castSpell(actors.list.find((a) => a.id === id) || player, name), playerCast, cycleSpell,
    spellName: () => spellCycle[spellIdx],
    // action states: act('jump' | 'attack' | 'defend' | 'cast', id?, {hold, dur}); release('defend', id?)
    act: (name, id, opts) => actorAct(name, (id && actors.list.find((a) => a.id === id)) || player, opts || {}),
    release: (name, id) => actors.release((id && actors.list.find((a) => a.id === id)) || player, name),
    // QA: advance an actor's running action by `sec` of game time in fixed 1/60 s steps (use with hold(true))
    actAdvance: (sec, id) => {
      const a = (id && actors.list.find((b) => b.id === id)) || player;
      for (let t = 0; t < sec - 1e-9 && a.act; t += 1 / 60) actors.animate(a, 1 / 60, false);
      return a.act ? a.act.t : null;
    },
    actorState: (id) => {
      const a = (id && actors.list.find((b) => b.id === id)) || player;
      return { id: a.id, role: a.role, anims: a.anims, anim: a.anim, frame: a.frame, act: a.act ? a.act.name : null,
               t: a.act ? a.act.t : 0, lift: a.lift || 0, y: a.y, casterY: a.caster.position.y, rect: a.rect };
    },
    effectRects: () => (effects ? effects.rects().map((r) => ({ ...r, buf: [bufW, bufH] })) : []),
    showEffects: (v = true) => { if (effects) for (const f of effects.list) f.mesh.visible = v; },
    // QA: hide spell effects + particles so actor crops can be compared 1:1 with the atlas
    // [QA 1201] the clean capture also hides the game fx layers (gamefx: placed ambient fx such as Cinderhold's vents + spell rows;
    // hmfx: the shared fx48 layer), so actor crops are not scored with an ambient effect drawn over them. QA only; gameplay never calls this.
    showOverlays: (v = true) => { API.showEffects(v); if (particles) particles.points.visible = v; for (const L of [gamefx, hmfx, ...extraFx]) if (L) for (const f of L.list) f.mesh.visible = v; },
    hideActors: (h = true) => { for (const a of actors.list) { a.quad.visible = !h; a.caster.visible = !h; } if (!h) API.endLineup(); },
    // QA only (effects lineup shot): ambient fireflies / dust motes drifting over the frozen lineup were scored as a soft
    // effect (prismvault effects_sharp 0.909). Freeze + hide the ambient particle layer for the shot; gameplay never calls this.
    quietAmbient: () => { if (!particles || API._fxQuiet) return; API._fxQuietVis = particles.points.visible; API._fxQuiet = true; particles.points.visible = false; },
    endLineup: () => { if (!API._fxQuiet) return; API._fxQuiet = false; if (particles) particles.points.visible = API._fxQuietVis ?? true; },
    // QA lineup: every effect frozen on a chosen frame in a grid on open ground in front of the camera
    // paged (per > 0): a big atlas squeezed into one screen packs neighbours so tight they overlap (44 effects at 15 a
    // row put a billboard over the next decal's rim); check-scene walks effectPages(per) pages of `per` instead
    effectOrder: () => {
      if (!effects) return [];
      // wide ground decals alternate with narrow billboards so neighbours never overlap even when the row is tight
      const all = effects.names(), dec = all.filter((n) => sMeta.effects[n].kind === 'decal'), oth = all.filter((n) => sMeta.effects[n].kind !== 'decal');
      const names = [];
      while (dec.length || oth.length) { if (oth.length) names.push(oth.shift()); if (dec.length) names.push(dec.shift()); }
      return names;
    },
    effectPages: (per = 24) => (effects ? Math.ceil(effects.names().length / per) : 0),
    effectLineup: (frameFrac = 0.5, page = 0, per = 0) => {
      if (!effects) return [];
      effects.clear();
      API.quietAmbient();
      if (gamefx) for (const f of gamefx.list) f.mesh.visible = false;   // quest tags / pickups must not sit over a spell
      let names = API.effectOrder();
      if (per > 0) names = names.slice(page * per, page * per + per);
      // effects that float high (lift >= 1 m) go to the back row: in a front row they rise into the row behind (lane:
      // the light orb, lifted 1.5 m, sat over a back-row earth burst). Stable, so the decal / billboard alternation holds
      names = names.filter((n) => (sMeta.effects[n].lift || 0) < 1).concat(names.filter((n) => (sMeta.effects[n].lift || 0) >= 1));
      const cols = Math.max(5, Math.ceil(names.length / 3));   // <= 3 rows so a big atlas still fits on screen
      const dx = Math.min(2.4, 19.2 / cols);                   // and the row never gets wider than 8 cells at 2.4 m
      // rows 3.2 m apart, deeper (up to 6 m) when this camera squeezes 3.2 m into less than 1.35 cells on screen (only the rift: 118 px vs 132-141 elsewhere): on the
      // rift's far camera a front-row billboard reached up into the back-row ring behind it. Paged lineups only.
      let rowDz = 3.2, lineY = null;
      if (per > 0) {
        const z0 = target.z - look.z + 0.6, gy = collide ? (collide.height(target.x, z0) ?? 0) : 0;
        // one ground height for the whole paged lineup (the effects draw onTop, so the scene never hides them): per-cell
        // heights put cells that landed on a wall / cross wall up to 3.6 m higher, squeezing a row into the row behind it
        // (prismvault: back-row toadcap / violet aura under the 1.2 m cross wall row's bubbles / cold-fire pool, 33 px rows)
        lineY = gy;
        const sy = (dz) => (new THREE.Vector3(target.x, gy, z0 - dz).project(camera).y * 0.5 + 0.5) * bufH;
        const gap = sy(3.2) - sy(0), need = 1.35 * effects.cell * (effects.k || 3);
        if (gap > 0 && gap < need) rowDz = Math.min(6, 3.2 * need / gap);
        API._lineRow = { gap: +gap.toFixed(1), need, rowDz: +rowDz.toFixed(2) };
      }
      names.forEach((n, i) => {
        const e = sMeta.effects[n];
        const x = target.x + ((i % cols) - (cols - 1) / 2) * dx;
        const z = target.z - look.z + 0.6 - Math.floor(i / cols) * rowDz;
        const y = lineY ?? (collide ? (collide.height(x, z) ?? 0) : 0);
        effects.spawn(n, x, y, z, { frame: Math.min(e.frames - 1, Math.floor(e.frames * frameFrac)), onTop: true });
      });
      return names;
    },
    // QA lineup for game effects (portal vortex, ring, pickups, quest tags): same layout, own atlas
    gamefxLineup: (frameFrac = 0.5, page = 0, per = 7) => {
      if (!gamefx) return [];
      for (const f of gamefx.list) f.mesh.visible = false;
      API._gfxLine = (API._gfxLine || []).filter((f) => { gamefx.remove(f); return false; });
      // paged: one row of at most `per` (a single row of 13 effects ran off both screen edges); check-scene walks the pages
      const names = gamefx.names().slice(page * per, page * per + per);
      names.forEach((n, i) => {
        const e = gMeta.effects[n];
        const x = target.x + (i - (names.length - 1) / 2) * 2.6;
        const z = target.z - look.z + 0.6;
        const y = collide ? (collide.height(x, z) ?? 0) : 0;
        API._gfxLine.push(gamefx.spawn(n, x, y, z, { frame: Math.min(e.frames - 1, Math.floor(e.frames * frameFrac)), onTop: true, duration: Infinity }));
      });
      return names;
    },
    gamefxPages: (per = 7) => (gamefx ? Math.ceil(gamefx.names().length / per) : 0),
    gamefxLineupRects: () => (API._gfxLine || []).map((f) => ({ ...f.rect, buf: [bufW, bufH] })),
    clearGamefxLineup: () => { for (const f of API._gfxLine || []) gamefx.remove(f); API._gfxLine = []; if (gamefx) for (const f of gamefx.list) f.mesh.visible = true; },
    hold: (h = true) => { API.held = h; },
    // input QA: gate state, controller state, floating-stick state
    loading: () => GATE.loading, swallowed: () => GATE.swallowed, gamepad: () => ({ ...gp, ctrl: document.body.classList.contains('ctrl') }),
    stickState: () => ({ ...pad.st, base: pad.base, rest: !pad.base }), padButton, padRelease, dodge,
    display: () => ({ preset: displayPreset, buf: [bufW, bufH], css: [cssW, cssH], dpr, k: actors.k }), setDisplay,
  });

  API.ready = false; API.frames = 0;
  requestAnimationFrame(frame);
  // ready after a few frames have rendered: only then does the loading gate open and the #boot overlay go
  const waitFrames = () => (!alive ? null : API.frames > 6 ? ((API.ready = true), setGate(false)) : requestAnimationFrame(waitFrames));
  waitFrames();

  // ---------------------------------------------------------------- teardown (area change)
  function dispose() {
    alive = false; API.ready = false;
    ac.abort();
    pad.dispose();
    const seen = new Set();
    const free = (o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m)) continue; seen.add(m);
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value.dispose();
        m.dispose();
      }
    };
    world.traverse(free); sharp.traverse(free);
    post.dispose && post.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { ctx, dispose, scene, get clockT() { return clock.t; }, player };
}

function startTime(scene) {
  const s = scene.time?.start ?? 'golden';
  return typeof s === 'number' ? s : (NAMED_TIMES[s] ?? 0.64);
}

if (!window.__hd2dErrHook) { window.__hd2dErrHook = true; window.addEventListener('error', (e) => API.errors.push(String(e.message))); }
if (!window.HD2D_MANUAL) boot().catch((e) => { console.error(e); API.errors.push(String(e && e.stack || e)); document.getElementById('boot').textContent = 'failed: ' + e; });
