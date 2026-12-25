// The back of the box: How to play, and choosing who sits where.
import { TEAMS } from '../config.js';
import { use } from './art.js';
import { controlsFor } from './hud.js';
import { MOVES, animateMoves, moveDiagram } from './moves.js';
import { saveChoices, seatDevices } from './setup.js';

const teamOf = (seat) => (seat < 2 ? 0 : 1);

function sheet(cls, title, body) {
  const el = document.createElement('section');
  el.className = `sheet layer ${cls}`;
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="sheet-card"><h2 class="sheet-title">${title}</h2><div class="sheet-body">${body}</div>
    <button type="button" class="big-button" data-do="close" data-first>Done</button></div>`;
  return el;
}

export function createHelp({ input, reducedMotion }) {
  const el = sheet('help', 'How to play', `
    <p class="goal">Two socks, one line. A pair is out when <b>both</b> socks are off the edge. First to three rounds wins.</p>
    <ul class="moves">${MOVES.map((m) => `<li>${moveDiagram(m)}<div><h3>${m.name}</h3><p>${m.text}</p></div></li>`).join('')}</ul>
    <ul class="control-list"></ul>`);
  // A phone has no use for a list of keys, but a gamepad is worth advertising to a keyboard.
  const NAMES = { wasd: 'Keyboard, left', arrows: 'Keyboard, right', pad0: 'Gamepad', touch: 'Touch' };
  function listControls() {
    const ids = new Set(input.devices().map((d) => (d.id.startsWith('pad') ? 'pad0' : d.id)));
    if (ids.has('wasd')) ids.add('pad0');
    el.querySelector('.control-list').innerHTML = [...ids]
      .map((id) => {
        const c = controlsFor(id);
        return `<li><b>${NAMES[id]}</b><span>${c.run} run</span><span>${c.pull} pull</span></li>`;
      })
      .join('');
  }
  let stop = null;
  return {
    el,
    open() {
      stop?.();
      listControls();
      stop = animateMoves(el, reducedMotion());
    },
    close() {
      stop?.();
      stop = null;
    },
  };
}

export function createSeats({ input, choices, onChange }) {
  const seatButton = (seat) => `<button type="button" class="seat" data-seat="${seat}">${use(`face-${teamOf(seat)}`, 'sock')}<b>${TEAMS[teamOf(seat)].socks[seat % 2]}</b><span class="seat-device"></span></button>`;
  const el = sheet('seats', 'Pick seats', `
    <p class="goal">Press a sock to change who steers it.</p>
    <div class="pairs">${[0, 1].map((team) => `<div class="pair team-${team}"><h3>${TEAMS[team].name}</h3><div class="pair-line">${seatButton(team * 2)}${seatButton(team * 2 + 1)}</div></div>`).join('')}</div>`);
  const buttons = [...el.querySelectorAll('.seat')];

  function refresh() {
    const devices = input.devices();
    choices.seats = seatDevices({ ...choices, mode: 'custom' }, devices);
    buttons.forEach((b, seat) => {
      const id = choices.seats[seat];
      const label = devices.find((d) => d.id === id)?.label || 'Computer';
      b.classList.toggle('human', !!id);
      b.querySelector('.seat-device').textContent = label;
      b.setAttribute('aria-label', `${b.querySelector('b').textContent}: ${label}. Press to change`);
    });
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.seat');
    if (!b) return;
    const seat = Number(b.dataset.seat);
    const taken = new Set(choices.seats.filter((id, i) => id && i !== seat));
    const order = [null, ...input.devices().map((d) => d.id)].filter((id) => !taken.has(id));
    choices.seats[seat] = order[(order.indexOf(choices.seats[seat]) + 1) % order.length];
    refresh();
    saveChoices(choices);
    onChange();
  });
  input.onDevices?.(() => el.hidden || refresh());
  return { el, open: refresh, close: onChange };
}
