// Hub portraits, journal chapter, gear/shop detail, and the footer glyphs.
// Portrait files live in art/portraits/ (burst webp). Dialogue portraits stay in burst_ui.js.
import { BURST_PRESENT } from './burst_present.js';
import { QUESTS, errandsDone } from './data.js';
import { compareLines, compareToEquipped, score, loreOf, RARITY, SLOT_LABEL, targetSlot } from './loot.js';
import { arrowKind, arrowMark } from './gear_arrows.js';

const PORTRAITS = [
  'alder_neutral', 'alder_proud', 'alder_worried', 'aud_neutral', 'aud_relieved', 'aud_stern',
  'bram_neutral', 'bram_warm', 'dagna_determined', 'dagna_neutral', 'dagna_warm',
  'halvard_alarmed', 'halvard_intrigued', 'halvard_neutral', 'hel_neutral', 'hel_warm',
  'hilde_neutral', 'hilde_resolute', 'hilde_worried', 'hollis_neutral', 'hollis_warm',
  'hrefna_determined', 'hrefna_neutral', 'hrefna_warm', 'ingrith_neutral', 'ingrith_warm',
  'kindle_determined', 'kindle_neutral', 'kindle_warm', 'liss_neutral', 'liss_warm',
  'lumi_determined', 'lumi_neutral', 'lumi_warm', 'sable_neutral', 'sable_pleased', 'sable_sharp',
  'sigrun_determined', 'sigrun_neutral', 'sigrun_warm', 'tobble_neutral', 'tobble_warm',
  'ulfar_determined', 'ulfar_neutral', 'ulfar_warm', 'veyra_fierce', 'veyra_grieving',
  'veyra_hooded_silhouette', 'veyra_neutral', 'veyra_redeemed',
];
void PORTRAITS;

// Class face if one of those portraits fits, otherwise the closest existing match.
const CLASS_FACE = {
  runeguard: 'hilde_neutral',
  grovekeeper: 'liss_warm',
  stormborn: 'sigrun_determined',
  cinderknight: 'kindle_determined',
  seer: 'alder_neutral',
  wildcaller: 'bram_warm',
};

const WEAPON = new Set(['primary', 'secondary', 'ranged']);
const ARMOR = new Set(['helm', 'chest', 'legs', 'feet', 'arms', 'gloves', 'cloak']);
const TRINKET = new Set(['neck', 'ringL', 'ringR', 'belt']);

const GIVER_WORD = /\b(bram|halvard|alder|hilde|ilse|marla|wren|tib|brannoc|sable|tova|bryony|signe|burrowmoss|tobble|orri)\b/i;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function portraitUrl(file) {
  const url = 'art/portraits/' + file + '.webp';
  return BURST_PRESENT.has(url) ? url : '';
}

export function heroPortrait(cls) {
  const file = CLASS_FACE[cls] || 'bram_neutral';
  return portraitUrl(file) || portraitUrl('bram_neutral') || '';
}

export function gearGroup(slot) {
  if (WEAPON.has(slot)) return 'weapon';
  if (ARMOR.has(slot)) return 'armor';
  if (TRINKET.has(slot)) return 'trinket';
  return 'item';
}

export function powerCell(S, it) {
  if (!it || !it.slot) return '';
  const gear = (S && S.gear) || {};
  const mine = Math.round(score(it) * 100);
  const sl = targetSlot(S, it);
  const cur = sl && gear[sl];
  const worn = cur === it;
  if (worn) return `<span class="pwr"><b class="ebadge" title="Equipped">E</b> ${mine}</span>`;
  const dir = compareToEquipped(it, gear);
  const d = cur ? Math.round((score(it) - score(cur)) * 100) : mine;
  const cls = dir > 0 ? 'up' : dir < 0 ? 'dn' : 'flat';
  const arrow = dir > 0 ? '▲' : dir < 0 ? '▼' : '–';
  const sign = d > 0 ? '+' : '';
  return `<span class="pwr ${cls}">${mine} <b class="${cls}">${sign}${d} ${arrow}</b></span>`;
}

function lineHTML(row) {
  const cls = row.flat ? 'flat' : row.up ? 'up' : row.dn ? 'dn' : 'flat';
  const dir = row.flat ? 0 : row.up ? 1 : row.dn ? -1 : 0;
  const from = row.from == null ? '—' : row.from;
  return `<div class="dline ${cls}"><span class="dl">${esc(row.label)}</span><span class="dv">${esc(from)}</span><span class="to" aria-hidden="true">→</span><span class="dv">${esc(row.to)}</span><b class="${cls}">${esc(row.delta)}</b><i class="am" data-arrow="${dir}"></i></div>`;
}

export function gearDetailHTML(S, it, opts) {
  opts = opts || {};
  if (!it) {
    return `<p class="quiet">Choose a piece. Its numbers sit beside what you have on.</p><div class="gacts"><button type="button" class="wbtn" id="${opts.backId || 'gearBack'}">Back</button></div>`;
  }
  const rar = (RARITY[it.rar] || RARITY[0]).name;
  const slot = SLOT_LABEL[it.slot] || it.slot || '';
  const lore = loreOf(it);
  const lines = compareLines(S, it);
  const worn = opts.worn;
  const head = worn ? 'Equipped' : (opts.kicker || `${rar} · ${slot}`);
  const act = opts.action || '';
  const dis = opts.disabled ? ' disabled' : '';
  const ic = it.slot ? `<i class="ic" data-up="${it.up || 0}" data-ic="${esc(it.slot)}:${it.rar}:${(it.gems || []).map((g) => g || '-').join(',')}"></i>` : '';
  return `<div class="dtop">${ic}<div><p class="kicker">${esc(head)}</p><h3>${esc(it.name)}</h3></div></div>`
    + (lore ? `<p class="lore">“${esc(lore)}”</p>` : '')
    + `<p class="kicker">${worn ? 'What it gives you' : 'Compared with equipped'}</p>`
    + (lines.length ? `<div class="dlines">${lines.map(lineHTML).join('')}</div>` : '<p class="quiet">About the same as what you have on.</p>')
    + `<div class="gacts"><button type="button" class="wbtn" id="${opts.backId || 'gearBack'}">Back</button>`
    + (act ? `<button type="button" class="wbtn warn" id="${opts.actId || 'gearAct'}"${dis}>${esc(act)}</button>` : '')
    + `</div>`;
}

export function shopDetailHTML(S, row, bank) {
  if (!row) return gearDetailHTML(S, null, { backId: 'shopBack' });
  if (row.it) {
    const sell = row.kind === 'sell';
    const verb = bank ? (sell ? 'Take' : 'Deposit') : sell ? 'Sell' : 'Buy';
    return gearDetailHTML(S, row.it, {
      backId: 'shopBack', actId: 'shopAct', action: verb, disabled: !!row.cant,
      kicker: `${(RARITY[row.it.rar] || RARITY[0]).name} · ${row.price} g`,
    });
  }
  const verb = bank ? 'Deposit' : row.kind === 'sell' ? 'Sell' : 'Buy';
  return `<div class="dtop"><div><p class="kicker">${esc(verb)}</p><h3>${esc(row.name)}</h3></div></div>`
    + `<p class="lore">${esc(row.about || '')}</p>`
    + (row.price != null ? `<p class="dline"><span class="dl">Price</span><span class="dv">${esc(row.price)} g</span></p>` : '')
    + `<div class="gacts"><button type="button" class="wbtn" id="shopBack">Back</button>`
    + `<button type="button" class="wbtn warn" id="shopAct"${row.cant ? ' disabled' : ''}>${esc(verb)}</button></div>`;
}

export function mountArrows(root) {
  if (!root) return;
  root.querySelectorAll('i.am[data-arrow]').forEach((el) => {
    const cv = arrowMark(+el.dataset.arrow, 1);
    cv.setAttribute('aria-hidden', 'true');
    el.replaceWith(cv);
  });
}

function stepOf(S, id) {
  const Q = QUESTS[id]; if (!Q) return '';
  const st = (S.quests || {})[id];
  let step = (Q.steps && Q.steps[st]) || '';
  if (typeof step === 'function') { try { step = step(S); } catch (e) { step = ''; } }
  return String(step || '').split('\n')[0].trim();
}

const STORY = [
  ['harbor', 'The Road to the Rift'],
  ['altar', 'The Cold Altar'],
  ['gate', 'Keeper of the Gate'],
  ['forge_riot', 'Sparks in the Street'],
  ['vh_spring', 'The Violet Spring'],
  ['rotwood', 'The Rotwood Hollow'],
  ['verdant', 'The Verdant Heart'],
];

export function chapterOf(S) {
  const q = (S && S.quests) || {};
  const live = (id) => q[id] === 1 || q[id] === 2;
  for (const [id, title] of STORY) {
    if (live(id)) return { title, next: stepOf(S, id), empty: false };
  }
  for (const [id, Q] of Object.entries(QUESTS)) {
    if (Q && Q.story && live(id)) return { title: Q.title, next: stepOf(S, id), empty: false };
  }
  if (S && errandsDone(S) < 3) {
    for (const id of ['bread', 'tea', 'cat']) {
      const st = q[id] || 0;
      if (st >= 3) continue;
      const who = ((QUESTS[id] && QUESTS[id].giver) || 'someone').split(' ')[0];
      const next = st ? stepOf(S, id) : `Ask ${who} in town.`;
      return { title: 'Lantern Eve', next, empty: false };
    }
  }
  for (const [id, Q] of Object.entries(QUESTS)) {
    if (live(id)) return { title: Q.title, next: stepOf(S, id), empty: false };
  }
  return { title: 'Between chapters', next: 'All quiet across the realms. Ask Bram or Halvard for rumours.', empty: true };
}

function isGiver(npc, line) {
  const blob = `${(npc && npc.name) || ''} ${(npc && npc.id) || ''} ${line || ''}`.toLowerCase();
  if (GIVER_WORD.test(blob)) return true;
  for (const Q of Object.values(QUESTS)) {
    const words = String(Q.giver || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
    if (words.some((w) => blob.includes(w))) return true;
  }
  return false;
}

export function noteHeard(G, npc, line) {
  const text = String(line || '').trim();
  if (!G || !text || !isGiver(npc, text)) return;
  const name = String((npc && npc.name) || 'Someone').replace(/\s*\(.*\)\s*$/, '').trim();
  G.lastHeard = { name, line: text.replace(/^["“]+|["”]+$/g, '') };
  const el = document.getElementById('chapterHeard');
  if (el) {
    el.hidden = false;
    el.textContent = `Last Heard: ${G.lastHeard.name} — “${G.lastHeard.line}”`;
  }
}

export function paintChapter(G) {
  const box = document.getElementById('chapterBanner'); if (!box || !G || !G.S) return;
  const ch = chapterOf(G.S);
  const title = document.getElementById('chapterTitle');
  const next = document.getElementById('chapterNext');
  const heard = document.getElementById('chapterHeard');
  if (title) title.textContent = ch.title;
  if (next) next.textContent = ch.next;
  box.classList.toggle('empty', !!ch.empty);
  if (heard) {
    if (G.lastHeard && G.lastHeard.line) {
      heard.hidden = false;
      heard.textContent = `Last Heard: ${G.lastHeard.name} — “${G.lastHeard.line}”`;
    } else {
      heard.hidden = true;
      heard.textContent = '';
    }
  }
}

export function paintWho(G) {
  if (!G || !G.S) return;
  const S = G.S;
  const hero = (G.HERO && S.cls && G.HERO[S.cls]) || null;
  const name = document.getElementById('hubName');
  const lv = document.getElementById('hubLv');
  const gold = document.getElementById('hubGold');
  const bar = document.getElementById('hubHp');
  const img = document.getElementById('hubFace');
  if (name) name.textContent = hero ? hero.cls : 'Hero';
  if (lv) lv.textContent = `Lv ${S.lv || 1}`;
  if (gold) gold.textContent = `${S.gold || 0} g`;
  if (bar && G.combat && G.combat.maxHp) {
    const max = G.combat.maxHp() || 1;
    const hp = S.hp == null ? max : S.hp;
    bar.style.width = `${Math.max(0, Math.min(100, (hp / max) * 100))}%`;
  }
  if (img) {
    const url = heroPortrait(S.cls);
    if (url && img.getAttribute('src') !== url) img.src = url;
    img.hidden = !url;
    img.alt = '';
  }
}

function paintGlyphs() {
  const kind = document.documentElement.dataset.input || 'keyboard';
  document.querySelectorAll('[data-glyphs]').forEach((el) => el.dataset.show = kind);
}

let touchAt = 0;
export function noteInput(kind) {
  if (kind !== 'keyboard' && kind !== 'mouse' && kind !== 'gamepad' && kind !== 'touch') return;
  if ((kind === 'mouse' || kind === 'keyboard') && performance.now() - touchAt < 700) return;
  if (kind === 'touch') touchAt = performance.now();
  const root = document.documentElement;
  if (root.dataset.input === kind) return;
  root.dataset.input = kind;
  paintGlyphs();
}

function pokePad(G) {
  try {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const btn = gp.buttons && [...gp.buttons].some((b) => b && (b.pressed || b.value > 0.5));
      const ax = gp.axes && [...gp.axes].some((v) => Math.abs(v) > 0.4);
      if (btn || ax) { noteInput('gamepad'); return; }
    }
  } catch (e) { /* no gamepad access */ }
}

export function attachMenuFit(G) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (!document.documentElement.dataset.input) document.documentElement.dataset.input = coarse ? 'touch' : 'keyboard';
  paintGlyphs();
  G.noteInput = noteInput;
  G.notePad = () => pokePad(G);
  G.paintWho = () => paintWho(G);
  G.paintChapter = () => paintChapter(G);
  addEventListener('keydown', (e) => { if (!e.repeat && e.key !== 'Unidentified') noteInput('keyboard'); });
  addEventListener('pointerdown', (e) => noteInput(e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse'), true);
  addEventListener('mousemove', (e) => { if (e.pointerType && e.pointerType !== 'mouse') return; noteInput('mouse'); }, { passive: true });
  paintWho(G);
}

export function arrowHint(it, gear) {
  const kind = arrowKind(it, gear);
  return kind === 'up' ? 1 : kind === 'down' ? -1 : 0;
}
