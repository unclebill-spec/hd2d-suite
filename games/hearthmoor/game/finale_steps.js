// Saver finale steps in play: the Bifrost siege, the ring into the Rift, and the climb landings.
// Nothing runs at import. finale_install.js is the only importer, and game.js loads that only under ?finale.
import { TALK } from './data.js';
import { ENEMIES } from './heroes.js';
import { CLIMB_DETAIL, FALL_LINES, advanceSaver, fallenId } from './finale.js';
import { NIFL_AREAS } from './niflheim.js';
import {
  FROST_SHADOW, MILITIA_BARK, TURN_LINES, VEYRA_BARKS, advance, learnLesson, lessonsKnown, nextLesson, scriptStep,
} from './riftbreaker.js';

const STORY_NPC = {
  veyra_mistmere: { role: 'veyra', name: 'Veyra Ashmantle', area: 'nf_home', pos: [4.2, -2.4] },
  veyra_school: { role: 'veyra', name: 'Veyra Ashmantle', area: 'nf_home', pos: [4.2, -2.4] },
  lumi_eve: { role: 'lumi', name: 'Lumi', area: 'bifrost', pos: [1.6, 0.6] },
  veyra_crown: { role: 'veyra', name: 'Veyra Ashmantle', area: 'frozen_rift', pos: [0, -0.8] },
};
const STAIR = [[-3.2, 9.2], [-1.1, 10.1], [1.1, 9.4], [3.2, 10.7], [0, 11]];

let schoolReady = false;
function registerSchoolTalk() {
  if (schoolReady) return;
  schoolReady = true;
  TALK.veyra_school = (S) => {
    const k = nextLesson(S);
    const lesson = k && FROST_SHADOW[k];
    if (!lesson) return { pages: ['The cold is listening.'] };
    return {
      pages: [lesson.teach],
      then: (host) => {
        learnLesson(host, k);
        const n = lessonsKnown(host && host.S);
        const msg = 'Learned ' + lesson.name + ' (' + n + '/3).';
        if (host && typeof host.toast === 'function') host.toast(msg);
        if (host && typeof host.save === 'function') host.save();
      },
    };
  };
}

const SIEGE_ROLES = ['icegolem', 'wraith', 'skeleton', 'skelmage'];
const RING_AT = [0, -0.6];
const RING_BEATS = new Set(['climb', 'warden', 'veyra', 'defence', 'aud', 'crown', 'fight']);
const COLD = '#7fd4ff';

export function installSteps(G) {
  registerSchoolTalk();
  const game = G && typeof G === 'object' ? G : {};
  let siege = null;
  let landing = null;
  let defence = null;
  let story = null;
  let militiaBarked = false;
  let climbGap = 0;
  let barks = [];
  let glows = [];
  let slow = { on: false, p: null, base: 0 };
  let ctxRef = null;
  let areaRef = null;
  let hinted = false;
  let ringT = 0;
  let departing = false;
  let seq = 1;
  let veyraIdle = 60 + Math.random() * 50;

  // Veyra is a story NPC, not a follower. Idle lines while rift_breaker is still step 1 or 2
  // (walk with her / the keys and the eve), in Niflheim or on the Bifrost, and not in a fight.
  const WALK_AREAS = new Set([...NIFL_AREAS, 'bifrost']);
  function bossLive() {
    const b = game.nifl && game.nifl.boss;
    if (b && b.state !== 'dead' && b.state !== 'gone' && b.hp > 0) return true;
    const C = game.combat;
    const list = C && typeof C.alive === 'function' ? C.alive() : [];
    return list.some((e) => e && e.D && e.D.boss && e.hp > 0 && e.state !== 'dead' && e.state !== 'gone');
  }
  function foesNear(ctx) {
    const C = game.combat;
    const p = ctx && ctx.player;
    if (!C || !p || typeof C.alive !== 'function') return false;
    return C.alive().some((e) => e && e.a && Math.hypot(e.a.x - p.x, e.a.z - p.z) < 6 && (e.state === 'chase' || e.state === 'attack'));
  }
  function veyraWalking(ctx) {
    const S = game.S || {};
    const step = scriptStep(S);
    if (!step || step.path !== 'breaker') return false;
    const f = S.flags || {};
    if (f.breaker_end) return false;
    const q = (S.quests || {}).rift_breaker;
    if (q !== 1 && q !== 2) return false;
    if (step.beat === 'defence' || step.beat === 'aud' || step.beat === 'fight') return false;
    if (!WALK_AREAS.has(area())) return false;
    if (bossLive() || foesNear(ctx)) return false;
    return true;
  }
  function tickVeyraWalk(dt, ctx) {
    if (!veyraWalking(ctx)) return;
    veyraIdle -= dt;
    if (veyraIdle > 0) return;
    veyraIdle = 60 + Math.random() * 50;
    const line = VEYRA_BARKS[Math.floor(Math.random() * VEYRA_BARKS.length)];
    if (line) toast(`Veyra: "${line}"`, 3);
  }

  function area() {
    if (game.area) return game.area;
    if (game.nifl && game.nifl.area) return game.nifl.area;
    return '';
  }
  function toast(msg, t) {
    if (msg && typeof game.toast === 'function') game.toast(msg, t);
  }
  function save() {
    if (typeof game.save === 'function') game.save();
  }
  function blocked() {
    return !!(game.title || game.dlg || game.busy || game.pause || game.downed);
  }
  function rawOf(p) {
    if (!p) return null;
    if (p._spRaw != null) return p._spRaw;
    return typeof p.speed === 'number' ? p.speed : null;
  }
  function applySlow(p) {
    if (slow.on || !p) return;
    const base = rawOf(p);
    if (base == null) return;
    slow.on = true;
    slow.p = p;
    slow.base = base;
    p.speed = base * 0.7;
  }
  function restoreSpeed() {
    if (!slow.on || !slow.p) { slow.on = false; slow.p = null; return; }
    slow.p.speed = slow.base;
    slow.on = false;
    slow.p = null;
  }
  function killGlows() {
    for (const g of glows) if (g) g.kill = true;
    glows = [];
    if (landing) for (const o of landing.orbs || []) if (o.g) o.g.kill = true;
  }
  function reset() {
    restoreSpeed();
    killGlows();
    if (defence) for (const e of defence.foes) if (e && e.state !== 'dead') e.state = 'gone';
    dropStory();
    siege = null;
    landing = null;
    defence = null;
    climbGap = 0;
    barks = [];
    hinted = false;
    ringT = 0;
    departing = false;
  }
  function atlasHas(ctx, role) {
    if (!role) return false;
    const actors = ctx && ctx.actors;
    if (!actors) return false;
    if (typeof actors.sheetOf === 'function') return !!actors.sheetOf(role);
    const roles = actors.meta && actors.meta.roles;
    return !!(roles && roles[role]);
  }
  function roleOk(ctx, role) {
    return !!(role && ENEMIES[role] && atlasHas(ctx, role));
  }
  function findNpc(ctx, id) {
    if (!ctx || !id) return null;
    if (typeof ctx.npc === 'function') {
      const hit = ctx.npc(id);
      if (hit) return hit;
    }
    if (Array.isArray(ctx.npcs)) return ctx.npcs.find((n) => n && n.id === id) || null;
    return null;
  }
  function dropStory() {
    const held = story;
    story = null;
    if (!held || !held.actor) return;
    const actor = held.actor;
    const ctx = ctxRef;
    if (actor.removed) return;
    if (ctx && Array.isArray(ctx.npcs) && !ctx.npcs.includes(actor)) return;
    if (!ctx || typeof ctx.removeNpc !== 'function') { actor.removed = true; return; }
    try { ctx.removeNpc(actor); } catch (err) { /* already gone */ }
    actor.removed = true;
  }
  function storyWant() {
    const S = game.S || {};
    const f = S.flags || {};
    const q = S.quests || {};
    const here = area();
    if (here === 'nf_home' && f.fs_open && !f.rift_breaker && !f.breaker_end && !f.switched_to_saver && !q.finale_siege) return 'veyra_mistmere';
    const step = scriptStep(S);
    if (!step || step.path !== 'breaker' || f.switched_to_saver) return null;
    if (step.beat === 'school' && here === 'nf_home') return 'veyra_school';
    if (step.beat === 'eve' && here === 'bifrost') return 'lumi_eve';
    if (step.beat === 'crown' && here === 'frozen_rift') return 'veyra_crown';
    return null;
  }
  function syncStory(ctx) {
    const id = storyWant();
    if (story && story.id !== id) dropStory();
    if (!id) { dropStory(); return; }
    const existing = findNpc(ctx, id);
    if (existing && !existing.removed) { story = { id, actor: existing }; return; }
    if (story && story.id === id) dropStory();
    const spec = STORY_NPC[id];
    if (!spec || !atlasHas(ctx, spec.role) || !ctx || typeof ctx.addNpc !== 'function') return;
    let actor = null;
    try {
      actor = ctx.addNpc({ id, role: spec.role, name: spec.name, pos: spec.pos.slice(), behavior: 'idle', talkable: true });
    } catch (err) { return; }
    if (!actor) actor = findNpc(ctx, id);
    if (actor) story = { id, actor };
  }
  function pickRole(ctx, prefs) {
    for (const role of prefs) if (roleOk(ctx, role)) return role;
    return null;
  }
  function waveRoster(ctx, waveN) {
    const flags = (game.S && game.S.flags) || {};
    const fireOk = (flags.alliance || {}).muspelheim === 'befriend';
    const slots = [];
    const guild = pickRole(ctx, ['ice_warden', 'skeleton']);
    const archer = pickRole(ctx, ['skelmage']);
    const spore = pickRole(ctx, ['mushgolem', 'sapling']);
    const militia = pickRole(ctx, ['skeleton']);
    const fire = fireOk ? pickRole(ctx, ['emberimp']) : null;
    const push = (role, name) => { if (role) slots.push({ role, name }); };
    push(guild, 'Guild fighter');
    push(archer, 'Valkyrie-trained archer');
    push(spore, 'Spore thrower');
    if (waveN >= 2) push(militia, 'Hearthmoor militia');
    const fillers = [];
    if (guild) fillers.push({ role: guild, name: 'Guild fighter' });
    if (archer) fillers.push({ role: archer, name: 'Valkyrie-trained archer' });
    let fi = 0;
    while (slots.length < 4 && fillers.length && fi < 8) {
      slots.push(fillers[fi % fillers.length]);
      fi++;
    }
    if (fire) slots.push({ role: fire, name: 'Fire elemental' });
    return slots.slice(0, 5);
  }
  function spawnDefenceWave(ctx, waveN) {
    const foes = [];
    let barked = false;
    waveRoster(ctx, waveN).forEach((slot, i) => {
      const src = ENEMIES[slot.role];
      const at = STAIR[i] || STAIR[STAIR.length - 1];
      const e = spawnFoe(ctx, slot.role, at[0], at[1], src ? { ...src, name: slot.name } : null);
      if (!e) return;
      foes.push(e);
      if (slot.name === 'Hearthmoor militia') barked = true;
    });
    return { foes, barked };
  }
  function beginDefence(ctx) {
    const step = scriptStep(game.S || {});
    const n = step && step.waves ? step.waves : 2;
    const wave = (((game.S && game.S.flags) || {}).rb_wave || 0) + 1;
    defence = { n, wave, foes: [] };
    toast('Wave ' + wave + ' of ' + n + '.');
    const spawned = spawnDefenceWave(ctx, wave);
    defence.foes = spawned.foes;
    if (spawned.barked && !militiaBarked) {
      militiaBarked = true;
      toast(MILITIA_BARK);
    }
  }
  function tickDefence(dt, ctx) {
    if (!defence) {
      const step = scriptStep(game.S || {});
      if (!step || step.path !== 'breaker' || step.beat !== 'defence') return;
      if (!(ctx.player.z < 13)) return;
      beginDefence(ctx);
      return;
    }
    if (!defence.foes.length || defence.foes.some((e) => !down(e))) return;
    const before = game.S && game.S.flags && game.S.flags.rb_turned;
    advance(game);
    save();
    const turned = game.S && game.S.flags && game.S.flags.rb_turned;
    if (turned && turned !== before && TURN_LINES[turned]) toast(TURN_LINES[turned]);
    defence = null;
  }
  function down(e) {
    if (!e) return true;
    if (e.state === 'dead' || e.state === 'gone') return true;
    const list = game.combat && game.combat.enemies;
    if (Array.isArray(list) && !list.includes(e)) return true;
    return false;
  }
  function strike(kind, x, z, dmg, delay, r) {
    const nifl = game.nifl;
    if (nifl && typeof nifl.strike === 'function') nifl.strike(kind, x, z, dmg, delay, r);
  }
  function spawnFoe(ctx, role, x, z, D) {
    const combat = game.combat;
    if (!combat || typeof combat.spawnEnemy !== 'function') return null;
    if (!roleOk(ctx, role)) return null;
    const sp = { id: 'fs_' + seq++, role, pos: [x, z], noRespawn: true, once: true };
    if (D) sp.D = D;
    else sp.def = role;
    const e = combat.spawnEnemy(sp, true);
    if (!e) return null;
    if (D) e.D = D;
    const list = combat.enemies;
    if (Array.isArray(list) && !list.includes(e)) list.push(e);
    return e;
  }
  function siegePool(ctx) {
    const prefer = SIEGE_ROLES.filter((r) => roleOk(ctx, r));
    if (prefer.length) return prefer;
    return Object.keys(ENEMIES).filter((r) => roleOk(ctx, r) && !ENEMIES[r].boss);
  }
  function spawnWave(ctx) {
    const pool = siegePool(ctx);
    const foes = [];
    if (!pool.length) return foes;
    for (let i = 0; i < 4; i++) {
      const e = spawnFoe(ctx, pool[i % pool.length], -3 + i * 2, -7.5 + (i % 2) * 1.2);
      if (e) foes.push(e);
    }
    return foes;
  }
  function tickBarks(dt) {
    if (!barks.length) return;
    for (const b of barks) b.t -= dt;
    const due = barks.filter((b) => b.t <= 0);
    barks = barks.filter((b) => b.t > 0);
    for (const b of due) toast(b.m, b.dur);
  }
  function thornWall(ctx) {
    const p = ctx && ctx.player;
    if (!p) return;
    const gx = 0;
    const gz = -7;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      strike('ring', p.x + (gx - p.x) * t, p.z + (gz - p.z) * t, 18, 1.0, 1.2);
    }
  }
  function beginSiege(step, ctx) {
    const S = game.S || {};
    const q = (S.quests && S.quests.finale_siege) || 0;
    if (q < 2) {
      advanceSaver(game);
      save();
    }
    const n = step.fewerWaves ? 2 : 3;
    siege = { n, wave: 0, foes: [], gap: 0, thornT: 6, captain: !!step.captain };
    toast('Hold the bridge!');
    if (step.secondGateShut) toast('The second gate stays shut. Fewer of them get through.');
    let t = 1.5;
    for (const h of step.help || []) {
      if (h && h.bark) { barks.push({ t, m: h.bark, dur: 3 }); t += 1.5; }
    }
    if (step.captain && step.captain.bark) barks.push({ t, m: step.captain.bark, dur: 3.2 });
    toast('Wave 1 of ' + n + '.');
    siege.foes = spawnWave(ctx);
  }
  function finishSiege() {
    const S = game.S || {};
    toast(FALL_LINES[fallenId(S)], 3.5);
    advanceSaver(game);
    save();
    toast('The Rift is open above. Step onto the ring to climb.');
    siege = null;
  }
  function tickSiege(dt, ctx) {
    if (!siege) {
      const step = scriptStep(game.S || {});
      if (step && step.path === 'saver' && step.beat === 'siege') beginSiege(step, ctx);
    }
    tickBarks(dt);
    if (!siege) return;
    if (!siege.foes.length && siege.gap <= 0) siege.foes = spawnWave(ctx);
    if (siege.gap > 0) {
      siege.gap -= dt;
      if (siege.gap > 0) return;
      siege.gap = 0;
      siege.wave += 1;
      toast('Wave ' + (siege.wave + 1) + ' of ' + siege.n + '.');
      siege.foes = spawnWave(ctx);
      siege.thornT = 6;
      return;
    }
    if (siege.captain && siege.foes.some((e) => !down(e))) {
      siege.thornT -= dt;
      while (siege.thornT <= 0) {
        thornWall(ctx);
        siege.thornT += 6;
      }
    }
    if (!siege.foes.length || siege.foes.some((e) => !down(e))) return;
    if (siege.wave + 1 >= siege.n) finishSiege();
    else siege.gap = 2;
  }
  function tickTravel(dt, ctx) {
    const step = scriptStep(game.S || {});
    if (!step || !RING_BEATS.has(step.beat)) { ringT = 0; return; }
    const p = ctx.player;
    const d = Math.hypot(p.x - RING_AT[0], p.z - RING_AT[1]);
    if (d <= 4 && !hinted) {
      hinted = true;
      toast('Step onto the ring to climb.');
    }
    if (d <= 1) {
      ringT += dt;
      if (ringT >= 0.6 && !departing) {
        departing = true;
        if (typeof game.loadArea === 'function') game.loadArea('frozen_rift');
      }
    } else ringT = 0;
  }
  function copyScaled(role) {
    const src = ENEMIES[role];
    if (!src) return null;
    return { ...src, scale: (src.scale || 1) * 1.5, hp: Math.round(src.hp * 1.5) };
  }
  function spawnLanding(key, ctx) {
    const foes = [];
    const put = (role, x, z, D) => {
      const e = spawnFoe(ctx, role, x, z, D);
      if (e) foes.push(e);
    };
    if (key === 'frost_golems') {
      put('ice_golem', -1.5, 9.2, copyScaled('ice_golem'));
      put('ice_golem', 1.5, 10.0, copyScaled('ice_golem'));
    } else if (key === 'wraith_choir') {
      for (let i = 0; i < 6; i++) put('frost_wraith', -2.4 + (i % 3) * 2.4, i < 3 ? 8.7 : 10.3);
    } else if (key === 'elemental_crossfire') {
      const fire = roleOk(ctx, 'emberimp');
      const ice = roleOk(ctx, 'frost_spirit');
      const left = fire ? 'emberimp' : (ice ? 'frost_spirit' : null);
      const right = ice ? 'frost_spirit' : (fire ? 'emberimp' : null);
      if (left) { put(left, -3, 8.8); put(left, -3, 10.2); }
      if (right) { put(right, 3, 8.8); put(right, 3, 10.2); }
    } else if (key === 'conquered_pride') {
      const roles = ['ice_warden', 'skeleton'].filter((r) => roleOk(ctx, r));
      for (let i = 0; i < 3 && roles.length; i++) {
        const role = roles[i % roles.length];
        const src = ENEMIES[role];
        put(role, -2 + i * 2, 9.4, src ? { ...src, name: 'Turned defender' } : null);
      }
    }
    return foes;
  }
  function makeOrbs(ctx) {
    return [[-3, 9.5], [3, 9.5]].map(([x, z]) => {
      const y = (ctx && typeof ctx.heightAt === 'function' ? ctx.heightAt(x, z) : 0) + 0.8;
      let g = null;
      if (ctx && typeof ctx.addGlow === 'function') {
        g = ctx.addGlow(x, y, z, { color: COLD, intensity: 1.15, range: 3.2 });
        if (g && g.base == null) g.base = 1.15;
        if (g) glows.push(g);
      }
      return { x, z, g, lit: false, dwell: 0 };
    });
  }
  function beginLanding(step, ctx) {
    const key = step.landing;
    const detail = CLIMB_DETAIL[key] || {};
    if (detail.name) toast(detail.name);
    if (detail.tell) toast(detail.tell);
    if (key === 'conquered_pride' && detail.bark) toast(detail.bark);
    const foes = spawnLanding(key, ctx);
    landing = {
      key, foes, orbs: [], silenced: false, side: 0,
      t: key === 'frost_golems' ? 5 : key === 'elemental_crossfire' ? 4 : 0,
    };
    if (key === 'wraith_choir') {
      landing.orbs = makeOrbs(ctx);
      if (foes.length) applySlow(ctx.player);
    }
  }
  function clearLanding() {
    if (landing) for (const o of landing.orbs || []) if (o.g) o.g.kill = true;
    restoreSpeed();
    const step = advanceSaver(game);
    save();
    toast('Landing cleared.');
    landing = null;
    if (!step || step.beat === 'warden') return;
    climbGap = 3;
  }
  function tickLanding(dt, ctx) {
    const p = ctx.player;
    if (!landing.foes.length) landing.foes = spawnLanding(landing.key, ctx);
    if (landing.key === 'wraith_choir' && landing.foes.length && !landing.silenced) applySlow(p);
    if (landing.key === 'frost_golems' && landing.foes.some((e) => !down(e))) {
      landing.t -= dt;
      while (landing.t <= 0) {
        strike('ring', p.x, p.z, 20, 1.0, 1.8);
        landing.t += 5;
      }
    } else if (landing.key === 'wraith_choir') {
      for (const o of landing.orbs) {
        if (o.lit) continue;
        if (Math.hypot(p.x - o.x, p.z - o.z) <= 1.2) {
          o.dwell += dt;
          if (o.dwell >= 1.5) {
            o.lit = true;
            if (o.g) o.g.base = 6.5;
            toast('An orb lights.');
          }
        } else o.dwell = 0;
      }
      if (!landing.silenced && landing.orbs.length >= 2 && landing.orbs.every((o) => o.lit)) {
        landing.silenced = true;
        restoreSpeed();
        toast('The choir is silenced.');
      }
    } else if (landing.key === 'elemental_crossfire' && landing.foes.some((e) => !down(e))) {
      landing.t -= dt;
      while (landing.t <= 0) {
        const left = landing.side % 2 === 0;
        landing.side += 1;
        const xs = left ? [-3, -1.8, -0.6] : [0.6, 1.8, 3];
        for (const x of xs) strike('beam', x, p.z, 18, 1.2, 1.1);
        landing.t += 4;
      }
    }
  }
  function tickClimb(dt, ctx) {
    if (climbGap > 0) {
      climbGap -= dt;
      if (climbGap > 0) return;
      climbGap = 0;
    }
    if (!landing) {
      const step = scriptStep(game.S || {});
      if (!step || step.path !== 'saver' || step.beat !== 'climb') return;
      if (!(ctx.player.z < 13)) return;
      beginLanding(step, ctx);
    }
    if (!landing) return;
    tickLanding(dt, ctx);
    if (landing && landing.foes.length && landing.foes.every(down)) clearLanding();
  }
  function holdArena() {
    if (siege || landing || defence) return true;
    const step = scriptStep(game.S || {});
    if (!step) return false;
    if (step.path === 'breaker') return true;
    if (step.path !== 'saver') return false;
    if (step.beat === 'siege' || step.beat === 'climb') return true;
    const flags = (game.S && game.S.flags) || {};
    if (step.beat === 'halvard' && flags.fs_open) return true;
    return false;
  }
  function state() {
    return {
      siege: siege ? { wave: siege.wave + 1, waves: siege.n, foes: siege.foes.length, gap: siege.gap } : null,
      landing: landing ? {
        key: landing.key,
        foes: landing.foes.length,
        silenced: !!landing.silenced,
        orbs: (landing.orbs || []).map((o) => ({ x: o.x, z: o.z, lit: o.lit })),
      } : null,
      defence: defence ? { wave: defence.wave, waves: defence.n, foes: defence.foes.length } : null,
      story: story ? story.id : null,
      gap: climbGap,
      slow: slow.on,
    };
  }
  function tick(dt, ctx) {
    const a = area();
    const changed = (!!ctxRef && !!ctx && ctx !== ctxRef) || (areaRef !== null && a !== areaRef);
    if (changed) reset();
    if (ctx) ctxRef = ctx;
    areaRef = a;
    if (!ctx || !ctx.player || blocked()) return;
    syncStory(ctx);
    const stepDt = typeof dt === 'number' ? dt : 0;
    if (a === 'bifrost') {
      tickSiege(stepDt, ctx);
      tickTravel(stepDt, ctx);
    } else if (a === 'frozen_rift') {
      tickClimb(stepDt, ctx);
      tickDefence(stepDt, ctx);
    }
    tickVeyraWalk(stepDt, ctx);
  }

  return { tick, holdArena, state };
}
