// Rift-Breaker (story/rift_breaker.md). Data + pure functions. No QUESTS/TALK writes at import.
// Encounter ids are returned by the step machine. Nothing here calls combat or G.startBoss.
import {
  REALMS, COMPANION_OF, COMPANION_NAME, HEL_EPILOGUE, companionOrder, hhWaves, saverStep, advanceSaver,
} from './finale.js';

const read = (S) => (S && typeof S === 'object' ? S : {});
const flagsOf = (S) => (read(S).flags || {});
const writeFlags = (S) => (S.flags = S.flags || {});
const allianceWrite = (S) => (writeFlags(S).alliance = writeFlags(S).alliance || {});
const compWrite = (S) => (writeFlags(S).companions = writeFlags(S).companions || {});
const toast = (G, msg, t) => { if (G && typeof G.toast === 'function') G.toast(msg, t); };
function shell(G) {
  if (!G || typeof G !== 'object') return {};
  if (!G.S || typeof G.S !== 'object') G.S = {};
  return G.S;
}
function setQuest(G, id, stage) {
  if (!G || typeof G !== 'object') return;
  const S = shell(G);
  if (!S.quests || typeof S.quests !== 'object') S.quests = {};
  if (typeof G.setQuest === 'function') G.setQuest(id, stage);
  else S.quests[id] = stage;
}

export const isBreaker = (S) => !!flagsOf(S).rift_breaker && !flagsOf(S).switched_to_saver;
// Veyra is a companion, not one of REALMS, so she is outside the 4-ally cap.
export const breakerAllies = (S) => REALMS.filter((r) => (flagsOf(S).alliance || {})[r] === 'befriend').slice(0, 4);
export const sabotaged = (S) => REALMS.filter((r) => (flagsOf(S).alliance || {})[r] !== 'befriend');
export const lumiDim = (S) => Math.min(3, flagsOf(S).rb_lumi_dim || 0);
export const lumiGlow = (S) => (flagsOf(S).switched_to_saver ? 1.25 : 1 - 0.15 * lumiDim(S));
const dimLumi = (G) => { const f = writeFlags(shell(G)); f.rb_lumi_dim = Math.min(3, (f.rb_lumi_dim || 0) + 1); };
export const LUMI_PLEAD = [
  '',
  'Do you remember the cousins? The orbs on the Steps? We lit them. That was nice. We could do nice things again.',
  'I\'m getting harder to see. I don\'t think that\'s an accident. Please look at me.',
  'I\'ll stay. I said I\'d stay. Just... please. One more chance to turn around. That\'s all I want.',
];
export const defenceWaves = (S) => Math.max(2, Math.min(6, hhWaves(S, 3 + sabotaged(S).length - breakerAllies(S).length)));
export const turnCandidate = (S) => {
  const comp = flagsOf(S).companions || {};
  const order = companionOrder(S).filter((id) => id !== 'veyra' && comp[id]);
  return order.length ? order[order.length - 1] : null;
};
export const TURN_LINES = {
  dagna: 'Grandfather didn\'t hum for a frozen world. I\'m sorry.',
  sigrun: 'A valkyrie keeps her word. I gave it to the realms first.',
  ulfar: 'Hills don\'t move for crowns. Neither do I.',
  kindle: 'I promised the kids snow. Not THIS.',
  hrefna: 'Eira would never have wanted this. You know it.',
  tobble: 'Mother said, "Be brave in small ways." Saying no is small. I\'m saying it.',
  lumi: 'I can\'t hit you. I can\'t. I\'ll just... stand over there.',
};
export const turnAlly = (G) => {
  const S = shell(G);
  const id = turnCandidate(S);
  if (!id) return null;
  const f = writeFlags(S);
  f.rb_turned = id;
  if (id === 'lumi') f.rb_lumi_stands = 1;
  if (id !== 'lumi') toast(G, `${COMPANION_NAME[id] || id} crosses to Aud's side.`, 3);   // Lumi won't fight you (canon): her own turn line follows instead
  return id;
};

export const KAEL_PHASES = [
  { id: 'p1', hp: [1, 0.5], moves: ['warmth-drain grab', 'cape sweep'], tell: 'A red cape flare 1 s before the grab; a red cone.', arena: 'none' },
  { id: 'p2', hp: [0.5, 0], moves: ['splits into 4 bat-shadows that converge'], tell: 'The shadows circle with a violet trail; they converge on the ring\'s centre.', arena: 'The floor lights go out except a ring of glow orbs; stand in their light.' },
];
export const AUD_PHASES = [
  { id: 'shield', hp: [1, 0.65], moves: ['shield charge', 'overhead hammer'], tell: 'She plants her shield (blue glow) 1 s before the charge, leaving a blue lane on the floor.', arena: 'none' },
  { id: 'muster', hp: [0.65, 0.3], moves: ['calls militia (3 at a time)', 'rally horn buffs them'], tell: 'The horn glows red, and a red ring spreads from her.', arena: 'Lanterns from Hearthmoor are set around the rim; they melt your ice walls.' },
  { id: 'last', hp: [0.3, 0], moves: ['drops the shield', 'swings two-handed', 'her plate cracks show cold fire'], tell: 'A violet arc for the swing; her shield glows where it lies (you can kick it back to stun her).', arena: 'If the turned ally still stands, they fight beside her.' },
];
export const VEYRA_BETRAYED_PHASES = [
  { id: 'lesson', hp: [1, 0.6], moves: ['Rime Step behind you', 'Hush Lance (silent)', 'Frost Veil clones'], tell: 'Rime Step leaves a blue footprint 0.8 s before she appears; Hush Lance has no sound, only a thin violet line.', arena: 'none' },
  { id: 'grief', hp: [0.6, 0.25], moves: ['red grief-cracks', 'frost portals spit wraiths', 'a cold-fire beam'], tell: 'A red ring 1.5 s before the beam.', arena: 'The portals freeze one by one; thaw them by standing on runes for 3 s.' },
  { id: 'eira', hp: [0.25, 0], moves: ['she calls Eira\'s ghost-light, which shields her', 'she grows still'], tell: 'The ghost-light pulses white; hit Veyra only when it dims.', arena: 'The aurora goes from red to white; snow falls straight down.' },
];
export const BREAKER_ENEMIES = {
  kael_duel: { name: 'Kael Frostfang', scale: 5.5, plate: true, element: 'ice', phases: 2, hpMul: 9, breaks: [0.5], phaseTable: KAEL_PHASES,
    lines: ['Twelve years at her side. You\'ve had three weeks.', 'She\'ll leave you too.', 'She\'ll leave you, the way she left—'], dies: 'Look after her. She won\'t let you.' },
  aud: { name: 'Guildmaster Aud Rainholt', scale: 5, plate: true, element: 'light', phases: 3, hpMul: 12, breaks: [0.65, 0.3], phaseTable: AUD_PHASES,
    lines: ['I checked your sword at the Armed Crossing. I should have kept it.', 'Hearthmoor! To me!', 'I\'m not angry. I\'m tired. Come on, then.'], dies: 'Look after them. Somebody has to.' },
  veyra_betrayed: { name: 'Veyra Ashmantle, Betrayed', scale: 6, plate: true, element: 'ice', phases: 3, hpMul: 14, breaks: [0.6, 0.25], phaseTable: VEYRA_BETRAYED_PHASES,
    lines: ['I taught you that. Did you think I wouldn\'t remember?', 'Everyone uses me up. You too. Of course you too.', 'Eira. I\'m sorry. I tried.'], dies: 'Hold it, then. It\'s heavier than it looks.' },
};
export const FROST_SHADOW = {
  rime_step: { name: 'Rime Step', teach: 'Don\'t push through the cold. Let it carry you.' },
  hush_lance: { name: 'Hush Lance', teach: 'Loud magic is for people who want to be stopped.' },
  frost_veil: { name: 'Frost Veil', teach: 'Eira taught me this one. Use it kindly.' },
};
export const VEYRA_BARKS = ['Your boots squeak.', 'That golem was crying. Did you notice? Probably not.', 'Lumi keeps glaring at me. It\'s like being stared at by a lamp.'];
export const UNEASY_LINES = {
  dagna: 'I\'ll follow you. I don\'t have to like where.',
  sigrun: 'A valkyrie keeps her word. Even this one.',
};
export const MILITIA_BARK = 'Is that... you? Why? WHY?';
export const SABOTAGE_NOTES = {
  camps: 'Their roads gain frost-sapper camps.',
  prices: 'Their merchants charge double.',
  gates: 'Their gates need forcing.',
};
export const DEFENCE_FOES = [
  'guild fighters with cold-fire-proof oilcloth',
  'valkyrie-trained archers',
  'mushroom-folk spore throwers',
  'fire elementals (if Muspelheim rallied)',
  'Hearthmoor militia (neighbours you know by name)',
];

// Lessons live on flags.rb_lessons. S.spells is only read (the live save stores an array). Nothing writes spells.
export function lessonsKnown(S) {
  S = read(S);
  const bag = flagsOf(S).rb_lessons || {};
  const spells = S.spells;
  const have = new Set();
  for (const k of Object.keys(FROST_SHADOW)) {
    if (bag[k]) have.add(k);
    if (Array.isArray(spells) ? spells.includes(k) : spells && typeof spells === 'object' && spells[k]) have.add(k);
  }
  return have.size;
}
export function learnLesson(G, id) {
  if (!FROST_SHADOW[id]) return false;
  const f = writeFlags(shell(G));
  f.rb_lessons = { ...(f.rb_lessons || {}), [id]: 1 };
  return true;
}
export function nextLesson(S) {
  const bag = flagsOf(S).rb_lessons || {};
  return Object.keys(FROST_SHADOW).find((k) => !bag[k] && !(Array.isArray(read(S).spells) && read(S).spells.includes(k))) || null;
}

export const BREAKER_QUESTS = {
  rift_breaker: { title: 'The Rift-Breaker', giver: 'Veyra Ashmantle', story: true, steps: {
    1: (S) => `Walk with Veyra. Learn the frost-shadow school (${lessonsKnown(S)}/3).`,
    2: (S) => (flagsOf(S).rb_eve_done ? 'Hold the Crown of Ice against Aud Rainholt\'s host.' : 'Hand over the Bifrost keys. Then wait for the eve.'),
    3: (S) => (flagsOf(S).breaker_end === 'crown' ? 'Veyra wears the Crown of Ice. The Nine Realms are frozen, and quiet.' : 'Veyra is snow on the wind. The Rift answers to you.') } },
  rb_defence: { title: 'The Crown Holds', giver: 'Veyra Ashmantle', story: true, steps: {
    1: (S) => `Hold the Crown of Ice. Waves climbing: ${defenceWaves(S)}.`,
    2: 'Guildmaster Aud Rainholt has reached the top.',
    3: 'The host is frozen on the stairs. Veyra is waiting with the crown.' } },
};

export const BREAKER_TALK = {
  veyra_mistmere(S) {
    S = read(S);
    if (flagsOf(S).rift_breaker) return { pages: ['Come. The cold\'s waiting.'] };
    return {
      pages: ['You found her. Most people walk past. It\'s only a stone.',
        'Eira held the Rift for eleven years. The realms used her up and sent flowers.',
        'Everyone asks me to stop. You are the first to ask why.',
        'Kael: "My lady. We don\'t need a Midgard stray."',
        'Quiet, Kael. (To you.) I\'m going to break the Rift so nobody can be used up like her again. Help me, or stand aside.'],
      choice: { id: 'rb_join', options: [
        { label: 'Break it with you.', pick: (G) => {
          const S2 = shell(G);
          const f = writeFlags(S2);
          if (!f.rift_breaker) {
            f.rift_breaker = 1;
            f.rb_sabotage = sabotaged(S2);
            compWrite(S2).veyra = 1;
            dimLumi(G);
            setQuest(G, 'rift_breaker', 1);
          }
          toast(G, 'Veyra joins you. The unallied realms turn against you.', 3);
          return { pages: ['Then come. I\'ll teach you how the cold listens.', '(Kael turns away without a word.)', 'Lumi: "...Oh. Oh, we\'re doing this. Okay. I\'m still here. I\'m still here."'] };
        } },
        { label: 'No. I came to stop you.', cancel: true, pick: () => ({ pages: ['Then I\'ll see you at the top.'] }) },
      ] },
    };
  },
  halvard_keys(S) {
    S = read(S);
    if (!isBreaker(S)) return null;
    if (flagsOf(S).rb_keys_given || flagsOf(S).rb_keys_self) {
      return { pages: ['(The gate stands open onto frost. The siege on the bridge is not yours.)'] };
    }
    return {
      pages: ['You\'ve got the Bifrost keys? Good. Give them here.',
        '...Don\'t look at me like that. I chose a side long before you did. Twenty-two years, opening for other people.'],
      choice: { id: 'rb_keys', options: [
        { label: 'Take them.', pick: (G) => {
          const f = writeFlags(shell(G));
          if (!f.rb_keys_given && !f.rb_keys_self) { f.rb_keys_given = 1; dimLumi(G); setQuest(G, 'rift_breaker', 2); }
          return { pages: ['(He turns the key. The gate opens onto frost.)', 'Lumi: "Those were our friends on the bridge. Our friends."'] };
        } },
        { label: 'I\'ll open it myself.', pick: (G) => {
          const f = writeFlags(shell(G));
          if (!f.rb_keys_given && !f.rb_keys_self) { f.rb_keys_self = 1; dimLumi(G); setQuest(G, 'rift_breaker', 2); }
          return { pages: ['Heh. Ambitious.', '(You turn the key. The gate opens onto frost.)', 'Lumi: "Those were our friends on the bridge. Our friends."'] };
        } },
      ] },
    };
  },
  lumi_eve(S) {
    S = read(S);
    const f = flagsOf(S);
    if (!isBreaker(S) || f.rb_eve_done) return { pages: [LUMI_PLEAD[lumiDim(S)] || '...'] };
    return {
      pages: ['Tonight\'s the last night you can turn around. I checked. Well, I felt it. Wisps feel things.',
        'If you go back, someone will be angry. Really angry. Forever, maybe. But I\'ll be bright again. I promise.'],
      choice: { id: 'rb_switch', options: [
        { label: 'Turn back.', pick: (G) => {
          const S2 = shell(G);
          const f2 = writeFlags(S2);
          if (f2.rb_eve_done || f2.switched_to_saver) return { pages: [LUMI_PLEAD[lumiDim(S2)] || '...'] };
          const newest = turnCandidate(S2);
          f2.switched_to_saver = 1; f2.rift_breaker = 0; f2.rb_eve_done = 1; f2.rb_fury = 1; f2.rb_lumi_dim = 0;
          compWrite(S2).veyra = 0;
          if (newest) {
            f2.rb_left = newest;
            compWrite(S2)[newest] = 0;
            const realm = Object.keys(COMPANION_OF).find((r) => COMPANION_OF[r] === newest);
            if (realm) allianceWrite(S2)[realm] = 'conquer';
          }
          toast(G, 'You turned back. Lumi flares bright.', 3);
          return { pages: ['(Lumi bursts into light, bright enough to cast shadows across the Crossing.)', 'There you are. THERE you are! I\'m so bright I could pop!',
            ...(newest ? [`(${COMPANION_NAME[newest] || newest} is gone by morning. They left no note.)`] : []),
            'Veyra (waking): "...I should have guessed. Go, then. I\'ll see you at the top."'] };
        } },
        { label: 'Stay with Veyra.', pick: (G) => {
          const f2 = writeFlags(shell(G));
          if (!f2.rb_eve_done) { f2.rb_eve_done = 1; f2.rb_lumi_dim = 3; setQuest(G, 'rb_defence', 1); }
          return { pages: ['...Okay. Okay.', '(Lumi\'s light shrinks to the size of a candle flame. She stays.)'] };
        } },
      ] },
    };
  },
  veyra_crown(S) {
    S = read(S);
    if (!isBreaker(S) || flagsOf(S).breaker_end) return null;
    return {
      pages: ['It\'s heavier than I thought. Everything is.',
        'Eira would hate this. I know. She\'d also have done it, if it was me they used up.',
        'Put it on my head. Or put me in the snow. I won\'t fight you for it. Not yet.',
        'Lumi (whispering): "Please. Please don\'t do either. ...You have to, don\'t you."'],
      choice: { id: 'rb_crown', options: [
        { label: 'Crown her.', pick: (G) => {
          const f = writeFlags(shell(G));
          if (!f.breaker_end) { f.breaker_end = 'crown'; f.lumi_left = 1; setQuest(G, 'rift_breaker', 3); setQuest(G, 'rb_defence', 3); }
          return { pages: ['(The crown settles. The aurora goes still, and the Nine Realms freeze in neon blue.)', 'Thank you. Walk with me. We have a lot of quiet to keep.'] };
        } },
        { label: 'Betray her.', pick: (G) => {
          const f = writeFlags(shell(G));
          if (!f.breaker_end) { f.breaker_end = 'betray'; f.rb_pending = 'veyra_betrayed'; setQuest(G, 'rift_breaker', 3); }
          return { pages: ['...There it is. I wondered which of us would.', '(She puts on her rime-plate in front of you.)'], encounter: 'veyra_betrayed' };
        } },
      ] },
    };
  },
};

const cap = (r) => r[0].toUpperCase() + r.slice(1);
export const BREAKER_REALM_EPI = {
  ally: (r) => `${cap(r)} kept faith with you, and never quite forgave itself.`,
  sabotaged: (r) => `${cap(r)} fought you to the last frost. It thawed angry.`,
};
export const breakerEpilogue = (S) => {
  S = read(S);
  const f = flagsOf(S), out = [];
  if (f.breaker_end === 'crown') {
    out.push('The Nine Realms freeze in neon blue under a still aurora. Nothing burns. Nothing grows. Nothing is used up.');
    out.push('Veyra reigns from the Crown of Ice. Every night she visits Eira\'s grave, and you walk beside her.');
    out.push('Lumi drifted down the Rift and was gone. "I can\'t be a lamp in a place that doesn\'t want light. I love you. Goodbye."');
    out.push('Hearthmoor froze mid-morning. The bakery chimney still smokes, slowly, forever.');
  } else {
    out.push('You stand alone at the Crown of Ice. The realms obey you. None of them sing.');
    out.push('Aud and the host thawed on the stairs. They kneel because they have to.');
    out.push('Lumi is dim, but she is still here. "I\'ll keep being here until you\'re you again."');
    out.push('Hearthmoor is quiet. Someone lights a lantern at the temple for Veyra, and nobody admits it.');
  }
  for (const r of REALMS) {
    const comp = COMPANION_OF[r];
    if (f.rb_turned === comp && comp !== 'lumi') out.push(`${COMPANION_NAME[comp]} went home to ${cap(r)} and was welcomed as a friend of the realms.`);
    else out.push((f.alliance || {})[r] === 'befriend' ? BREAKER_REALM_EPI.ally(r) : BREAKER_REALM_EPI.sabotaged(r));
  }
  out.push(HEL_EPILOGUE[f.hel === 'kind' ? 'kind' : f.hel === 'defiant' ? 'defiant' : 'none']);
  out.push('Kael Frostfang was seen in Gloamhaven, lighting frost lanterns for nobody.');
  out.push(f.breaker_end === 'crown'
    ? 'Halvard rules a small cold hold at the edge of the ice. It is his. It is very quiet.'
    : 'Halvard\'s small cold hold thawed with everything else. He is a gatewright again, somewhere far away.');
  out.push('Riftborn awakens.');
  return out;
};

export function breakerStep(S) {
  S = read(S);
  const f = flagsOf(S);
  if (!f.rift_breaker && !f.breaker_end) return { path: 'breaker', beat: 'mistmere', talk: 'veyra_mistmere' };
  if (f.breaker_end === 'crown') return { path: 'breaker', beat: 'epilogue', end: 'crown' };
  if (f.breaker_end === 'betray') {
    if (!f.rb_betray_done) return { path: 'breaker', beat: 'fight', encounter: 'veyra_betrayed', enemy: BREAKER_ENEMIES.veyra_betrayed, phases: VEYRA_BETRAYED_PHASES };
    return { path: 'breaker', beat: 'epilogue', end: 'betray' };
  }
  const known = lessonsKnown(S);
  if (!f.rb_keys_given && !f.rb_keys_self) {
    return { path: 'breaker', beat: known < 3 ? 'school' : 'keys', talk: known < 3 ? null : 'halvard_keys', lessons: known, nextLesson: nextLesson(S), school: FROST_SHADOW };
  }
  if (!f.rb_eve_done) return { path: 'breaker', beat: 'eve', talk: 'lumi_eve', dim: lumiDim(S), glow: lumiGlow(S) };
  if (!f.rb_waves_done) return { path: 'breaker', beat: 'defence', waves: defenceWaves(S), wave: f.rb_wave || 0, foes: DEFENCE_FOES, militia: MILITIA_BARK };
  if (!f.rb_aud_down) return { path: 'breaker', beat: 'aud', encounter: 'aud', enemy: BREAKER_ENEMIES.aud, phases: AUD_PHASES, turned: f.rb_turned || null, turnLine: f.rb_turned ? (TURN_LINES[f.rb_turned] || null) : null };
  return { path: 'breaker', beat: 'crown', talk: 'veyra_crown' };
}

export function scriptStep(S) {
  S = read(S);
  const f = flagsOf(S);
  if ((f.rift_breaker && !f.switched_to_saver) || (f.breaker_end && !f.switched_to_saver)) return breakerStep(S);
  return saverStep(S);
}

export function advance(G) {
  const S = shell(G);
  const step = scriptStep(S);
  if (step.path === 'breaker' && step.beat === 'defence') {
    const f = writeFlags(S);
    const n = defenceWaves(S);
    const w = (f.rb_wave || 0) + 1;
    f.rb_wave = w;
    if (w >= n) {
      if (!f.rb_turned) turnAlly(G);
      f.rb_waves_done = 1;
      setQuest(G, 'rb_defence', 2);
    }
    return scriptStep(S);
  }
  if (step.path !== 'breaker') return advanceSaver(G);
  return step;
}

export function resolveEncounter(G, id) {
  const S = shell(G);
  const f = writeFlags(S);
  if (id === 'veyra_betrayed' || f.rb_pending === 'veyra_betrayed') { f.rb_betray_done = 1; f.rb_pending = 0; }
  if (id === 'aud') { f.rb_aud_down = 1; dimLumi(G); setQuest(G, 'rb_defence', 3); }
  if (id === 'rift_warden') {
    f.warden_remembered = 1;
    setQuest(G, 'finale_climb', 3);
    setQuest(G, 'finale', 1);
  }
  if (id === 'kael_duel') f.rb_kael_down = 1;
  return scriptStep(S);
}
