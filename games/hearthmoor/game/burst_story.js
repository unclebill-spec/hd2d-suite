// Story portraits, one-shot cutscene plates, boss intro splashes, and hub greeting barks.
// Every path is optional: a missing plate is remembered for this session only and never throws.
import { setDialoguePortrait, showBossIntro, showCutsceneCG, probeImage } from './burst_ui.js';
import { active } from './svartalfheim_companions.js';
// game.js paints with setDialoguePortrait(portraitNpc(npc, G)); this module only chooses the speaker.
void setDialoguePortrait;

export const SPEAKER_BY_ID = {
  elder: 'alder',
  aud: 'aud',
  eve_bram: 'bram',
  innkeeper: 'bram',
  hilde: 'hilde',
  gatewright: 'halvard',
  quartermaster: 'sable',
  envoy_as: 'ingrith',
  nymph_vh: 'liss',
  tobble: 'tobble',
  hel: 'hel',
  veyra: 'veyra',
  lumi: 'lumi',
  companion_lumi: 'lumi',
  dagna: 'dagna',
  ulfar: 'ulfar',
  sigrun: 'sigrun',
  hrefna: 'hrefna',
  kindle: 'kindle',
  hollis: 'hollis',
};

const COMPANIONS = new Set(['lumi', 'dagna', 'ulfar', 'sigrun', 'hrefna', 'kindle']);

const HUB_GREET = {
  alder: 'vo_hub_alder_01',
  aud: 'vo_hub_aud_01',
  hilde: 'vo_hub_hilde_01',
  halvard: 'vo_hub_halvard_01',
  sable: 'vo_hub_sable_01',
  bram: 'vo_hub_bram_01',
  ingrith: 'vo_hub_ingrith_01',
  hel: 'vo_hub_hel_01',
};

export const BOSS_INTROS = {
  eldergolem: { id: 'boss_01_glenheart', bark: 'vo_boss_01_glenheart', name: 'Glenheart', title: 'the Elder Golem' },
  thornmother: { id: 'boss_02_thornmother', bark: 'vo_boss_02_thornmother', name: 'The Thornmother', title: '' },
  sylvaine: { id: 'boss_03_sylvaine', bark: 'vo_boss_03_sylvaine', name: 'Lady Sylvaine', title: 'the Lens Warden' },
  gorrak: { id: 'boss_04_gorrak', bark: 'vo_boss_04_gorrak', name: 'Gorrak Ironmaw', title: '' },
  hrimgard: { id: 'boss_05_hrimgard', bark: 'vo_boss_05_hrimgard', name: 'Hrimgard', title: 'the Unthawed' },
  vharzul: { id: 'boss_06_vharzul', bark: 'vo_boss_06_vharzul', name: 'Vharzul', title: 'the Ember Throne' },
  kael: { id: 'boss_07_kael', bark: 'vo_boss_07_kael', name: 'Kael Frostfang', title: 'the Glacier Colossus' },
  aurelion: { id: 'boss_08_aurelion', bark: 'vo_boss_08_aurelion', name: 'Aurelion', title: 'Storm Sentinel Prime' },
  mordrath: { id: 'boss_09_mordrath', bark: 'vo_boss_09_mordrath', name: 'Mordrath', title: 'the Pale Sovereign' },
  veyra: { id: 'boss_10_veyra', bark: 'vo_boss_10_veyra', name: 'Veyra Ashmantle', title: 'the Rift-Warden' },
};

export const CG_BEATS = [
  { id: 'cg_01_lantern_eve_rift_crack', closeBark: 'vo_hub_alder_02', closeSpeaker: 'alder' },
  { id: 'cg_02_bifrost_crossing', closeBark: 'vo_hub_aud_02', closeSpeaker: 'aud' },
  { id: 'cg_03_old_temple_cameo', showBark: 'vo_story_veyra_01', showSpeaker: 'veyra' },
  { id: 'cg_04_vanaheim_fizzing_steps' },
  { id: 'cg_05_alfheim_moonlit_court' },
  { id: 'cg_06_ember_witness' },
  { id: 'cg_07_helheim_lantern_shore', closeBark: 'vo_hub_hel_02', closeSpeaker: 'hel' },
  { id: 'cg_08_crown_of_ice_choice', showBark: 'vo_story_veyra_02', showSpeaker: 'veyra' },
];

const sessionMiss = new Set();
let overlayBusy = false;

function readFlags(G) {
  return (G && G.S && G.S.flags) || {};
}

function readQuests(G) {
  return (G && G.S && G.S.quests) || {};
}

function errandsComplete(G) {
  const q = readQuests(G);
  return q.cat === 3 && q.tea === 3 && q.bread === 3;
}

function combatEngaged(G) {
  const list = G && G.combat && G.combat.enemies;
  if (!Array.isArray(list)) return false;
  return list.some((e) => e && (e.state === 'chase' || e.state === 'attack'));
}

function nameSpeaker(name) {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase();
  if (!n || n.includes('mossbrook sprout')) return null;
  if (n.includes('grandpa alder')) return 'alder';
  if (n.includes('aud rainholt') || n.startsWith('guildmaster aud')) return 'aud';
  if (n.includes('hilde')) return 'hilde';
  if (n.includes('halvard')) return 'halvard';
  if (n.includes('sable')) return 'sable';
  if (n.includes('bram')) return 'bram';
  if (n.includes('ingrith')) return 'ingrith';
  if (n.includes('hollis')) return 'hollis';
  if (n.includes('liss')) return 'liss';
  if (n.includes('tobble')) return 'tobble';
  if (n === 'hel' || n.startsWith('hel ')) return 'hel';
  if (n.includes('veyra') || n.includes('frost-witch in grey-blue')) return 'veyra';
  if (n.includes('lumi')) return 'lumi';
  if (n.includes('dagna')) return 'dagna';
  if (n.includes('ulfar')) return 'ulfar';
  if (n.includes('sigrun')) return 'sigrun';
  if (n.includes('hrefna')) return 'hrefna';
  if (n.includes('kindle')) return 'kindle';
  return null;
}

function resolveSpeaker(npc) {
  if (!npc || typeof npc !== 'object') return null;
  if (npc.portraitSpeaker) return String(npc.portraitSpeaker);
  if (npc.id === 'mb_kid') return null;
  const id = typeof npc.id === 'string' ? npc.id : '';
  if (id && SPEAKER_BY_ID[id]) return SPEAKER_BY_ID[id];
  return nameSpeaker(npc.name);
}

function pickExpression(npc, speaker, G) {
  if (npc && typeof npc.expression === 'string' && npc.expression) return npc.expression;
  const area = G && G.area;
  const f = readFlags(G);
  if (speaker === 'alder') {
    if (errandsComplete(G)) return 'proud';
    if (area === 'plaza' && f.intro === 'done') return 'worried';
    return 'neutral';
  }
  if (speaker === 'hilde') {
    if (area === 'plaza' && f.intro === 'done' && !errandsComplete(G)) return 'worried';
    return 'neutral';
  }
  if (speaker === 'veyra') {
    const nm = typeof npc.name === 'string' ? npc.name.trim().toLowerCase() : '';
    if (nm === 'a frost-witch in grey-blue') return 'hooded_silhouette';
    if (f.veyra_redeemed) return 'redeemed';
    if (area === 'frozen_rift') return 'fierce';
    return 'neutral';
  }
  if (COMPANIONS.has(speaker)) return combatEngaged(G) ? 'determined' : 'neutral';
  return 'neutral';
}

export function portraitNpc(npc, G) {
  try {
    if (!npc || typeof npc !== 'object') return npc;
    const speaker = resolveSpeaker(npc);
    if (!speaker) return npc;
    return { ...npc, portraitSpeaker: speaker, expression: pickExpression(npc, speaker, G) };
  } catch (e) {
    return npc;
  }
}

function playClip(G, clip, speaker) {
  try {
    if (!clip || !G || !G.audio || typeof G.audio.playBark !== 'function') return;
    G.audio.playBark(clip, { speaker: speaker || '' });
  } catch (e) { /* bark is optional */ }
}

export function burstGreet(G, npc) {
  try {
    const speaker = resolveSpeaker(npc);
    if (!speaker) return;
    let clip = HUB_GREET[speaker];
    // Stock greet every talk. After the crossing, the bifrost line plays once per save.
    if (speaker === 'halvard' && G && G.area === 'bifrost' && readFlags(G).bf_seen && !alreadySeen(G, 'vo_hub_halvard_02')) {
      clip = 'vo_hub_halvard_02';
      markSeen(G, 'vo_hub_halvard_02');
    }
    if (!clip) return;
    playClip(G, clip, speaker);
  } catch (e) { /* greeting is optional */ }
}

function uiBlocked(G) {
  if (!G) return true;
  if (G.dlg) return true;
  if (G.intro && G.intro.active) return true;
  if (G.title) return true;
  if (G.busy) return true;
  if (G.pause) return true;
  if (G.downed) return true;
  return false;
}

function blocked(G) {
  return overlayBusy || uiBlocked(G);
}

function alreadySeen(G, id) {
  const box = G && G.S && G.S.flags && G.S.flags.burst_seen;
  return !!(box && box[id]);
}

function markSeen(G, id) {
  try {
    if (!G || !G.S || !id) return;
    if (!G.S.flags || typeof G.S.flags !== 'object') G.S.flags = {};
    const cur = G.S.flags.burst_seen;
    const box = (cur && typeof cur === 'object' && !Array.isArray(cur)) ? cur : {};
    box[id] = 1;
    G.S.flags.burst_seen = box;
    if (typeof G.save === 'function') G.save();
  } catch (e) { /* save is optional */ }
}

function cgReady(G, beat) {
  const f = readFlags(G);
  const S = (G && G.S) || {};
  const area = G && G.area;
  switch (beat.id) {
    case 'cg_01_lantern_eve_rift_crack':
      return area === 'plaza' && (f.intro === 'done' || f.intro === 'skipped');
    case 'cg_02_bifrost_crossing':
      return area === 'bifrost';
    case 'cg_03_old_temple_cameo':
      return !!f.met_veyra;
    case 'cg_04_vanaheim_fizzing_steps':
      return area === 'vh_village';
    case 'cg_05_alfheim_moonlit_court':
      return area === 'lumen_court';
    case 'cg_06_ember_witness':
      return !!f.sf_witness || !!(S.inv && S.inv.ember_witness) || (S.evidence || {}).cinderhold === 'ember_witness' || !!f.ew_given;
    case 'cg_07_helheim_lantern_shore':
      return area === 'hh_shore';
    case 'cg_08_crown_of_ice_choice':
      return area === 'frozen_rift';
    default:
      return false;
  }
}

function startCg(G, beat) {
  overlayBusy = true;
  const finish = (res) => {
    try {
      if (res && res.shown) {
        markSeen(G, beat.id);
        if (beat.closeBark) playClip(G, beat.closeBark, beat.closeSpeaker);
      } else {
        sessionMiss.add(beat.id);
      }
    } catch (e) {
      sessionMiss.add(beat.id);
    } finally {
      overlayBusy = false;
    }
  };
  const open = (playShow) => {
    try {
      if (playShow && beat.showBark) playClip(G, beat.showBark, beat.showSpeaker);
      const p = showCutsceneCG({ id: beat.id, frame: 'night', caption: '' });
      Promise.resolve(p).then(finish, () => finish(null));
    } catch (e) {
      finish(null);
    }
  };
  const stillDue = () => !uiBlocked(G) && !alreadySeen(G, beat.id) && cgReady(G, beat);
  try {
    Promise.resolve(probeImage('art/cgs/' + beat.id + '.webp')).then((ok) => {
      if (!stillDue()) { overlayBusy = false; return; }
      const live = !!ok && typeof document !== 'undefined' && !!(document && document.body);
      open(live);
    }, () => { if (stillDue()) open(false); else overlayBusy = false; });
  } catch (e) {
    if (stillDue()) open(false); else overlayBusy = false;
  }
}

function queueCg(G) {
  for (const beat of CG_BEATS) {
    if (!beat || alreadySeen(G, beat.id) || sessionMiss.has(beat.id)) continue;
    if (!cgReady(G, beat)) continue;
    startCg(G, beat);
    return true;
  }
  return false;
}

// finale.js has no .active flag. Skip the splash for the whole ?finale session,
// and also while G.finale reports a live fight (holdArena / active).
function finaleBlocksBoss(G) {
  try {
    if (typeof location !== 'undefined' && location && typeof location.search === 'string') {
      if (/[?&]finale(?:[=&]|$)/.test(location.search)) return true;
    }
    const fin = G && G.finale;
    if (!fin) return false;
    if (typeof fin.active === 'function') {
      if (fin.active()) return true;
    } else if (fin.active) return true;
    if (typeof fin.holdArena === 'function' && fin.holdArena()) return true;
  } catch (e) {
    return true;
  }
  return false;
}

function bossKey(e) {
  try {
    const raw = (e.sp && (e.sp.def || e.sp.role)) || (e.a && e.a.role) || '';
    return String(raw).trim().toLowerCase();
  } catch (err) {
    return '';
  }
}

function startBoss(G, e, spec) {
  e.burstIntro = 1;
  overlayBusy = true;
  const prevBusy = G.busy;
  const weSet = G.busy !== true;
  try { G.busy = true; } catch (err) { overlayBusy = false; return; }
  const restore = () => {
    overlayBusy = false;
    if (!weSet) return;
    try { G.busy = prevBusy; } catch (err) { /* leave the flag */ }
  };
  let p;
  try {
    p = showBossIntro({
      id: spec.id,
      name: spec.name,
      title: spec.title,
      splashUrl: 'art/cgs/' + spec.id + '.webp',
      barkUrl: 'audio/sfx/barks/' + spec.bark + '.ogg',
      duration: 2500,
      audio: G.audio,
    });
  } catch (err) {
    restore();
    return;
  }
  Promise.resolve(p).then(restore, restore);
}

function queueBoss(G) {
  const list = G.combat && G.combat.enemies;
  if (!Array.isArray(list)) return false;
  for (const e of list) {
    if (!e || e.burstIntro) continue;
    if (!(e.D && e.D.boss && !e.D.rare && (e.state === 'chase' || e.state === 'attack'))) continue;
    const spec = BOSS_INTROS[bossKey(e)];
    if (!spec) continue;
    startBoss(G, e, spec);
    return true;
  }
  return false;
}

function present(G) {
  if (!G || overlayBusy || blocked(G)) return;
  // Plates wait until chase/attack ends. Boss intros still run on this tick.
  if (!combatEngaged(G) && queueCg(G)) return;
  if (finaleBlocksBoss(G)) return;
  queueBoss(G);
}

const VOICE_COMP = new Set(['lumi', 'dagna', 'ulfar', 'sigrun', 'hrefna', 'kindle']);
const SKILL_BARK_S = 9;
const compFight = {
  area: undefined, id: undefined, fighting: false,
  hits: null, hugs: null, mended: null, hpFrac: null, skillT: 0,
};

function voiceComp(G) {
  const S = G && G.S;
  if (!S || typeof S !== 'object') return null;
  const id = active(S);
  return VOICE_COMP.has(id) ? id : null;
}

function foesFighting(G) {
  const list = G && G.combat && G.combat.enemies;
  if (!Array.isArray(list)) return false;
  return list.some((e) => e && (e.state === 'chase' || e.state === 'attack') && e.hp > 0);
}

function playerHpFrac(G) {
  const hp = G && G.S ? G.S.hp : undefined;
  const C = G && G.combat;
  if (typeof hp !== 'number' || !C) return null;
  let max = null;
  try { max = typeof C.maxHp === 'function' ? C.maxHp() : C.maxHp; } catch (e) { return null; }
  if (typeof max !== 'number' || !(max > 0)) return null;
  return hp / max;
}

function followOf(G, id) {
  const F = G && G.svart && G.svart.follow;
  return (F && F.on && F.id === id) ? F : null;
}

function hitOf(G, id) {
  const F = followOf(G, id);
  if (F && typeof F.hits === 'number') return F.hits;
  if (id === 'lumi') {
    const L = G && G.alfheim && G.alfheim.lumi;
    if (L && typeof L.hits === 'number') return L.hits;
  }
  return null;
}

function armCounters(G, id) {
  const F = id ? followOf(G, id) : null;
  compFight.hits = hitOf(G, id);
  compFight.hugs = F && typeof F.hugs === 'number' ? F.hugs : null;
  compFight.mended = F && (typeof F.mended === 'number' || typeof F.mended === 'boolean') ? F.mended : null;
}

function baselineComp(G) {
  compFight.area = G ? G.area : undefined;
  compFight.id = G ? voiceComp(G) : null;
  compFight.fighting = G ? foesFighting(G) : false;
  compFight.hpFrac = G ? playerHpFrac(G) : null;
  compFight.skillT = 0;
  armCounters(G, compFight.id);
}

function burstOverlayOpen() {
  if (overlayBusy) return true;
  try {
    return typeof document !== 'undefined' && typeof document.querySelector === 'function' && !!document.querySelector('.hm-burst');
  } catch (e) {
    return false;
  }
}

function companionBarks(G, dt) {
  if (!G || typeof G !== 'object') return;
  if (compFight.area !== G.area) { baselineComp(G); return; }
  if (burstOverlayOpen()) return;
  const id = voiceComp(G);
  if (id !== compFight.id) {
    compFight.id = id;
    compFight.fighting = foesFighting(G);
    compFight.hpFrac = playerHpFrac(G);
    compFight.skillT = 0;
    armCounters(G, id);
    return;
  }
  if (!id) { compFight.fighting = foesFighting(G); return; }
  const now = foesFighting(G);
  const was = compFight.fighting;
  if (!was && now) playClip(G, 'vo_comp_' + id + '_01', id);
  if (was && !now && !G.downed && G.S && G.S.hp > 0) playClip(G, 'vo_comp_' + id + '_04', id);
  const hits = hitOf(G, id);
  if (now && hits != null && compFight.hits != null && hits > compFight.hits) playClip(G, 'vo_comp_' + id + '_02', id);
  compFight.hits = hits;
  if (now && hits == null && id === 'lumi') {
    const step = (typeof dt === 'number' && dt > 0) ? Math.min(dt, SKILL_BARK_S) : 0;
    compFight.skillT += step;
    if (compFight.skillT >= SKILL_BARK_S) {
      compFight.skillT -= SKILL_BARK_S;
      playClip(G, 'vo_comp_' + id + '_02', id);
    }
  } else if (!now || hits != null) compFight.skillT = 0;
  const frac = playerHpFrac(G);
  if (now && frac != null && compFight.hpFrac != null && compFight.hpFrac >= 0.35 && frac < 0.35) playClip(G, 'vo_comp_' + id + '_03', id);
  if (frac != null) compFight.hpFrac = frac;
  const F = followOf(G, id);
  if (F && typeof F.hugs === 'number') {
    if (now && compFight.hugs != null && F.hugs > compFight.hugs) playClip(G, 'vo_comp_' + id + '_03', id);
    compFight.hugs = F.hugs;
  } else compFight.hugs = null;
  if (F && typeof F.mended === 'number') {
    if (now && compFight.mended != null && F.mended > compFight.mended) playClip(G, 'vo_comp_' + id + '_03', id);
    compFight.mended = F.mended;
  } else if (F && typeof F.mended === 'boolean') {
    if (now && compFight.mended === false && F.mended === true) playClip(G, 'vo_comp_' + id + '_03', id);
    compFight.mended = F.mended;
  } else compFight.mended = null;
  compFight.fighting = now;
}

export function burstTick(G, dt) {
  try {
    present(G);
  } catch (e) { /* never throw into the frame */ }
  try {
    companionBarks(G, dt);
  } catch (e) { /* companion barks never break the frame */ }
}

export function burstAreaLoaded(G, areaId) {
  try {
    void areaId;
    present(G);
  } catch (e) { /* area hooks stay quiet */ }
}
