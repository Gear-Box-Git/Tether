// Every number that changes how the game feels lives here.
// Units: metres, seconds. The ground plane is x/z, and y is up.

export const STEP = 1 / 120;

export const BODY = {
  radius: 0.62,
  runSpeed: 6.6,
  runAccel: 40,
  // Above this speed a sock is a projectile: it hits hard and barely steers.
  launchSpeed: 8.6,
  launchedAccel: 7,
  yankedAccel: 14, // footing left while your partner reels you in
  maxSpeed: 17,
  gravity: 26,
  tumbleDrag: 3.2,
  tumbleTime: 0.85,
  getUpGrace: 0.9,
};

export const BRACE = {
  speedScale: 0.28,
  mass: 6, // how much heavier a bracing sock is
  drain: 1 / 2.4, // grip per second while pulling
  refill: 1 / 1.6,
  restart: 0.3, // grip needed before you can pull again after running out
};

export const ROPE = {
  nodes: 14, // interior points
  rest: 4.2,
  reeled: 2.0,
  reelTime: 0.16,
  stiffness: 15,
  pullStiffness: 21,
  damping: 1.4,
  thickness: 0.12,
  tautAt: 0.86, // end distance / rest length above which the rope can trip
  tripSpeed: 5.3, // how fast the rope must sweep into a sock to trip it
  snagTime: 0.55, // leaning on an enemy rope for this long makes you hop over it
  hop: 4.2,
  hopSpeed: 3.4,
};

export const HIT = {
  slamScale: 1.25,
  slamLift: 4.5,
  tripLift: 6.5,
  tripScale: 1.15,
  restitution: 0.45,
  heat: [0.75, 1.45], // knocks grow over the round, from this scale to this one
};

export const DANGLE = {
  depth: 2.4,
  dropSpeed: 7,
  haulSpeed: 1.7, // partner on the platform holds pull
  climbSpeed: 0.55, // the dangling sock holds pull
  drag: 1.6, // how fast the weight walks the partner towards the edge
  dragGrowth: 1.5, // per second, so nobody dangles for ever
  braceDrag: 0.26,
  swingSpeed: 1.6,
  tire: [1.1, 0.4], // hauling gets slower over the round, from this scale to this one
};

export const ROUND = {
  length: 60,
  // The spin cycle shakes the outside ring loose at each of these times.
  // `radius` is the share of the floor left between the hole (if any) and the rim.
  shrink: [
    { at: 30, radius: 0.86 },
    { at: 40, radius: 0.72 },
    { at: 48, radius: 0.58 },
    { at: 55, radius: 0.45 },
    { at: 61, radius: 0.33 },
    // One sock wide: the last scramble decides most rounds that get this far.
    { at: 64, radius: 0.18 },
    { at: 66, radius: 0.09 },
    { at: 68, radius: 0 },
  ],
  heatFrom: 12,
  heatTo: 55,
  warn: 2.2,
  drawWindow: 0.4,
};

export const ARENAS = {
  lid: { id: 'lid', name: 'The Lid', blurb: 'Honest footing. No excuses.', radius: 9, hole: 0, grip: 1 },
  soap: { id: 'soap', name: 'Bar of Soap', blurb: 'Nobody can stop.', radius: 9.4, hole: 0, grip: 0.34 },
  drum: { id: 'drum', name: 'The Drum', blurb: 'There is a hole in the middle.', radius: 9.8, hole: 2.3, grip: 1 },
};

// Seats 0 and 1 are one pair, seats 2 and 3 the other.
export const TEAMS = [
  { id: 0, name: 'Stripes', color: '#ff5a3c', light: '#fff1dc', dark: '#b52c18', socks: ['Lefty', 'Righty'] },
  { id: 1, name: 'Dots', color: '#2b4be0', light: '#ffffff', dark: '#172a8c', socks: ['Heel', 'Toe'] },
];
export const teamOf = (seat) => (seat < 2 ? 0 : 1);
export const partnerOf = (seat) => seat ^ 1;
