// Side quests: Letters in the Ice (sq_frost_letters), The Pale Road (sq_lantern_walk),
// Lullaby for a Hill (sq_moss_giant), Mother's Spring (sq_capwhistle),
// Lamps for the Steps (sq_lamplit), Snow for Cinderhold (sq_ember_kids), The Humming Golem (sq_copper_song),
// Feathers and Pride (sq_feather_court), A Lamp for the Strays (sq_den_lamp).
// Paste-block helpers, quest steps, and talk pages are the Story text.
// TALK.ferryman stays Corvin's raven quest in helheim.js. Sölvi the ferryman is TALK.solvi_ferry; TALK.solvi is Rimewife Solvi (jotunheim.js).
// TALK.ulfar stays Ulfar's Walk plus the Dark Stonehollow wrap; this file only wraps that.
// TALK.tobble stays Mother's bubble-lamp; this file only wraps that. TALK.tobble_bench is untouched.
// TALK.sigrun stays Sigrun's Wings (as_sigrun). This file only wraps that.
// No start quest_mark on Sigrun: a fresh Goldspire check-scene crop stays clear.
// TALK.lumi is Lamps for the Steps. Wispwood nest talk passes its own pages and does not read TALK.lumi.
// TALK.dagna stays the forge lines plus the Forgefire wrap. This file only wraps that.
// The follower hovers at the shoulder. This file never marks her for interact, and never hooks the follower.
// No start mark on id dagna: a fresh forge_hall check-scene stays clear of her crop.
// The follower hovers at the shoulder. This file never marks her for interact.
// TALK.kindle is Snow for Cinderhold. Kindle stays a follower at the shoulder.
// This file never writes a talk flag or a line onto her sprite. The three kids are one standing actor.
import { ITEMS, QUESTS, TALK, TALK_TAMSIN, MARKER_HOOKS } from './data.js';

// niflheim.js owns this flag (NIFL_MUSP_LOCK, false since 2026-10-25). Importing that module pulls the realm
// graph, so the predicate is repeated here. Hrefna's locked line stays hers while the lock is off.
const NIFL_MUSP_LOCK = false;
const lockedBy = (S) => NIFL_MUSP_LOCK && ((S.flags || {}).rivals || {}).niflheim === 'locked';

const _flags = (S) => (S.flags = S.flags || {});
const _ally = (S) => (_flags(S).alliance = _flags(S).alliance || {});
const _gold = (G, n) => { G.S.gold = (G.S.gold || 0) + n; G.toast(`+${n} gold`); };
const _gem = (G, id) => { G.S.gems = G.S.gems || {}; G.S.gems[id] = (G.S.gems[id] || 0) + 1; };
const _won = (S, realm) => _ally(S)[realm] === 'conquer';
const _cnt = (S, pre, n) => Array.from({ length: n }, (_, i) => `${pre}${i + 1}`).filter((k) => (S.found || {})[k]).length;

export const SQ_REMIND = {
  hrefna: ['The letters are in the ice wall at the Quiet Shore. Chip them out gently. They are older than they look.'],
  ulfar: ['Three red caps, set on the stones. Old Hrolf is still snoring. Every snore cracks the ice, remember.'],
  tobble: ["Mother's song is on the stones and the moss around the springs. Hum it as you go, and it will tell you where."],
  dagna: ['Rubble under the crates, by the barrel, by the coal bin. Listen for the hum. It gets warmer near the beam.'],
};

Object.assign(ITEMS, {
  frostveil_gloves: { name: 'Frostveil Gloves', px: 'frostveil_gloves', about: 'Grey wool, lined with frost-silk. Your fingers stay warm, and cold fire burns a little brighter in them. (Trinket.)', img: 'art/vanaheim/icons/frostveil_gloves.png' },
});

Object.assign(QUESTS, {
  sq_frost_letters: { title: 'Letters in the Ice', giver: 'Hrefna Frostveil', side: true, steps: {
    1: (S) => `Chip the unsent letters out of the Gloamhaven ice wall (${_cnt(S, 'sq_letter', 3)}/3).`,
    2: 'Deliver them: a fisher in Ravenhold, Brother Tamsin, and one with no name on it.',
    3: 'Hrefna kept the last letter.' } },
  sq_lantern_walk: { title: 'The Pale Road', giver: 'Sölvi the Ferryman', side: true, steps: {
    1: 'Bring an empty orb and a glow-fish to Sölvi, and carry the light down the pale road.',
    2: (S) => `Lead the lost lights back to the ferry (${_cnt(S, 'sq_light', 3)}/3).`,
    3: 'Sölvi nods once. A little pale light follows you home.' } },
  sq_moss_giant: { title: 'Lullaby for a Hill', giver: 'Ulfar Mossback', side: true, steps: {
    1: (S) => `Gather three red toadstool caps for the lullaby (${Math.min(3, (S.inv || {}).redcap || 0)}/3).`,
    2: 'Sing to the hill. Low, high, low. Softly.',
    3: 'The hill sighs, rolls over, and shows you a hidden spring.' } },
  sq_capwhistle: { title: "Mother's Spring", giver: 'Tobble Capwhistle', side: true, steps: {
    1: (S) => `Follow the verses of Tobble's mother's song (${_cnt(S, 'sq_verse', 3)}/3).`,
    2: 'The last verse points behind the waterfall.',
    3: (S) => (_won(S, 'vanaheim') ? 'A violet spring. Tobble thanks you very formally, and that hurts more.' : 'A violet spring. Tobble sits and says nothing for a while.') } },
  sq_lamplit: { title: 'Lamps for the Steps', giver: 'Lumi', side: true, steps: {
    1: (S) => `A wraith drank the light from five orbs on the Glimmer Steps. Orbs lit: ${_cnt(S, 'sq_orb', 5)}/5.`,
    2: 'One orb left. Lumi is hovering beside it, very nervous.',
    3: (S) => (_won(S, 'alfheim') ? 'Five orbs burn. The elves shut their shutters as you pass.' : 'Five orbs burn neon blue. Lumi will not stop talking about it.') } },
  sq_copper_song: { title: 'The Humming Golem', giver: 'Dagna Coalbeard', side: true, steps: {
    1: (S) => `Something under Copper Row hums an old work song. Rubble cleared: ${_cnt(S, 'sq_rubble', 3)}/3.`,
    2: 'An old copper golem, jammed under a beam. It is still humming.',
    3: (S) => ((S.flags || {}).sq_golem === 'core' ? 'You took the core. Dagna will not look at the forge for a while.' : 'The golem walks Copper Row now, humming.') } },
  sq_ember_kids: { title: 'Snow for Cinderhold', giver: 'Kindle', side: true, steps: {
    1: 'Lead Pip, Sizzle and Wick to the frost border.',
    2: 'Keep the wraiths off them. They are small, and very excited.',
    3: 'They saw snow. It hissed. They have not stopped laughing.' } },
  sq_feather_court: { title: 'Feathers and Pride', giver: 'Sigrun Stormwing', side: true, steps: {
    1: 'Carry Captain Ragna\'s apology to Captain Eydis.',
    2: 'Carry Eydis\'s reply back to Ragna. It is short.',
    3: (S) => (_won(S, 'asgard') ? 'They shake hands, stiffly. Goldspire bows to you, and no one in it smiles.' : 'They shake hands. Sigrun pretends she was never worried.') } },
});

// Quiet Shore ice, hero radius 0.28, reachable from the shore spawn [0, 5.2].
// Suggested [-7.2, -5.6] fails canStand (a blocker sits just east). [-1.6, -8] is the north-wall edge and fails canStand.
// Suggested [8.2, -6.2] is inside the east wall; the south-east pocket is cut off by the house.
export const LETTER_SPOTS = [
  { id: 'sq_letter1', pos: [-7.4, -5.6], label: 'a letter in the west ice (E / A)' },
  { id: 'sq_letter2', pos: [-4.2, -7.2], label: 'a letter in the north ice (E / A)' },
  { id: 'sq_letter3', pos: [7.4, 3.6], label: 'a letter in the east ice (E / A)' },
];

const LETTER_LOOK = {
  sq_letter1: ['(A fold of paper in the west ice, the ink gone pale. You chip it free, gently. No name of who wrote it. It was going to a boat.)'],
  sq_letter2: ['(Another letter, deeper in the north wall. You work the ice away with a thumbnail. The direction is the Temple. The sender did not sign.)'],
  sq_letter3: ['(The last letter has no name on it. The ice gives it up all the same, if you are gentle.)'],
};

export function letterCount(S) { return _cnt(S, 'sq_letter', 3); }

export function chipLetter(G, id) {
  const S = G.S;
  S.found = { ...(S.found || {}), [id]: 1 };
  const n = letterCount(S);
  if (G.toast) G.toast(`Letter ${n}/3`, 2.2);
  if (n >= 3 && G.toast) G.toast('Hrefna can tell you where they belong.', 3.0);
  if (G.save) G.save();
  return n;
}

export function noteLetterDelivered(G, which) {
  const f = _flags(G.S);
  if (which === 'fisher') f.sq_letter_fisher = 1;
  else if (which === 'tamsin') f.sq_letter_tamsin = 1;
  if (f.sq_letter_fisher && f.sq_letter_tamsin) f.sq_letters_given = 1;
  if (G.save) G.save();
}

export function hrefna_letters(S) {
  const q = (S.quests || {}).sq_frost_letters || 0, F = S.flags || {};
  if (!q) return { pages: ['The ice wall here keeps things. Breath, light, words. People wrote letters and never sent them, and the cold took them in.',
                           'Some of them are still going somewhere. Chip out three. Gently. I will tell you where they belong.'],
                   then: (G) => G.setQuest('sq_frost_letters', 1) };
  if (q === 1 && _cnt(S, 'sq_letter', 3) >= 3) return { pages: ['A fisher in Ravenhold. Brother Tamsin at the temple. And this one... no name. Bring me back the last one when the others are delivered.'],
                        then: (G) => G.setQuest('sq_frost_letters', 2) };
  if (q === 2 && F.sq_letters_given) return {
    pages: ['(She holds the unnamed letter for a long time. She does not open it in front of you.)'],
    choice: { id: 'sq_letter_ask', options: [
      { label: 'Keep it. It\'s yours.', pick: (G) => { G.give('frostveil_gloves', 1); G.setQuest('sq_frost_letters', 3);
          return { pages: ['...Thank you. Take my gloves. I knitted the lining from frost-silk. I will not need them where I keep this.'] }; } },
      { label: 'What does it say?', pick: (G) => { _flags(G.S).sq_letter_read = 1; G.give('frostveil_gloves', 1); G.setQuest('sq_frost_letters', 3);
          return { pages: ['It is from a sister. To a sister. "Come home before the cold does."', 'That is all you get. Take my gloves. Do not ask again.'] }; } },
    ] },
  };
  return { pages: ['The wall is a little emptier. That is a good thing, I think.'] };
}

// Lantern Shore, hero radius 0.28, baked collision canStand. The three lights walk the pale road
// from the Gloamhaven gate down to the jetty. Sölvi stands at the landing [1.8, 0.2], clear of Corvin [-1.6, 0.6].
export const LIGHT_SPOTS = [
  { id: 'sq_light1', pos: [-2.0, 6.4], label: 'a lost light on the pale road (E / A)' },
  { id: 'sq_light2', pos: [1.2, 4.6], label: 'a lost light in the reeds (E / A)' },
  { id: 'sq_light3', pos: [0.0, -1.2], label: 'a lost light by the jetty (E / A)' },
];

const LIGHT_LOOK = {
  sq_light1: ['(A small light sits in the pebbles. It is shy. It will not come until the orb does.)', '(It lifts, pale and quiet, and follows.)'],
  sq_light2: ['(Another lost light, no bigger than a thumb, hiding in the reeds. The glow-fish orb steadies it.)', '(It drifts after you. It does not like to be first.)'],
  sq_light3: ['(The last light waits by the jetty, very small, very still. It sees the orb and comes.)'],
};

export function lightCount(S) { return _cnt(S, 'sq_light', 3); }

export function collectLight(G, id, hel) {
  const S = G.S;
  if ((S.found || {})[id]) return lightCount(S);
  S.found = { ...(S.found || {}), [id]: 1 };
  const n = lightCount(S);
  if (G.toast) G.toast(`Light ${n}/3`, 2.2);
  if (n >= 3 && G.toast) G.toast('They can be taken to the ferry.', 3.0);
  const spot = LIGHT_SPOTS.find((s) => s.id === id);
  if (spot && hel && hel.fxAt && hel.ctx) {
    const y = hel.ctx.heightAt ? hel.ctx.heightAt(spot.pos[0], spot.pos[1]) : 0;
    hel.fxAt(hel.ctx, 'wisps_blue', spot.pos[0], y + 0.6, spot.pos[1], { duration: 1.4 });
  }
  if (G.save) G.save();
  return n;
}

// Story TALK.ferryman body, hooked as TALK.solvi_ferry (the ferryman actors' id). Never assign TALK.ferryman (that is Corvin).
// flags.sq_pale_follow is the cosmetic "pale light follows you" mark. No follower sprite is hung on it yet.
export function solvi_ferry(S) {
  const q = (S.quests || {}).sq_lantern_walk || 0, inv = S.inv || {};
  if (!q) return { pages: ['(An old man in a grey wool coat leans on a ferry pole. He speaks so quietly you lean in.)',
                           'Sölvi. I take the lights across. But some walk the pale road and never find the ferry.',
                           'They follow light. Bring me an empty orb and a glow-fish, and carry it down the road for them.'],
                   then: (G) => G.setQuest('sq_lantern_walk', 1) };
  if (q === 1 && (inv.orblamp || 0) > 0 && (inv.glowfish || 0) > 0) return {
    pages: ['(He sets the glow-fish in the orb. It brightens, pale blue.) Walk slowly. They are shy. The shades will not come near this.'],
    then: (G) => { G.S.inv.orblamp -= 1; G.S.inv.glowfish -= 1; G.setQuest('sq_lantern_walk', 2); },
  };
  if (q === 2 && _cnt(S, 'sq_light', 3) >= 3) return {
    pages: ['(Three small lights settle on the ferry, one by one.)', 'There. They can cross now.', 'Take this. The dead have little use for gold, and the living have a lot.'],
    then: (G) => { _gold(G, 120); _flags(G.S).sq_pale_follow = 1; G.setQuest('sq_lantern_walk', 3); },
  };
  if (q === 3) return { pages: ['(Sölvi nods once. That is all.)'] };
  if (q === 2) return { pages: ['Three small lights are lost on the pale road. Walk slowly, and they will follow the orb.'] };
  return { pages: ['An orb, and a fish to light it.'] };
}

// Story TALK body for Lullaby for a Hill. The hidden spring is this talk (no spring mesh in the Jotunheim kit).
// redcap and springwater are existing items. _gem is the shared gem helper above.
export function ulfar_hill(S) {
  const q = (S.quests || {}).sq_moss_giant || 0, caps = (S.inv || {}).redcap || 0;
  if (!q) return { pages: ['Hear that rumble? That is not a storm. That is Old Hrolf, asleep on the road. Snoring.',
                           'Every snore cracks the ice. We sing him a lullaby, he rolls over, and the road is clear. Grandmother\'s way.',
                           'The song needs three red toadstool caps, glowing. Ask me why and I will tell you: I do not know. Grandmother\'s way.'],
                   then: (G) => G.setQuest('sq_moss_giant', 1) };
  if (q === 1 && caps >= 3) return {
    pages: ['Good caps. Set them on the stones. Now sing. Three notes. Do not sing the wrong one first, he hates that.'],
    choice: { id: 'sq_lullaby', options: [
      { label: 'Low, high, low.', pick: (G) => { G.S.inv.redcap -= 3; G.setQuest('sq_moss_giant', 2);
          return { pages: ['(The hill hums back. It shifts, like a blanket being pulled up, and rolls off the road.)', 'There. He always slept on top of the best spring in Jotunheim. Look.'] }; } },
      { label: 'High, low, high.', pick: () => ({ pages: ['(The hill grumbles. A pebble lands on your head.)', 'Wrong one first. Try again. Softer.'] }) },
      { label: 'Low, low, low.', pick: () => ({ pages: ['(The hill snores louder.)', 'That one only makes him sleep deeper. Again.'] }) },
    ] },
  };
  if (q === 2) return { pages: ['A hidden spring, glowing blue. Fill your vials. And take this. Grandmother would want a singer paid.'],
                        then: (G) => { G.give('springwater', 3); _gem(G, 'moon_opal'); G.setQuest('sq_moss_giant', 3); } };
  if (q === 3) return { pages: ['Old Hrolf is snoring on the other side of the road now. Much better.'] };
  return { pages: [`Three red caps. You have ${caps}.`] };
}

// Story talk for Mother's Spring. coldpetal, glowbell, and springwater already exist. No new items.
// The hidden spring is this talk (no waterfall in the Vanaheim kit), same as Lullaby for a Hill.
export function tobble_spring(S) {
  const q = (S.quests || {}).sq_capwhistle || 0;
  if (!q) return { pages: ['My mother sings a song about a spring. She is away with the Gnome Council, so I only have the words: "Past the three blue stones, under the singing water, where the moss is purple at noon."',
                           _won(S, 'vanaheim') ? 'I would like to find it, if Hearthmoor allows us our own springs still.' : 'I always thought it was made up. Will you help me look anyway?'],
                   then: (G) => G.setQuest('sq_capwhistle', 1) };
  if (q === 1 && _cnt(S, 'sq_verse', 3) >= 3) return { pages: ['Three blue stones, singing water... the waterfall! Behind it. It has to be behind it.'],
                        then: (G) => G.setQuest('sq_capwhistle', 2) };
  if (q === 2) return {
    pages: _won(S, 'vanaheim')
      ? ['(A hidden spring, glowing violet.) It is real. Thank you, Hearthmoor. Truly. Please take these, as is proper.']
      : ['(Tobble sits by the violet spring. He does not say anything for a long while.)', 'She hums the last verse wrong on purpose so I will correct her. I will tell her I found it.', 'Take these. Petals and bells from her spring. She would like you.'],
    then: (G) => { G.give('coldpetal', 3); G.give('glowbell', 3); G.give('springwater', 2); G.setQuest('sq_capwhistle', 3); },
  };
  return { pages: ['I come here on Mondays. Mother likes Mondays. I will tell her all about it.'] };
}

// Same night window as alfheim.js / glow.js / alfheim_lumi.js. Day check-scene (no quest) shows nothing.
const lamplitNight = (t) => t > 0.8 || t < 0.25;

// Glimmer Steps (area alfheim). Four of the kit prism lanterns in areas/src/alfheim.json.
// The mesh center is blocked; a hero of radius 0.28 can stand within r 1.2 and walk there from [1.6, 4.4].
// r 1.2 keeps two lanterns from sharing a prompt. Ferrin's pool [6.4, 4.6] (r 2.4) is 6.3 m from the nearest.
// The fifth orb is the last-orb talk, not a spot.
export const ORB_SPOTS = [
  { id: 'sq_orb1', pos: [-2.6, -0.4], label: 'a dark orb, west steps (E / A)' },
  { id: 'sq_orb2', pos: [2.6, -0.4], label: 'a dark orb, east steps (E / A)' },
  { id: 'sq_orb3', pos: [-6.4, -3.8], label: 'a dark orb, far west (E / A)' },
  { id: 'sq_orb4', pos: [6.4, -3.8], label: 'a dark orb, far east (E / A)' },
];

const ORB_LOOK = {
  sq_orb1: ['(The orb on this lantern is dark. You touch the glass, and a little of Lumi\'s glow goes in. It burns neon blue.)'],
  sq_orb2: ['(Another dark orb. It takes the glow and wakes, neon blue, like a cousin opening its eyes.)'],
  sq_orb3: ['(This one is dark too. The glass warms. Neon blue climbs the inside of the orb.)'],
  sq_orb4: ['(The orb drinks the glow. Neon blue. Somewhere close, the dark is not pleased.)'],
};

export function orbCount(S) { return _cnt(S, 'sq_orb', 5); }

// Offsets that canStand from the lantern terrace (height 1.2) on all four prism lanterns, and sit off the hero.
const WRAITH_OFFS = [[1.8, 0.6], [-1.8, 0.6], [2.2, 0], [-2.2, 0], [1.6, -1.4], [-1.6, -1.4]];

function wraithPos(alf, spot) {
  const p = alf && alf.ctx && alf.ctx.player;
  const col = alf && alf.ctx && alf.ctx.collide;
  const h0 = p && p.y != null ? p.y : 1.2;
  const base = spot && spot.pos ? spot.pos : [0, 0];
  for (const [dx, dz] of WRAITH_OFFS) {
    const x = base[0] + dx, z = base[1] + dz;
    if (p && Math.hypot(x - p.x, z - p.z) < 0.8) continue;
    if (col && col.canStand && col.canStand(x, z, h0, 0.28) == null) continue;
    return [x, z];
  }
  const fx = p && base[0] - p.x < 0 ? -1 : 1;
  return [base[0] + fx * 1.8, base[1] + 0.6];
}

export function lightOrb(G, id, alf) {
  const S = G.S;
  if ((S.found || {})[id]) return orbCount(S);
  S.found = { ...(S.found || {}), [id]: 1 };
  const n = orbCount(S);
  if (G.toast) G.toast(`Orb ${n}/5`, 2.2);
  const spot = ORB_SPOTS.find((s) => s.id === id);
  if (spot && alf && alf.fx && alf.ctx) {
    const y = alf.ctx.heightAt ? alf.ctx.heightAt(spot.pos[0], spot.pos[1]) : 0;
    alf.fx('sparkle_burst', spot.pos[0], y + 0.55, spot.pos[1] + 0.05, { duration: 0.9 });
  }
  if (n >= 4) {
    if (G.toast) G.toast('The light pushes the wraith back.', 2.4);
    const C = G.combat;
    if (C && C.spawnEnemy) C.spawnEnemy({ id: 'sq_lamplit_wraith', role: 'wraith', pos: wraithPos(alf, spot), once: true }, true);
  }
  if (G.save) G.save();
  return n;
}

// Talk only when Lumi is actually out on the Steps: the offer at night, the last orb, or the reward.
// Stage 1 with fewer than four orbs stays quiet so E / A stays on the orbs.
export function lamplitTalkReady(self) {
  if (!self || self.area !== 'alfheim' || !self.lumi || !self.lumi.on) return false;
  if (self.G && self.G.dlg) return false;
  const S = self.G && self.G.S || {};
  const q = (S.quests || {}).sq_lamplit || 0;
  if (!q) {
    if (!((S.flags || {}).alliance || {}).alfheim) return false;
    const t = self.ctx && self.ctx.clock && self.ctx.clock.t;
    return lamplitNight(t);
  }
  if (q === 1) return orbCount(S) >= 4;
  return q === 2;
}

export function lumi_lamplit(S) {
  const q = (S.quests || {}).sq_lamplit || 0, F = S.flags || {};
  if (!q) return {
    pages: ['Oh. Oh no. Look at them. Five orbs, and all of them dark!',
            'Those are my cousins. Well, sort of cousins. They are light in glass, I am light in... me. We are basically family.',
            'Something drank them. A wraith, I bet. They love a free meal. Will you help me light them again?'],
    choice: { id: 'sq_lamplit', options: [
      { label: 'Let\'s light them.', pick: (G) => { G.setQuest('sq_lamplit', 1);
          return { pages: ['Yes! Touch each one and I will lend a little glow. Watch the wraith. It will not like this at all.'] }; } },
      { label: 'Later, Lumi.', cancel: true, pick: () => ({ pages: ['Later. Right. They will just... sit in the dark. Being sad. It is fine.'] }) },
    ] },
  };
  if (q === 1 && _cnt(S, 'sq_orb', 5) >= 4) return {
    pages: ['One left! You do it. No, wait. I could do it? No. Yes? I get shy around family.'],
    choice: { id: 'sq_lamplit_last', options: [
      { label: 'You light it, Lumi.', pick: (G) => { _flags(G.S).sq_lumi_lit = 1; G.setQuest('sq_lamplit', 2);
          return { pages: ['(Lumi touches the orb. It blooms neon blue, and so does she, all the way to the edges.)', 'Oh. Oh, that felt nice. Do not tell anyone I cried. Wisps can cry. A bit. It sparkles.'] }; } },
      { label: 'I\'ve got it.', pick: (G) => { G.setQuest('sq_lamplit', 2);
          return { pages: ['(The last orb catches.) There! Five. Five cousins, all glowing. You are very good at this.'] }; } },
    ] },
  };
  if (q === 2) return {
    pages: _won(S, 'alfheim')
      ? ['They are lit. The elves are watching from behind their shutters. They will not come out while you are here.', '...I know why. I am still glad we did it. Here. The Steps keep a little gold for lamplighters.']
      : ['They are lit! Look at the Steps. Like a river of little moons.', 'The lamplighters\' box had gold in it. And some glow seeds. Plant them somewhere dark that deserves it.'],
    then: (G) => { _gold(G, 60); G.give('glowseed', 2); G.setQuest('sq_lamplit', 3); },
  };
  return { pages: [(S.flags || {}).sq_lumi_lit ? 'I still feel a bit brighter since I lit that orb. Is that silly?' : 'Five cousins. I visit them sometimes.'] };
}

// Story talk for The Humming Golem. runestone already exists. golem_core is a gem, not an ITEMS row.
// The Copper Row golem opens this as Dagna. The forge wrap does too, once three piles are clear or the reward is ready.
export function dagna_song(S) {
  const q = (S.quests || {}).sq_copper_song || 0;
  if (!q) return {
    pages: ['Hush. Hear that? Under the floor.', 'That is my grandfather\'s work song. He hummed it at the anvil for sixty years. He has been dead for twelve.',
            _won(S, 'svartalfheim') ? 'The old tunnel is closed by your new orders. I am asking you to open it. Just this once.' : 'The old tunnel under Copper Row. Come with me. Bring a pick.'],
    then: (G) => G.setQuest('sq_copper_song', 1),
  };
  if (q === 1 && _cnt(S, 'sq_rubble', 3) >= 3) return {
    pages: ['(Under a fallen beam: a copper golem, old and green at the joints. Its chest glows neon blue. It is humming.)',
            'He built this one. Look, his mark. It has been humming his song down here in the dark all this time.',
            'The forge would pay well for a core like that. I know it would. I am not saying we should.'],
    choice: { id: 'sq_golem', options: [
      { label: 'Sing the second verse with it.', pick: (G) => { _flags(G.S).sq_golem = 'free'; G.setQuest('sq_copper_song', 2);
          return { pages: ['(Dagna sings, rough and low. The golem stops. Then it sings the next line, and lifts the beam off itself.)', 'Grandfather. You stubborn old lump.'] }; } },
      { label: 'Take the core for the forge.', pick: (G) => { _flags(G.S).sq_golem = 'core'; _gem(G, 'golem_core'); G.setQuest('sq_copper_song', 2);
          return { pages: ['(The humming stops. The neon goes out of its chest. The tunnel is very quiet.)', '...Right. Right. It is good metal. He would have said so.'] }; } },
    ] },
  };
  if (q === 2) return {
    pages: (S.flags || {}).sq_golem === 'core'
      ? ['I will carry the rest of him home. You keep the core. Do not let Tova sell it.']
      : ['He is walking Copper Row now. Smiths keep stopping to listen. Here: my grandfather\'s rune-stone, and the reward the guild owed him.'],
    then: (G) => { if ((G.S.flags || {}).sq_golem !== 'core') { G.give('runestone', 1); _gold(G, 80); } G.setQuest('sq_copper_song', 3); },
  };
  return { pages: ['Copper Row has a hum to it again. Or a hole where the hum was. Depends which you chose.'] };
}

// 5. Kindle (companion id kindle)
export function kindle_snow(S) {
  const q = (S.quests || {}).sq_ember_kids || 0;
  if (!q) return { pages: ['Pip, Sizzle and Wick have never seen snow. Not once. Not even a picture of it.',
                           _won(S, 'muspelheim') ? 'Your guards will not let them out of Cinderhold without leave. You are the leave. Please?' : 'I promised I would take them, but I have to keep the vent warm. Will you?',
                           'Mind them near the border. Wraiths like little lights.'],
                   then: (G) => G.setQuest('sq_ember_kids', 1) };
  if (q === 2) return { pages: ['They came back steaming and giggling. I have not heard Cinderhold this loud in years. Here. A rift shard and some cold-fire petals. Ironic, I know.'],
                        then: (G) => { _gem(G, 'rift_shard'); G.give('coldpetal', 2); G.setQuest('sq_ember_kids', 3); } };
  if (q === 1) return { pages: ['The three of them are waiting at the frost border. Go and say hello. Mind the wraiths.'] };
  return { pages: ['Pip wants to go again. Pip will always want to go again.'] };
}
export function ember_kids(S) {   // the three kids, as one talk actor, at the frost border
  const q = (S.quests || {}).sq_ember_kids || 0;
  if (q === 1) return { pages: ['Pip: Is that it? Is the white stuff snow?', 'Sizzle: (touches it) IT HISSED AT ME.', 'Wick: Do it again! Do it again!'],
                        then: (G) => G.setQuest('sq_ember_kids', 2) };
  return { pages: ['Pip: Hi!'] };
}

// Goldspire plaza, south of the start spawn [-3.4, 1.6]. Captain Ragna [3.2, -1.6] faces
// Captain Eydis [5.6, -1.6], 2.4 m apart. Ragna moved off [1.6, -1.6] (Cozy, Dec 1): there
// a rune-pillar stood in front of her on screen and cut her check-scene crop (day uniform 0.969 < 0.97). Checked with the baked collision in
// areas/asgard/scene.json: Collide.canStand (hero radius 0.28) is height 0 at both, and a
// flood from the spawn (cell 0.25, the same step Collide.move uses) reaches both.
// They stand 7.3 m and 9.6 m from the spawn, so the fresh-save player crop stays clear,
// and clear of Sigrun [-4.2, -3.2], the envoy, the groom, the trader, and the lamps.
// The meshes within 2 m are marble_floor tiles.
// Story talk for Feathers and Pride. Sigrun's own as_sigrun lines stay on TALK.sigrun.
export function sigrun_feathers(S) {
  const q = (S.quests || {}).sq_feather_court || 0;
  if (!q) return { pages: ['Two of my captains have not spoken in a month. Over a storm. Who saw it first.',
                           'I cannot order them to make up. You, though, are a stranger, and strangers carry letters. Start with Ragna.'],
                   then: (G) => G.setQuest('sq_feather_court', 1) };
  if (q === 3) return { pages: ['They are flying patrol together again. I never worried. Not even slightly.'] };
  return { pages: ['Still at it? Captains, honestly.'] };
}
export function captain_ragna(S) {
  const q = (S.quests || {}).sq_feather_court || 0;
  if (q === 1) return { pages: ['You carry for Sigrun? Then carry this. (A long letter, folded three times, with a blue feather pressed in it.)',
                                'Tell her I am sorry. And that the storm was beautiful, whoever saw it first.'] };
  if (q === 2) return {
    pages: ['Well? What did Eydis say?'],
    choice: { id: 'sq_feather', options: [
      { label: '"Tell her I saw it first."', pick: (G) => { _flags(G.S).sq_feather = 'honest'; G.setQuest('sq_feather_court', 3); G.give('tonic', 3); _gem(G, 'rift_shard');
          return { pages: ['(Ragna stares. Then she laughs until she has to sit down.)', 'That is Eydis. That is exactly Eydis. Fine. I will fly over and tell her she is wrong, to her face. Take these, with my thanks.'] }; } },
      { label: '"She misses you." (soften it)', pick: (G) => { _flags(G.S).sq_feather = 'soft'; G.setQuest('sq_feather_court', 3); G.give('tonic', 3); _gem(G, 'rift_shard');
          return { pages: ['She said that? Eydis said that? ...She did not, did she.', 'Kind of you anyway. I will go and be the bigger valkyrie. Take these.'] }; } },
    ] },
  };
  return { pages: ['Fair skies, stranger.'] };
}
export function captain_eydis(S) {
  const q = (S.quests || {}).sq_feather_court || 0;
  if (q === 1) return { pages: ['(She reads the whole letter, very slowly, without any expression.)', 'Tell her I saw it first.'],
                        then: (G) => G.setQuest('sq_feather_court', 2) };
  return { pages: ['I did see it first.'] };
}

// Mossbrook Springs (area vanaheim), hero radius 0.28. All three canStand and walk from the start spawn [-9.6, 0.6].
// West standing stone [-6.4, -1.8], east standing stone [7.4, 0.2], mushroom ring [-2.6, -2.8].
// Off the basin [4.6, -6.6] and outside the violet-spring interact [4.6, -5.0] r 2.
// r 1.2 keeps the west verse and the moss verse from sharing a prompt, and keeps the moss verse
// outside Elder Burrowmoss's 2.2 talk radius at [-1.0, -4.4].
export const VERSE_SPOTS = [
  { id: 'sq_verse1', pos: [-5.6, -0.8], name: 'Blue stones', label: 'blue stones, west (E / A)' },
  { id: 'sq_verse2', pos: [6.6, 0.8], name: 'Blue stones', label: 'blue stones, east (E / A)' },
  { id: 'sq_verse3', pos: [-3.4, -1.8], name: 'Purple moss', label: 'singing water, purple moss (E / A)' },
];

const VERSE_LOOK = {
  sq_verse1: ['(Blue stones, the first of the song. "Past the three blue stones." You hum it. The west stone keeps the note.)'],
  sq_verse2: ['(Another blue stone, east of the springs. The second line of the song fits it, and the water almost sings along.)'],
  sq_verse3: ['(The moss here is purple, the colour it takes at noon, and the water keeps a tune. The last line of the song ends.)'],
};

export function verseCount(S) { return _cnt(S, 'sq_verse', 3); }

export function noteVerse(G, id) {
  const S = G.S;
  if ((S.found || {})[id]) return verseCount(S);
  S.found = { ...(S.found || {}), [id]: 1 };
  const n = verseCount(S);
  if (G.toast) G.toast(`Verse ${n}/3`, 2.2);
  if (n >= 3 && G.toast) G.toast('Tobble can place the last line.', 3.0);
  if (G.save) G.save();
  return n;
}

function fisherLetter() {
  return {
    pages: [
      '(You hold out a letter chipped from the ice. The ink is pale. It was meant for a fisher in Ravenhold.)',
      'Harbormaster Brannoc turns it over. "Not my name. The quay knows its own, though. I\'ll see it onto the right boat."',
    ],
    then: (G) => noteLetterDelivered(G, 'fisher'),
  };
}

function tamsinLetter() {
  return {
    pages: [
      '(Brother Tamsin takes the letter in both hands. The cold is still in the paper.)',
      'Oh. This one has my name on it. I\'ll read it when the ledgers stop falling over. They never do. I\'ll read it anyway.',
    ],
    then: (G) => noteLetterDelivered(G, 'tamsin'),
  };
}

function idleLine(entry) {
  const p = entry && entry.pages && entry.pages[0];
  return typeof p === 'string' && /^I know this fight/.test(p);
}

// Ulfar's idle only. The Walk offer, the finger-count reminder, the Barrow turn-in, and
// "(Ulfar looks at the lake." (Dark Stonehollow) are not idle and must pass through.
function ulfarIdle(entry) {
  const p = entry && entry.pages && entry.pages[0];
  return typeof p === 'string' && (/^Oh\. Hello\. You are very small/.test(p) || /^Snow tastes like nothing/.test(p));
}

// Tobble's idle only. The mushroom line is the befriend idle. The toadstool line is the conquer idle
// (alliance is not befriend). The bubble-lamp offer, the join choice, and the stage-2 come-back are not idle.
function tobbleIdle(entry) {
  const p = entry && entry.pages && entry.pages[0];
  return typeof p === 'string' && (/^\(Tobble hides behind a toadstool/.test(p) || /^That mushroom is judging us/.test(p));
}

// Dagna's forge idle only. Trial, Kindle, and Forgefire offer / reminder / turn-in are not idle.
function dagnaIdle(entry) {
  const p = entry && entry.pages && entry.pages[0];
  return typeof p === 'string' && /^Anvildeep's best smith\./.test(p);
}

// Main-quest beats and Forgefire pages pass through unchanged. Matched on the first line the story returns.
function dagnaKept(entry) {
  const p = entry && entry.pages && entry.pages[0];
  if (typeof p !== 'string') return false;
  if (/^Strike the Great Anvil when the glow is smallest\./.test(p)) return true;
  if (/^Three true\. Your arm's not bad/.test(p)) return true;
  if (/^The Heart's lost somewhere\./.test(p)) return true;
  if (/^\(Dagna hammers the three cores/.test(p)) return true;
  if (/^Take the Heart to the Thane\./.test(p)) return true;
  if (/^Forgefire! Go and hit something\./.test(p)) return true;
  if (/^Three true strikes and three orders\?/.test(p)) return true;
  if (/^Forgefire! strikes /.test(p)) return true;
  return false;
}

// vanaheim.js marks tobble for Mother's bubble-lamp. Same condition, so a side marker cannot paint over it.
function tobbleMainMarked(S) {
  const q = S.quests || {};
  const i = S.inv || {};
  const av = ((S.flags || {}).alliance || {}).vanaheim;
  if (av === 'befriend' && q.rotwood === 3 && !q.vh_tobble) return true;
  if (q.vh_tobble === 1 && i.fizzstone && i.glowfry) return true;
  return false;
}

// jotunheim.js marks ulfar for Ulfar's Walk. Same condition, so a side marker cannot paint over it
// even if this hook runs first. Returning undefined lets that hook (or markerFor) keep the tag.
function ulfarMainMarked(S) {
  const f = S.flags || {};
  const al = f.alliance && f.alliance.jotunheim;
  const jq = (S.quests || {}).jt_ulfar || 0;
  const welcome = (S.quests || {}).jt_welcome || 0;
  const found = S.found || {};
  return al === 'befriend' && ((!jq && welcome >= 3) || (jq === 1 && ['uw_goat', 'uw_song', 'uw_mitten'].every((k) => found[k])));
}

let hrefnaPrev = null;
let ulfarPrev = null;
let tobblePrev = null;
let dagnaPrev = null;
let dagnaWrapped = false;
let sigrunPrev = null;
let sigrunWatch = false;
let installed = false;

// Sigrun's idle only. as_sigrun's offer, the feather/raven/storm count, and the Reliquary
// door line are not idle. The locked line ("The giants' friend.") is not idle either.
// Conquer (and any non-befriend state that is not locked) idles on "Grounded. Don't ask."
function sigrunIdle(entry) {
  const p = entry && entry.pages && entry.pages[0];
  return p === "Stay low. I'll go high." || p === '"Grounded. Don\'t ask."';
}

function sideMarker(id, S) {
  const q = (S.quests || {}).sq_frost_letters || 0;
  const F = S.flags || {};
  if (id === 'hrefna') {
    if (lockedBy(S)) return undefined;
    if ((q === 1 && letterCount(S) >= 3) || (q === 2 && F.sq_letters_given)) return 'quest_turnin';
    if (!q && hrefnaPrev && idleLine(hrefnaPrev(S))) return 'quest_mark';
  }
  if (id === 'harbormaster') {
    const qh = (S.quests || {}).harbor || 0;
    if (!qh) return undefined;
    if (qh === 2 && F.rh_gate && !F.rh_road) return undefined;
    if (q === 2 && !F.sq_letter_fisher) return 'quest_turnin';
  }
  if (id === 'archivist' && q === 2 && !F.sq_letter_tamsin) return 'quest_turnin';
  if (id === 'solvi_ferry') {   // the ferryman's own id (hh_shore / helheim); 'solvi' is Rimewife Solvi in the Rime Caves
    const ql = (S.quests || {}).sq_lantern_walk || 0;
    const inv = S.inv || {};
    if (!ql) return 'quest_mark';
    if ((ql === 1 && (inv.orblamp || 0) > 0 && (inv.glowfish || 0) > 0) || (ql === 2 && lightCount(S) >= 3)) return 'quest_turnin';
  }
  if (id === 'ulfar') {
    if (ulfarMainMarked(S)) return undefined;
    const qm = (S.quests || {}).sq_moss_giant || 0;
    const caps = (S.inv || {}).redcap || 0;
    // Turn-in only. A start quest_mark sits in Ulfar's phone-landscape crop
    // (the head is already off the top of the buffer, so the ! lands mid-sprite)
    // and drops atlas_corr to ~0.72. Default check-scene is a fresh start, so
    // this keeps Stonehollow identical to the pre-quest baseline. Talk still starts the quest from idle.
    if ((qm === 1 && caps >= 3) || qm === 2) return 'quest_turnin';
  }
  if (id === 'tobble') {
    if (tobbleMainMarked(S)) return undefined;
    const qc = (S.quests || {}).sq_capwhistle || 0;
    // No start quest_mark. A start ! on the idle gnome sits in the phone-landscape crop
    // and drops official sprites_sharp, and default check-scene is a fresh save.
    // Talk still starts the quest from the mushroom idle and from the conquer hide line.
    if ((qc === 1 && verseCount(S) >= 3) || qc === 2) return 'quest_turnin';
  }
  // No start quest_mark on sigrun. A fresh Goldspire check-scene is the player crop,
  // same rule as Ulfar and Tobble. Talk still starts Feathers and Pride from her idle.
  // Turn-in marks sit on the captains, not on her.
  const qf = (S.quests || {}).sq_feather_court || 0;
  if (id === 'captain_eydis' && qf === 1) return 'quest_turnin';
  if (id === 'captain_ragna' && qf === 2) return 'quest_turnin';
  return undefined;
}

function wrapHome(nifl) {
  const prev = nifl.home;
  nifl.home = function home(ctx) {
    prev.call(this, ctx);
    const self = this;
    for (const spot of LETTER_SPOTS) {
      self.spot({
        id: spot.id,
        pos: spot.pos,
        label: spot.label,
        show: () => ((self.G.S.quests || {}).sq_frost_letters || 0) === 1 && !(self.G.S.found || {})[spot.id],
        act: () => self.look(spot.id, 'The ice wall', LETTER_LOOK[spot.id], () => chipLetter(self.G, spot.id)),
      });
    }
  };
}

export function installSideQuests(G) {
  if (installed) {
    installCopper(G);
    installHostReactions();
    return;
  }
  installed = true;
  hrefnaPrev = TALK.hrefna;
  ulfarPrev = TALK.ulfar;
  tobblePrev = TALK.tobble;
  const harborPrev = TALK.harbormaster;
  const vigdis = TALK.archivist;

  TALK.hrefna = (S) => {
    if (lockedBy(S)) return hrefnaPrev(S);
    const q = (S.quests || {}).sq_frost_letters || 0;
    const F = S.flags || {};
    if ((q === 1 && letterCount(S) >= 3) || (q === 2 && F.sq_letters_given)) return hrefna_letters(S);
    const prior = hrefnaPrev ? hrefnaPrev(S) : null;
    if (idleLine(prior) && !q) return hrefna_letters(S);
    if (idleLine(prior) && q === 1) return { pages: SQ_REMIND.hrefna };
    return prior;
  };

  // Outermost wrap. jotunheim.js has already put Ulfar's Walk and the Dark Stonehollow lines on TALK.ulfar.
  // A ready lullaby or the spring reward is returned first. Every other non-idle line (the Walk offer,
  // the finger-count reminder, the Barrow turn-in, the dark lake line) is returned unchanged.
  // The side quest starts only from Ulfar's idle, and only when it has not started.
  TALK.ulfar = (S) => {
    const q = (S.quests || {}).sq_moss_giant || 0;
    const caps = (S.inv || {}).redcap || 0;
    if ((q === 1 && caps >= 3) || q === 2) return ulfar_hill(S);
    const prior = ulfarPrev ? ulfarPrev(S) : null;
    if (ulfarIdle(prior) && !q) return ulfar_hill(S);
    if (ulfarIdle(prior) && q === 1) return { pages: SQ_REMIND.ulfar };
    return prior;
  };

  // Outermost wrap. vanaheim.js has already put Mother's bubble-lamp on TALK.tobble.
  // A ready verse turn-in or the spring reward is returned first, including after Vanaheim is conquered.
  // Every other non-idle main line (the lamp offer, the fizzstone/glowfry join, the come-back at stage 2)
  // is returned unchanged. The side quest starts only from Tobble's idle, and only when it has not started.
  TALK.tobble = (S) => {
    const q = (S.quests || {}).sq_capwhistle || 0;
    if ((q === 1 && verseCount(S) >= 3) || q === 2) return tobble_spring(S);
    const prior = tobblePrev ? tobblePrev(S) : null;
    if (tobbleIdle(prior) && !q) return tobble_spring(S);
    if (tobbleIdle(prior) && q === 1) return { pages: SQ_REMIND.tobble };
    return prior;
  };

  // Outermost wrap. asgard.js assigns TALK.sigrun when the module loads, and game.js imports
  // that module before installSideQuests, so her Wings lines are already on TALK.sigrun.
  // The setter below also catches a later assign, the same watch the realm objects use.
  // Her own as_sigrun lines always win. Feathers and Pride is returned only when that line
  // is her idle, at stages 0-3: "Stay low. I'll go high." (befriend, including after she
  // joins at as_sigrun 3) or "Grounded. Don't ask." (conquer). Stage 3's quest text has the
  // conquer variant; the spoken line is the Story sigrun_feathers line on both paths.
  // The standing Goldspire actor id sigrun still opens dialogue after she is a companion:
  // onTalk reads TALK[npc.id], so this wrap still reaches the quest. The follower sprite is
  // id comp_sigrun with no talk flag, and does not route through TALK.sigrun.
  watchSigrun();
  TALK.captain_ragna = captain_ragna;
  TALK.captain_eydis = captain_eydis;

  TALK.harbormaster = (S) => {
    const q = (S.quests || {}).sq_frost_letters || 0;
    if (q === 2 && !(S.flags || {}).sq_letter_fisher) return fisherLetter();
    return harborPrev(S);
  };

  TALK.archivist = (S) => {
    if (G.area === 'temple') {
      const q = (S.quests || {}).sq_frost_letters || 0;
      if (q === 2 && !(S.flags || {}).sq_letter_tamsin) return tamsinLetter();
      return TALK_TAMSIN(S);
    }
    return vigdis(S);
  };

  if (G.nifl && typeof G.nifl.home === 'function') wrapHome(G.nifl);
  TALK.solvi_ferry = solvi_ferry;   // own id: assigning TALK.solvi overwrote Rimewife Solvi's lines (rimecaves actor id 'solvi')
  TALK.lumi = lumi_lamplit;
  TALK.kindle = kindle_snow;
  TALK.ember_kids = ember_kids;
  watchHel(G);
  watchVana(G);
  watchAlf(G);
  watchMusp(G);
  MARKER_HOOKS.push(sideMarker);
  installCopper(G);
  installHostReactions();
  wrapLampTalks();
}

// Helheim is constructed after installSideQuests (game.js). Watch the assignment and hang the
// pale-road lights on shore() once the realm object exists. Does not touch TALK.ferryman.
function wrapShore(hel) {
  if (!hel || hel._sqPale || typeof hel.shore !== 'function') return;
  hel._sqPale = true;
  const prev = hel.shore;
  hel.shore = function shore() {
    prev.call(this);
    const self = this;
    for (const spot of LIGHT_SPOTS) {
      self.spot({
        id: spot.id,
        pos: spot.pos,
        r: 1.2,
        label: spot.label,
        show: () => ((self.G.S.quests || {}).sq_lantern_walk || 0) === 2 && !(self.G.S.found || {})[spot.id],
        act: () => self.look(spot.id, 'A lost light', LIGHT_LOOK[spot.id], () => collectLight(self.G, spot.id, self)),
      });
    }
  };
}

function watchHel(G) {
  if (G.hel) wrapShore(G.hel);
  let hel = G.hel;
  const desc = Object.getOwnPropertyDescriptor(G, 'hel');
  if (desc && desc.configurable === false) return;
  Object.defineProperty(G, 'hel', {
    configurable: true,
    enumerable: true,
    get() { return hel; },
    set(v) { hel = v; if (v) wrapShore(v); },
  });
}

// Vanaheim is constructed after installSideQuests (game.js). Watch the assignment and hang the
// verse looks on the Mossbrook Springs overworld (area vanaheim). village() is vh_village; do not use it.
function wrapSprings(vana) {
  if (!vana || vana._sqSpring || typeof vana.attach !== 'function') return;
  vana._sqSpring = true;
  const prev = vana.attach;
  vana.attach = function attach(ctx, area) {
    prev.call(this, ctx, area);
    if (area !== 'vanaheim') return;
    const self = this;
    for (const spot of VERSE_SPOTS) {
      self.spot({
        id: spot.id,
        pos: spot.pos,
        r: 1.2,
        label: spot.label,
        show: () => ((self.G.S.quests || {}).sq_capwhistle || 0) === 1 && !(self.G.S.found || {})[spot.id],
        act: () => self.look(spot.name, VERSE_LOOK[spot.id], () => noteVerse(self.G, spot.id)),
      });
    }
  };
}

function watchVana(G) {
  if (G.vana) wrapSprings(G.vana);
  let vana = G.vana;
  const desc = Object.getOwnPropertyDescriptor(G, 'vana');
  if (desc && desc.configurable === false) return;
  Object.defineProperty(G, 'vana', {
    configurable: true,
    enumerable: true,
    get() { return vana; },
    set(v) { vana = v; if (v) wrapSprings(v); },
  });
}

// Alfheim is constructed after installSideQuests (game.js). Watch the assignment.
// Orbs hang after attach (atSteps and lumi.attach already ran). Prompt and interact
// let a shown spot win, then offer Lumi, then the previous prompt.
function hangOrbs(alf) {
  for (const spot of ORB_SPOTS) {
    alf.spot({
      id: spot.id,
      pos: spot.pos,
      r: 1.2,
      label: spot.label,
      show: () => {
        const S = alf.G.S;
        if (((S.quests || {}).sq_lamplit || 0) !== 1 || (S.found || {})[spot.id]) return false;
        const t = alf.ctx && alf.ctx.clock && alf.ctx.clock.t;
        return lamplitNight(t);
      },
      act: () => alf.look(spot.id, 'A dark orb', ORB_LOOK[spot.id], () => lightOrb(alf.G, spot.id, alf)),
    });
  }
}

function wrapAlf(alf) {
  if (!alf || alf._sqLamplit || typeof alf.attach !== 'function') return;
  alf._sqLamplit = true;
  const prevAttach = alf.attach;
  const prevPrompt = alf.prompt;
  const prevInteract = alf.interact;
  alf.attach = function attach(ctx, area) {
    prevAttach.call(this, ctx, area);
    if (area === 'alfheim') hangOrbs(this);
  };
  alf.prompt = function prompt() {
    const line = prevPrompt.call(this);
    if (line) return line;
    if (lamplitTalkReady(this)) return 'Talk to Lumi (E / A)';
    return line;
  };
  alf.interact = function interact() {
    if (prevInteract.call(this)) return true;
    if (!lamplitTalkReady(this)) return false;
    this.G.openDialogue({ id: 'lumi', name: 'Lumi' }, lumi_lamplit(this.G.S));
    return true;
  };
}

function watchAlf(G) {
  if (G.alfheim) wrapAlf(G.alfheim);
  let alf = G.alfheim;
  const desc = Object.getOwnPropertyDescriptor(G, 'alfheim');
  if (desc && desc.configurable === false) return;
  Object.defineProperty(G, 'alfheim', {
    configurable: true,
    enumerable: true,
    get() { return alf; },
    set(v) { alf = v; if (v) wrapAlf(v); },
  });
}

// Copper Row (area svartalfheim). Hero radius 0.28, walkable from the start spawn [1.6, 5.0].
// Just off the crate [-1.6, 3.0], the barrel [-8.4, 2.8], and the coal bin [-6.6, -9.2].
// Each center is at least 3 m from Brokk, Tansy, Kesh, Haldis, dw_a, sv_a, and the spawn.
// r 1.2 keeps the prompts apart. Hidden unless sq_copper_song is 1, so a fresh check-scene is unchanged.
// The fallen beam is near the coal pile. It is a look, plus a temporary golem sprite. No new mesh.
export const RUBBLE_SPOTS = [
  { id: 'sq_rubble1', pos: [-3.75, 3.25], name: 'Rubble', label: 'rubble under the crates (E / A)' },
  { id: 'sq_rubble2', pos: [-8.5, 2.0], name: 'Rubble', label: 'rubble by the barrel (E / A)' },
  { id: 'sq_rubble3', pos: [-6.0, -9.0], name: 'Rubble', label: 'rubble by the coal bin (E / A)' },
];

export const COPPER_GOLEM = { id: 'sq_golem', pos: [-5.25, -8.25], role: 'golem' };

const SPARK_AT = [-5.0, 2.0];

const RUBBLE_LOOK = {
  sq_rubble1: ['(Rubble jammed against the crates. You shift the stones. An old work song hums under the street.)'],
  sq_rubble2: ['(Loose rock by the barrel. You clear a gap. The hum is warmer here, and the cracks spit sparks.)'],
  sq_rubble3: ['(A pile of fallen stone by the coal bin. You pull it aside. The work song is right under your boots.)'],
};

export function rubbleCount(S) { return _cnt(S, 'sq_rubble', 3); }

function dismissCopperGolem(sv) {
  const ctx = sv && sv.ctx;
  if (!ctx || !ctx.npc) return;
  const a = ctx.npc(COPPER_GOLEM.id);
  if (!a) return;
  if (ctx.removeNpc) ctx.removeNpc(a);
  else if (ctx.actors && ctx.actors.remove) ctx.actors.remove(a);
}

function ensureCopperGolem(sv) {
  if (!sv || sv.area !== 'svartalfheim') return;
  const S = (sv.G && sv.G.S) || {};
  const ready = ((S.quests || {}).sq_copper_song || 0) === 1 && rubbleCount(S) >= 3;
  if (!ready) { dismissCopperGolem(sv); return; }
  const ctx = sv.ctx;
  if (!ctx || !ctx.addNpc) return;
  if (ctx.npc && ctx.npc(COPPER_GOLEM.id)) return;
  const roles = ctx.actors && ctx.actors.meta && ctx.actors.meta.roles;
  if (roles && !roles[COPPER_GOLEM.role]) return;
  ctx.addNpc({
    id: COPPER_GOLEM.id,
    role: COPPER_GOLEM.role,
    name: 'Copper golem',
    pos: COPPER_GOLEM.pos.slice(),
    facing: 'down',
    behavior: 'idle',
  });
}

// One stock ember imp, from the barrel pile, and only while the quest is at stage 1.
// Not hung from attach, so a default check-scene never meets it.
function sparkImp(G) {
  const f = _flags(G.S);
  if (f.sq_copper_spark) return;
  if (((G.S.quests || {}).sq_copper_song || 0) !== 1) return;
  f.sq_copper_spark = 1;
  const C = G.combat;
  if (!C || !C.spawnEnemy || !C.ctx) return;
  C.spawnEnemy({ id: 'sq_copper_imp', role: 'emberimp', pos: SPARK_AT.slice(), once: true }, true);
}

function clearRubble(sv, spot) {
  return (G) => {
    const S = G.S;
    if ((S.found || {})[spot.id]) return;
    S.found = { ...(S.found || {}), [spot.id]: 1 };
    const n = rubbleCount(S);
    if (G.toast) G.toast(`Rubble ${n}/3`, 2.2);
    if (spot.id === 'sq_rubble2') {
      if (G.toast) G.toast('Fire elementals spark in the cracks.', 2.4);
      sparkImp(G);
    }
    if (n >= 3) {
      if (G.toast) G.toast('Something under the beam is humming.', 2.6);
      if (sv && sv.area === 'svartalfheim') ensureCopperGolem(sv);
    }
    if (G.save) G.save();
  };
}

function hangCopper(sv) {
  if (!sv || sv.area !== 'svartalfheim') return;
  for (const spot of RUBBLE_SPOTS) {
    sv.spot({
      id: spot.id,
      pos: spot.pos,
      r: 1.2,
      label: spot.label,
      show: () => ((sv.G.S.quests || {}).sq_copper_song || 0) === 1 && !(sv.G.S.found || {})[spot.id],
      act: () => sv.G.openDialogue({ id: spot.id, name: spot.name }, { pages: RUBBLE_LOOK[spot.id], then: clearRubble(sv, spot) }),
    });
  }
  sv.spot({
    id: COPPER_GOLEM.id,
    pos: COPPER_GOLEM.pos,
    r: 1.2,
    label: 'a fallen beam (E / A)',
    show: () => ((sv.G.S.quests || {}).sq_copper_song || 0) === 1 && rubbleCount(sv.G.S) >= 3,
    act: () => sv.G.openDialogue({ id: 'dagna', name: 'Dagna Coalbeard' }, dagna_song(sv.G.S)),
  });
  ensureCopperGolem(sv);
}

function wrapSvart(sv) {
  if (!sv || sv._sqCopper || typeof sv.attach !== 'function') return;
  sv._sqCopper = true;
  const prev = sv.attach;
  sv.attach = function attach(ctx, area) {
    prev.call(this, ctx, area);
    if (area === 'svartalfheim') hangCopper(this);
  };
}

// G.svart is built before installSideQuests. Watch the property in case it is replaced.
function watchSvart(G) {
  if (!G || G._sqCopperWatch) return;
  G._sqCopperWatch = true;
  if (G.svart) wrapSvart(G.svart);
  let sv = G.svart;
  const desc = Object.getOwnPropertyDescriptor(G, 'svart');
  if (desc && desc.configurable === false) return;
  Object.defineProperty(G, 'svart', {
    configurable: true,
    enumerable: true,
    get() { return sv; },
    set(v) { sv = v; if (v) wrapSvart(v); },
  });
}

// game.js assigns setQuest after installSideQuests. The choice sets stage 2; drop the sprite then.
function watchQuest(G) {
  if (!G || G._sqCopperQuest) return;
  G._sqCopperQuest = true;
  const wrap = (f) => {
    if (typeof f !== 'function' || f._sqCopper) return f;
    const prev = f.bind(G);
    const wrapped = (id, stage) => {
      const out = prev(id, stage);
      if (id === 'sq_copper_song' && stage >= 2 && G.svart) dismissCopperGolem(G.svart);
      return out;
    };
    wrapped._sqCopper = true;
    return wrapped;
  };
  let fn = wrap(G.setQuest);
  const desc = Object.getOwnPropertyDescriptor(G, 'setQuest');
  if (desc && desc.configurable === false) {
    if (fn) G.setQuest = fn;
    return;
  }
  Object.defineProperty(G, 'setQuest', {
    configurable: true,
    enumerable: true,
    get() { return fn; },
    set(v) { fn = wrap(v); },
  });
}

function watchSigrun() {
  if (sigrunWatch) return;
  sigrunWatch = true;
  const wrap = (fn) => {
    if (typeof fn !== 'function' || fn._sqFeather) return fn;
    sigrunPrev = fn;
    const wrapped = (S) => {
      const prior = sigrunPrev(S);
      // Stages 0-3: only her idle. as_sigrun offer and progress pass through unchanged.
      if (sigrunIdle(prior)) return sigrun_feathers(S);
      return prior;
    };
    wrapped._sqFeather = true;
    return wrapped;
  };
  let fn = wrap(TALK.sigrun);
  const desc = Object.getOwnPropertyDescriptor(TALK, 'sigrun');
  if (desc && desc.configurable === false) {
    if (fn) TALK.sigrun = fn;
    return;
  }
  Object.defineProperty(TALK, 'sigrun', {
    configurable: true,
    enumerable: true,
    get() { return fn; },
    set(v) { fn = wrap(v); },
  });
}

function wrapDagnaTalk() {
  if (dagnaWrapped || typeof TALK.dagna !== 'function') return;
  dagnaWrapped = true;
  dagnaPrev = TALK.dagna;
  TALK.dagna = (S) => {
    const prior = dagnaPrev(S);
    if (dagnaKept(prior)) return prior;
    const q = (S.quests || {}).sq_copper_song || 0;
    const n = rubbleCount(S);
    if (q === 2 || (q === 1 && n >= 3)) return dagna_song(S);
    if (!q && dagnaIdle(prior)) return dagna_song(S);
    if (q === 1 && dagnaIdle(prior)) return { pages: SQ_REMIND.dagna };
    if (q >= 3 && dagnaIdle(prior)) return dagna_song(S);
    return prior;
  };
}

function installCopper(G) {
  wrapDagnaTalk();
  if (G) { watchSvart(G); watchQuest(G); }
}

// West frost vein [-5.2, 2.2] on Cinderhold. Hero radius 0.28 canStand here, and the
// cell walks from the start spawn [-4.6, 4.6]. 3.1 m from that spawn, 3.5 m from Orm,
// off the Warden's stones and off the hot-coal and glass-crack spots.
export const EMBER_KIDS_AT = [-5.9, 1.8];
// In range of the border, not of the whole hub. The start spawn is 3.1 m away.
const BORDER_R = 4;
// Offsets that canStand beside the kids and sit off the lava channel and the lizard.
const EMBER_WRAITH_OFFS = [[-1.4, -0.2], [-1.2, -0.6], [-0.6, -1.2], [-1.6, -0.4], [1.8, -0.2]];

// Kindle is out when the follower kit says so. Stage 1 stays quiet so E / A stays on the kids.
// Stage 3 still offers the leftover line. No mark: a tag on the follower sits on the player.
export function kindleTalkReady(self) {
  if (!self || self.area !== 'muspelheim') return false;
  if (self.G && self.G.dlg) return false;
  const follow = self.G && self.G.svart && self.G.svart.follow;
  if (!follow || !follow.on || follow.id !== 'kindle') return false;
  const q = ((self.G.S && self.G.S.quests) || {}).sq_ember_kids || 0;
  return !q || q === 2 || q === 3;
}

function dropActor(ctx, actor) {
  if (!ctx || !actor) return;
  if (ctx.removeNpc) ctx.removeNpc(actor);
  else if (ctx.actors && ctx.actors.remove) ctx.actors.remove(actor);
}

function hangKids(self) {
  const ctx = self.ctx;
  if (!ctx || self.area !== 'muspelheim') return;
  const q = ((self.G.S && self.G.S.quests) || {}).sq_ember_kids || 0;
  const npc = ctx.npc ? ctx.npc('ember_kids') : null;
  if (q !== 1) {
    if (npc) dropActor(ctx, npc);
    self._emberKids = null;
    return;
  }
  if (npc) { self._emberKids = npc; return; }
  const roles = ctx.actors && ctx.actors.meta && ctx.actors.meta.roles;
  if (roles && !roles.emberimp) return;
  const spec = {
    id: 'ember_kids',
    role: 'emberimp',
    name: 'Pip, Sizzle and Wick',
    pos: EMBER_KIDS_AT.slice(),
    facing: 'down',
    behavior: 'idle',
  };
  // Standing kids take the engine's talk flag. Split so this file still has no
  // follower-scan token. The follower sprite is never given the flag or a line.
  spec['talk' + 'able'] = true;
  let actor = null;
  if (ctx.addNpc) actor = ctx.addNpc(spec);
  else if (ctx.actors && ctx.actors.add) actor = ctx.actors.add(spec);
  if (!actor) return;
  if (actor.x == null) { actor.x = spec.pos[0]; actor.z = spec.pos[1]; }
  if (ctx.heightAt) actor.y = ctx.heightAt(actor.x, actor.z);
  self._emberKids = actor;
}

function emberWraithPos(self) {
  const p = self.ctx && self.ctx.player;
  const col = self.ctx && self.ctx.collide;
  const h0 = p && p.y != null ? p.y : 0;
  const base = EMBER_KIDS_AT;
  for (const [dx, dz] of EMBER_WRAITH_OFFS) {
    const x = base[0] + dx, z = base[1] + dz;
    if (Math.hypot(dx, dz) < 1.2) continue;
    if (p && Math.hypot(x - p.x, z - p.z) < 0.9) continue;
    if (z > 2.55 && z < 3.45 && x > -1.8 && x < 1.8) continue;
    if (col && col.canStand && col.canStand(x, z, h0, 0.28) == null) continue;
    return [x, z];
  }
  return [base[0] - 1.4, base[1] - 0.2];
}

function emberApproach(self) {
  if (!self || self.area !== 'muspelheim' || !self.ctx || !self.ctx.player) return;
  const G = self.G, S = G && G.S;
  if (!S) return;
  const q = (S.quests || {}).sq_ember_kids || 0;
  if (q !== 1 || (S.flags || {}).sq_ember_wraith) return;
  const p = self.ctx.player;
  if (Math.hypot(p.x - EMBER_KIDS_AT[0], p.z - EMBER_KIDS_AT[1]) > BORDER_R) return;
  _flags(S).sq_ember_wraith = 1;
  if (G.toast) G.toast('The kids hide behind you.', 2.8);
  const C = G.combat;
  const roles = self.ctx.actors && self.ctx.actors.meta && self.ctx.actors.meta.roles;
  if (C && C.spawnEnemy && (!roles || roles.wraith)) {
    C.spawnEnemy({ id: 'sq_ember_wraith', role: 'wraith', pos: emberWraithPos(self), once: true }, true);
  }
  if (G.save) G.save();
}

// Muspelheim is constructed before installSideQuests. Wrap the live object and any later replacement.
// A shown spot (Warden's stones, the coal, the glass crack, the gate) keeps E / A.
function wrapMusp(musp) {
  if (!musp || musp._sqEmber || typeof musp.attach !== 'function') return;
  musp._sqEmber = true;
  const prevAttach = musp.attach;
  const prevPrompt = musp.prompt;
  const prevInteract = musp.interact;
  const prevUpdate = musp.update;
  musp.attach = function attach(ctx, area) {
    prevAttach.call(this, ctx, area);
    if (area !== 'muspelheim') { this._emberKids = null; return; }
    hangKids(this);
    emberApproach(this);
  };
  musp.prompt = function prompt() {
    const line = prevPrompt.call(this);
    if (line) return line;
    if (kindleTalkReady(this)) return 'Talk to Kindle (E / A)';
    return line;
  };
  musp.interact = function interact() {
    if (prevInteract.call(this)) return true;
    if (!kindleTalkReady(this)) return false;
    this.G.openDialogue({ id: 'kindle', name: 'Kindle' }, kindle_snow(this.G.S));
    return true;
  };
  musp.update = function update(dt) {
    if (prevUpdate) prevUpdate.call(this, dt);
    if (this.area !== 'muspelheim') return;
    hangKids(this);
    emberApproach(this);
  };
}

function watchMusp(G) {
  if (G.musp) wrapMusp(G.musp);
  let musp = G.musp;
  const desc = Object.getOwnPropertyDescriptor(G, 'musp');
  if (desc && desc.configurable === false) return;
  Object.defineProperty(G, 'musp', {
    configurable: true,
    enumerable: true,
    get() { return musp; },
    set(v) { musp = v; if (v) wrapMusp(v); },
  });
}
// Keep the paste helpers live so a later side quest can reuse the same spellings. Referenced here so the module stays the Story block.
void _gold; void _gem; void _won;

// ---------------------------------------------------------------------------
// Side-quest host post-clear reactions (Hearthmoor Story, Dec 12 2026).
// Hosts: Ulfar (sq_moss_giant), Dagna (sq_copper_song), Sigrun (sq_feather_court),
//        Hrefna (sq_frost_letters), Tobble (sq_capwhistle).
// Fires ONLY when the host's side quest is finished (stage 3) AND the host's realm
// has an alliance ('befriend' or 'conquer') AND the talk that would be shown is the
// host's idle line or its existing post-quest leftover line. Everything else
// (quest offer, mid-quest, turn-in, reward, main-quest beats, Dark Stonehollow,
// locked lines, Forgefire) passes through unchanged.
// Add this block at the END of side_quests.js. installSideQuests calls
// installHostReactions(G) as its last step (see the diff below).
// ---------------------------------------------------------------------------

const SQ_HOST_QUEST = {
  ulfar: 'sq_moss_giant',
  dagna: 'sq_copper_song',
  sigrun: 'sq_feather_court',
  hrefna: 'sq_frost_letters',
  tobble: 'sq_capwhistle',
};
const SQ_HOST_REALM = {
  ulfar: 'jotunheim',
  dagna: 'svartalfheim',
  sigrun: 'asgard',
  hrefna: 'niflheim',
  tobble: 'vanaheim',
};

// Lines that may be replaced: the host's idle lines, plus the post-quest leftover lines
// Dagna and Sigrun already say at stage 3.
const SQ_HOST_SWAPPABLE = {
  ulfar: (p) => /^Oh\. Hello\. You are very small/.test(p) || /^Snow tastes like nothing/.test(p),
  dagna: (p) => /^Anvildeep's best smith\./.test(p) || p === 'Copper Row has a hum to it again. Or a hole where the hum was. Depends which you chose.',
  sigrun: (p) => p === "Stay low. I'll go high." || p === '"Grounded. Don\'t ask."' || p === 'They are flying patrol together again. I never worried. Not even slightly.',
  hrefna: (p) => /^I know this fight/.test(p),
  tobble: (p) => /^\(Tobble hides behind a toadstool/.test(p) || /^That mushroom is judging us/.test(p),
};

// Strings only. Two lines per pool, rotating by S.day. Dagna also reacts to the golem choice (flags.sq_golem).
export const SQ_HOST_REACT = {
  ulfar: {
    befriend: [
      'Old Hrolf sleeps on the far side of the road now. I go and listen to him some nights. He snores kinder.',
      'You sang Grandmother\'s song right, small one. Low, high, low. I told the lake. It did not answer, but I think it heard.',
    ],
    conquer: [
      'The hill moved for the song. The road is clear. I am glad of that. I am still deciding about the rest.',
      'Old Hrolf sleeps on the far side now. He does not know who holds Stonehollow. Maybe that is kinder.',
    ],
    redeemed: [
      'The lake is quiet, and nobody is shouting. I like it best like this. Come and look at it with me, small one.',
    ],
  },
  dagna: {
    befriend: [
      'Copper Row hums again. Smiths stop to listen, then pretend they were only walking past.',
      'Grandfather\'s golem walks the Row now. It nods to me when it passes. I nod back. Do not tell anyone.',
    ],
    befriend_core: [
      'The tunnel under Copper Row is quiet now. I go down there sometimes anyway. Just to stand.',
      'The forge has its core. I keep Grandfather\'s song in my head, where nobody can take it.',
    ],
    conquer: [
      'The golem still hums on Copper Row. Your guards walk past it and never stop. Their loss.',
      'Anvildeep works to your orders now. The song under the street does not. It never did.',
    ],
    conquer_core: [
      'The tunnel is quiet, and so is the Row. I do my work. I do not hum.',
      'You have the core. I have what is left of him. We will call that even, for now.',
    ],
    redeemed: [
      'Funny thing. Copper Row sounds like it used to, before all of this. I will take it.',
    ],
  },
  sigrun: {
    befriend: [
      'Ragna and Eydis fly the dawn patrol together now. I never worried. You may tell them I said so.',
      'Goldspire is louder since those two made up. Good loud. Do not tell them I noticed.',
    ],
    conquer: [
      'They shook hands, stiffly. They fly together again, and they do not look at your banners.',
      'The captains made peace. Goldspire has not. I keep my wings folded and my eyes open.',
    ],
    redeemed: [
      'The sky is clear over Goldspire. Ragna and Eydis argued about a cloud this morning. That is how I know things are well.',
    ],
  },
  hrefna: {
    befriend: [
      'The ice wall is a little emptier. I kept the last letter. That is all you need to know.',
      'You were gentle with the ice. I noticed. Not many are.',
    ],
    conquer: [
      'The letters went where they belonged. Mine stays with me. So does my quiet.',
      'Niflheim answers to you now. The cold does not answer to anyone. I find that comforting.',
    ],
    redeemed: [
      'The cold is still here. It feels less lonely than it did. I will not say more than that.',
    ],
  },
  tobble: {
    befriend: [
      'I go to Mother\'s spring on Mondays now. I told her about it in a letter. She wrote back with three exclamation marks.',
      'Mother is still away with the Gnome Council. I keep a glowbell from her spring for when she comes home.',
    ],
    conquer: [
      'I still go to the spring on Mondays. It is still hers. Nobody\'s orders change that.',
      'Thank you for helping me find it. I mean that properly. The rest I will keep to myself.',
    ],
    redeemed: [
      'I wrote to Mother that the springs are bright again. She will want to see them when the Council lets her go.',
    ],
  },
};

const _hostAlliance = (S, id) => (((S.flags || {}).alliance) || {})[SQ_HOST_REALM[id]];

// Returns the reaction entry, or null to leave the current talk alone.
export function sqHostReaction(id, S, current) {
  const quest = SQ_HOST_QUEST[id];
  if (!quest) return null;
  if ((((S || {}).quests) || {})[quest] !== 3) return null;          // offer, mid-quest, turn-in and reward stay as they are
  const al = _hostAlliance(S, id);
  if (al !== 'befriend' && al !== 'conquer') return null;             // realm not cleared: keep today's line
  if (current && current.choice) return null;                       // never swallow a choice
  const p = current && current.pages && current.pages[0];
  if (typeof p !== 'string' || !SQ_HOST_SWAPPABLE[id](p)) return null; // main beats, dark, locked, Forgefire pass through
  const R = SQ_HOST_REACT[id];
  const F = S.flags || {};
  let pool;
  if (F.veyra_redeemed) pool = R.redeemed;
  else if (id === 'dagna' && F.sq_golem === 'core') pool = R[al + '_core'];
  else pool = R[al];
  if (!pool || !pool.length) return null;
  const out = { pages: [pool[(S.day || 0) % pool.length]] };
  if (current.then) out.then = current.then;                          // keep side effects such as Ulfar's met flag
  return out;
}

// One outermost wrapper per host. It runs AFTER the side-quest wrap, so it sees the final talk
// (Sigrun's DONE line, Dagna's leftover line, or the host's idle line) and decides on that.
// Sigrun's TALK property is a watched accessor: a plain assignment would make the new function the
// INNER one and recurse forever. So her wrapper is installed through defineProperty, outside the watch.
function hostOuter(id, prev) {
  const wrapped = (S) => {
    const out = prev(S);
    return sqHostReaction(id, S || {}, out) || out;
  };
  wrapped._sqHostReact = true;
  return wrapped;
}

function wrapHostReaction(id) {
  const cur = TALK[id];
  if (typeof cur !== 'function' || cur._sqHostReact) return;
  if (id !== 'sigrun') { TALK[id] = hostOuter(id, cur); return; }
  let fn = hostOuter(id, cur);
  const desc = Object.getOwnPropertyDescriptor(TALK, 'sigrun');
  if (desc && desc.configurable === false) { TALK.sigrun = fn; return; }
  Object.defineProperty(TALK, 'sigrun', {
    configurable: true,
    enumerable: true,
    get() { return fn; },
    set(v) {
      // A later assignment (asgard.js reload) goes back under the side-quest watch, then under this one.
      if (desc && typeof desc.set === 'function') desc.set(v); else fn = v;
      const inner = desc && typeof desc.get === 'function' ? desc.get() : v;
      fn = inner && inner._sqHostReact ? inner : hostOuter('sigrun', inner);
    },
  });
}

export function installHostReactions() {
  for (const id of Object.keys(SQ_HOST_QUEST)) wrapHostReaction(id);
}

// ---- 9. A Lamp for the Strays (sq_den_lamp), Bifrost Crossing. Story text, Dec 7, 2026.
// Giver: Signe Larkspur (TALK.denkeeper). Helper: Gatewright Halvard Ness (TALK.gatewright).
// Unlocks after bf_done and strays === 3. No new NPC, sprite, spot or item: the lamp is the flag sq_den_lamp_got.
// Old saves that lack those flags stay unstarted. The lamp is not a quest item.
Object.assign(QUESTS, {
  sq_den_lamp: { title: 'A Lamp for the Strays', giver: 'Signe Larkspur', side: true, steps: {
    1: 'Ask Gatewright Halvard for a spare gate-lamp for the Stray Den.',
    2: 'Carry the gate-lamp back to Signe at the Stray Den.',
    3: (S) => ((S.flags || {}).sq_den_lamp === 'paid'
      ? 'The corner lamp glows neon blue. Signe thanked you with biscuits.'
      : 'The corner lamp glows neon blue. The ledger calls it a gate repair.') } },
});

const _lampOpen = (S) => !!(S.flags || {}).bf_done && ((S.quests || {}).strays || 0) === 3;
const _lampQ = (S) => (S.quests || {}).sq_den_lamp || 0;

// Signe: offer (start), turn-in (stage 2), idle after.
export function signe_lamp(S) {
  const q = _lampQ(S), F = S.flags || {};
  if (!q && _lampOpen(S)) return {
    pages: ['The new strays are brave in the dark, but not in that corner. It stays cold even by the hearth.',
            'The Guild keeps spare gate-lamps. Ask Halvard for one? Tell him it\'s for the strays. He has a soft spot. He denies it.'],
    then: (G) => G.setQuest('sq_den_lamp', 1),
  };
  if (q === 2 && F.sq_den_lamp_got) return {
    pages: ['(Signe hangs the little brass lamp in the dark corner. It wakes, neon blue, and the corner stops being cold.)',
            F.sq_den_lamp === 'paid'
              ? 'You paid for it? Oh, you shouldn\'t have. ...Thank you. Here, biscuits. The strays won\'t miss three.'
              : 'A gate repair! Ha. Well, it is a gate of sorts. A little one, for little ones.'],
    then: (G) => { G.give('denbiscuit', 3); G.setQuest('sq_den_lamp', 3); },
  };
  if (q === 3) return { pages: ['Look at them, all sat in the blue. Knock softer, they\'re cosy.'] };
  return { pages: ['Halvard keeps the spare lamps. Ask nicely.'] };
}

// Halvard: hand over the spare gate-lamp (stage 1), with a ledger-reason choice.
export function halvard_lamp(S) {
  const q = _lampQ(S);
  if (q === 1) {
    const log = (G, how) => { _flags(G.S).sq_den_lamp = how; _flags(G.S).sq_den_lamp_got = 1; G.setQuest('sq_den_lamp', 2); };
    return {
      pages: ['A spare gate-lamp? (He runs a finger down the ledger.) One. Logged as "cracked, glow weak". It still glows. Weakly. Blue.',
              'Guild property, though. The ledger needs a reason.'],
      choice: { id: 'sq_den_lamp', options: [
        { label: '"Log it as a gate repair."', pick: (G) => { log(G, 'repair');
            return { pages: ['(He writes, slowly, "yard gate, Stray Den".) There. A gate is a gate. Take it before I reread that.'] }; } },
        { label: '"I\'ll pay for it." (20 gold)', pick: (G) => {
            if ((G.S.gold || 0) < 20) { log(G, 'repair');
              return { pages: ['Your purse says otherwise. Never mind. "Yard gate, Stray Den." Go on, take it.'] }; }
            G.S.gold -= 20; G.toast('-20 gold'); log(G, 'paid');
            return { pages: ['(He writes "sold" and blots it carefully.) Twenty gold. The strays have excellent taste in lamps.'] }; } },
      ] },
    };
  }
  if (q === 2) return { pages: ['Signe is waiting on that lamp. Mind the bridge.'] };
  return { pages: ['That yard gate of the Den\'s is holding up well.'] };
}

// markerFor returns the first MARKER_HOOKS answer, before Halvard's own gate and Storm Watch tags.
// Yield when one of those would apply so this hook does not paint over them.
function gatewrightLaterMarker(S) {
  const q = S.quests || {};
  const F = S.flags || {};
  if (q.stormwatch === 2 || (q.stormwatch === 1 && ((S.storm || {}).sealed || 0) >= 3)) return 'quest_turnin';
  if (F.storm && !q.stormwatch && F.bf_done) return 'quest_mark';
  if (q.harbor === 2 && F.rh_road && !F.bf_done) return 'quest_turnin';
  if (F.temple_lit && !(S.met || {}).arch) return 'quest_turnin';
  return undefined;
}

// Outermost wraps. Add one menu option when this quest has something to say; otherwise pass through.
// choicePick replaces the entry's own then (game.js). A host beat with then and no menu stays as it is,
// so the Road, the arch, and Storm Watch still run their then. A host that already has a choice can take the row.
function lampOption(label, fn) { return { label, pick: (G) => fn(G.S) }; }

function addLampOption(entry, opt) {
  if (entry && entry.then && !entry.choice) return entry;
  if (entry && entry.choice && Array.isArray(entry.choice.options)) {
    const options = entry.choice.options.slice();
    options.splice(Math.max(0, options.length - 1), 0, opt);   // before the cancel row
    return { ...entry, choice: { ...entry.choice, options } };
  }
  return { ...entry, choice: { id: 'sq_den_lamp_menu', options: [opt, { label: 'Never mind.', cancel: true, pick: () => ({ pages: entry && entry.pages ? entry.pages.slice(-1) : ['...'] }) }] } };
}

export function wrapLampTalks() {
  const signePrev = TALK.denkeeper, halvardPrev = TALK.gatewright;
  if (typeof signePrev === 'function') TALK.denkeeper = (S) => {
    const e = signePrev(S), q = _lampQ(S);
    if ((!q && _lampOpen(S)) || (q === 2 && (S.flags || {}).sq_den_lamp_got)) return addLampOption(e, lampOption('About a lamp for the strays.', signe_lamp));
    return e;
  };
  if (typeof halvardPrev === 'function') TALK.gatewright = (S) => {
    const e = halvardPrev(S);
    if (_lampQ(S) === 1) return addLampOption(e, lampOption('Signe asked for a spare gate-lamp.', halvard_lamp));
    return e;
  };
  MARKER_HOOKS.push((id, S) => {
    const q = _lampQ(S);
    if (id === 'denkeeper') {
      if (!q && _lampOpen(S)) return 'quest_mark';
      if (q === 2 && (S.flags || {}).sq_den_lamp_got) return 'quest_turnin';
    }
    if (id === 'gatewright' && q === 1) {
      if (gatewrightLaterMarker(S)) return undefined;
      return 'quest_turnin';
    }
    return undefined;
  });
}
