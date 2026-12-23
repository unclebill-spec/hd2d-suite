// One menu hub inside #heroui. The hero screen, quest log, and pause card keep their renderers;
// this module only shows one of them at a time and moves the log and pause into the hub.

const ORDER = ['hero', 'gear', 'spells', 'journal', 'almanac', 'camp'];
const HUI_OF = { hero: 0, gear: 3, spells: 2, almanac: 4 };
const JSUB = ['main', 'errands', 'hunts'];

export function attachHub(G) {
  const heroui = document.getElementById('heroui');
  const rail = document.getElementById('hubRail');
  const journal = document.getElementById('hubJournal');
  const camp = document.getElementById('hubCamp');
  if (!heroui || !rail) return;
  const log = document.getElementById('log');
  const pause = document.getElementById('pause');
  if (log && journal && log.parentNode !== journal) {
    journal.appendChild(log);
    log.classList.add('hosted');
  }
  if (pause && camp && pause.parentNode !== camp) {
    camp.appendChild(pause);
    pause.classList.add('hosted');
  }
  if (!heroui.dataset.journal) heroui.dataset.journal = 'main';
  if (!heroui.dataset.almanac) heroui.dataset.almanac = 'factions';

  function blocked() {
    if (G.title || G.busy || G.dlg || G.picking || G.shop || G.asking || G.downed) return true;
    if (G.intro && G.intro.active) return true;
    if (G.wheel && G.wheel.state && G.wheel.state().open) return true;
    return false;
  }
  function paintRail(id) {
    rail.querySelectorAll('[data-hub]').forEach((b) => b.classList.toggle('on', b.dataset.hub === id));
  }
  function paintJournal() {
    const which = heroui.dataset.journal || 'main';
    document.querySelectorAll('#journalTabs [data-j]').forEach((b) => b.classList.toggle('on', b.dataset.j === which));
  }
  function paintAlmanac() {
    const which = heroui.dataset.almanac || 'factions';
    document.querySelectorAll('#almanacTabs [data-al]').forEach((b) => b.classList.toggle('on', b.dataset.al === which));
  }
  function showPlay(id) {
    const lore = heroui.dataset.almanac === 'lore';
    return id === 'hero' || id === 'gear' || id === 'spells' || (id === 'almanac' && !lore);
  }
  function paneShow(id) {
    heroui.dataset.hub = id;
    heroui.hidden = false;
    G.hub = id;
    paintRail(id);
    const play = document.getElementById('hubPlay');
    const almanac = document.getElementById('hubAlmanac');
    if (play) play.hidden = !showPlay(id);
    if (journal) journal.hidden = id !== 'journal';
    if (almanac) almanac.hidden = id !== 'almanac';
    if (camp) camp.hidden = id !== 'camp';
    if (log) log.hidden = id !== 'journal';
    if (id !== 'camp' && pause && !G.pause) pause.hidden = true;
  }
  function clearLog() {
    G.log = false;
    const b = document.getElementById('btnLog');
    if (b) b.classList.remove('on');
    if (log) log.hidden = true;
  }
  function applyTab(id, keepTab) {
    if (!G.hui || HUI_OF[id] == null) return;
    if (keepTab) return;
    if (id === 'hero') {
      if (G.hui.tab !== 0 && G.hui.tab !== 1) { G.hui.tab = 0; G.hui.i = 0; }
      return;
    }
    if (G.hui.tab !== HUI_OF[id]) { G.hui.tab = HUI_OF[id]; G.hui.i = 0; }
  }
  function sameOpen(id, opt) {
    if (G.hub !== id) return false;
    if (id !== 'camp') return true;
    return !!opt.opts === !!G.opts;
  }

  function open(id, opt) {
    opt = opt || {};
    if (!ORDER.includes(id) || blocked()) return false;
    if (sameOpen(id, opt)) {
      if (id === 'almanac') {
        heroui.dataset.almanac = 'factions';
        paintAlmanac();
        const play = document.getElementById('hubPlay');
        if (play) play.hidden = false;
      }
      if (id === 'journal' && G.drawLog) G.drawLog();
      else if (G.drawHero && (id === 'hero' || id === 'gear' || id === 'spells' || id === 'almanac')) G.drawHero();
      return true;
    }
    G._hubInner = true;
    try {
      if (G.opts && !(id === 'camp' && opt.opts)) {
        if (G.setOpts) G.setOpts(false);
        if (G.unhostCamp) G.unhostCamp();
      }
      if (id !== 'journal') clearLog();
      G.heroUI = false;
      applyTab(id, !!opt.keepTab);
      if (id === 'almanac') { heroui.dataset.almanac = 'factions'; paintAlmanac(); }
      if (G.pause && (id !== 'camp' || opt.opts) && G.setPause) G.setPause(false);
      paneShow(id);
      if (id === 'journal') {
        G.log = true;
        G.heroUI = false;
        const b = document.getElementById('btnLog');
        if (b) b.classList.add('on');
        if (log) log.hidden = false;
        paintJournal();
        if (G.drawLog) G.drawLog();
      } else if (id === 'camp' && opt.opts) {
        G.heroUI = false;
        if (G.hostCamp) G.hostCamp();
        if (G.setOpts) G.setOpts(true);
        if (G.pauseSetTab) G.pauseSetTab(0);
      } else if (id === 'camp') {
        G.heroUI = false;
        if (G.setPause) G.setPause(true);
        if (!G.pause) {
          heroui.hidden = true;
          G.hub = null;
          if (camp) camp.hidden = true;
          return false;
        }
        if (G.pauseSetTab) G.pauseSetTab(0);
      } else {
        G.heroUI = true;
        if (G.PR && G.PR.ensure && G.S) G.PR.ensure(G.S);
        paintAlmanac();
        if (G.drawHero) G.drawHero();
      }
      return true;
    } finally {
      G._hubInner = false;
    }
  }

  function close() {
    if (!G.hub && !G.heroUI && !G.log && !G.opts && !G.pause) {
      heroui.hidden = true;
      return;
    }
    G._hubInner = true;
    try {
      const wasPause = !!G.pause;
      G.hub = null;
      G.heroUI = false;
      clearLog();
      heroui.hidden = true;
      if (journal) journal.hidden = true;
      if (camp) camp.hidden = true;
      if (wasPause && G.setPause) G.setPause(false);
      if (G.opts && G.setOpts) G.setOpts(false);
      if (!G.pause && G.unhostCamp) G.unhostCamp();
    } finally {
      G._hubInner = false;
    }
  }

  function hubCycle(d) {
    const cur = ORDER.indexOf(G.hub);
    const i = cur < 0 ? 0 : (cur + (d || 0) + ORDER.length) % ORDER.length;
    return open(ORDER[i]);
  }
  function journalSub(d) {
    const cur = JSUB.indexOf(heroui.dataset.journal || 'main');
    const i = ((cur < 0 ? 0 : cur) + (d || 0) + JSUB.length) % JSUB.length;
    heroui.dataset.journal = JSUB[i];
    paintJournal();
  }
  function setAlmanac(which) {
    heroui.dataset.almanac = which === 'lore' ? 'lore' : 'factions';
    paintAlmanac();
    if (G.hub !== 'almanac') return;
    const play = document.getElementById('hubPlay');
    const lore = heroui.dataset.almanac === 'lore';
    if (play) play.hidden = lore;
    if (lore) { if (G.drawLog) G.drawLog(); }
    else {
      if (G.hui && G.hui.tab !== 4) { G.hui.tab = 4; G.hui.i = 0; }
      if (G.drawHero) G.drawHero();
    }
  }
  function hubSync() {
    if (!G.hui) return;
    const map = ['hero', 'hero', 'spells', 'gear', 'almanac'];
    const id = map[G.hui.tab] || 'hero';
    G._hubInner = true;
    try {
      if (G.log) clearLog();
      const wasOpts = !!G.opts;
      if (wasOpts && G.setOpts) G.setOpts(false);
      if (wasOpts && G.unhostCamp) G.unhostCamp();
      if (G.pause && G.setPause) G.setPause(false);
      G.heroUI = true;
      if (id === 'almanac') { heroui.dataset.almanac = 'factions'; paintAlmanac(); }
      paneShow(id);
    } finally {
      G._hubInner = false;
    }
  }

  rail.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-hub]');
    if (!b || !rail.contains(b)) return;
    open(b.dataset.hub);
  });
  const jt = document.getElementById('journalTabs');
  if (jt) jt.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-j]');
    if (!b) return;
    heroui.dataset.journal = b.dataset.j;
    paintJournal();
  });
  const at = document.getElementById('almanacTabs');
  if (at) at.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-al]');
    if (!b) return;
    setAlmanac(b.dataset.al);
  });

  G.hub = null;
  G.openHub = open;
  G.closeHub = close;
  G.hubCycle = hubCycle;
  G.hubSync = hubSync;
  G.journalSub = journalSub;
  paintJournal();
  paintAlmanac();
}
