// All of the interface that sits over the canvas. main.js drives it through the object returned by
// createUI; everything the player chooses goes back out through `actions`.
import { TEAMS } from '../config.js';
import { ICONS, roundBurst, sharedDefs, use } from './art.js';
import { createHud, scoreLine } from './hud.js';
import { createHelp, createSeats } from './sheets.js';
import { loadChoices, saveChoices } from './setup.js';
import { createTitle } from './title.js';

// Read after the losers' name: "Dots: slammed over the edge".
const HOW = {
  clothesline: 'clotheslined over the edge',
  slam: 'slammed over the edge',
  friendly: 'knocked off by their own partner',
  dragged: 'dragged over by their own partner',
  floor: 'shaken off with the edge',
  self: 'over the edge without any help',
};
// Long enough that a player still hammering pull cannot skip a card before seeing it.
const CARD_GUARD = 650;

const make = (cls, html = '', tag = 'div') => {
  const el = document.createElement(tag);
  el.className = cls;
  el.innerHTML = html;
  return el;
};
const toggles = `
  <button type="button" class="text-button" data-toggle="sfx">${ICONS.sfx}<span>Sound</span></button>
  <button type="button" class="text-button" data-toggle="music">${ICONS.music}<span>Music</span></button>`;

export function createUI(root, { input, audio, actions }) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const choices = loadChoices();
  const sound = (name) => audio?.ui?.(name);

  root.insertAdjacentHTML('beforeend', sharedDefs());
  const live = make('sr');
  live.setAttribute('aria-live', 'polite');
  const announce = (text) => {
    live.textContent = '';
    requestAnimationFrame(() => (live.textContent = text));
  };

  const title = createTitle({ input, actions, choices, openSheet, announce });
  const hud = createHud({ input, actions });
  const sheets = {
    help: createHelp({ input, reducedMotion: () => motion.matches }),
    seats: createSeats({ input, choices, onChange: () => title.refresh() }),
  };
  const stage = make('stage'); // countdown and captions
  stage.setAttribute('aria-hidden', 'true');
  const ribbon = make('replay', `<span class="replay-ribbon">${ICONS.replay}Replay</span>${actions.skip ? '<button type="button" class="text-button replay-skip" data-do="skip" data-first>Skip</button>' : ''}`);
  const card = make('card-layer layer', '', 'section');
  card.setAttribute('role', 'dialog');
  const pauseEl = make('pause sheet layer', `<div class="sheet-card"><h2 class="sheet-title">Paused</h2><div class="pause-buttons">
      <button type="button" class="big-button" data-do="resume" data-first>Resume</button>
      <button type="button" class="text-button" data-do="help">${ICONS.help}<span>How to play</span></button>
      <div class="pair-buttons">${toggles}</div>
      <button type="button" class="text-button" data-do="quit"><span>Quit to menu</span></button></div></div>`, 'section');
  pauseEl.setAttribute('role', 'dialog');
  pauseEl.setAttribute('aria-modal', 'true');
  pauseEl.setAttribute('aria-label', 'Paused');
  ribbon.hidden = card.hidden = pauseEl.hidden = true;
  root.append(hud.el, stage, ribbon, title.el, card, pauseEl, sheets.help.el, sheets.seats.el, live);

  // ---- Layers and focus ----
  let openName = null; // which sheet is open
  let sheetOpener = null;
  let seats = [];
  let guardUntil = 0;
  let focusTimer = 0;

  const topLayer = () => {
    if (openName) return sheets[openName].el;
    if (!pauseEl.hidden) return pauseEl;
    if (!card.hidden) return card;
    if (!title.el.hidden) return title.el;
    if (!ribbon.hidden && actions.skip) return ribbon;
    return null;
  };
  function sync() {
    const top = topLayer();
    for (const el of [title.el, card, pauseEl, sheets.help.el, sheets.seats.el]) el.inert = el !== top;
    input.setMode?.(top ? 'menu' : 'play');
    input.showTouch(!hud.el.hidden && seats.some((s) => s.device === 'touch' || s.device === 'any'));
    hud.el.classList.toggle('quiet', !card.hidden || !ribbon.hidden);
    hud.el.classList.toggle('paused', !pauseEl.hidden);
    if (!top) document.activeElement?.blur?.();
  }
  function focusFirst(layer, delay = 0) {
    clearTimeout(focusTimer);
    guardUntil = performance.now() + delay;
    const go = () => layer === topLayer() && layer.querySelector('[data-first]')?.focus({ preventScroll: true });
    if (delay) focusTimer = setTimeout(go, delay);
    else go();
  }
  function openSheet(name, opener) {
    sheetOpener = opener;
    openName = name;
    sheets[name].el.hidden = false;
    sheets[name].open();
    sync();
    focusFirst(sheets[name].el);
  }
  function closeSheet() {
    if (!openName) return;
    sheets[openName].close();
    sheets[openName].el.hidden = true;
    openName = null;
    sync();
    sheetOpener?.focus();
  }

  // Move the focus to the nearest button in the direction pressed.
  function moveFocus(dir) {
    const layer = topLayer();
    if (!layer) return;
    const buttons = [...layer.querySelectorAll('button')].filter((b) => b.offsetParent);
    const from = document.activeElement;
    if (!buttons.includes(from)) {
      layer.querySelector('[data-first]')?.focus();
      return;
    }
    const a = from.getBoundingClientRect();
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    let best = null;
    let bestCost = Infinity;
    for (const b of buttons) {
      if (b === from) continue;
      const r = b.getBoundingClientRect();
      // Gaps between the facing edges, so wide and narrow buttons compare fairly.
      const along = dx ? (dx > 0 ? r.left - a.right : a.left - r.right) : dy > 0 ? r.top - a.bottom : a.top - r.bottom;
      const ahead = dx * (r.left + r.right - a.left - a.right) + dy * (r.top + r.bottom - a.top - a.bottom);
      if (ahead <= 0 || along < -14) continue;
      const across = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
      const centre = dx ? Math.abs(r.top + r.bottom - a.top - a.bottom) : Math.abs(r.left + r.right - a.left - a.right);
      if (dx && across > 0) continue; // left and right stay on the row
      const cost = Math.max(0, along) + across * 3 + centre * 0.2;
      if (cost < bestCost) {
        bestCost = cost;
        best = b;
      }
    }
    if (best) {
      best.focus();
      sound('move');
    } else if (dy) layer.querySelector('.sheet-body')?.scrollBy({ top: dy * 120 });
  }

  input.onPress((action, device) => {
    const layer = topLayer();
    if (!layer) {
      if (action === 'start' && !hud.el.hidden) {
        sound('select');
        actions.pause?.();
      }
      return;
    }
    root.classList.add('show-focus');
    if (action === 'select') {
      const target = layer.contains(document.activeElement) ? document.activeElement : layer.querySelector('[data-first]');
      target?.click();
    } else if (action === 'back' || action === 'start') {
      if (openName) {
        sound('back');
        closeSheet();
      } else if (layer === pauseEl) {
        sound('back');
        actions.resume?.();
      } else if (action === 'start' && device !== 'keyboard') layer.querySelector('[data-first]')?.click();
    } else moveFocus(action);
  });
  addEventListener('keydown', (e) => e.key === 'Tab' && root.classList.add('show-focus'), true);
  addEventListener('pointerdown', () => root.classList.remove('show-focus'), true);

  // Browsers only allow sound after a press, and phones can take it away again mid-game.
  for (const type of ['pointerup', 'keydown']) addEventListener(type, (e) => e.repeat || audio?.unlock?.(), true);

  // Keep Tab inside whatever is open.
  root.addEventListener('keydown', (e) => {
    const layer = topLayer();
    if (e.key !== 'Tab' || !layer) return;
    const buttons = [...layer.querySelectorAll('button')].filter((b) => b.offsetParent);
    const end = e.shiftKey ? buttons[0] : buttons[buttons.length - 1];
    if (document.activeElement === end) {
      e.preventDefault();
      (e.shiftKey ? buttons[buttons.length - 1] : buttons[0]).focus();
    }
  });

  // ---- Buttons ----
  function showOptions() {
    for (const b of root.querySelectorAll('[data-toggle]')) {
      const on = choices[b.dataset.toggle];
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', b.dataset.toggle === 'sfx' ? 'Sound effects' : 'Music');
      b.title = `${b.dataset.toggle === 'sfx' ? 'Sound' : 'Music'}: ${on ? 'on' : 'off'}`;
    }
  }
  root.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (performance.now() < guardUntil) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      audio?.unlock?.();
      sound(b.dataset.do === 'close' || b.dataset.do === 'quit' ? 'back' : 'select');
      const { toggle } = b.dataset;
      if (toggle) {
        choices[toggle] = !choices[toggle];
        saveChoices(choices);
        showOptions();
        actions.setOption?.(toggle, choices[toggle]);
      }
    },
    true,
  );
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || title.el.contains(b)) return; // the title looks after its own
    const act = {
      close: closeSheet,
      help: () => openSheet('help', b),
      resume: () => actions.resume?.(),
      quit: () => actions.quit?.(),
      next: () => actions.next?.(),
      rematch: () => actions.rematch?.(),
      skip: () => actions.skip?.(),
    }[b.dataset.do];
    act?.();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !hud.el.hidden && !topLayer()) actions.pause?.();
  });

  // ---- Stage: countdown and captions ----
  let stageTimer = 0;
  function clearStage() {
    clearTimeout(stageTimer);
    stage.replaceChildren();
  }
  const safe = (text) => {
    const span = document.createElement('span');
    span.textContent = text;
    return span.innerHTML;
  };

  function countdown(n) {
    clearStage();
    if (n === null || n === undefined) return;
    const go = n === 'GO';
    const el = make(`count ${go ? 'go' : ''}`, `${roundBurst(go ? 'var(--red)' : 'var(--yellow)', go ? 26 : 18)}<b>${go ? 'Go!' : safe(n)}</b>`);
    stage.append(el);
    if (goal && !go) stage.append(make('goal-line', `<span>${goal}</span>`));
    announce(go ? 'Go!' : String(n));
    if (go) {
      goal = '';
      stageTimer = setTimeout(clearStage, 650);
    }
  }
  let goal = '';

  /** tone: 0 or 1 for a team, 'warn', or nothing for plain yellow. */
  function caption(text, { tone = null, big = false } = {}) {
    clearStage();
    if (!text) return;
    const team = tone === 0 || tone === 'red' || tone === 'stripes' ? 'red' : tone === 1 || tone === 'blue' || tone === 'dots' ? 'blue' : tone === 'warn' || tone === 'bad' ? 'warn' : 'plain';
    const el = make(`caption ${team} ${big ? 'big' : ''}`, `<span>${safe(text)}</span>`);
    el.style.setProperty('--len', Math.max(8, String(text).length));
    stage.append(el);
    announce(text);
    stageTimer = setTimeout(clearStage, big ? 1700 : 1250);
  }

  // ---- Cards ----
  const roundNumber = (rounds) => (Array.isArray(rounds) ? rounds.length : Number(rounds) || 0);
  function openCard(cls, html, label) {
    clearStage();
    ribbon.hidden = true;
    title.el.hidden = true;
    card.className = `card-layer layer ${cls}`;
    card.setAttribute('aria-label', label);
    card.innerHTML = html;
    card.hidden = false;
    sync();
    focusFirst(card, CARD_GUARD);
    announce(label);
  }
  const scoreboard = (scores, target, winner) => `<div class="scoreboard">${scoreLine(0, scores[0], target, winner === 0)}<b class="tally">${scores[0]}<i>to</i>${scores[1]}</b>${scoreLine(1, scores[1], target, winner === 1)}</div>`;
  const known = (winner) => (winner === 0 || winner === 1 ? winner : null);

  function roundCard({ winner, how, line, scores, rounds, target = 3 }) {
    const team = known(winner);
    const n = roundNumber(rounds);
    const head = team === null ? 'Dead heat' : `${TEAMS[team].name} win`;
    const why = team === null ? 'Everybody went over at once' : HOW[how] ? `${TEAMS[1 - team].name}: ${HOW[how]}` : '';
    openCard(
      `round team-${team ?? 'none'}`,
      `<div class="result-card">
        <div class="headline">${n ? `<span class="round-number">Round ${n}</span>` : ''}<h2>${head}</h2></div>
        ${why ? `<p class="why">${why}</p>` : ''}${line ? `<p class="joke">${safe(line)}</p>` : ''}
        ${scoreboard(scores, target, team)}
        <button type="button" class="big-button" data-do="next" data-first>Next round</button>
      </div>`,
      `${head}. ${why}. ${scores[0]} to ${scores[1]}.`,
    );
  }

  function matchCard({ winner, line, scores, target = 3 }) {
    const team = known(winner) ?? (scores[0] >= scores[1] ? 0 : 1);
    const head = `${TEAMS[team].name} win the match`;
    openCard(
      `match team-${team}`,
      `<div class="result-card">
        <div class="rosette">${roundBurst('var(--yellow)', 24)}${use(`face-${team}`, 'sock left')}${use(`face-${team}`, 'sock right')}</div>
        <div class="headline"><h2>${TEAMS[team].name} win the match!</h2></div>
        ${line ? `<p class="joke">${safe(line)}</p>` : ''}
        ${scoreboard(scores, target, team)}
        <div class="pair-buttons"><button type="button" class="big-button" data-do="rematch" data-first>Rematch</button>
        <button type="button" class="text-button" data-do="quit"><span>Menu</span></button></div>
      </div>`,
      `${head}, ${scores[0]} to ${scores[1]}.`,
    );
  }

  // ---- Contract ----
  let optionsSent = false;
  return {
    showTitle() {
      clearStage();
      hud.el.hidden = card.hidden = pauseEl.hidden = ribbon.hidden = true;
      if (openName) closeSheet();
      title.el.hidden = false;
      title.refresh();
      showOptions();
      sync();
      focusFirst(title.el);
      if (!optionsSent) {
        // Remembered switches only reach main once it is up and asking for the title.
        optionsSent = true;
        actions.setOption?.('music', choices.music);
        actions.setOption?.('sfx', choices.sfx);
      }
    },
    showHud(match) {
      title.el.hidden = card.hidden = pauseEl.hidden = ribbon.hidden = true;
      if (openName) closeSheet();
      seats = match.seats;
      showOptions();
      hud.show(match);
      const mine = seats.findIndex((s) => s.kind === 'human');
      goal = match.round > 1 ? '' : mine < 0 ? 'Both socks off and the pair is out' : `Knock both <b>${TEAMS[mine < 2 ? 1 : 0].name}</b> off the edge`;
      if (match.round <= 1 && seats.some((s, i) => s.kind === 'human' && i > 1) && seats.some((s, i) => s.kind === 'human' && i < 2)) goal = 'Knock both of the other pair off the edge';
      sync();
    },
    updateHud: hud.update,
    tags: hud.tags,
    countdown,
    caption,
    replay(on) {
      clearStage();
      ribbon.hidden = !on;
      sync();
      if (on && actions.skip) focusFirst(ribbon, CARD_GUARD);
    },
    roundCard,
    matchCard,
    pause(on) {
      if (openName) closeSheet();
      pauseEl.hidden = !on;
      sync();
      if (on) focusFirst(pauseEl);
      else if (topLayer()) focusFirst(topLayer());
    },
    /** What the player has chosen so far: { music, sfx, level, arena, ... }. */
    options: choices,
  };
}
