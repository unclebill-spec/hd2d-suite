// Registers Saver + Breaker quests, talk and markers. Importing this file does nothing until installFinale(G).
import { QUESTS, TALK, MARKER_HOOKS } from './data.js';
import { DEFEATED_HOOKS } from './niflheim.js';
import {
  FINALE_QUESTS, FINALE_TALK, hrefnaDefeatedPages, climbPlan, climbWaves, epilogueSlides, finishEnding, fallTheAlly, finaleAllies, finaleFoes, saverStep,
} from './finale.js';
import {
  BREAKER_QUESTS, BREAKER_TALK, breakerEpilogue, defenceWaves, breakerAllies, lumiGlow, lumiDim, learnLesson, turnAlly,
  scriptStep, advance, resolveEncounter, isBreaker,
} from './riftbreaker.js';
import {
  roleFor, artForStep, epilogueArtSlide, loadSheets, spawnBoss, setBossPhase, loadFx, spawnFx, showEpilogueSlide,
} from './finale_art.js';
import { installFights } from './finale_fights.js';
import { installSteps } from './finale_steps.js';

let installed = false;

function routeHalvard(S) {
  const f = (S && S.flags) || {};
  if (isBreaker(S) && !f.breaker_end && !f.rb_keys_given && !f.rb_keys_self) return BREAKER_TALK.halvard_keys(S);
  const onBreaker = f.rift_breaker && !f.switched_to_saver;
  if (f.fs_open && !f.veyra_defeated && !f.veyra_redeemed && !onBreaker) return FINALE_TALK.halvard_betray(S);
  return null;
}

function finaleMarker(id, S) {
  const f = (S && S.flags) || {};
  const q = (S && S.quests) || {};
  if (id === 'gatewright' && f.fs_open && !f.veyra_defeated && !f.veyra_redeemed && !(f.rift_breaker && !f.switched_to_saver) && !q.finale_siege) return 'quest_mark';
  if (id === 'gatewright' && isBreaker(S) && !f.rb_keys_given && !f.rb_keys_self && !f.breaker_end) return 'quest_mark';
  if (id === 'veyra_mistmere' && f.fs_open && !f.rift_breaker && !f.breaker_end && !f.switched_to_saver && !q.finale_siege) return 'quest_mark';
  const step = scriptStep(S || {});
  if (step.path === 'breaker' && id === 'veyra_school' && step.beat === 'school') return 'quest_mark';
  if (step.path === 'breaker' && id === 'lumi_eve' && step.beat === 'eve') return 'quest_mark';
  if (step.path === 'breaker' && id === 'veyra_crown' && step.beat === 'crown') return 'quest_mark';
  return undefined;
}

const TALKS = { ...FINALE_TALK, ...BREAKER_TALK };

export function choose(G, id, label) {
  if (!G || typeof G !== 'object') G = { S: {} };
  if (!G.S || typeof G.S !== 'object') G.S = {};
  const fn = TALKS[id] || (typeof TALK[id] === 'function' ? TALK[id] : null);
  if (typeof fn !== 'function') return null;
  const node = fn(G.S);
  if (!node || !node.choice) return node;
  const opt = node.choice.options.find((o) => o.label === label);
  if (!opt || opt.locked || typeof opt.pick !== 'function') return node;
  const next = opt.pick(G);
  return next == null ? node : next;
}

function bind(G) {
  const S = () => (G && G.S) || {};
  const g = () => G || { S: {} };
  return {
    plan: (s) => climbPlan(s || S()),
    waves: (s) => climbWaves(s || S()),
    defenceWaves: (s) => defenceWaves(s || S()),
    epilogue: (s) => epilogueSlides(s || S()),
    breakerEpilogue: (s) => breakerEpilogue(s || S()),
    step: (s) => scriptStep(s || S()),
    saverStep: (s) => saverStep(s || S()),
    allies: (s) => finaleAllies(s || S()),
    foes: (s) => finaleFoes(s || S()),
    breakerAllies: (s) => breakerAllies(s || S()),
    glow: (s) => lumiGlow(s || S()),
    dim: (s) => lumiDim(s || S()),
    talk: (id, s) => {
      const fn = TALKS[id] || (typeof TALK[id] === 'function' ? TALK[id] : null);
      return typeof fn === 'function' ? fn(s || S()) : null;
    },
    choose: (id, label, host) => choose(host || g(), id, label),
    advance: (host) => advance(host || g()),
    fall: (host) => fallTheAlly(host || g()),
    turn: (host) => turnAlly(host || g()),
    learn: (id, host) => learnLesson(host || g(), id),
    finish: (host) => finishEnding(host || g()),
    resolve: (id, host) => resolveEncounter(host || g(), id),
    art: {
      roleFor,
      forStep: (s) => artForStep(s || scriptStep(S())),
      epilogue: (s) => epilogueArtSlide(s || S()),
      loadSheets: () => loadSheets(g().ctx),
      spawnBoss: (enc, phase, pos, o) => spawnBoss(g().ctx, enc, phase, pos, o),
      setPhase: (a, enc, phase) => setBossPhase(g().ctx, a, enc, phase),
      loadFx: () => loadFx(g().ctx),
      spawnFx: (n, x, y, z, o) => spawnFx(g().ctx, n, x, y, z, o),
      showEpilogue: (s, o) => showEpilogueSlide(s || S(), o),
    },
  };
}

export function installFinale(G) {
  if (!installed) {
    installed = true;
    Object.assign(QUESTS, FINALE_QUESTS, BREAKER_QUESTS);
    Object.assign(TALK, FINALE_TALK, BREAKER_TALK);
    const prev = TALK.gatewright;
    TALK.gatewright = (S) => {
      const routed = routeHalvard(S || {});
      if (routed) return routed;
      if (typeof prev !== 'function') return { pages: ['The ledger is open. What do you need?'] };
      if (!S || !S.quests) return prev({ quests: {}, flags: (S && S.flags) || {}, met: (S && S.met) || {} });
      return prev(S);
    };
    MARKER_HOOKS.push(finaleMarker);
    DEFEATED_HOOKS.push(hrefnaDefeatedPages);   // Hrefna's "We were one word short." on Ending B (?finale only)
    try {   // first install only: ask the active worker to cache the finale set so ?finale works offline. No-op under node (no navigator).
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        const ask = (w) => { try { if (w) w.postMessage({ type: 'hm-finale' }); } catch (e) { /* worker gone: online play still works */ } };
        if (navigator.serviceWorker.controller) ask(navigator.serviceWorker.controller);
        else if (navigator.serviceWorker.ready) navigator.serviceWorker.ready.then((reg) => ask(reg && reg.active), () => {});   // a first visit has no controller yet: ask the worker once it is active
      }
    } catch (e) { /* never throw: online play still works if the worker is missing */ }
  }
  const api = bind(G);
  const fights = installFights(G);
  const steps = installSteps(G);
  api.fights = fights;
  api.steps = steps;
  api.holdArena = () => fights.holdArena() || steps.holdArena();
  api.tick = (dt, ctx) => {
    fights.tick(dt, ctx);
    steps.tick(dt, ctx);
  };
  if (G && typeof G === 'object') G.finale = api;
  return api;
}
