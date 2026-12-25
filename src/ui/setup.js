// What the player chose, remembered between visits, and turned into the seats main.js starts with.

const KEY = 'tether.setup.v1';
export const MODES = [
  { id: 'solo', name: '1 player', note: 'Computer partner', socks: [0] },
  { id: 'versus', name: '2 players', note: 'Head to head', socks: [0, 2] },
  { id: 'pair', name: '2 players', note: 'On the same line', socks: [0, 1] },
  { id: 'custom', name: 'Pick seats', note: 'Up to 4 players', socks: [0, 1, 2, 3] },
];
export const LEVELS = ['Gentle', 'Normal', 'Mean'];
const ARENA_IDS = ['lid', 'soap', 'drum', 'shuffle'];
const DEFAULTS = { mode: 'solo', level: 1, arena: 'lid', seats: ['any', null, null, null], music: true, sfx: true };

// Seats are handed out in an order that suits each mode.
const HUMAN_SEATS = { solo: [0], versus: [0, 2], pair: [0, 1] };

export function loadChoices() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    // Storage is blocked or full of nonsense: start fresh.
  }
  const out = { ...DEFAULTS, seats: [...DEFAULTS.seats] };
  if (MODES.some((m) => m.id === saved.mode)) out.mode = saved.mode;
  if ([0, 1, 2].includes(saved.level)) out.level = saved.level;
  if (ARENA_IDS.includes(saved.arena)) out.arena = saved.arena;
  if (Array.isArray(saved.seats) && saved.seats.length === 4) out.seats = saved.seats.map((d) => (typeof d === 'string' ? d : null));
  if (typeof saved.music === 'boolean') out.music = saved.music;
  if (typeof saved.sfx === 'boolean') out.sfx = saved.sfx;
  return out;
}

export function saveChoices(choices) {
  try {
    localStorage.setItem(KEY, JSON.stringify(choices));
  } catch {
    // Not remembered this time.
  }
}

/** One device id or null (computer) for each of the four seats. `devices` is input.devices(). */
export function seatDevices(choices, devices) {
  const ids = devices.map((d) => d.id);
  if (choices.mode === 'custom') {
    const used = new Set();
    return choices.seats.map((id) => {
      // A remembered gamepad may not be plugged in today, and nobody can share one.
      const found = id === 'any' ? ids[0] : id;
      if (!found || !ids.includes(found) || used.has(found)) return null;
      used.add(found);
      return found;
    });
  }
  const seats = [null, null, null, null];
  const humans = HUMAN_SEATS[choices.mode];
  if (humans.length === 1) {
    seats[0] = 'any'; // alone, whatever you pick up works
    return seats;
  }
  // The newcomer takes the gamepad, and the keyboard stays with whoever is already at it.
  const pads = ids.filter((id) => id.startsWith('pad'));
  const others = ids.filter((id) => !id.startsWith('pad'));
  const pool = pads.length >= 2 ? pads : [...others.slice(0, 1), ...pads, ...others.slice(1)];
  humans.forEach((seat, i) => (seats[seat] = pool[i] || null));
  return seats;
}

export function toSetup(choices, devices) {
  return {
    seats: seatDevices(choices, devices).map((device) => ({ kind: device ? 'human' : 'ai', device })),
    level: choices.level,
    arena: choices.arena,
  };
}

export const enoughDevices = (mode, devices) => (mode === 'versus' || mode === 'pair' ? devices.length >= 2 : true);
