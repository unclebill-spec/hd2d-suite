// Far horizon band for outdoor areas. A webp absent from the present-list is skipped (no request, no cached miss). A listed file that fails is a silent no-op, probed once per realm.
// The mesh lives in the SHARP scene: post.js paints the sky gradient over any world pixel whose
// depth is still the clear value, so a depthWrite:false backdrop in the world scene would vanish.
// Same trick as the aurora planes (alfheim.js / jotunheim.js): sharp is drawn after the composite
// and depth-tested against the world, with a very low renderOrder so sprites stay on top.
import { MUSIC_REALMS } from '../game/audio.js';
import { BURST_PRESENT } from '../game/burst_present.js';

export const HORIZON_REALMS = ['midgard', 'vanaheim', 'alfheim', 'svartalfheim', 'jotunheim', 'muspelheim', 'niflheim', 'asgard', 'helheim'];

// Enclosed sets: no sky band. lumen_court stays outdoor (open to the sky). The Forge Quarter,
// Goldspire, the Quiet Shore and the Frozen Aerie stay outdoor; their halls / deeps do not.
export const HORIZON_INTERIORS = [
  'barrow', 'barrow2', 'caldera', 'caldera2', 'clockdeep', 'clockdeep2', 'forge_hall', 'frozenspire',
  'glowmines', 'gs_hall', 'gs_temple', 'hh_archive', 'iceglow', 'jt_hall', 'mp_hall', 'ossuary', 'ossuary2',
  'prismvault', 'reliquary', 'reliquary2', 'rimecaves', 'temple',
];

// Locked camera pitches down 36° with fov 24, so the top screen ray is ~24° below horizontal.
// At radius 70 that ray meets the far arc near y = -21..-26 (distance ~23–44). A band from
// +14 to -20 sits above the frustum; this span puts the strip in the sky above the diorama.
export const HORIZON_LAYOUT = {
  radius: 70,
  yTop: -12,
  yBottom: -46,
  radialSegments: 64,
  heightSegments: 1,
  thetaLength: Math.PI,
  repeatX: 2,
  renderOrder: -1000,
};

const INTERIOR = new Set(HORIZON_INTERIORS);
const REALM_OK = new Set(HORIZON_REALMS);
const probes = new Map(); // realm -> Promise<{ ok, image? }>
const textures = new Map(); // realm -> THREE.Texture (source kept; meshes get a clone the area dispose can free)
let wave = 0;
let mounted = null;

function safeId(v) {
  if (typeof v !== 'string') return null;
  const id = v.trim().toLowerCase();
  return /^[a-z0-9_]+$/.test(id) ? id : null;
}

export function realmForArea(areaId) {
  const id = safeId(areaId);
  if (!id) return null;
  const r = MUSIC_REALMS[id];
  if (!r) return null;
  return r === 'mossbrook' ? 'vanaheim' : r;
}

export function isOutdoorArea(areaId) {
  const id = safeId(areaId);
  if (!id || INTERIOR.has(id)) return false;
  return realmForArea(id) != null;
}

export function horizonUrl(realm) {
  const id = safeId(realm);
  if (!id || !REALM_OK.has(id)) return null;
  return 'art/horizons/' + id + '.webp';
}

function sharpOf(ctx) {
  if (!ctx) return null;
  for (const key of ['effects', 'gamefx', 'hmfx']) {
    const layer = ctx[key];
    const sharp = layer && layer.sharp;
    if (sharp && typeof sharp.add === 'function') return sharp;
  }
  return null;
}

async function decodeBlob(blob) {
  if (!blob) return null;
  try {
    if (typeof createImageBitmap === 'function') {
      const img = await createImageBitmap(blob);
      if (img && (img.width || img.height)) return img;
    }
  } catch (e) { /* try Image */ }
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
  return new Promise((resolve) => {
    let url = null;
    try { url = URL.createObjectURL(blob); } catch (e) { resolve(null); return; }
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img.naturalWidth ? img : null); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

function probeRealm(realm) {
  if (probes.has(realm)) return probes.get(realm);
  const url = horizonUrl(realm);
  const p = (async () => {
    if (!url) return { ok: false };
    try {
      const res = await fetch(url, { method: 'GET' });
      if (!res || !res.ok) return { ok: false };
      const image = await decodeBlob(await res.blob());
      return image ? { ok: true, image } : { ok: false };
    } catch (e) {
      return { ok: false };
    }
  })();
  probes.set(realm, p);
  return p;
}

function makeTexture(THREE, realm, image) {
  let tex = textures.get(realm);
  if (!tex) {
    tex = new THREE.Texture(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.x = HORIZON_LAYOUT.repeatX;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    textures.set(realm, tex);
  }
  const map = tex.clone();
  map.needsUpdate = true;
  return map;
}

function lookXZ(THREE, ctx, forward) {
  const cam = ctx && ctx.camera;
  if (!cam || !cam.position || typeof cam.getWorldDirection !== 'function') return null;
  cam.getWorldDirection(forward);
  let x = cam.position.x, z = cam.position.z;
  const y0 = ctx.player && Number.isFinite(ctx.player.y) ? ctx.player.y : 0;
  if (forward.y < -1e-4) {
    const t = (y0 - cam.position.y) / forward.y;
    if (t > 0) { x = cam.position.x + forward.x * t; z = cam.position.z + forward.z * t; }
  }
  return { x, z };
}

function buildMesh(THREE, ctx, map) {
  const L = HORIZON_LAYOUT;
  const height = L.yTop - L.yBottom;
  const thetaLength = L.thetaLength;
  const thetaStart = Math.PI - thetaLength / 2; // arc centred on -Z, the side the locked camera looks toward
  const geo = new THREE.CylinderGeometry(L.radius, L.radius, height, L.radialSegments, L.heightSegments, true, thetaStart, thetaLength);
  const mat = new THREE.MeshBasicMaterial({ map, fog: false, depthWrite: false, transparent: true, side: THREE.BackSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = L.renderOrder;
  mesh.frustumCulled = false;
  mesh.position.y = (L.yTop + L.yBottom) / 2;
  const forward = new THREE.Vector3();
  const place = () => {
    const p = lookXZ(THREE, ctx, forward);
    if (p) mesh.position.set(p.x, (L.yTop + L.yBottom) / 2, p.z);
  };
  place();
  mesh.onBeforeRender = place;
  const sharp = sharpOf(ctx);
  sharp.add(mesh);
  let dead = false;
  const dispose = () => {
    if (dead) return;
    dead = true;
    mesh.onBeforeRender = () => {};
    try { if (mesh.parent) mesh.parent.remove(mesh); } catch (e) { /* already gone */ }
    try { geo.dispose(); } catch (e) { /* area teardown */ }
    try {
      mat.map = null;
      map.dispose();
      mat.dispose();
    } catch (e) { /* area teardown */ }
  };
  // No 'dispose' listener: the engine's area teardown disposes sharp-scene materials while it traverses the
  // scene, and removing the mesh from inside that traverse throws (broke area changes once a horizon was mounted).
  return { mesh, dispose };
}

export async function attachHorizon(ctx, areaId, opts) {
  const mine = ++wave;
  if (mounted) { const prev = mounted; mounted = null; try { prev.dispose(); } catch (e) { /* already freed */ } }
  try {
    void opts;
    const realm = isOutdoorArea(areaId) ? realmForArea(areaId) : null;
    if (!realm || !sharpOf(ctx)) return null;
    const url = horizonUrl(realm);
    // Not on the generated present-list: do not fetch, and do not cache a miss that would block a later file.
    if (!url || !BURST_PRESENT.has(url)) return null;
    const probed = await probeRealm(realm);
    if (mine !== wave || !probed || !probed.ok) return null;
    const THREE = await import('three');
    if (mine !== wave || !sharpOf(ctx)) return null;
    const map = makeTexture(THREE, realm, probed.image);
    const handle = buildMesh(THREE, ctx, map);
    if (mine !== wave) { handle.dispose(); return null; }
    mounted = handle;
    return handle;
  } catch (e) {
    return null;
  }
}
