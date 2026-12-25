// Everything on screen while socks are fighting. updateHud and tags run every frame, so they only
// touch the DOM when a value changes, and only move things with transforms.
import { TEAMS, ROUND, partnerOf, teamOf } from '../config.js';
import { ICONS, dial, use } from './art.js';

const PHASES = [
  { from: 0, name: 'Wash' },
  { from: ROUND.shrink[0].at / 2, name: 'Rinse' },
  { from: ROUND.shrink[0].at, name: 'Spin' },
];
const cap = (text, wide = '') => `<kbd class="${wide}">${text}</kbd>`;

/** The buttons for a device, as key caps. */
export function controlsFor(device) {
  if (device === 'arrows') return { run: '<span class="keys">' + ['←', '↑', '↓', '→'].map((k) => cap(k)).join('') + '</span>', pull: cap('Enter', 'wide') };
  if (device === 'touch') return { run: cap('Left thumb', 'wide'), pull: cap('Right thumb', 'wide') };
  if (device?.startsWith('pad')) return { run: cap('Stick', 'wide'), pull: cap('Any button', 'wide') };
  return { run: '<span class="keys">' + ['W', 'A', 'S', 'D'].map((k) => cap(k)).join('') + '</span>', pull: cap('Space', 'wide') };
}

/** Rounds won, as socks pegged on a line. `fresh` is the team whose newest sock should drop in. */
export function scoreLine(team, won, target, fresh = false) {
  let socks = '';
  for (let i = 0; i < target; i++) {
    const has = i < won;
    socks += `<span class="won ${has ? 'has' : ''} ${fresh && i === won - 1 ? 'fresh' : ''}">${use(has ? `sock-${team}` : 'sock-none', 'sock')}${has ? use('peg', 'peg') : ''}</span>`;
  }
  return `<span class="score-line team-${team}" role="img" aria-label="${TEAMS[team].name}: ${won} of ${target}">${socks}</span>`;
}

export function createHud({ input, actions }) {
  const el = document.createElement('div');
  el.className = 'hud';
  el.hidden = true;
  el.innerHTML = `
    <div class="tags" aria-hidden="true"></div>
    <div class="hud-top">
      <div class="side side-0"></div>
      <div class="dial" role="timer" aria-label="Time left in the round">${dial()}<b class="dial-number">60</b><span class="dial-phase">Wash</span></div>
      <div class="side side-1"></div>
    </div>
    <button class="round-button pause-button" tabindex="-1" aria-label="Pause" title="Pause (Esc)">${ICONS.pause}</button>
    <div class="hints" aria-hidden="true"></div>`;
  const $ = (s) => el.querySelector(s);
  const sides = [$('.side-0'), $('.side-1')];
  const dialEl = $('.dial');
  const hand = $('.dial-hand');
  const number = $('.dial-number');
  const phaseEl = $('.dial-phase');
  const hintsEl = $('.hints');
  $('.pause-button').addEventListener('click', () => actions.pause?.());

  let shown = {};
  let view = null;

  // ---- Name tags ----
  let width = 0;
  let height = 0;
  const measure = () => {
    width = el.clientWidth;
    height = el.clientHeight;
  };
  new ResizeObserver(measure).observe(el);

  const tagEls = [0, 1, 2, 3].map((seat) => {
    const tag = document.createElement('div');
    tag.className = `tag team-${teamOf(seat)}`;
    tag.style.visibility = 'hidden';
    tag.innerHTML = '<span class="tag-name"></span><span class="tag-grip"><i></i></span><span class="tag-point"></span>';
    $('.tags').append(tag);
    return { tag, name: tag.children[0], fill: tag.children[1].firstElementChild, point: tag.children[2], text: null, w: 0, h: 0, human: null, grip: -1, low: null, edge: null, on: false, angle: null };
  });

  function tags(list) {
    for (const t of tagEls) t.keep = false;
    for (const item of list) {
      const t = tagEls[item.seat];
      let show = Number.isFinite(item.x) && Number.isFinite(item.y);
      if (item.label !== t.text || item.human !== t.human) {
        t.text = item.label;
        t.human = item.human;
        t.name.textContent = item.label;
        t.tag.classList.toggle('ai', !item.human);
        t.w = t.tag.offsetWidth / 2 + 18;
        t.h = t.tag.offsetHeight;
      }
      const x = Math.min(width - t.w, Math.max(t.w, item.x));
      const y = Math.min(height - 24, Math.max(t.h + 14, item.y));
      const edge = Math.abs(x - item.x) > 2 || Math.abs(y - item.y) > 2;
      if (item.visible === false && !edge) show = false;
      if (edge && !item.human) show = false; // only people need finding
      t.keep = show;
      if (!show) continue;
      t.tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      if (edge) t.point.style.transform = `rotate(${Math.atan2(item.y - y, item.x - x).toFixed(2)}rad)`;
      if (edge !== t.edge) t.tag.classList.toggle('edge', (t.edge = edge));
      const grip = Math.round((item.grip ?? 1) * 50) / 50;
      if (grip !== t.grip) {
        t.grip = grip;
        t.fill.style.transform = `scaleX(${grip})`;
        t.tag.classList.toggle('full', grip >= 1);
      }
      const low = grip < 0.3 || !!view?.bodies[item.seat]?.spent;
      if (low !== t.low) t.tag.classList.toggle('low', (t.low = low));
    }
    for (const t of tagEls) if (t.keep !== t.on) t.tag.style.visibility = (t.on = t.keep) ? 'visible' : 'hidden';
  }

  // ---- Control hints ----
  let hints = [];
  const learned = { haul: 0, climb: 0 }; // for the whole visit, not one match
  const actual = (device) => (device === 'any' ? input.lastDevice?.() || (matchMedia('(pointer: coarse)').matches ? 'touch' : 'wasd') : device);

  function setHint(h, kind, html) {
    if (h.kind === kind) return;
    h.kind = kind;
    h.el.classList.toggle('show', !!html);
    if (html) h.body.innerHTML = html;
    h.el.classList.toggle('urgent', kind === 'haul' || kind === 'climb');
  }
  function setupHints(match) {
    hintsEl.innerHTML = '';
    const people = match.seats.map((s, seat) => ({ ...s, seat })).filter((s) => s.kind === 'human');
    hintsEl.dataset.count = people.length;
    hints = people.map(({ seat, device }) => {
      const box = document.createElement('div');
      box.className = `hint team-${teamOf(seat)}`;
      box.innerHTML = `${people.length > 1 ? `<b class="hint-name">${TEAMS[teamOf(seat)].socks[seat % 2]}</b>` : ''}<span class="hint-body"></span>`;
      hintsEl.append(box);
      return { seat, device, el: box, body: box.lastElementChild, kind: null, ran: 0, pulled: 0, tip: 0, held: 0, basics: match.round > 1 };
    });
  }
  function updateHints(dt) {
    for (const h of hints) {
      const me = view.bodies[h.seat];
      const mate = view.bodies[partnerOf(h.seat)];
      const now = input.read(h.device);
      if (Math.hypot(now.x, now.z) > 0.4) h.ran += dt;
      if (now.pull) h.pulled += dt;
      const device = actual(h.device);
      const need = me.state === 'dangle' ? 'climb' : mate.state === 'dangle' && me.state === 'up' ? 'haul' : null;
      if (need && learned[need] < 3) {
        setHint(h, need, `Hold ${controlsFor(device).pull} ${need === 'climb' ? 'to climb back up' : 'to haul your partner up'}`);
        h.held += now.pull ? dt : 0;
        continue;
      }
      if (h.held > 0.35) learned[h.kind === 'climb' ? 'climb' : 'haul']++;
      h.held = 0;
      if (!h.basics) {
        const c = controlsFor(device);
        setHint(h, `basics-${device}`, `<span class="part run">${c.run} run</span><span class="part pull">hold ${c.pull} pull</span>`);
        h.body.firstElementChild?.classList.toggle('used', h.ran > 0.7);
        h.body.lastElementChild?.classList.toggle('used', h.pulled > 0.35);
        if (h.ran > 0.7 && h.pulled > 0.35 && (h.tip += dt) > 0.6) h.basics = true;
      } else if (h.tip > 0 && h.tip < 6.5) {
        h.tip += dt;
        setHint(h, 'tip', 'Pull while your partner runs away: <b>slingshot!</b>');
      } else setHint(h, null, '');
    }
  }

  function show(match) {
    el.hidden = false;
    measure();
    shown = {};
    view = null;
    setScores(match);
    setTime(0);
    // The seats do not change within a match, so hints only start afresh with a new one.
    if (match.round <= 1 || !hints.length) setupHints(match);
    for (const t of tagEls) {
      t.text = null;
      t.tag.style.visibility = 'hidden';
      t.on = false;
    }
  }

  function setScores({ scores, target }) {
    const key = `${scores[0]}-${scores[1]}-${target}`;
    if (key === shown.scores) return;
    shown.scores = key;
    for (const team of [0, 1]) sides[team].innerHTML = scoreLine(team, scores[team], target);
  }

  function setTime(time) {
    const left = Math.max(0, Math.ceil(ROUND.length - time));
    if (left !== shown.left) {
      shown.left = left;
      number.textContent = left;
    }
    const turn = Math.min(360, (time / ROUND.length) * 360).toFixed(1);
    if (turn !== shown.turn) {
      shown.turn = turn;
      hand.style.transform = `rotate(${turn}deg)`;
    }
    const phase = PHASES.findLast((p) => time >= p.from) || PHASES[0];
    if (phase !== shown.phase) {
      shown.phase = phase;
      phaseEl.textContent = phase.name;
      dialEl.classList.toggle('spin', phase.name === 'Spin');
    }
  }

  function update(nextView, match, dt) {
    view = nextView;
    setTime(view.time);
    setScores(match);
    const warn = view.arena.nextRadius !== null;
    if (warn !== shown.warn) dialEl.classList.toggle('warn', (shown.warn = warn));
    updateHints(dt);
  }

  return { el, show, update, tags };
}
