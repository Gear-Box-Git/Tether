// The front of the box: wordmark, Play, and the few choices worth making first.
import { ARENAS, TEAMS } from '../config.js';
import { ARENA_ART, ICONS, playBurst, use, wordmark } from './art.js';
import { controlsFor } from './hud.js';
import { LEVELS, MODES, enoughDevices, saveChoices, seatDevices, toSetup } from './setup.js';

const teamOf = (seat) => (seat < 2 ? 0 : 1);
const ARENA_LIST = [...Object.values(ARENAS), { id: 'shuffle', name: 'Shuffle', blurb: 'A new one each round.' }];

const choice = (group, value, body, cls = '') =>
  `<button type="button" class="choice ${cls}" data-group="${group}" data-value="${value}" aria-pressed="false">${body}${use('peg', 'choice-peg')}</button>`;

export function createTitle({ input, actions, choices, openSheet, announce }) {
  const el = document.createElement('section');
  el.className = 'title layer';
  el.setAttribute('aria-label', 'Tether');
  el.hidden = true;
  el.innerHTML = `
    <div class="corner">
      <button type="button" class="text-button" data-do="help">${ICONS.help}<span>How to play</span></button>
      <button type="button" class="round-button" data-toggle="sfx">${ICONS.sfx}</button>
      <button type="button" class="round-button" data-toggle="music">${ICONS.music}</button>
    </div>
    <header class="mark"><h1>${wordmark()}<span class="sr">Tether</span></h1>
      <p class="tagline"><span>Tied together. Knock the other pair off.</span></p></header>
    <div class="deck">
      <button type="button" class="play" data-do="play" data-first>${playBurst()}<span>Play</span></button>
      <div class="panel">
        <div class="group who" role="group" aria-labelledby="g-who"><h2 id="g-who">Who’s playing?</h2><div class="choices">
          ${MODES.map((m) => choice('mode', m.id, `<span class="socks">${[0, 1, 2, 3].map((s) => (m.socks.includes(s) ? use(`face-${teamOf(s)}`, 'sock') : '')).join('')}</span><span class="words"><b>${m.name}</b><small>${m.note}</small></span>`, 'mode')).join('')}
        </div></div>
        <div class="group where" role="group" aria-labelledby="g-where"><h2 id="g-where">Where?</h2><div class="choices">
          ${ARENA_LIST.map((a) => choice('arena', a.id, `${ARENA_ART[a.id]}<b>${a.name}</b><small>${a.blurb}</small>`, 'arena')).join('')}
        </div></div>
        <div class="group level" role="group" aria-labelledby="g-level"><h2 id="g-level">Computer</h2><div class="choices">
          ${LEVELS.map((name, i) => choice('level', i, `<b>${name}</b>`, 'pill')).join('')}
        </div></div>
        <div class="controls" aria-live="polite"></div>
      </div>
    </div>`;
  const controls = el.querySelector('.controls');

  function refresh() {
    const devices = input.devices();
    for (const b of el.querySelectorAll('.choice')) {
      const { group, value } = b.dataset;
      b.setAttribute('aria-pressed', String(String(choices[group]) === value));
      if (group === 'mode') b.classList.toggle('short', !enoughDevices(value, devices));
    }
    const seats = seatDevices(choices, devices);
    const people = seats.map((device, seat) => ({ device, seat })).filter((s) => s.device);
    const coarse = !devices.some((d) => d.id === 'wasd');
    if (!enoughDevices(choices.mode, devices)) {
      controls.innerHTML = '<p class="note">Plug in a gamepad or keyboard for player 2. Until then the computer fills in.</p>';
    } else if (!people.length) {
      controls.innerHTML = '<p class="note">All four seats are computers, so sit back and watch.</p>';
    } else {
      controls.innerHTML = people
        .map(({ device, seat }) => {
          const last = input.lastDevice?.();
          const c = controlsFor(device === 'any' ? (last && devices.some((d) => d.id === last) ? last : coarse ? 'touch' : 'wasd') : device);
          return `<p class="who-line">${use(`face-${teamOf(seat)}`, 'sock')}<span class="sr">${TEAMS[teamOf(seat)].socks[seat % 2]}:</span><span>${c.run} run</span><span>${c.pull} pull</span></p>`;
        })
        .join('');
    }
    controls.dataset.count = people.length;
  }

  function play() {
    saveChoices(choices);
    actions.start(toSetup(choices, input.devices()));
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.do === 'play') play();
    if (b.dataset.do === 'help') openSheet('help', b);
    if (!b.dataset.group) return;
    const { group, value } = b.dataset;
    choices[group] = group === 'level' ? Number(value) : value;
    saveChoices(choices);
    refresh();
    if (value === 'custom') openSheet('seats', b);
    else announce(b.querySelector('b').textContent);
  });
  input.onDevices?.(refresh);

  return { el, refresh, play };
}
