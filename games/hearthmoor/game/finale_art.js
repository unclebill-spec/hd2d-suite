// Boss sheets, frost-shadow fx and the Saver epilogue plate.
// Nothing runs at import. finale_install.js is the only importer, and game.js loads that only under ?finale.
export const ART_BASE = 'art/finale/';

const sheetFiles = (name) => ({ json: 'sprites/' + name + '.json', image: 'sprites/' + name + '.png' });

export const SHEETS = {
  boss_rift_warden: { ...sheetFiles('boss_rift_warden'), roles: ['rift_warden', 'rift_warden_p2', 'rift_warden_p3'] },
  boss_aud: { ...sheetFiles('boss_aud'), roles: ['aud', 'aud_p3'] },
  boss_veyra_betrayed: { ...sheetFiles('boss_veyra_betrayed'), roles: ['veyra_betrayed', 'veyra_betrayed_p2', 'veyra_betrayed_p3'] },
};

// P1 Shield Wall and P2 Muster share the aud row. P3 Last Stand is aud_p3.
export const ENCOUNTER_ART = {
  rift_warden: { sheet: 'boss_rift_warden', roles: ['rift_warden', 'rift_warden_p2', 'rift_warden_p3'] },
  aud: { sheet: 'boss_aud', roles: ['aud', 'aud', 'aud_p3'] },
  veyra_betrayed: { sheet: 'boss_veyra_betrayed', roles: ['veyra_betrayed', 'veyra_betrayed_p2', 'veyra_betrayed_p3'] },
};

export function roleFor(encounter, phaseIndex) {
  const art = ENCOUNTER_ART[encounter];
  if (!art || !art.roles || !art.roles.length) return null;
  const n = art.roles.length;
  const raw = Number(phaseIndex);
  const i = Number.isFinite(raw) ? Math.trunc(raw) : 0;
  return art.roles[Math.min(n - 1, Math.max(0, i))];
}

export function artForStep(step) {
  const encounter = step && step.encounter;
  const art = encounter && ENCOUNTER_ART[encounter];
  if (!art) return null;
  return { encounter, sheet: art.sheet, roles: art.roles, role: roleFor(encounter, 0) };
}

// frost_shadow_pool: ground decal under the caster or the target (Frost Veil / Rime Step mark).
// frost_shadow_veil: billboard, the Frost Veil clone decoy.
export const FX = {
  frost_shadow_pool: 'ground decal under caster/target; Frost Veil / Rime Step ground mark',
  frost_shadow_veil: 'billboard, Frost Veil clone decoy',
};

export const FX_FILES = { json: 'fx/frost_shadow_fx.json', image: 'fx/frost_shadow_fx.png' };

// The sheet calls the pool 'decal+billboard'. Effects only knows 'decal' or 'billboard'.
export function normalizeFxMeta(meta) {
  const copy = JSON.parse(JSON.stringify(meta ?? {}));
  const effects = copy.effects || {};
  if (effects.frost_shadow_pool) effects.frost_shadow_pool.kind = 'decal';
  for (const fx of Object.values(effects)) {
    if (fx && typeof fx === 'object' && fx.duration == null) fx.duration = 1;
  }
  return copy;
}

export const EPILOGUE_ART = {
  image: 'art/finale/epilogue/epilogue_rift.png',
  w: 320,
  h: 180,
  scale: 6,
  caption: 'The Rift burns again, band by band.',
};

// Approved epilogue plates (Will, Dec 9 2026, 11:47 PM ET). Captions checked by Hearthmoor Story, Dec 12.
export const EPILOGUE_ART_DEFEATED_PLATE = {
  image: 'art/finale/epilogue/epilogue_plate_defeated_broken_bridge.png',
  w: 320, h: 180, scale: 6,
  caption: 'The realms rebuilt it together, one colour each.',
};
export const BREAKER_EPILOGUE_ART = {
  crown: { image: 'art/finale/epilogue/epilogue_plate_breaker_crown_frozen_kingdom.png', w: 320, h: 180, scale: 6, caption: 'The Nine Realms freeze in neon blue.' },
  betray: { image: 'art/finale/epilogue/epilogue_plate_breaker_betray_rule_the_rift.png', w: 320, h: 180, scale: 6, caption: 'The realms obey. None of them sing.' },
};

export function epilogueArtSlide(S) {
  const flags = S && typeof S === 'object' ? S.flags : null;
  if (!flags || typeof flags !== 'object') return null;
  if (flags.veyra_redeemed || flags.veyra_defeated) return EPILOGUE_ART;
  return null;
}

export function breakerEpilogueArtSlide(S) {
  const flags = S && typeof S === 'object' ? S.flags : null;
  if (!flags || typeof flags !== 'object') return null;
  const end = flags.breaker_end;
  if (end !== 'crown' && end !== 'betray') return null;
  return BREAKER_EPILOGUE_ART[end];
}

const sheetsByActors = new WeakMap();

function fetchJson(url) {
  return fetch(url).then((res) => {
    if (!res || !res.ok) throw new Error('fetch failed: ' + url);
    return res.json();
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed: ' + src));
    img.src = src;
  });
}

function actorSheets(actors) {
  let state = sheetsByActors.get(actors);
  if (!state) {
    state = { pending: new Map(), roles: [] };
    sheetsByActors.set(actors, state);
  }
  return state;
}

async function loadOneSheet(ctx, name) {
  const spec = SHEETS[name];
  const meta = await fetchJson(ART_BASE + spec.json);
  const image = await loadImage(ART_BASE + spec.image);
  ctx.actors.addSheet(name, { meta, image, path: ART_BASE + spec.image });
  const bucket = ctx.actors.meta.roles || (ctx.actors.meta.roles = {});
  const state = actorSheets(ctx.actors);
  for (const role of spec.roles) {
    bucket[role] = { sheet: name };
    if (!state.roles.includes(role)) state.roles.push(role);
  }
}

export async function loadSheets(ctx, names) {
  const actors = ctx && ctx.actors;
  if (!actors) throw new Error('loadSheets: ctx.actors is required');
  const state = actorSheets(actors);
  const want = names == null ? Object.keys(SHEETS) : names;
  for (const name of want) {
    if (!SHEETS[name]) continue;
    let job = state.pending.get(name);
    if (!job) {
      job = loadOneSheet(ctx, name).catch((err) => {
        state.pending.delete(name);
        throw err;
      });
      state.pending.set(name, job);
    }
    await job;
  }
  return state.roles.slice();
}

export async function spawnBoss(ctx, encounter, phaseIndex, pos, opts) {
  const art = ENCOUNTER_ART[encounter];
  if (!art) return null;
  await loadSheets(ctx, [art.sheet]);
  const role = roleFor(encounter, phaseIndex);
  const o = opts && typeof opts === 'object' ? opts : {};
  return ctx.addNpc({
    ...o,
    id: o.id || encounter,
    role,
    name: o.name,
    pos,
    behavior: 'idle',
    turn: false,
  });
}

export function setBossPhase(ctx, actor, encounter, phaseIndex) {
  const role = roleFor(encounter, phaseIndex);
  if (!role || !actor || !ctx || !ctx.actors || typeof ctx.actors.sheetOf !== 'function') return false;
  const found = ctx.actors.sheetOf(role);
  if (!found || !found.S || found.S !== actor.S || !found.role) return false;
  actor.role = role;
  actor.roleRow = found.role.row;
  actor.anims = found.role.anims || ['idle', 'walk'];
  return true;
}

const fxByCtx = new WeakMap();

async function loadFxNow(ctx) {
  const meta = await fetchJson(ART_BASE + FX_FILES.json);
  const image = await loadImage(ART_BASE + FX_FILES.image);
  const layer = ctx.addFxLayer(image, normalizeFxMeta(meta));
  ctx.ffx = layer;
  return layer;
}

export function loadFx(ctx) {
  let job = fxByCtx.get(ctx);
  if (!job) {
    job = loadFxNow(ctx).catch((err) => {
      fxByCtx.delete(ctx);
      throw err;
    });
    fxByCtx.set(ctx, job);
  }
  return job;
}

export async function spawnFx(ctx, name, x, y, z, opts) {
  const ffx = await loadFx(ctx);
  return ffx.spawn(name, x, y, z, { duration: Infinity, ...(opts || {}) });
}

function viewportOf(doc) {
  const view = doc && doc.defaultView;
  const root = doc && doc.documentElement;
  const w = (view && view.innerWidth) || (root && root.clientWidth) || 0;
  const h = (view && view.innerHeight) || (root && root.clientHeight) || 0;
  return { w, h };
}

// Largest integer scale from 1 to slide.scale whose 16:9 frame still fits the viewport, with room left under it for the caption.
const CAPTION_ROOM = 64;
function fitScale(doc, slide) {
  const { w, h } = viewportOf(doc);
  const max = slide.scale || 1;
  let best = 1;
  for (let s = 1; s <= max; s++) {
    if (slide.w * s <= w && slide.h * s + CAPTION_ROOM <= h) best = s;
  }
  return best;
}

export const EPILOGUE_CAPTION_DEFEATED = 'The realms rebuilt it together, one colour each.';   // Story Dec 9: the defeated (united realms) ending's next page says the Rift shattered

function showPlate(slide, opts) {
  const o = opts || {};
  const doc = o.doc || document;
  const onClose = o.onClose;
  const scale = fitScale(doc, slide);
  const el = doc.createElement('div');
  el.style.position = 'fixed';
  el.style.inset = '0';
  el.style.background = '#000';
  el.style.zIndex = '1000';
  el.style.display = 'flex';
  el.style.flexDirection = 'column';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.overflow = 'auto';
  const img = doc.createElement('img');
  img.src = slide.image;
  img.alt = slide.caption;
  img.width = slide.w * scale;
  img.height = slide.h * scale;
  img.style.width = (slide.w * scale) + 'px';
  img.style.height = (slide.h * scale) + 'px';
  img.style.imageRendering = 'pixelated';
  img.style.flexShrink = '0';
  const caption = doc.createElement('p');
  caption.textContent = slide.caption;
  caption.style.color = '#f4ead0';
  caption.style.textAlign = 'center';
  caption.style.margin = '12px 16px 0';
  caption.style.font = '16px sans-serif';
  el.appendChild(img);
  el.appendChild(caption);
  (doc.body || doc.documentElement).appendChild(el);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    if (doc.removeEventListener) doc.removeEventListener('keydown', onKey);
    if (el.parentNode && el.parentNode.removeChild) el.parentNode.removeChild(el);
    if (typeof onClose === 'function') onClose();
  }
  function onKey(ev) {
    if (ev && (ev.key === 'Escape' || ev.key === 'Esc' || ev.key === 'Enter')) close();   // Enter advances the plate like the epilogue text pages
  }
  el.addEventListener('click', close);
  el.addEventListener('touchend', close);
  if (doc.addEventListener) doc.addEventListener('keydown', onKey);
  return { el, close };
}

export function showEpilogueSlide(S, opts) {
  const base = epilogueArtSlide(S);
  if (!base) return null;
  const fl = S.flags;
  const slide = fl.veyra_defeated && !fl.veyra_redeemed ? EPILOGUE_ART_DEFEATED_PLATE : base;
  return showPlate(slide, opts);
}

export function showBreakerEpilogueSlide(S, opts) {
  const slide = breakerEpilogueArtSlide(S);
  if (!slide) return null;
  return showPlate(slide, opts);
}
