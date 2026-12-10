// [BURN] approved burn-20261207 fx + props, one shared layer (art/burn/, not per-area atlases).
// Images load once per page; addFxLayer runs on every area boot (each boot is a new world). A missing file never breaks the area.
// Ambient loops use duration Infinity in the dark realms below. Spell one-shots use frames/fps (the rune circle is 0.6 s).
// burn frost_nova stays on this layer, never in ctx.gamefx, so a Niflheim pack row stays first.

const KEEP = 2.5;   // metres from NPCs, doors, portals, exits, spawns, chests and quest objects
const CIRCLE_S = 0.6;

// spell rows (fx atlas). counts in state().spells increment only when the spawn lands
export const SPELL_FX = { heal: 'healing_sparkle', trap: 'arcane_burst_violet', circle: 'rune_circle_blue', nova: 'frost_nova' };

// props are billboards. orb lanterns also get a matching shimmer + glow pool; crystal clusters get a matching pool.
export function linked(name) {
  const col = name.endsWith('_violet') ? 'violet' : name.endsWith('_blue') ? 'blue' : null;
  if (!col || name.includes('shimmer') || name.startsWith('glow_pool')) return [];
  if (name.startsWith('orb_lantern_fish_')) return [{ name: 'orb_lantern_fish_shimmer_' + col, lift: 1.5 }, { name: 'glow_pool_' + col, lift: 0 }];
  if (name.startsWith('crystal_cluster_')) return [{ name: 'glow_pool_' + col, lift: 0 }];
  return [];
}

// hints in front of the qa spawn, on open ground. placeAll snaps them with nav and drops any that cannot clear KEEP.
export const PLACES = {
  hollows: [   // toadstools, violet orb lanterns, fireflies
    { name: 'toadstools_red_glow', x: -1.3, z: -0.6 }, { name: 'toadstools_red_glow', x: 1.1, z: 0.6 },
    { name: 'toadstools_red_glow', x: -4.3, z: 2.4 }, { name: 'toadstools_red_glow', x: -1.3, z: -3.0 },
    { name: 'orb_lantern_fish_violet', x: -3.7, z: 0.0 }, { name: 'orb_lantern_fish_violet', x: 4.1, z: -0.6 },
    { name: 'firefly_swarm_mixed', x: 2.3, z: -3.0, lift: 1.1 }, { name: 'firefly_swarm_blue', x: -4.3, z: -3.0, lift: 1.1 },
  ],
  rift: [   // violet rune stones, violet orb lanterns, wisps, starfall
    { name: 'rune_stone_violet', x: -2.4, z: -0.4 }, { name: 'rune_stone_violet', x: 3.0, z: -1.6 }, { name: 'rune_stone_violet', x: -4.8, z: 0.8 },
    { name: 'orb_lantern_fish_violet', x: 4.8, z: 0.2 }, { name: 'orb_lantern_fish_violet', x: 7.2, z: -0.4 },
    { name: 'will_o_wisp_violet', x: -2.4, z: -2.8, lift: 1.4 }, { name: 'starfall_violet', x: -1.2, z: -3.6, lift: 2.2 },
  ],
  ravenhold: [   // blue and violet rune stones, blue wisps
    { name: 'rune_stone_blue', x: -1.0, z: -6.6 }, { name: 'rune_stone_violet', x: 0.8, z: -4.8 }, { name: 'rune_stone_blue', x: -4.0, z: -6.0 },
    { name: 'rune_stone_violet', x: 1.4, z: -7.2 }, { name: 'rune_stone_blue', x: 3.2, z: -5.4 },
    { name: 'will_o_wisp_blue', x: -5.8, z: -5.4, lift: 1.4 }, { name: 'will_o_wisp_blue', x: 4.6, z: -6.6, lift: 1.4 },
  ],
  helheim: [   // violet wisps and violet crystal clusters
    { name: 'crystal_cluster_violet', x: 0.2, z: 2.4 }, { name: 'crystal_cluster_violet', x: -2.8, z: 5.4 },
    { name: 'crystal_cluster_violet', x: 3.2, z: 7.2 }, { name: 'crystal_cluster_violet', x: -5.2, z: 5.4 },
    { name: 'crystal_cluster_violet', x: 5.6, z: 7.2 }, { name: 'crystal_cluster_violet', x: -2.2, z: 3.0 },
    { name: 'will_o_wisp_violet', x: 2.6, z: 2.4, lift: 1.4 }, { name: 'will_o_wisp_violet', x: -1.6, z: 0.6, lift: 1.4 },
  ],
  glowmines: [   // blue and violet crystal clusters (each gets its glow pool)
    { name: 'crystal_cluster_blue', x: -5.6, z: 2.6 }, { name: 'crystal_cluster_violet', x: -4.4, z: 0.2 },
    { name: 'crystal_cluster_blue', x: -8.0, z: 3.8 }, { name: 'crystal_cluster_violet', x: -2.6, z: 4.4 },
    { name: 'crystal_cluster_blue', x: -2.0, z: 2.0 }, { name: 'crystal_cluster_violet', x: -0.2, z: 3.8 },
  ],
  rimecaves: [   // blue crystals, a blue wisp, blue fireflies
    { name: 'crystal_cluster_blue', x: -1.2, z: 5.2 }, { name: 'crystal_cluster_blue', x: 1.2, z: 5.2 },
    { name: 'crystal_cluster_blue', x: -3.6, z: 5.2 }, { name: 'crystal_cluster_blue', x: 3.6, z: 5.2 },
    { name: 'crystal_cluster_blue', x: -2.4, z: 2.2 },
    { name: 'will_o_wisp_blue', x: -6.0, z: 5.8, lift: 1.4 }, { name: 'firefly_swarm_blue', x: 4.8, z: 3.4, lift: 1.1 },
  ],
  niflheim: [   // blue crystals, a blue wisp, blue fireflies (rare spots sit closer to the qa spawn)
    { name: 'crystal_cluster_blue', x: -4.6, z: -1.2 }, { name: 'crystal_cluster_blue', x: 0.2, z: 2.4 },
    { name: 'crystal_cluster_blue', x: -2.2, z: 0.0 }, { name: 'crystal_cluster_blue', x: -4.6, z: -3.6 },
    { name: 'crystal_cluster_blue', x: -2.2, z: -2.4 },
    { name: 'will_o_wisp_blue', x: -0.4, z: -0.4, lift: 1.4 }, { name: 'firefly_swarm_blue', x: 1.4, z: 0.2, lift: 1.1 },
  ],
};

let loading = null;   // one fetch per page boot
function loadAtlases() {
  if (loading) return loading;
  loading = (async () => {
    try { return { fx: await atlas('art/burn/burn_fx.json', 'art/burn/burn_fx.png'), props: await atlas('art/burn/burn_props.json', 'art/burn/burn_props.png') }; }
    catch (e) { loading = null; return null; }
  })();
  return loading;
}
function atlas(jsonUrl, pngUrl) {
  return fetch(jsonUrl).then((r) => { if (!r.ok) throw new Error(jsonUrl); return r.json(); }).then((meta) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ img, meta });
    img.onerror = () => rej(new Error(pngUrl));
    img.src = pngUrl;
  }));
}
function xz(pos) {
  if (!pos || typeof pos[0] !== 'number') return null;
  if (pos.length >= 3 && typeof pos[2] === 'number') return [pos[0], pos[2]];
  if (typeof pos[1] === 'number') return [pos[0], pos[1]];
  return null;
}
function distRect(p, r) {
  const x = Math.min(Math.max(p[0], r[0]), r[2]), z = Math.min(Math.max(p[1], r[1]), r[3]);
  return Math.hypot(p[0] - x, p[1] - z);
}

export class Burn {
  constructor(G) { this.G = G; this.gen = 0; this.area = null; this.loaded = false; this.placed = []; this.fx = null; this.props = null; this.spells = { heal: 0, trap: 0, circle: 0, nova: 0 }; }
  attach(ctx, area) {
    this.ctx = ctx; this.area = area; this.placed = []; this.loaded = false; this.fx = null; this.props = null;
    const gen = ++this.gen;
    loadAtlases().then((pack) => {
      if (!pack || gen !== this.gen || this.ctx !== ctx) return;
      try {
        this.fx = ctx.addFxLayer(pack.fx.img, pack.fx.meta);
        this.props = ctx.addFxLayer(pack.props.img, pack.props.meta);
        this.loaded = true;
        this.placeAll();
      } catch (e) { this.loaded = false; }
    }).catch(() => {});
  }
  detach() { this.gen++; this.ctx = null; this.area = null; this.loaded = false; this.fx = null; this.props = null; this.placed = []; }
  layerFor(name) {
    if (this.props && this.props.meta.effects[name]) return this.props;
    if (this.fx && this.fx.meta.effects[name]) return this.fx;
    return null;
  }
  placeAll() {
    const rows = PLACES[this.area]; if (!rows || !this.ctx) return;
    const taken = [];
    for (const row of rows) {
      const at = this.findSpot(row.x, row.z, taken);
      if (!at || !this.drop(row.name, at[0], at[1], row.lift || 0, { duration: Infinity, fadeIn: 0.4 })) continue;
      taken.push(at);
      for (const extra of linked(row.name)) this.drop(extra.name, at[0], at[1], extra.lift || 0, { duration: Infinity, fadeIn: 0.4 });
    }
  }
  drop(name, x, z, lift, opts) {
    const layer = this.layerFor(name); if (!layer) return false;
    let y = 0;
    try { y = (this.ctx.heightAt ? this.ctx.heightAt(x, z) : 0) || 0; } catch (e) { y = 0; }
    try {
      const f = layer.spawn(name, x, y + (lift || 0), z, opts);
      if (!f) return false;
      this.placed.push({ name, x, z });
      return true;
    } catch (e) { return false; }
  }
  findSpot(x, z, taken) {
    for (let ring = 0; ring <= 8; ring++) {
      const n = ring === 0 ? 1 : 8, rad = ring * 0.5;
      for (let k = 0; k < n; k++) {
        const ang = n === 1 ? 0 : (k / n) * Math.PI * 2;
        const p = this.walk(x + Math.cos(ang) * rad, z + Math.sin(ang) * rad);
        if (!p || Math.hypot(p[0] - x, p[1] - z) > rad + 1.25 || !this.clear(p, taken)) continue;
        return p;
      }
    }
    return null;
  }
  walk(x, z) {
    const nav = this.ctx && this.ctx.nav; if (!nav) return [x, z];
    try { const [i, j] = nav.cellOf(x, z), c = nav.nearest(i, j, 12); return c ? nav.center(c[0], c[1]) : null; }
    catch (e) { return null; }
  }
  clear(p, taken) {
    const { pts, rects } = this.keepouts();
    for (const q of pts) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < KEEP) return false;
    for (const r of rects) if (distRect(p, r) < KEEP) return false;
    for (const q of taken) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.8) return false;
    return true;
  }
  keepouts() {
    const ctx = this.ctx, scene = (ctx && ctx.scene) || {}, g = scene.game || {}, pts = [], rects = [];
    const add = (pos) => { const p = xz(pos); if (p) pts.push(p); };
    for (const a of scene.actors || []) add(a.pos || (a.at === 'stall_vendor' ? [-11.4, -5.6] : null));
    const list = ctx.actors && ctx.actors.list;
    if (list) for (const a of list) if (a && a.id !== 'player') add([a.x, a.z]);
    for (const s of Object.values(g.spawns || {})) add(s);
    for (const key of ['doors', 'braziers', 'bounces']) for (const d of g[key] || []) { add(d.pos); add(d.to); }
    if (g.spring) add(g.spring.pos);
    if (g.waystone) add(g.waystone.pos);
    for (const pk of g.pickups || scene.pickups || []) add(pk.pos || pk);
    for (const c of g.chests || scene.chests || []) add(c.pos || c);
    for (const f of scene.fx || []) add(f.pos);
    for (const e of [...(g.exits || []), ...(g.portals || [])]) if (e.rect) rects.push(e.rect);
    return { pts, rects };
  }
  once(key, name, x, y, z, dur) {
    const layer = this.fx; if (!this.loaded || !layer || !layer.meta.effects[name]) return false;
    const e = layer.meta.effects[name];
    try {
      const f = layer.spawn(name, x, y, z, { duration: dur != null ? dur : e.frames / e.fps, fadeIn: 0 });
      if (!f) return false;
      this.spells[key] = (this.spells[key] || 0) + 1;
      return true;
    } catch (err) { return false; }
  }
  heal(p) { return !!(p && this.once('heal', SPELL_FX.heal, p.x, (p.y || 0) + 1.15, p.z)); }
  burst(tr) { return !!(tr && this.once('trap', SPELL_FX.trap, tr.x, tr.y, tr.z + 0.04)); }
  circle(p) { return !!(p && this.once('circle', SPELL_FX.circle, p.x, p.y || 0, p.z, CIRCLE_S)); }
  nova(x, y, z) { return this.once('nova', SPELL_FX.nova, x, y, z); }
  state() {
    return { area: this.area, loaded: !!this.loaded, placed: this.placed.map((p) => ({ name: p.name, x: +p.x.toFixed(2), z: +p.z.toFixed(2) })), spells: { ...this.spells } };
  }
}
