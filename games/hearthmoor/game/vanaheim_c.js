// game/vanaheim_c.js — Vanaheim Stage C village life (Hearthmoor Story 2026-10-30).
// Loaded once from game.js after vanaheim.js. Already live, so not redefined here:
// Growth school (gr_i / gr_ii / gr_iii: Vine Grasp, Moss Ward, Moss Golem),
// Bloomtide harvest + dance, items bloom_token / foresight_charm / mossheart_staff.
import { TALK, MARKER_HOOKS } from './data.js';
import { MERIT } from './factions.js';

// Filled by vanaheim.js once that module finishes (this file loads first, as its dependency).
export const LINK = { ctx: () => null };

const F_ = (S) => (S.flags || (S.flags = {}));
const A = (S) => ((S.flags || {}).alliance || {}).vanaheim;
const q = (S, id) => (S.quests || {})[id] || 0;
const mood = (S) => (((S.flags || {}).realm_mood || {}).vanaheim) || 0;
const emb = (S) => (S.ranks || {}).embassy || 0;

// Same night window as alfheim NIGHT. There is no G.night.
export const VH_NIGHT = (t) => typeof t === 'number' && (t > 0.8 || t < 0.25);
// Live bloom night: every 7th in-game day, and night. ?bloomnight forces it for QA.
export function realmBloomNight(S) {
  try { if (new URLSearchParams(location.search).has('bloomnight')) return true; } catch (e) { /* no location */ }
  const ctx = LINK.ctx();
  return (S.day || 0) % 7 === 0 && VH_NIGHT(ctx && ctx.clock && ctx.clock.t);
}
// The charm is a neck unique. combat.hurtPlayer reads it. One copy, used by Counted Stars and by giveForesight.
export function payForesight(G) {
  const S = G.S; S.bag = S.bag || [];
  const have = [...S.bag, ...Object.values(S.gear || {})].some((x) => x && x.unique === 'foresight_charm');
  if (have) return;
  S.bag.push({ uid: `fore${Date.now().toString(36)}`, slot: 'neck', name: 'Foresight Charm', rar: 2, rv: 2, lv: Math.max(1, S.lv || 1), unique: 'foresight_charm',
    mods: {}, gems: [], img: 'art/vanaheim/icons/foresight_charm.png', about: 'A star-shaped bead that blinks a moment before danger does. After a dodge, +5% crit chance for 60 s.' });
}

// Live growthLesson (gr_i, then gr_ii at Lv 5, then gr_iii only once gr_ii is set) — warden '!' only, so the mark matches what he actually teaches.
export function growthMark(S) {
  const f = F_(S);
  if (A(S) !== 'befriend' || q(S, 'vh_hex') !== 3) return false;
  if (!f.gr_i) return true;
  const lv = S.lv || 1;
  if (f.gr_i && !f.gr_ii && lv >= 5) return true;
  if (!f.gr_iii && f.gr_ii && lv >= 10 && emb(S) >= 2) return true;
  return false;
}

// ---------------------------------------------------------------- Bloomtide riddles (harvest + dance stay in the live Liss talk)
export const BLOOM_RIDDLES = [
  { ask: 'I have a cap but no head, a stem but no flower. What am I?', right: 'A mushroom', wrong: ['A gnome', 'A bad hat'] },
  { ask: 'I am full of holes, but I still hold water. What am I?', right: 'A sponge', wrong: ['A bucket', 'A gnome after supper'] },
  { ask: 'What runs but never walks, sings but never talks?', right: 'A spring', wrong: ['Tobble', 'Tobble, but louder'] },
];
export function bloomRiddle(G, i = 0) {
  const r = BLOOM_RIDDLES[i]; if (!r) return null;
  const opts = [r.right, ...r.wrong].sort(), done = (G2) => { const f = F_(G2.S); f.vh_bloom_games = { ...(f.vh_bloom_games || {}), riddle: 1 }; G2.factions.onRiddle(); };
  return { pages: [r.ask], choice: { id: `vh_riddle_${i}`, options: opts.map((o) => ({ label: o,
    pick: (G2) => (o === r.right ? (i < BLOOM_RIDDLES.length - 1 ? bloomRiddle(G2, i + 1) : (done(G2), { pages: ['Three for three! The judges stand on each other to applaud.'] }))
      : { pages: ['The gnomes gasp. Pibb faints, then gets up to see what happens next.'] }) })), cancel: true } };
}

function offerRiddle(pages) {
  return { pages, choice: { id: 'vh_bloom_riddle', options: [
    { label: 'Beat the riddle-gnomes', pick: (G) => bloomRiddle(G, 0) },
    { label: 'Later.', cancel: true, pick: () => null },
  ] } };
}

// ---------------------------------------------------------------- Mossheart Staff bench (item + quest text are already live)
const BENCH_IDLE = ['(A gnome workbench. Every drawer is labelled "NOT THIS ONE".)'];
function tobbleBench(S) {
  const i = S.inv || {}, s = q(S, 'vh_staff');
  if (A(S) !== 'befriend' || q(S, 'vh_tobble') !== 3) return { pages: BENCH_IDLE };
  if (!s && q(S, 'verdant') === 3) return { pages: ['That tine hums like a kettle with a secret. Bring it here with three fizzstones and I will make you something legendary. Probably.'],
    then: (G) => G.setQuest('vh_staff', 1) };
  if (s === 1 && i.greenheart_tine && (i.fizzstone || 0) >= 3) return { pages: ['(Tobble clamps the tine. Burrowmoss sings at it. The fizzstones melt into blue sap and climb the wood.)',
    'Tobble: "It is growing! It is growing at ME!"', '(A staff of living moss settles in your hands. Somewhere a large spore-shaped thing hums happily.)'],
    then: (G) => { G.take('greenheart_tine', 1); G.take('fizzstone', 3); G.give('mossheart_staff', 1); G.setQuest('vh_staff', 2); G.setQuest('vh_staff', 3); G.toast('Legendary: the Mossheart Staff', 3); G.save && G.save(); } };
  if (s === 1) return { pages: ['One Greenheart tine, three fizzstones. I would fetch them myself but I am busy. Inventing. Napping. Same thing.'] };
  return null;
}

// ---------------------------------------------------------------- side bits
export const STARS = [[-6.0, 3.6], [1.8, 4.2], [8.2, -3.4]];
// One toadstool. Mood < 0 withholds the count (the spots hide too). Repeats do not add.
export function readStar(S, i) {
  const f = F_(S);
  if (mood(S) < 0 || f.vh_stars_done) return f.vh_stars || 0;
  const seen = { ...(f.vh_stars_seen || {}) };
  if (!seen[i]) { seen[i] = 1; f.vh_stars_seen = seen; f.vh_stars = Object.keys(seen).length; }
  return f.vh_stars || 0;
}
function stargnome(S) {
  const f = F_(S), n = (f.vh_stars || 0);
  if (mood(S) < 0) return { pages: ['(The gnome astronomer turns his telescope away from you, very slowly, and very on purpose.)'] };
  if (n >= 3 && !f.vh_stars_done) return { pages: ['Two thousand and eleven! Two thousand and TWELVE! I can sleep. Take this. It sees a little ahead.'],
    then: (G) => { F_(G.S).vh_stars_done = 1; payForesight(G); G.factions.add('embassy', MERIT.errand, 'vh_stars'); G.toast && G.toast('Foresight Charm', 2.2); G.save && G.save(); } };
  if (f.vh_stars_done) return { pages: ['Two thousand and twelve stars. Thirteen if you count Pibb, who climbed up there to help.'] };
  return { pages: ['I have lost count of the stars. Climb my three toadstools at night and read them to me. Loudly.'] };
}
function capseller(S) {
  const f = F_(S), caps = (S.inv || {}).glowcap || 0;
  if (f.vh_morel === 2) return { pages: ['My best customer! Caps are two for one. For you, three for two. Do not tell the others.'] };
  if (f.vh_morel === 1 && caps >= 5) return { pages: ['Five glow-caps! Bright as a gnome who just had a good idea.'],
    then: (G) => { G.take('glowcap', 5); F_(G.S).vh_morel = 2; G.S.gold = (G.S.gold || 0) + 40; G.toast && G.toast('+40 gold', 1.8); G.drawBag && G.drawBag(); G.factions.add('embassy', MERIT.errand, 'vh_morel'); } };
  if (f.vh_morel === 1) return { pages: [`Five glow-caps, please. You have ${caps}. Counting is hard. I know.`] };
  return { pages: ['Caps! Two for one on fizz days. Every day is a fizz day.', 'Unless you could fetch me five glow-caps? The Rotwood edge is full of them.'],
    then: (G) => { F_(G.S).vh_morel = 1; } };
}
function riddlestump(S) {
  if (F_(S).vh_stump) return { pages: ['(The stump is asleep. It snores in riddles.)'] };
  return { pages: ['Stump: "I stand all day, I never walk, I have a ring for every year. What am I?"'], choice: { id: 'vh_stump', options: [
    { label: 'A tree stump', pick: (G) => { F_(G.S).vh_stump = 1; G.factions.onRiddle(); return { pages: ['Stump: "Rude. Correct. Pass."'] }; } },
    { label: 'A very old gnome', pick: () => ({ pages: ['Stump: "Tempting. No."'] }) },
    { label: 'Leave', cancel: true, pick: () => ({ pages: ['Stump: "Coward. Come back."'] }) }] } };
}

// ---------------------------------------------------------------- Stage C dialogue (story/vanaheim_stage_c_dialogue_1212.md). No new save keys.
export const SC_NIGHT = (t) => typeof t === 'number' && (t > 0.8 || t < 0.25);
const scAlly = (S) => (((S || {}).flags || {}).alliance || {}).vanaheim;
const scFlag = (S, k) => !!(((S || {}).flags || {})[k]);
const scHushed = (S) => scAlly(S) === 'conquer' && (((S || {}).quests || {}).vh_tithe === 3);
const scBloomNight = (S, t) => ((S || {}).day || 0) % 7 === 0 && SC_NIGHT(t);
const scPick = (arr, i) => arr[Math.abs(i | 0) % arr.length];
function clockT() {
  const ctx = LINK.ctx();
  const t = ctx && ctx.clock && ctx.clock.t;
  return typeof t === 'number' ? t : undefined;
}

export const HOLLIS_SC = {
  first: ['(A small emerald frog in a tilted silver crown sits low on the spring rim, after dark.)', 'Hollis: "Are you here to break my curse?"'],
  yes: ['Hollis: "Ha! There is no curse. I just like the crown. Do not tell my mother."', '(He gives you a tiny bow, and a tiny wink.)'],
  silver: ['Hollis: "Real silver, one cyan gem, and a tilt I chose myself. Finally, someone with taste."'],
  leave: ['Hollis: "Fine. I have other admirers. Mostly moths."'],
  crownAsk: ['Hollis: "Ah, you asked! So few do."', 'Hollis: "Three points, one cyan gem, and a frost glint that walks across it. Regal things take practice."'],
  repeat: [
    ['Hollis: "Still not cursed. Still a prince. Still fabulous."'],
    ['Hollis: "Back again? Good. The moths are poor conversationalists."'],
    ['Hollis: "Mind the rim. It is my throne, and I have just polished it."'],
  ],
  bloomtide: ['Hollis: "Bloomtide. The springs sing, and I allow it. I conduct, quietly, with one toe."'],
  hushed: ['Hollis: "The gnomes have gone quiet. I have not. Someone must keep up standards."'],
  dayEmpty: ['(The spring rim is empty and dew-bright. Someone small has left a neat round seat in the moss.)'],
};
export const HOLLIS_SC_CHOICES = ['Yes! How?', 'Is that crown real silver?', 'Leave'];
export const HOLLIS_SC_REPEAT_CHOICES = ['Tell me about the crown.', 'Leave'];
export const hollisCrownAsk = () => ({ pages: HOLLIS_SC.crownAsk });
export function hollisAfter(S, t, n = 0) {
  if (!SC_NIGHT(t)) return { pages: HOLLIS_SC.dayEmpty };
  if (!scFlag(S, 'vh_hollis')) return null;
  if (scBloomNight(S, t)) return { pages: HOLLIS_SC.bloomtide };
  if (scHushed(S)) return { pages: HOLLIS_SC.hushed };
  return { pages: scPick(HOLLIS_SC.repeat, n) };
}

export const LISS_SC = {
  look: ['Liss: "Do you like my hair? Three blooms, one for each step of the dance. They glow when I get a step right."'],
  day: [
    ['Liss: "Barefoot is best on the Steps. The stone tells your toes the beat."'],
    ['Liss: "Watch my skirt. When it ripples, the spring is keeping time."'],
  ],
  night: ['Liss: "Night suits the Steps. The blooms in my hair light the way for clumsy feet."'],
  afterBloom: ['Liss: "You danced, you harvested, you out-riddled the gnomes. My bangles are still jingling about it."'],
};
export function lissIdleExtra(S, t, n = 0) {
  if (scAlly(S) !== 'befriend') return null;
  if ((((S || {}).quests || {}).vh_bloom === 3) && n % 3 === 0) return { pages: LISS_SC.afterBloom };
  if (SC_NIGHT(t)) return { pages: LISS_SC.night };
  return { pages: scPick(LISS_SC.day, n) };
}
let lissTurn = 0;
function appendLissIdle(S, e) {
  if (!e || e.choice || e.then || !e.pages) return e;
  const extra = lissIdleExtra(S, clockT(), lissTurn);
  if (!extra || !extra.pages || !extra.pages.length) return e;
  lissTurn += 1;
  return { ...e, pages: e.pages.concat(extra.pages) };
}

export const SPROUT_SC = {
  greet: ['Sprout: "Hello, big one! Do you like my cap? It glows when I am happy. It is glowing now."'],
  knot: ['Sprout: "I tied a hex-knot! Don\'t tell."', 'Sprout: "It is a lucky knot. I made it violet so it matches my tunic."'],
  lore: [
    ['Sprout: "Old Morel says caps are two for one on fizz days. Every day is a fizz day. I checked."'],
    ['Sprout: "The moon-cap lanterns wake up when the sky goes dark. I say goodnight to each one."'],
  ],
  befriend: ['Sprout: "You are Mossbrook\'s friend now! I will tie you a knot too. A nice one, not a hex one."'],
  hushed: ['Sprout: "(She hides the violet knot behind her back and gives you a very small wave.)"'],
  night: ['Sprout: "I am supposed to be in bed. I am not in bed. The lanterns are better company."'],
};
export function sproutTalk(S, t, n = 0) {
  if (scHushed(S) || scAlly(S) === 'conquer') return { pages: SPROUT_SC.hushed };
  if (scAlly(S) === 'befriend' && n % 3 === 2) return { pages: SPROUT_SC.befriend };
  if (SC_NIGHT(t) && n % 3 === 1) return { pages: SPROUT_SC.night };
  if (n === 0) return { pages: [...SPROUT_SC.greet, ...SPROUT_SC.knot] };
  return { pages: scPick(SPROUT_SC.lore, n) };
}
let sproutTurn = 0;

export const FIZZ_SC = {
  day: ['(Clear cyan water, ringed with soft moss. Small bubbles rise, pop with a tiny sparkle, and rise again.)'],
  approach: ['(Cool mist beads on the moss at the rim. The pool fizzes softly, like a kettle thinking it over.)'],
  drink: ['(You cup a little spring water. It is cold, bright and ticklish, and it fizzes all the way down.)'],
  night: ['(After dark the pool glows from below. Violet ripples drift over the cyan; each bubble pops blue.)'],
  bloomtide: ['(The whole pool sparkles in time, as if the bubbles were dancing the Steps.)'],
  hushed: ['(The pool still fizzes, but quietly, as if it does not want to be heard.)'],
  coin: ['(Somewhere under the sparkle, a copper bit glints and settles.)'],
};
export function fizzLook(S, t) {
  if (scHushed(S)) return FIZZ_SC.hushed;
  if (scBloomNight(S, t)) return FIZZ_SC.bloomtide;
  return SC_NIGHT(t) ? FIZZ_SC.night : FIZZ_SC.day;
}
function fizzPages(S) {
  const pages = fizzLook(S, clockT()).slice();
  if ((S.flags || {}).vh_wish_tosses) pages.push(...FIZZ_SC.coin);
  return pages;
}

export const MOONCAP_SC = {
  litBlue: ['(A moon-cap lantern on a slate stalk. Its cap glows softly, and its bead pulses blue, slow as breathing.)'],
  litViolet: ['(A moon-cap on a slate stalk. Its bead pulses violet, and the moss at its foot glows in answer.)'],
  day: ['(By day the moon-cap lantern is pale and quiet. Its bead waits, dim as a closed eye, for the dark.)'],
  nightGlow: ['(The bead brightens, fades, brightens. Moths circle it politely and keep their distance.)'],
  lore: ['(Moon-caps line the Mossbrook lanes so nobody walks home in the dark. Each remembers a moon, gnomes say.)'],
  hushed: ['(The moon-cap still glows, but its pulse is slow and shy.)'],
};
export function mooncapLook(S, t, variant, n = 0) {
  if (!SC_NIGHT(t)) return MOONCAP_SC.day;
  if (scHushed(S)) return MOONCAP_SC.hushed;
  if (n % 3 === 1) return MOONCAP_SC.nightGlow;
  if (n % 3 === 2) return MOONCAP_SC.lore;
  return variant === 'violet' ? MOONCAP_SC.litViolet : MOONCAP_SC.litBlue;
}

// Violet only. Spring path (lane onto the steps, east and west rims) and the lane edges at the two village paths.
// Clear of NPC homes, the coin-toss radius, and the fizzstone scoop at the spring centre.
export const MOONCAPS = [[-1.2, -1.2], [1.9, 0.7], [-4.3, 3.8], [-10.8, 0.95], [-10.8, -0.85], [10.6, 0.95], [10.6, -0.85]];
const FIZZ_LOOK = [-2.2, 3.9];

// ---------------------------------------------------------------- Prince Hollis (night only, on the village spring)
export const HOLLIS = { pos: [-1.2, 1.4], r: 1.1, night: true, flag: 'vh_hollis' };
let hollisTurn = 0;
function hollisRepeatChoice() {
  return { id: 'vh_hollis', options: [
    { label: 'Tell me about the crown.', pick: () => hollisCrownAsk() },
    { label: 'Leave', cancel: true, pick: () => ({ pages: HOLLIS_SC.leave }) },
  ] };
}
function hollis(S) {
  if (!F_(S).vh_hollis) return { pages: HOLLIS_SC.first, choice: { id: 'vh_hollis', options: [
    { label: 'Yes! How?', pick: (G) => { F_(G.S).vh_hollis = 1; G.factions.onSecret(); return { pages: HOLLIS_SC.yes }; } },
    { label: 'Is that crown real silver?', pick: (G) => { F_(G.S).vh_hollis = 1; G.factions.onSecret(); return { pages: HOLLIS_SC.silver }; } },
    { label: 'Leave', cancel: true, pick: () => ({ pages: HOLLIS_SC.leave }) }] } };
  const t = clockT();
  if (typeof t === 'number' && !VH_NIGHT(t)) return { pages: HOLLIS_SC.dayEmpty };
  const n = hollisTurn;
  hollisTurn = (hollisTurn + 1) % HOLLIS_SC.repeat.length;
  const node = typeof t === 'number' ? hollisAfter(S, t, n) : null;
  return { pages: (node && node.pages) || HOLLIS_SC.repeat[n], choice: hollisRepeatChoice() };
}

// ---------------------------------------------------------------- scenes, conquer, markers
export const ARRIVAL = ['(Bubbles rise from every pool. Somewhere a kettle whistles, then a gnome whistles back at it.)',
  'Pibb: "A big one! Wicker, a big one came through the vines!"', 'Wicker: "Don\'t stare. ...Are you staring? I\'m staring."'];
export const VEYRA_BLOOM = (S) => [`${F_(S).met_veyra ? 'Veyra' : 'A cold voice'}: "You pull my thorns, and they grow back in someone else's garden. Grief is a very good soil, hearth-walker."`,
  '(The blue bloom freezes solid and drops. It does not break.)'];
export const HUSHED = (S) => A(S) === 'conquer' && q(S, 'vh_tithe') === 3;
export const HUSHED_BARKS = ['...we don\'t riddle strangers anymore.', '(A gnome starts to whistle, sees you, and stops.)', 'The springs taste of ink now.'];
export function hushedBark(S) { return HUSHED_BARKS[(S.day || 0) % HUSHED_BARKS.length]; }

export const vhMarkerC = (S, id) => {
  const f = F_(S);
  if (id === 'warden' && growthMark(S)) return 'quest_mark';
  if (id === 'nymph_vh' && A(S) === 'befriend' && q(S, 'vh_bloom') === 1) { const b = f.vh_bloom_games || {}; return b.harvest && b.dance && b.riddle ? 'quest_turnin' : null; }
  if (id === 'nymph_vh' && A(S) === 'befriend' && realmBloomNight(S) && q(S, 'vh_bloom') !== 1) return 'quest_mark';
  if (id === 'tobble_bench' && q(S, 'vh_staff') === 1 && (S.inv || {}).greenheart_tine && ((S.inv || {}).fizzstone || 0) >= 3) return 'quest_turnin';
  if (id === 'capseller' && f.vh_morel === 1 && ((S.inv || {}).glowcap || 0) >= 5) return 'quest_turnin';
  if (id === 'stargnome' && mood(S) >= 0 && (f.vh_stars || 0) >= 3 && !f.vh_stars_done) return 'quest_turnin';
  return null;
};

export function vhMarkerHook(id, S) {
  const m = vhMarkerC(S, id);
  return m == null ? undefined : m;
}

let hooked = false;
// Called once while this module loads, then again at the bottom of vanaheim.js after that file's TALK assigns.
export function installStageC() {
  const prevNymph = TALK.nymph_vh;
  const stageNymph = (S) => {
    const f = F_(S), b = f.vh_bloom_games || {}, s = q(S, 'vh_bloom');
    if (A(S) === 'befriend' && s === 3 && (S.day || 0) !== f.vh_bloom_day && realmBloomNight(S)) return { pages: ['It is Bloomtide! Every seventh night the springs sing. Will you play?'],
      then: (G) => { F_(G.S).vh_bloom_games = {}; G.setQuest('vh_bloom', 1); } };
    if (A(S) === 'befriend' && s === 1 && b.harvest && b.dance && b.riddle) return { pages: ['You did all three! The springs are giggling. That is a technical term.'],
      then: (G) => { G.factions.add('embassy', MERIT.vh_bloom || 40, 'vh_bloom'); G.give('bloom_token', 1); F_(G.S).vh_bloom_day = G.S.day || 0; G.setQuest('vh_bloom', 3); G.save && G.save(); } };
    if (A(S) === 'befriend' && s === 1 && b.harvest && b.dance && !b.riddle && realmBloomNight(S)) return offerRiddle(['You harvested, you danced. The riddle-gnomes are waiting.']);
    const e = typeof prevNymph === 'function' ? prevNymph(S) : null;
    if (e && e.choice && e.choice.id === 'vh_bloom_games' && !b.riddle) {
      const options = e.choice.options.slice();
      const laterAt = options.findIndex((o) => o.label === 'Later.');
      const later = laterAt >= 0 ? options.splice(laterAt, 1)[0] : null;
      options.push({ label: 'Beat the riddle-gnomes', pick: (G) => bloomRiddle(G, 0) });
      if (later) options.push(later);
      return { ...e, choice: { ...e.choice, options } };
    }
    return e;
  };
  TALK.nymph_vh = (S) => appendLissIdle(S, stageNymph(S));
  TALK.tobble_bench = tobbleBench;
  TALK.stargnome = stargnome;
  TALK.capseller = capseller;
  TALK.riddlestump = riddlestump;
  TALK.hollis = hollis;
  TALK.mb_kid = (S) => sproutTalk(S, clockT(), sproutTurn++);
  // Hooks are (id, S). A null from vhMarkerC must not swallow later realms' marks.
  if (!hooked) { hooked = true; MARKER_HOOKS.push(vhMarkerHook); }
}

// Violet fizz on the village spring, violet moon-caps on MOONCAPS. Same load as burn.js (once per page, addFxLayer every boot).
// A missing file, or a layer that will not build, never throws. Blue spring fizz and blue moon-caps stay in the sheets and are not spawned.
const SPRING_C = [-1.2, 1.4];
let stageCPack = null;
let stageCGen = 0;
function stageCAtlas(jsonUrl, pngUrl) {
  return fetch(jsonUrl).then((r) => { if (!r.ok) throw new Error(jsonUrl); return r.json(); }).then((meta) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ img, meta });
    img.onerror = () => rej(new Error(pngUrl));
    img.src = pngUrl;
  }));
}
function loadStageCArt() {
  if (stageCPack) return stageCPack;
  stageCPack = (async () => {
    try {
      return {
        fx: await stageCAtlas('art/vanaheim/stage_c/vh_c_fx.json', 'art/vanaheim/stage_c/vh_c_fx.png'),
        props: await stageCAtlas('art/vanaheim/stage_c/vh_c_props.json', 'art/vanaheim/stage_c/vh_c_props.png'),
      };
    } catch (e) { stageCPack = null; return null; }
  })();
  return stageCPack;
}
// Billboard ground point inside an NPC's screen column paints over that sprite (same test as nffx / sprites_sharp).
function stageCColumns(ctx) {
  const cols = [];
  const add = (x, z, h) => { if (typeof x === 'number' && typeof z === 'number') cols.push([x, z, h]); };
  const list = ctx.actors && ctx.actors.list;
  if (list && list.length) {
    for (const a of list) if (a && a.id !== 'player') add(a.x, a.z, 2.2);
  } else {
    for (const a of (ctx.scene && ctx.scene.actors) || []) {
      const p = a && a.pos;
      if (p) add(p[0], p.length >= 3 ? p[2] : p[1], 2.2);
    }
  }
  if (ctx.player) add(ctx.player.x, ctx.player.z, 1.6);
  return cols;
}
function overSprite(x, z, cols) {
  return cols.some(([ax, az, h]) => Math.abs(ax - x) < 1.5 && z > az - 1.9 * h - 0.3 && z < az + 0.8);
}
function clearLantern(x, z, cols) {
  if (!overSprite(x, z, cols)) return [x, z];
  for (let ring = 1; ring <= 8; ring++) {
    const rad = ring * 0.45;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const px = x + Math.cos(ang) * rad, pz = z + Math.sin(ang) * rad;
      if (!overSprite(px, pz, cols)) return [px, pz];
    }
  }
  return null;
}
function stageCSpawn(layer, name, x, y, z) {
  if (!layer || !layer.meta || !layer.meta.effects || !layer.meta.effects[name]) return;
  try { layer.spawn(name, x, y, z, { duration: Infinity, fadeIn: 0.4 }); } catch (e) { /* keep the village up */ }
}
function placeStageCArt(vh) {
  const ctx = vh && vh.ctx;
  if (!ctx || typeof ctx.addFxLayer !== 'function') return;
  const gen = ++stageCGen;
  let pending;
  try { pending = loadStageCArt(); } catch (e) { return; }
  if (!pending || typeof pending.then !== 'function') return;
  pending.then((pack) => {
    if (!pack || gen !== stageCGen || vh.ctx !== ctx || vh.area !== 'vh_village') return;
    try {
      const fx = ctx.addFxLayer(pack.fx.img, pack.fx.meta);
      const props = ctx.addFxLayer(pack.props.img, pack.props.meta);
      const yAt = (x, z) => { try { return (ctx.heightAt ? ctx.heightAt(x, z) : 0) || 0; } catch (e) { return 0; } };
      stageCSpawn(fx, 'spring_fizz_violet', SPRING_C[0], yAt(SPRING_C[0], SPRING_C[1]), SPRING_C[1]);
      const cols = stageCColumns(ctx);
      for (const [x, z] of MOONCAPS) {
        const at = clearLantern(x, z, cols);
        if (!at) continue;
        stageCSpawn(props, 'moon_cap_lantern_violet', at[0], yAt(at[0], at[1]), at[1]);
      }
    } catch (e) { /* a layer that will not build never breaks the area */ }
  }).catch(() => {});
}

// Called from Vanaheim.attach after the Stage B spots. No G.talkTo: vh.talk opens TALK, vh.look opens pages.
export function wireStageC(vh, G, area) {
  const f = G.S.flags || (G.S.flags = {});
  const night = () => {
    const clk = (vh.ctx && vh.ctx.clock) || (G.ctx && G.ctx.clock);
    return VH_NIGHT(clk && clk.t);
  };
  if (area === 'vh_village') {
    // Scene checks load with ?qa and never dismiss dialogue, so the arrival line would sit on every shot.
    if (!f.vh_arrived) { f.vh_arrived = 1; if (!(vh.qs && vh.qs().has('qa'))) vh.look('Mossbrook', ARRIVAL); }
    vh.spot({ pos: [3.6, -1.0], r: 1.0, label: 'Riddle Stump', show: () => true, act: () => vh.talk('riddlestump', 'Riddle Stump') });
    vh.spot({ pos: [4.6, 2.2], r: 1.0, label: "Tobble's bench", show: () => true, act: () => { if (!vh.talk('tobble_bench', "Tobble's bench")) vh.look("Tobble's bench", BENCH_IDLE); } });
    vh.spot({ pos: [0.2, 3.0], r: 1.1, label: 'Gnome astronomer', show: () => true, act: () => vh.talk('stargnome', 'the gnome astronomer') });
    STARS.forEach((p, i) => vh.spot({ pos: p, r: 0.9, label: 'Read the stars', show: () => night() && mood(G.S) >= 0 && !((f.vh_stars_seen || {})[i]) && !f.vh_stars_done,
      act: () => { const before = f.vh_stars || 0, n = readStar(G.S, i); if (n > before && G.toast) G.toast(`Stars read: ${n}/3`, 2); } }));
    // Same centre as the fizzing spring. Unshifted so at night, inside his radius, he wins the tie; the coin toss stays reachable farther out.
    // He stays after vh_hollis. The scene sprite is hidden by day (VH_NIGHT).
    const syncHollis = () => {
      const a = vh.ctx && vh.ctx.npc && vh.ctx.npc('hollis');
      if (!a) return;
      const on = night();
      if (a.quad) a.quad.visible = on;
      if (a.caster) a.caster.visible = on;
      if (a.xray) a.xray.visible = on;
    };
    syncHollis();
    if (!vh._stageCVis) {
      vh._stageCVis = true;
      const prevUpdate = vh.update.bind(vh);
      vh.update = (dt) => { prevUpdate(dt); if (vh.area === 'vh_village') syncHollis(); };
    }
    vh.spots.unshift({ pos: HOLLIS.pos, r: HOLLIS.r, label: 'Hollis', show: () => night(), act: () => { G.audio && G.audio.sfx('hollis_ribbit'); vh.talk('hollis', 'Hollis'); } });
    // Rim look only. Toss a coin and Scoop a fizzstone stay on the spring centre.
    vh.spot({ pos: FIZZ_LOOK, r: 0.7, label: 'Fizzing Steps spring', show: () => true, act: () => vh.look('Fizzing Steps spring', fizzPages(G.S)) });
    MOONCAPS.forEach((p, i) => vh.spot({ pos: p, r: 0.75, label: 'Moon-cap lantern', show: () => true,
      act: () => vh.look('Moon-cap lantern', mooncapLook(G.S, clockT(), 'violet', i)) }));
    placeStageCArt(vh);
    if (HUSHED(G.S) && G.toast) G.toast(hushedBark(G.S), 3);
  }
  if (area === 'vh_garden') {
    vh.spot({ pos: [2.4, -1.0], r: 1.0, label: 'A frozen blue bloom', show: () => (G.S.quests || {}).vh_thorn === 3 && !f.vh_veyra_bloom,
      act: () => { f.vh_veyra_bloom = 1; vh.look('The frozen bloom', VEYRA_BLOOM(G.S)); } });
    vh.spot({ pos: [-6.2, 2.8], r: 0.9, label: 'A spring under the roots', show: () => !f.vh_hidden_garden,
      act: () => { f.vh_hidden_garden = 1; G.factions.onSecret(); if (G.toast) G.toast('Hidden spring! Gnome Council merit', 2.4); } });
  }
}

installStageC();
