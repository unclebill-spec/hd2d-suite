// Bark admission. Pure: no DOM, no AudioContext, no localStorage (audio.js owns playback).
export const BARK_DIR = 'audio/sfx/barks/';
export const BARK_COOLDOWN_MS = 2800;
export const BOSS_DUCK_DB = -4;

export function dbToGain(db) { return 10 ** (db / 20); }

const ID = /^[a-z0-9_]+$/;

// Id -> audio/sfx/barks/<id>.ogg. A path is kept only when it is already that file (no '..').
export function barkUrl(clipOrUrl) {
  if (typeof clipOrUrl !== 'string' || !clipOrUrl || clipOrUrl.includes('..')) return null;
  if (clipOrUrl.includes('/')) {
    if (!clipOrUrl.startsWith(BARK_DIR) || !clipOrUrl.endsWith('.ogg')) return null;
    const rest = clipOrUrl.slice(BARK_DIR.length);
    return ID.test(rest.slice(0, -4)) && rest.endsWith('.ogg') ? clipOrUrl : null;
  }
  return ID.test(clipOrUrl) ? BARK_DIR + clipOrUrl + '.ogg' : null;
}

export function bossBarkUrl(id) {
  if (typeof id !== 'string') return null;
  return barkUrl(id.startsWith('boss_') ? id : 'boss_' + id);
}

const no = (reason) => ({ play: false, interrupt: false, reason });

export class BarkGate {
  constructor(now = () => Date.now()) {
    this.now = typeof now === 'function' ? now : () => Date.now();
    this.playing = null;
    this.lastStart = -Infinity;
    this.lastBySpeaker = new Map();
  }
  request({ speaker, priority } = {}) {
    const who = typeof speaker === 'string' ? speaker : '';
    if (priority === 'boss') {
      const other = !!(this.playing && this.playing.priority !== 'boss');
      return { play: true, interrupt: other, reason: 'boss' };
    }
    if (this.playing) return no('playing');
    const t = this.now();
    if (t - this.lastStart < BARK_COOLDOWN_MS) return no('cooldown');
    if (this.lastBySpeaker.has(who) && t - this.lastBySpeaker.get(who) < BARK_COOLDOWN_MS) return no('speaker');
    return { play: true, interrupt: false, reason: 'ok' };
  }
  started(speaker, priority) {
    if (speaker && typeof speaker === 'object') { priority = speaker.priority; speaker = speaker.speaker; }
    const who = typeof speaker === 'string' ? speaker : '';
    const t = this.now();
    this.playing = { speaker: who, priority: typeof priority === 'string' ? priority : 'combat' };
    this.lastStart = t;
    this.lastBySpeaker.set(who, t);
  }
  ended() { this.playing = null; }
}
