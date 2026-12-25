// Every number that changes how the game feels lives here.
// Units: metres, seconds. The ground plane is x/z, and y is up.

export const STEP = 1 / 120;

export const BODY = {
  radius: 0.62,
  runSpeed: 6.6,
  runAccel: 40,
  // Above this speed a sock is a projectile: it hits hard and barely steers.
  launchSpeed: 8.6,
  landSpeed: 7, // and it stays one until it has slowed to this, just above a run
  launchedAccel: 7,
  glide: 2.5, // how fast a flying sock slows down while it leans into the flight
  yankedAccel: 14, // footing left while your partner reels you in
  maxSpeed: 17,
  gravity: 26,
  tumbleDrag: 3.2,
  tumbleTime: 0.85,
  getUpGrace: 1.2, // long enough to run somewhere before the next knock
};

// Toes curl over the lip: a sock on its feet that is steering away from the drop gets
// this much extra braking, whatever the floor is like. Nobody should go over by a
// hair while pushing the stick the right way. Slung, knocked and towed socks still go.
// One that is steering over the edge only slows to `creep`, so there is time to think again.
export const LIP = { width: 0.8, brake: 60, creep: 2 };

export const BRACE = {
  speedScale: 0.28,
  mass: 6, // how much heavier a bracing sock is, to its own rope and to a gentle shove
  hitMass: 1.5, // but to a flying sock: ducking is for anchors, not a place to hide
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
  tripSpeed: 5.5, // how fast the rope must sweep into a sock to trip it
  tripOwn: 4.4, // of which the rope itself must bring this much: it takes a run, not a parked line
  snagTime: 0.55, // leaning on an enemy rope for this long makes you hop over it
  hop: 4.2,
  hopSpeed: 3.4,
};

export const HIT = {
  slamSpeed: 5.5, // closing speed above which a flying sock floors an enemy
  slamReach: 0.22, // a flying sock is this much wider to its enemies: near misses are no fun
  slamScale: 1.35,
  slamLift: 4.8,
  slamPush: [0.4, 1], // share of the crash that is passed on, early and late in the round
  // A slung sock bends its flight towards an enemy that is nearly in line.
  homing: { cone: 0.5, range: 7, turn: 2.6 }, // radians, metres, radians per second
  tripLift: 6.5,
  tripScale: 1.5,
  restitution: 0.45,
  // On the last tiles there is no room for a run-up, so a plain charge floors people and
  // a slower line trips them. From `from` to `to` seconds the bars drop by these shares.
  finale: { from: 54, to: 62, slam: 0.42, trip: 0.35 },
  heat: [0.45, 1.5], // knocks grow over the round, from this scale to this one
};

export const DANGLE = {
  depth: 2.4,
  dropSpeed: 7,
  haulSpeed: 1.55, // partner on the platform holds pull
  climbSpeed: 0.55, // the dangling sock holds pull
  fling: 6, // how hard a rescued sock is thrown back in, clear of the edge
  grace: 1.6, // and how long it is left standing after that
  drag: 1.6, // how fast the weight walks the partner towards the edge
  luck: 0.35, // share by which one hang is heavier or lighter than the next, so that two pairs
  // who go over on the same tile are not dragged off on the same tick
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
  heatFrom: 15,
  heatTo: 55,
  warn: 2.2,
  drawWindow: 0.03, // closer than this is a dead heat
  lastFall: 0.7, // seconds for the last tile to go, from its edge to its middle
};

// `grip` is for stopping and turning. `drive`, if given, is for getting going: a slippery
// floor should be hard to stop on, not slow to play on.
export const ARENAS = {
  lid: { id: 'lid', name: 'The Lid', blurb: 'Honest footing. No excuses.', radius: 9, hole: 0, grip: 1 },
  soap: { id: 'soap', name: 'Bar of Soap', blurb: 'Nobody can stop.', radius: 9.4, hole: 0, grip: 0.4, drive: 0.72 },
  drum: { id: 'drum', name: 'The Drum', blurb: 'There is a hole in the middle.', radius: 9.8, hole: 2, grip: 1 },
};

// Seats 0 and 1 are one pair, seats 2 and 3 the other.
export const TEAMS = [
  { id: 0, name: 'Stripes', color: '#ff5a3c', light: '#fff1dc', dark: '#b52c18', socks: ['Lefty', 'Righty'] },
  { id: 1, name: 'Dots', color: '#2b4be0', light: '#ffffff', dark: '#172a8c', socks: ['Heel', 'Toe'] },
];
export const teamOf = (seat) => (seat < 2 ? 0 : 1);
export const partnerOf = (seat) => seat ^ 1;
