// Saver finale (story/finale.md). Data + pure functions. No QUESTS/TALK writes at import.
// helheim.js finaleWaves is inlined: that module assigns QUESTS/TALK/MARKER_HOOKS on load.
import { redeemable } from './niflheim.js';
import { HERO } from './heroes.js';
import { fsfx } from './finale_sfx.js';

const read = (S) => (S && typeof S === 'object' ? S : {});
const flagsOf = (S) => (read(S).flags || {});
const allianceOf = (S) => flagsOf(S).alliance || {};
const writeFlags = (S) => (S.flags = S.flags || {});
const toast = (G, msg, t) => { if (G && typeof G.toast === 'function') G.toast(msg, t); };
function setQuest(G, id, stage) {
  if (!G || typeof G !== 'object') return;
  const S = G.S || (G.S = {});
  if (!S.quests || typeof S.quests !== 'object') S.quests = {};
  if (typeof G.setQuest === 'function') G.setQuest(id, stage);
  else S.quests[id] = stage;
}

// Insertion order of flags.companions. No companionOrder field on the save.
export const companionOrder = (S) => Object.keys(flagsOf(S).companions || {});

export const REALMS = ['alfheim', 'svartalfheim', 'asgard', 'jotunheim', 'muspelheim', 'niflheim', 'vanaheim'];
export const COMPANION_OF = { alfheim: 'lumi', svartalfheim: 'dagna', asgard: 'sigrun', jotunheim: 'ulfar', muspelheim: 'kindle', niflheim: 'hrefna', vanaheim: 'tobble' };
export const COMPANION_NAME = { lumi: 'Lumi', dagna: 'Dagna Coalbeard', sigrun: 'Sigrun Stormwing', ulfar: 'Ulfar Mossback', kindle: 'Kindle', hrefna: 'Hrefna Frostveil', tobble: 'Tobble Capwhistle', halla: 'Captain Halla Greaves', veyra: 'Veyra Ashmantle' };
export const CLIMB_CAP = 6;

// Same formula as helheim.js finaleWaves.
export const hhWaves = (S, base) => base - (flagsOf(S).hh_mordrath ? 1 : 0);

export const finaleAllies = (S) => REALMS.filter((r) => allianceOf(S)[r] === 'befriend').slice(0, 4);
export const finaleFoes = (S) => REALMS.filter((r) => allianceOf(S)[r] === 'conquer');
export const climbWaves = (S) => {
  const base = 3 + finaleFoes(S).length - finaleAllies(S).length + (flagsOf(S).rb_fury ? 1 : 0);
  return Math.max(2, Math.min(CLIMB_CAP, hhWaves(S, base)));
};
export const CLIMB_LANDINGS = ['frost_golems', 'wraith_choir', 'elemental_crossfire', 'conquered_pride'];
export const CLIMB_DETAIL = {
  frost_golems: { name: 'Frost-bound golems', foes: 'Two ice golems at 1.5x.', tell: 'A blue slam ring.' },
  wraith_choir: { name: 'The wraith choir', foes: 'Six frost wraiths that sing.', tell: 'Their song slows you, so light the landing\'s glow orbs to silence them.' },
  elemental_crossfire: { name: 'Elemental crossfire', foes: 'Fire elementals turned blue on one side, frost spirits on the other.', tell: 'Red and blue lines on the floor.' },
  conquered_pride: { name: 'Conquered realm\'s pride', foes: 'Turned defenders from your most recent conquered realm. Real clothes, hesitant.', bark: 'We didn\'t choose this. Neither did you, I suppose.' },
};
export const climbPlan = (S) => {
  const n = climbWaves(S);
  const pool = CLIMB_LANDINGS.filter((k) => k !== 'conquered_pride' || finaleFoes(S).length >= 2);
  const out = [];
  for (let i = 0; i < n - 1; i++) out.push(pool[i % pool.length]);
  out.push('rift_warden');
  return out;
};
export const recentConquered = (S) => {
  const a = allianceOf(S);
  const ids = Object.keys(a).filter((r) => a[r] === 'conquer');
  return ids.length ? ids[ids.length - 1] : null;
};

export const WARDEN_PHASES = [
  { id: 'oath', hp: [1, 0.6], moves: ['halberd sweep', 'shield bash'], tell: 'The halberd glows blue 1 s before the sweep, with a wide blue arc on the floor.', arena: 'none' },
  { id: 'fracture', hp: [0.6, 0.3], moves: ['the rainbow shield shatters into 5 floating shards that fire beams'], tell: 'Each shard flashes red, then shows a red line.', arena: 'The landing breaks into 3 floating ice islands.' },
  { id: 'remember', hp: [0.3, 0], moves: ['slows', 'guards weakly', 'murmurs'], tell: 'Its plate\'s cracks glow faint rainbow, the weak points.', arena: 'The Rift colour comes back to the landing, one band at a time.' },
];
export const FINALE_ENEMIES = {
  rift_warden: { name: 'The Bifrost Warden, Turned', scale: 5, plate: true, element: 'ice', phases: 3, hpMul: 10, breaks: [0.6, 0.3],
    lines: ['None pass the Rift.', 'None... pass...', 'I was... a bridge. For everyone.'], dies: 'Keep it open.',
    phaseTable: WARDEN_PHASES },
};
export const VEYRA_ENTRY = (S) => [
  'You climbed all of it. Every landing. Every guardian I made.',
  'Eira used to climb the Rift for fun. She\'d have beaten your time.',
  ...(flagsOf(S).fallen_ally ? ['I felt your friend fall on the bridge. I\'m sorry. I mean that. It doesn\'t change anything.'] : []),
  'Come on, then. Let\'s see what Hearthmoor sent.',
];
export const VEYRA_PHASE_LINES = { p1: 'Which is me? You\'ve lost count.', p2: 'Thaw them. They\'ll only freeze again.', p3: 'Ask me why. You never did.' };
export const VEYRA_PHASES = [
  { id: 'p1', hp: [1, 0.7], line: VEYRA_PHASE_LINES.p1, script: 'Ice lances (blue rings), three mist clones, frost nova. The real Veyra has breath-fog and a shadow.', arena: 'Violet mist fills the edge; glow orbs on the rim clear it nearby.' },
  { id: 'p2', hp: [0.7, 0.4], line: VEYRA_PHASE_LINES.p2, script: 'She freezes the four portals one by one (with a chime); lances ride the ice; mist stalkers. Thaw runes: stand on one for 3 s.', arena: 'The floor ices over and slides; every frozen portal widens the ice.' },
  { id: 'p3', hp: [0.4, 0.15], line: VEYRA_PHASE_LINES.p3, script: 'Grows to 6x, rime-plate spikes, a cold-fire beam sweep, red cracks on her weak points. A red ring 1.5 s before the beam.', arena: 'The platform tilts; the aurora goes red; outer rim tiles fall away (the arena shrinks by 20%).' },
  { id: 'p4', hp: [0.15, 0], line: VEYRA_PHASE_LINES.p3, script: 'She stops. The aurora dims, and her lantern flickers. The choice is redeemable() in niflheim.js.', arena: 'The wind dies. Snow falls straight down.' },
];
export const FINALE_CALLOUTS = {
  hrefna: { p1: 'Breath on the left.', p2: 'The portals!', p3: 'Red ring. Move!' },
  lumi: { p1: 'That one\'s fake! It doesn\'t sparkle right!', p2: 'I\'ll light the runes! Stand on them, I\'ll do the glowing!', p3: 'Ow ow ow, that beam is so cold!' },
  sigrun: { p1: 'Stormwing! Strike the left one!' }, kindle: { p2: 'Got this portal. Hot hands!' }, ulfar: { p3: 'Lean on me. The floor won\'t win.' },
  dagna: { p2: 'Hammer the ice!' }, tobble: { p1: 'Spore-light! Look for the shadow!' },
};
export const FOE_STALKER_BARK = 'They followed you up here. Not to help.';
// finale.md 4b.4 / niflheim.md:581: on Ending B, after Veyra's fire line, Hrefna (if she joined) adds her word. Registered on niflheim.js DEFEATED_HOOKS by finale_install.js.
export const HREFNA_DEFEATED_LINE = 'Hrefna: "We were one word short."';
export const hrefnaDefeatedPages = (S, ctx) => (ctx && ctx.fire && (flagsOf(S).companions || {}).hrefna ? [HREFNA_DEFEATED_LINE] : []);
export const phaseCallouts = (S, phase) => {
  const f = flagsOf(S), comp = f.companions || {}, out = [];
  for (const id of Object.keys(FINALE_CALLOUTS)) {
    if (!comp[id] || f.fallen_ally === id) continue;
    const line = FINALE_CALLOUTS[id][phase];
    if (line) out.push({ id, line });
  }
  return out;
};
export const FOE_CAPTAINS = {
  vanaheim: { flag: 'vh_thorn_pact', id: 'nettlecrown', name: 'Mother Nettlecrown', does: 'thorn walls on the bridge',
    bark: 'Lovely bridge. Needs weeding. I brought my own weeds.' },
};
export const foeCaptain = (S, realm) => { const c = FOE_CAPTAINS[realm]; return c && flagsOf(S)[c.flag] ? c : null; };

export const SIEGE_HELP = {
  alfheim: 'Family\'s here! Well, sort of family!', svartalfheim: 'Shields up, Copper Row!', asgard: 'Stormwing, dive!',
  jotunheim: 'Ulfar says move. So move.', muspelheim: 'Warm up, Midgard!', niflheim: 'Hold the rail! Hold!', vanaheim: 'For the Heart!',
};
export const siegeHelp = (S) => finaleAllies(S).map((r) => ({ realm: r, bark: SIEGE_HELP[r] }));
export const FALL_LINES = {
  lumi: 'Go! I\'m the brightest thing here. They\'ll all come to me! ...Tell the cousins I was very brave.',
  dagna: 'Grandfather held a door once. Family tradition. Go!',
  sigrun: 'A valkyrie chooses where she falls. I choose here. Close the gate!',
  ulfar: 'Like a hill. I just have to be a hill. Go.',
  kindle: 'Frost hates me anyway. Let it try. GO!',
  hrefna: 'Tell Veyra... no. Tell her nothing. Close it.',
  tobble: 'Mother would say, "Be brave in small ways." This is a big way. Go!',
  halla: 'I\'ve held worse gates with fewer friends. Close it, Midgarder. That\'s an order.',
};
export const fallenId = (S) => companionOrder(S)[0] || 'halla';
export const fallTheAlly = (G) => {
  const S = (G && (G.S || (G.S = {}))) || {};
  const id = fallenId(S);
  writeFlags(S).fallen_ally = id;
  toast(G, `${COMPANION_NAME[id] || id} held the bridge.`, 3);
  return id;
};

export const FINALE_QUESTS = {
  finale_siege: { title: 'The Siege of Bifrost', giver: 'Gatewright Halvard Ness', story: true, steps: {
    1: 'Halvard opened the Rift gate to the frost. Get to Bifrost Crossing.',
    2: (S) => `Hold the bridge. Allies on the way: ${finaleAllies(S).length}.`,
    3: (S) => `${COMPANION_NAME[flagsOf(S).fallen_ally] || 'A friend'} held the bridge. The gate is shut. The Rift is open above.` } },
  finale_climb: { title: 'The Freezing Rift', giver: 'Lumi', story: true, steps: {
    1: (S) => `Climb the frozen Rift. Guardian landings: ${climbWaves(S)}.`,
    2: 'The Bifrost Warden bars the last landing.',
    3: 'The Warden remembers. The Crown of Ice is above you.' } },
  finale: { title: 'The Crown of Ice', giver: 'Veyra Ashmantle', story: true, steps: {
    1: 'Face Veyra Ashmantle at the Crown of Ice.',
    2: (S) => (redeemable(S) ? 'She has stopped. You could ask.' : 'She has stopped. End it.'),
    3: (S) => (flagsOf(S).veyra_redeemed ? 'Veyra holds the Rift. Not alone.' : 'The Rift shatters and re-forms. The realms rebuild it together.') } },
};

export const FINALE_TALK = {
  halvard_betray(S) {
    S = read(S);
    if ((S.quests || {}).finale_siege) return { pages: ['(The gate stands open. Halvard is gone.)'] };
    return {
      pages: ['Evening. Quiet one, isn\'t it? Too quiet for a storm night.',
        'I\'ve been gatewright twenty-two years. Twenty-two years of opening for other people.',
        'She offered me a kingdom of my own. A small one. Cold. Mine. (He turns the key. The Rift gate opens onto frost.)',
        'Sorry. I am. Truly. Get your people off the bridge.'],
      choice: { id: 'finale_halvard', options: [
        { label: 'Halvard, stop.', pick: (G) => {
          const f = writeFlags(G.S || (G.S = {}));
          if (!f.halvard_fled && !f.halvard_key) { f.halvard_fled = 1; setQuest(G, 'finale_siege', 1); }
          return { pages: ['I\'ve stopped for everyone my whole life.', '(He walks into the frost and is gone.)'] };
        } },
        { label: 'Grab for the keys.', pick: (G) => {
          const f = writeFlags(G.S || (G.S = {}));
          if (!f.halvard_fled && !f.halvard_key) { f.halvard_key = 1; setQuest(G, 'finale_siege', 1); toast(G, 'You took one key. The second gate stays shut.', 2.6); }
          return { pages: ['(A scuffle. A key comes away in your hand. He keeps the other and backs into the frost.)', 'Good hands. I always said so.'] };
        } },
      ] },
    };
  },
};

export const HEL_EPILOGUE = {
  kind: 'On the seventh night the lantern-boats still float across Helheim\'s river. Hel lights one for you, and does not say why.',
  defiant: 'The Bone Gate stays barred to you. Helheim\'s lanterns on the bridge are dark, and the dead tell their stories to someone else.',
  none: 'Helheim kept its silence through all of it. Somewhere below, Hel turned one page of her Ledger, and wrote your name very small.',
};
export const REALM_EPILOGUE = {
  alfheim: { befriend: 'The Glimmer Steps glow every night now. The elves leave one orb lit for a wisp who might come home.', conquer: 'The Glimmer Steps are lit on Hearthmoor\'s orders. Neatly. Quietly. Without songs.' },
  svartalfheim: { befriend: 'Copper Row hums again. Someone taught a golem to sing harmony.', conquer: 'Copper Row meets every quota. The anvils ring on time, and nobody hums.' },
  asgard: { befriend: 'Goldspire\'s valkyries fly patrol over Midgard too now, just in case.', conquer: 'Goldspire flies Hearthmoor\'s banner. The captains salute it, and look away.' },
  jotunheim: { befriend: 'The giants sleep off the roads. Mostly. Ulfar sings them over when they don\'t.', conquer: 'The roads are clear, by decree. The giants sleep where they are told.' },
  muspelheim: { befriend: 'Cinderhold sends fire elementals north each winter. They keep Midgard\'s lanterns warm.', conquer: 'Cinderhold\'s vents burn for Hearthmoor. The children still sneak off to see snow.' },
  niflheim: { befriend: 'Gloamhaven\'s ice wall is half empty. Every letter in it was delivered.', conquer: 'Gloamhaven obeys. The frost lanterns are lit by order, and nobody lights one for themselves.' },
  vanaheim: { befriend: 'Mossbrook\'s springs run violet and clear. Hjortur walks the moss at dawn.', conquer: 'Mossbrook pays its tithe of spring water. Hjortur has not been seen since.' },
};

// S.origin if set; else the hero row's origin (S.hero id, or S.cls). No name, no slide.
export function originName(S) {
  S = read(S);
  if (typeof S.origin === 'string' && S.origin) return S.origin;
  const hero = S.hero;
  if (hero && typeof hero === 'object') {
    if (typeof hero.origin === 'string' && hero.origin) return hero.origin;
    if (typeof hero.name === 'string' && hero.name) return hero.name;
  }
  const id = typeof hero === 'string' && hero ? hero : (typeof S.cls === 'string' ? S.cls : '');
  const row = id && HERO[id];
  return row && row.origin ? row.origin : null;
}
function hearthScore(S) {
  S = read(S);
  const fac = S.factions || S.merit || {};
  return (fac.embassy || 0) + (fac.gate || 0);
}
export const epilogueSlides = (S) => {
  S = read(S);
  const f = flagsOf(S), a = allianceOf(S), out = [];
  out.push(f.veyra_redeemed
    ? 'The Rainbow Rift burns again, band by band, from the Crown of Ice down to Midgard. Two wardens hold it now.'
    : 'The Rift shattered, and the realms rebuilt it together, one colour each. It is not quite the same rainbow. It is theirs.');
  out.push(f.veyra_redeemed
    ? 'At Mistmere, Veyra leaves white flowers on Eira\'s grave, and stays until the frost lanterns come on.'
    : 'Mistmere thaws slowly. Someone leaves white flowers on Eira\'s grave. Nobody sees who.');
  for (const r of REALMS) if (a[r]) out.push(REALM_EPILOGUE[r][a[r] === 'conquer' ? 'conquer' : 'befriend']);
  if (f.aurelion_rest) out.push('Aurelion sleeps above Goldspire. The sun has been gentler ever since.');
  else if (f.aurelion_slain) out.push('Goldspire raised a monument from Aurelion\'s bones. It shines all day. No one visits at night.');
  out.push(HEL_EPILOGUE[f.hel === 'kind' ? 'kind' : f.hel === 'defiant' ? 'defiant' : 'none']);
  if (f.fallen_ally) out.push(`A blue lantern burns at Hearthmoor's gate for ${COMPANION_NAME[f.fallen_ally] || f.fallen_ally}. In Gloamhaven, someone is waiting for you, patiently.`);
  out.push(f.halvard_key
    ? 'Halvard\'s key hangs in the temple, cold-fire blue. The other one was never found.'
    : 'Halvard was never found. Some storm nights the Rift gate creaks, as if someone is thinking about knocking.');
  const origin = originName(S);
  if (origin) out.push(`You came to Hearthmoor as ${/^[aeiou]/i.test(origin) ? 'an' : 'a'} ${origin}. You stayed as its friend.`);
  const score = hearthScore(S);
  out.push(score >= 1200 ? 'Hearthmoor thrives. Bread every morning, lanterns every night, and a festival nobody can remember starting.'
    : score >= 500 ? 'Hearthmoor holds steady. The bakery opens on time. The lamps stay lit. That is enough.'
      : 'Hearthmoor is tired, and smaller than it was. But the temple\'s cold fire still burns blue.');
  out.push('Riftborn awakens.');
  return out;
};
export const finishEnding = (G) => {
  const S = (G && (G.S || (G.S = {}))) || {};
  S.unlock = { ...(S.unlock || {}), riftborn: 1 };
  toast(G, 'Riftborn unlocked', 3);
  fsfx(G, 'finale_epilogue_riftborn_unlock');
  return S.unlock;
};

export function saverStep(S) {
  S = read(S);
  const f = flagsOf(S), q = S.quests || {};
  if (f.veyra_redeemed || f.veyra_defeated) return { path: 'saver', beat: 'epilogue', end: f.veyra_redeemed ? 'redeemed' : 'defeated' };
  if (f.warden_remembered || q.finale_climb >= 3) {
    return { path: 'saver', beat: 'veyra', encounter: 'veyra', entry: VEYRA_ENTRY(S), phases: VEYRA_PHASES, lines: VEYRA_PHASE_LINES,
      callouts: FINALE_CALLOUTS, stalkers: finaleFoes(S).length, stalkerBark: FOE_STALKER_BARK };
  }
  if (f.fallen_ally || q.finale_siege >= 3) {
    const plan = climbPlan(S);
    const i = Math.min(f.climb_at || 0, Math.max(0, plan.length - 1));
    const landing = plan[i];
    return { path: 'saver', beat: landing === 'rift_warden' ? 'warden' : 'climb', index: i, landing, plan,
      encounter: landing, enemy: landing === 'rift_warden' ? FINALE_ENEMIES.rift_warden : (CLIMB_DETAIL[landing] || null),
      pride: landing === 'conquered_pride' ? recentConquered(S) : null };
  }
  if (f.halvard_fled || f.halvard_key || q.finale_siege) {
    return { path: 'saver', beat: 'siege', fewerWaves: !!f.halvard_key, secondGateShut: !!f.halvard_key, help: siegeHelp(S), captain: foeCaptain(S, 'vanaheim') };
  }
  return { path: 'saver', beat: 'halvard', talk: 'halvard_betray', ready: !!(f.fs_open && !f.rift_breaker) };
}

export function advanceSaver(G) {
  const S = (G && (G.S || (G.S = {}))) || {};
  const step = saverStep(S);
  if (step.beat === 'siege') {
    const q = (S.quests || {}).finale_siege || 0;
    if (q < 2) { setQuest(G, 'finale_siege', 2); return saverStep(S); }
    fallTheAlly(G);
    setQuest(G, 'finale_siege', 3);
    setQuest(G, 'finale_climb', 1);
    return saverStep(S);
  }
  if (step.beat === 'climb' || step.beat === 'warden') {
    const f = writeFlags(S);
    const plan = step.plan || climbPlan(S);
    const i = f.climb_at || 0;
    if (plan[i] === 'rift_warden') {
      f.warden_remembered = 1;
      setQuest(G, 'finale_climb', 3);
      setQuest(G, 'finale', 1);
    } else {
      f.climb_at = i + 1;
      if (plan[f.climb_at] === 'rift_warden') setQuest(G, 'finale_climb', 2);
    }
    return saverStep(S);
  }
  return step;
}
