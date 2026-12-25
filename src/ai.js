import { STEP, BODY, ROPE, partnerOf, teamOf } from './config.js';
import { createRng } from './sim/rng.js';

// A computer sock. It thinks a few times a second and steers every step, like a
// person: it notices things late, commits to an idea, and sometimes gets it wrong.
//
// Ideas belong to the PAIR, since every good move needs two socks. Two computer socks
// share one plan. Next to a human there is no shared plan to rely on, so the
// computer reads the human's body language and takes the other half of the move.

// `haul` is how long it gapes before pulling a dangling partner up.
// `mercy` is how long a pair leaves a sock alone after it was last down.
const SKILL = [
  // gentle
  { react: 0.5, replan: 0.24, aim: 0.45, smooth: 0.11, dodge: 0.1, save: 0.15, blunder: 0.55, rest: 8, stretch: 0.8, align: 0.5, pace: 0.74, variety: 0.9, mercy: 5, haul: 1.3 },
  // normal
  { react: 0.32, replan: 0.16, aim: 0.24, smooth: 0.08, dodge: 0.35, save: 0.45, blunder: 0.28, rest: 2.2, stretch: 1.6, align: 0.36, pace: 0.94, variety: 0.55, mercy: 1.8, haul: 0.45 },
  // mean
  { react: 0.15, replan: 0.1, aim: 0.08, smooth: 0.055, dodge: 0.7, save: 0.85, blunder: 0.12, rest: 0.9, stretch: 1.9, align: 0.22, pace: 1, variety: 0.3, mercy: 0.8, haul: 0.25 },
];
// Beside a person it is always this good. The level sets the enemy: a partner that
// changed with it would pull against the difficulty, and a clumsy one is only a burden.
const PARTNER = { ...SKILL[2], react: 0.13, aim: 0.05, save: 0.95, blunder: 0.05, rest: 0.3, mercy: 0, haul: 0.13 };

const HALF = 2.3; // half the width of a sweep: just enough to keep the line taut
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const onFeet = (b) => b.state === 'up' || b.state === 'tumble';
const unit = (x, z) => {
  const d = Math.hypot(x, z);
  return d > 1e-6 ? { x: x / d, z: z / d } : { x: 1, z: 0 };
};

// What a pair has agreed to do, per sim. Weak, so finished rounds are forgotten.
const boards = new WeakMap();
function boardOf(sim, team) {
  if (!boards.has(sim)) boards.set(sim, [{ plan: null, restUntil: 0, endedAt: -1 }, { plan: null, restUntil: 0, endedAt: -1 }]);
  return boards.get(sim)[team];
}

export function createAI({ seat, level = 1, seed = 1 }) {
  const own = clamp(level | 0, 0, 2);
  let skill = SKILL[own];
  const rng = createRng((seed * 7919 + seat * 104729 + 17) >>> 0);
  const mateSeat = partnerOf(seat);
  const foeSeats = teamOf(seat) === 0 ? [2, 3] : [0, 1];

  let sim = null;
  let lastTime = 0;
  let nextThink = 0;
  let board = null;
  let me;
  let mate;
  let foes;
  let human = false; // is my partner a person?
  let seen; // where I believe each enemy is, refreshed when I think
  let camps; // where each enemy has been hanging about, and since when
  let downAt; // when each enemy was last off its feet
  let watches; // how long each danger has been in sight
  let out; // smoothed stick
  let dodge; // { x, z, until }
  let greedy; // forgets about the edge until this time
  let stretchFor; // how long the human has been leaning on the line
  let firing; // I am the anchor and the shot is off: { until }
  let balks; // slings in a row that the human fought all the way
  let wary; // I take them at their word, and leave their line alone, until this time
  let loadFor; // the human is planted and I am running the line out
  let orbit;
  const passing = {}; // which side of each enemy I am slipping by
  let spot; // where I am loitering
  let pulling = false;

  function reset(newSim) {
    sim = newSim;
    lastTime = sim.time;
    nextThink = sim.time + rng() * 0.15;
    seen = {};
    watches = {};
    downAt = {};
    camps = {};
    out = { x: 0, z: 0 };
    dodge = null;
    greedy = 0;
    stretchFor = 0;
    firing = null;
    balks = 0;
    wary = 0;
    loadFor = 0;
    orbit = rng() < 0.5 ? 1 : -1;
    pulling = false;
    spot = null;
    board = boardOf(sim, teamOf(seat));
  }

  // True once a condition has held for my reaction time. A coin is tossed when it
  // starts, so that some dangers are simply not noticed.
  function notice(name, condition, delay = skill.react, chance = 1) {
    if (!condition) {
      delete watches[name];
      return false;
    }
    const w = (watches[name] ??= { since: sim.time, awake: rng() < chance, delay: delay * (0.75 + rng() * 0.6) });
    return w.awake && sim.time - w.since >= w.delay;
  }

  // ------------------------------------------------------------ the ground

  // The radius I trust. A ring that is about to fall is already gone to me.
  const safeRadius = () => sim.arena.nextRadius !== null && sim.arena.dropIn < 1.9 - skill.react
    ? Math.max(0.6, sim.arena.nextRadius) : sim.arena.radius;
  const braking = () => 40 * sim.arena.grip;

  function leaving(b, seconds) {
    const x = b.x + b.vx * seconds;
    const z = b.z + b.vz * seconds;
    const r = Math.hypot(x, z);
    return r > sim.arena.radius - 0.1 || r < sim.arena.hole;
  }

  // Bend a wish so that it does not end in the water.
  function mindTheGap(want) {
    const r = Math.hypot(me.x, me.z) || 1e-6;
    const ox = me.x / r;
    const oz = me.z / r;
    const vr = me.vx * ox + me.vz * oz;
    let radial = want.x * ox + want.z * oz;
    let across = -want.x * oz + want.z * ox;
    const margin = sim.time < greedy ? 0.25 : 0.85;
    const stop = (v) => (v > 0 ? (v * v) / (2 * braking()) + v * 0.05 : 0);

    const hole = sim.arena.hole;
    const outer = safeRadius();
    const room = outer - hole;
    const m = Math.min(margin, room * 0.42);
    const outK = clamp((r + stop(vr) - (outer - m)) / 0.55 + 0.2, 0, 1);
    if (outK > 0 && radial > -outK) radial += (-outK - radial) * outK;
    if (hole > 0) {
      const inK = clamp((hole + m - (r - stop(-vr))) / 0.55 + 0.2, 0, 1);
      if (inK > 0 && radial < inK) {
        // Walk round the hole rather than stopping at the brink.
        if (radial < -0.3 && Math.abs(across) < 0.6) across = (across || orbit) > 0 ? 0.85 : -0.85;
        radial += (inK - radial) * inK;
      }
    }
    return { x: ox * radial - oz * across, z: oz * radial + ox * across };
  }

  // Shouldering an enemy does nothing for anyone, so slide past instead.
  function sidestep(want) {
    if (safeRadius() - sim.arena.hole < 2.2 || Math.hypot(me.vx, me.vz) > BODY.landSpeed) return want;
    let { x, z } = want;
    for (const e of foes) {
      if (!onFeet(e)) continue;
      const dx = e.x - me.x;
      const dz = e.z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 2.4) passing[e.id] = 0;
      if (d > 2.1) continue;
      const nx = dx / d;
      const nz = dz / d;
      const into = x * nx + z * nz;
      if (into <= 0) continue;
      const k = clamp((2.1 - d) / 0.6, 0, 1) * into;
      // Pick a side once per enemy.
      const turn = (passing[e.id] ||= (nx * z - nz * x || orbit) > 0 ? 1 : -1);
      x += -nx * k - nz * turn * k;
      z += -nz * k + nx * turn * k;
    }
    return limit({ x, z });
  }

  const inside = (x, z, margin = 0.9) => {
    const r = Math.hypot(x, z);
    return r < safeRadius() - margin && r > sim.arena.hole + (sim.arena.hole ? margin : 0);
  };

  // ------------------------------------------------------------ steering

  function toward(x, z, speed = 1, slow = 0.7) {
    const dx = x - me.x;
    const dz = z - me.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.12) return { x: 0, z: 0 };
    const k = (speed * Math.min(1, d / slow)) / d;
    return { x: dx * k, z: dz * k };
  }

  function look(e) {
    const s = seen[e.id];
    if (!s) return e;
    const t = sim.time - s.at;
    return { id: e.id, x: s.x + s.vx * t, z: s.z + s.vz * t, vx: s.vx, vz: s.vz };
  }

  function observe() {
    for (const e of foes) {
      if (e.state !== 'up') downAt[e.id] = sim.time;
      if (!camps[e.id] || dist(camps[e.id], e) > 2.6) camps[e.id] = { x: e.x, z: e.z, since: sim.time };
      const old = seen[e.id];
      // The aiming error wanders slowly; noise that changed every look would twitch.
      const ex = (old?.ex ?? 0) * 0.85 + (rng() - 0.5) * skill.aim * 1.5;
      const ez = (old?.ez ?? 0) * 0.85 + (rng() - 0.5) * skill.aim * 1.5;
      seen[e.id] = { ex, ez, x: e.x + ex, z: e.z + ez, vx: e.vx, vz: e.vz, at: sim.time };
    }
  }

  // ------------------------------------------------------------ planning

  function edgeBonus(e, ux, uz) {
    const r = Math.hypot(e.x, e.z);
    const outward = (e.x * ux + e.z * uz) / (r || 1);
    let bonus = outward * Math.pow(r / sim.arena.radius, 2) * 1.3;
    // The hole wants feeding too.
    if (sim.arena.hole) bonus += Math.max(0, -outward) * clamp(1 - (r - sim.arena.hole) / 4, 0, 1);
    return bonus;
  }

  function choosePlan() {
    const mid = { x: (me.x + mate.x) / 2, z: (me.z + mate.z) / 2 };
    let best = null;
    for (const e of foes) {
      if (e.state === 'dangle' || e.state === 'fall') continue;
      // A sock that will not leave its spot is asking for it, and gets no mercy.
      const camping = sim.time - (camps[e.id]?.since ?? sim.time) > 5;
      if (sim.time - (downAt[e.id] ?? -9) < skill.mercy * (camping ? 0.25 : 1)) continue;
      const d = dist(mid, e);
      const u = unit(e.x - mid.x, e.z - mid.z);
      const alone = sim.bodies[partnerOf(e.id)].state !== 'up';
      let common = edgeBonus(e, u.x, u.z) + (alone ? 0.7 : 0) + (camping ? 0.8 : 0) - d * 0.06;
      if (e.state === 'tumble' || e.grace > 0.3) common -= 0.5;

      const sweep = 1 + common + rng() * skill.variety;
      if (!best || sweep > best.score) best = { type: 'sweep', score: sweep, target: e.id, u };

      if (human) continue; // the human decides when there is a sling
      const near = dist(me, e) < dist(mate, e) ? me : mate;
      const far = near === me ? mate : me;
      const back = unit(near.x - e.x, near.z - e.z);
      const gap = dist(near, e);
      const loadR = Math.hypot(near.x + back.x * 5.6, near.z + back.z * 5.6);
      if (loadR > safeRadius() - 0.4 || gap > 7 || gap < 1.6) continue;
      if (sim.arena.hole && crossesHole(near.x + back.x * 5.6, near.z + back.z * 5.6, e.x, e.z)) continue;
      const lined = ((far.x - near.x) * back.x + (far.z - near.z) * back.z) / (dist(far, near) || 1);
      // An anchor cannot step aside.
      const sling = 1.4 + (e.bracing ? 0.5 : 0) + common + lined * 0.4 + rng() * skill.variety;
      if (sling > best.score) best = { type: 'sling', score: sling, target: e.id, anchor: near.id, missile: far.id, u: { x: -back.x, z: -back.z } };
    }
    if (!best) return null;
    best.born = sim.time;
    best.phase = 'ready';
    best.phaseAt = sim.time;
    const slip = rng() < skill.blunder ? rng() : 1;
    best.slip = slip < 0.3 ? 'greedy' : slip < 0.6 ? 'wide' : slip < 0.8 ? 'late' : slip < 1 ? 'hang' : null;
    best.skew = (rng() - 0.5) * skill.aim * 2 + (best.slip === 'wide' ? (rng() < 0.5 ? -1.5 : 1.5) : 0);
    if (best.type === 'sweep') {
      const side = (b) => (b.x - mid.x) * -best.u.z + (b.z - mid.z) * best.u.x;
      best.plus = side(me) >= side(mate) ? me.id : mate.id;
    }
    return best;
  }

  function crossesHole(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(-(ax * dx + az * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(ax + dx * t, az + dz * t) < sim.arena.hole + 0.7;
  }

  function endPlan(rest = skill.rest * (0.5 + rng())) {
    board.plan = null;
    board.endedAt = sim.time;
    // Nobody rests while there is an easy target standing about.
    board.restUntil = sim.time + Math.min(rest, foes.some((e) => camps[e.id] && sim.time - camps[e.id].since > 5) ? 1.5 : rest);
  }

  function setPhase(plan, phase) {
    plan.phase = phase;
    plan.phaseAt = sim.time;
  }

  // One of the pair keeps the shared plan up to date, so they never disagree.
  function manage() {
    const captain = human || seat < mateSeat;
    if (!captain) return;
    const plan = board.plan;
    if (plan) {
      const e = sim.bodies[plan.target];
      const age = sim.time - plan.born;
      if (e.state === 'dangle' || e.state === 'fall' || age > 5) endPlan(e.state === 'dangle' ? undefined : 0);
      else if (me.state !== 'up' || mate.state !== 'up') endPlan(0);
      else if (plan.type === 'sweep') manageSweep(plan, e);
      else manageSling(plan, e);
    }
    if (!board.plan && sim.time >= board.restUntil && me.state === 'up' && mate.state === 'up') board.plan = choosePlan();
  }

  function manageSweep(plan, e) {
    const inPhase = sim.time - plan.phaseAt;
    const t = look(e);
    const mid = { x: (me.x + mate.x) / 2, z: (me.z + mate.z) / 2 };
    if (plan.phase === 'ready') {
      const fresh = unit(t.x - mid.x, t.z - mid.z);
      // Turn the plan towards the target, but gently, or the socks chase their slots.
      if (dist(mid, t) > 1.5) plan.u = unit(plan.u.x * 0.6 + fresh.x * 0.4, plan.u.z * 0.6 + fresh.z * 0.4);
      const span = Math.abs((me.x - mate.x) * -plan.u.z + (me.z - mate.z) * plan.u.x);
      const lag = Math.abs((me.x - mate.x) * plan.u.x + (me.z - mate.z) * plan.u.z);
      const wait = plan.slip === 'late' ? 0.6 : 0;
      if ((span > 3.5 && lag < 1.8 && inPhase > 0.2 + wait) || inPhase > 1.7 + wait) setPhase(plan, 'charge');
    } else {
      const ahead = (t.x - mid.x) * plan.u.x + (t.z - mid.z) * plan.u.z;
      if (ahead < -1.1 || e.state === 'tumble') endPlan();
      else if (inPhase > 1.9) endPlan(skill.rest * 0.4);
    }
  }

  function manageSling(plan, e) {
    const inPhase = sim.time - plan.phaseAt;
    const anchor = sim.bodies[plan.anchor];
    const missile = sim.bodies[plan.missile];
    const t = look(e);
    if (plan.phase === 'ready') {
      const line = unit(anchor.x - missile.x, anchor.z - missile.z);
      const shot = unit(t.x - missile.x, t.z - missile.z);
      const off = Math.acos(clamp(line.x * shot.x + line.z * shot.z, -1, 1));
      const stretch = sim.ropes[teamOf(seat)].stretch;
      const clear = inPhase > 2 ? 0.75 : skill.align;
      if (stretch > (inPhase > 1.6 ? 1 : skill.stretch) && off < clear && anchor.grip > 0.3) setPhase(plan, 'fire');
      else if (inPhase > 2.8) endPlan(skill.rest * 0.4);
    } else if (inPhase > 1.1) endPlan();
  }

  // ------------------------------------------------------------ carrying a plan out

  function doSweep(plan) {
    const t = look(sim.bodies[plan.target]);
    const { u } = plan;
    const px = -u.z;
    const pz = u.x;
    const s = plan.plus === seat ? 1 : -1;
    if (plan.phase === 'ready') {
      const gap = clamp(safeRadius() * 0.4, 1.6, 3.4);
      return toward(t.x - u.x * gap + px * s * HALF, t.z - u.z * gap + pz * s * HALF, skill.pace);
    }
    if (plan.slip === 'greedy') greedy = sim.time + 0.1;
    // Run through the target, not to it, and stay level with the partner.
    const mine = (me.x - t.x) * px + (me.z - t.z) * pz;
    const lead = (me.x - mate.x) * u.x + (me.z - mate.z) * u.z;
    const lateral = clamp((s * HALF + plan.skew - mine) * 0.6, -0.8, 0.8);
    const pace = skill.pace * (lead > 1.1 ? 0.72 : 1);
    const go = unit(u.x + px * lateral, u.z + pz * lateral);
    return { x: go.x * pace, z: go.z * pace };
  }

  function doSling(plan, act) {
    const t = look(sim.bodies[plan.target]);
    if (plan.anchor === seat) {
      if (plan.phase === 'ready') {
        // Step across until the partner, I and the target are in line.
        const shot = unit(t.x - mate.x, t.z - mate.z);
        const along = (me.x - mate.x) * shot.x + (me.z - mate.z) * shot.z;
        const lx = mate.x + shot.x * along - me.x;
        const lz = mate.z + shot.z * along - me.z;
        const near = dist(me, t);
        const push = clamp((near - 3.2) * 0.6, -0.8, 0.7);
        return limit({ x: lx * 1.1 + shot.x * push, z: lz * 1.1 + shot.z * push });
      }
      const since = sim.time - plan.phaseAt;
      const passed = (mate.x - me.x) * plan.u.x + (mate.z - me.z) * plan.u.z > -0.3;
      const hold = plan.slip === 'hang' ? 0.95 : passed ? 0 : 0.62;
      act.pull = since < hold;
      return act.pull ? { x: 0, z: 0 } : toward(t.x, t.z, 0.6);
    }
    if (plan.phase === 'ready') {
      const back = unit(mate.x - t.x, mate.z - t.z);
      return toward(mate.x + back.x * 8, mate.z + back.z * 8, 1);
    }
    return fly(t, plan.skew);
  }

  // I am the missile: lead the target and lean.
  function fly(t, skew = 0) {
    const eta = clamp(dist(me, t) / 13, 0, 0.5);
    const g = unit(t.x + t.vx * eta - me.x, t.z + t.vz * eta - me.z);
    return { x: g.x - g.z * skew * 0.25, z: g.z + g.x * skew * 0.25 };
  }

  const limit = (v) => {
    const d = Math.hypot(v.x, v.z);
    return d > 1 ? { x: v.x / d, z: v.z / d } : v;
  };

  // ------------------------------------------------------------ playing with a person

  const fancied = {}; // who each of us was last after; changing prey every moment looks daft
  function bestFoe(from) {
    let best = null;
    let score = Infinity;
    for (const e of foes) {
      if (!onFeet(e)) continue;
      const s = dist(from, e) + (e.state === 'tumble' ? 2 : 0) - 2.5 * (Math.hypot(e.x, e.z) / sim.arena.radius) - (fancied[from.id] === e.id ? 1.3 : 0);
      if (s < score) {
        score = s;
        best = e;
      }
    }
    fancied[from.id] = best?.id;
    return best;
  }

  // Returns a wish, or null when the human is not asking for anything.
  function answerHuman(act) {
    const gap = dist(me, mate);
    const rope = sim.ropes[teamOf(seat)];
    const away = unit(mate.x - me.x, mate.z - me.z);
    const foe = bestFoe(me);

    if (firing) {
      const passed = (mate.x - me.x) * firing.x + (mate.z - me.z) * firing.z < 0.2;
      if (sim.time < firing.until && !passed) {
        act.pull = true;
        firing.with += Math.cos(mate.facing) * away.x + Math.sin(mate.facing) * away.z < 0 ? 1 : -1;
        return { x: 0, z: 0 };
      }
      // Winding up and running away look the same until the line goes. Someone who
      // wants a sling turns into it. Someone who does not should not get another.
      balks = firing.with > 0 ? 0 : balks + 1;
      if (balks) wary = sim.time + Math.min(30, 9 * balks);
      firing = null;
      stretchFor = 0;
    }

    // They pull: give them something to pull. Run the line out, then ride it in.
    if (mate.bracing) {
      loadFor += STEP;
      stretchFor = 0;
      const speed = Math.hypot(me.vx, me.vz);
      const homing = -(me.vx * -away.x + me.vz * -away.z);
      if (!foe) return null;
      const t = look(foe);
      const coming = speed > BODY.launchSpeed * 0.8 && homing > 0;
      if (coming || loadFor > 0.55 || (rope.stretch > 1.8 && loadFor > skill.react * 0.5)) return fly(t, 0);
      const back = unit(mate.x - t.x, mate.z - t.z);
      return toward(mate.x + back.x * 7, mate.z + back.z * 7, 1);
    }
    loadFor = Math.max(0, loadFor - STEP * 2);

    // They lean on the line: be the anchor. Their nose shows it is them, not me.
    const nx = Math.cos(mate.facing);
    const nz = Math.sin(mate.facing);
    const leaning = nx * away.x + nz * away.z > 0.35;
    // Running AT somebody is a charge, and being yanked out of a charge is maddening.
    const prey = bestFoe(mate);
    const hunt = prey ? unit(prey.x - mate.x, prey.z - mate.z) : null;
    const charging = hunt && hunt.x * nx + hunt.z * nz > 0.45;
    if (sim.time > wary && gap > 2.2 && leaning && !charging && Math.hypot(mate.vx, mate.vz) < BODY.launchSpeed) {
      // Slack is coming out of the line: stand firm now, and the stretch will come.
      if (gap > ROPE.rest + 0.4) stretchFor += STEP;
      if (!notice('lean', true, skill.react * 0.6)) return null;
      let across = { x: 0, z: 0 };
      let lined = !foe;
      if (foe) {
        const t = look(foe);
        const shot = unit(t.x - mate.x, t.z - mate.z);
        const cos = -(shot.x * away.x + shot.z * away.z);
        lined = cos > Math.cos(skill.align);
        if (cos > 0.2) {
          const k = gap * cos;
          across = { x: mate.x + shot.x * k - me.x, z: mate.z + shot.z * k - me.z };
        }
      }
      // Wait for the shot, but never so long that the human wonders if I noticed.
      const ripe = rope.stretch > skill.stretch;
      if (me.grip > 0.3 && ((lined && ripe && stretchFor > skill.react) || stretchFor > 0.75 + skill.react)) {
        firing = { until: sim.time + 0.62, x: away.x, z: away.z, with: 0 };
        act.pull = true;
        return { x: 0, z: 0 };
      }
      // Step the other way while there is slack: two socks load a line faster than one.
      const back = gap < ROPE.rest + skill.stretch ? 0.9 : 0.4;
      return limit({ x: across.x * 1.2 - away.x * back, z: across.z * 1.2 - away.z * back });
    }
    delete watches.lean;
    stretchFor = Math.max(0, stretchFor - STEP * 3);

    // They run from the enemy: fleeing or winding up, the answer is the same. Do not
    // trot along beside them. Stay between, so that the line runs out behind them.
    const retreating = sim.time > wary && hunt && Math.hypot(mate.vx, mate.vz) > 2.5 && hunt.x * nx + hunt.z * nz < 0.1;
    if (notice('retreat', retreating, skill.react * 0.7)) {
      const t = look(prey);
      const shot = unit(t.x - mate.x, t.z - mate.z);
      const k = clamp(dist(mate, t) - 2, 1.5, 5);
      return toward(mate.x + shot.x * k, mate.z + shot.z * k, 0.85);
    }
    return offer(prey);
  }

  // They stand their ground. Go and lean on the line behind them, with the enemy in front:
  // the whole move is there for one press of pull. This is how a new player finds it.
  function offer(prey) {
    const settled = prey && Math.hypot(mate.vx, mate.vz) < 1.8 && mate.grip > 0.3;
    if (!notice('offer', settled, 0.25)) return null;
    const t = look(prey);
    if (dist(mate, t) > 8) return null;
    const back = unit(mate.x - t.x, mate.z - t.z);
    const x = mate.x + back.x * 5;
    const z = mate.z + back.z * 5;
    if (!inside(x, z, 0.7) || (sim.arena.hole && crossesHole(x, z, t.x, t.z))) return null;
    // Round the person, not through them.
    const rx = me.x - mate.x;
    const rz = me.z - mate.z;
    if (rx * back.x + rz * back.z < 0) {
      const turn = rx * back.z - rz * back.x > 0 ? 1 : -1;
      const r = unit(rx, rz);
      return limit({ x: -r.z * turn + r.x * clamp(3 - dist(me, mate), -0.4, 0.6), z: r.x * turn + r.z * clamp(3 - dist(me, mate), -0.4, 0.6) });
    }
    return toward(x, z, 1, 0.5);
  }

  // Take the other side of whoever the human is running at, and keep level.
  function sweepWithHuman(plan) {
    const speed = Math.hypot(mate.vx, mate.vz);
    const t = look(sim.bodies[plan.target]);
    const reach = dist(mate, t);
    if (speed < 1.2) {
      // They stand still: swing round them like the hand of a clock.
      if (reach < 5.4 && reach > 1) {
        const r = unit(me.x - mate.x, me.z - mate.z);
        const e = unit(t.x - mate.x, t.z - mate.z);
        const cross = r.x * e.z - r.z * e.x;
        const turn = Math.abs(cross) < 0.15 ? orbit : Math.sign(cross);
        const out = clamp(4.5 - dist(me, mate), -0.5, 0.9);
        return limit({ x: -r.z * turn + r.x * out, z: r.x * turn + r.z * out });
      }
      return null;
    }
    const u = unit(t.x - mate.x + mate.vx * 0.3, t.z - mate.z + mate.vz * 0.3);
    const px = -u.z;
    const pz = u.x;
    // The side I am already on, unless I am nearly behind them.
    const lat = (me.x - mate.x) * px + (me.z - mate.z) * pz;
    if (Math.abs(lat) > 0.6) orbit = Math.sign(lat);
    const ahead = 0.8 + mate.vx * u.x * 0.12 + mate.vz * u.z * 0.12;
    return toward(mate.x + u.x * ahead + px * orbit * 4.3, mate.z + u.z * ahead + pz * orbit * 4.3, 1, 0.5);
  }

  // The last tiles: whoever holds the middle holds the round.
  function scramble() {
    const floor = sim.arena.nextRadius ?? sim.arena.radius;
    if (floor - sim.arena.hole > 2.1) return null;
    const mid = sim.arena.hole ? (sim.arena.hole + floor) / 2 : 0;
    const r = unit(me.x, me.z);
    const go = toward(r.x * mid, r.z * mid, 1, 0.35); // panic makes everyone quick
    const prey = bestFoe(me);
    if (prey && prey.state === 'up' && me.state === 'up') {
      const f = look(prey);
      if (sim.arena.hole) {
        // Charge along what is left of the ring, the short way round.
        const turn = r.x * f.z - r.z * f.x > 0 ? 1 : -1;
        return limit({ x: go.x - r.z * turn, z: go.z + r.x * turn });
      }
      // From the middle, shoulder them out. From the edge, get to the middle first.
      if (Math.hypot(me.x, me.z) < Math.hypot(f.x, f.z) + 0.2) return toward(f.x, f.z, 1, 0.2);
    }
    const turn = sim.arena.hole ? orbit * 0.5 : 0;
    return limit({ x: go.x - r.z * turn, z: go.z + r.x * turn });
  }

  // Nothing on: keep a loose line, stay on the inside, and circle a little.
  function loiter() {
    const foe = bestFoe(me);
    const c = safeRadius();
    const f = foe ? look(foe) : { x: 0, z: 0 };
    const inner = sim.arena.hole ? (sim.arena.hole + c) / 2 : c * 0.28;
    const face = unit(f.x, f.z);
    const side = seat < mateSeat ? 1 : -1;
    let x = face.x * inner - face.z * side * 1.8;
    let z = face.z * inner + face.x * side * 1.8;
    if (human) {
      // Stay with the person: they lead, and a dead weight on the line is no fun.
      const lat = unit(-(f.z - mate.z), f.x - mate.x);
      const which = (me.x - mate.x) * lat.x + (me.z - mate.z) * lat.z >= 0 ? 1 : -1;
      x = mate.x + lat.x * which * 3.6;
      z = mate.z + lat.z * which * 3.6;
      if (!inside(x, z, 1.3)) {
        const r = unit(x, z);
        const k = sim.arena.hole ? clamp(Math.hypot(x, z), sim.arena.hole + 1.2, Math.max(sim.arena.hole + 1.2, c - 1.3)) : Math.max(0, c - 1.4);
        x = r.x * k;
        z = r.z * k;
      }
    }
    // Drift to the spot, and shy away from an enemy that comes close. Both fade in.
    const ease = 1 - Math.exp(-STEP / 0.3);
    if (!spot || sim.time - spot.at > 0.3) spot = { x, z };
    spot.x += (x - spot.x) * ease;
    spot.z += (z - spot.z) * ease;
    spot.at = sim.time;
    const go = toward(spot.x, spot.z, 0.7, 1.4);
    if (foe) {
      const d = unit(me.x - f.x, me.z - f.z);
      const shy = clamp((3 - dist(me, f)) / 1.4, 0, 1);
      go.x += d.x * shy;
      go.z += d.z * shy;
    }
    return limit(go);
  }

  // ------------------------------------------------------------ danger

  function watchForDanger() {
    const [a, b] = foes;
    let hit = null;
    if (onFeet(a) && onFeet(b) && me.ropeGrace <= 0) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const span = Math.hypot(dx, dz) || 1;
      const t = ((me.x - a.x) * dx + (me.z - a.z) * dz) / (span * span);
      if (span > 3.3 && t > -0.1 && t < 1.1) {
        let nx = -dz / span;
        let nz = dx / span;
        let d = (me.x - a.x) * nx + (me.z - a.z) * nz;
        if (d < 0) {
          d = -d;
          nx = -nx;
          nz = -nz;
        }
        const sweep = (a.vx + (b.vx - a.vx) * t) * nx + (a.vz + (b.vz - a.vz) * t) * nz;
        const when = (d - BODY.radius) / Math.max(0.1, sweep);
        if (sweep > 3 && when < 0.85) hit = { nx, nz, t, span, dx: dx / span, dz: dz / span, when };
      }
    }
    if (notice('line', hit, skill.react, skill.dodge) && !dodge) {
      const end = hit.t < 0.5 ? -1 : 1;
      const run = (hit.t < 0.5 ? hit.t : 1 - hit.t) * hit.span + 0.9;
      const room = inside(me.x + hit.nx * 3.2, me.z + hit.nz * 3.2, 0.6);
      // Round the end if there is time, otherwise turn and leg it.
      const round = run / BODY.runSpeed < hit.when + 0.12 || !room;
      const k = round ? 1 : 0.15;
      const away = round ? 0.35 : 1;
      dodge = { ...unit(hit.dx * end * k + hit.nx * away, hit.dz * end * k + hit.nz * away), until: sim.time + 0.38 };
    }

    let shot = null;
    for (const e of foes) {
      const speed = Math.hypot(e.vx, e.vz);
      if (e.state !== 'up' || speed < 7.6) continue;
      const rx = me.x - e.x;
      const rz = me.z - e.z;
      const when = (rx * e.vx + rz * e.vz) / (speed * speed);
      if (when < 0 || when > 0.7) continue;
      const miss = (rx * -e.vz + rz * e.vx) / speed;
      if (Math.abs(miss) < 1.5) shot = { x: -e.vz / speed, z: e.vx / speed, side: Math.sign(miss) || orbit };
    }
    if (notice('shot', shot, skill.react * 0.8, skill.dodge) && !dodge) {
      const s = inside(me.x + shot.x * shot.side * 2, me.z + shot.z * shot.side * 2, 0.4) ? shot.side : -shot.side;
      dodge = { x: shot.x * s, z: shot.z * s, until: sim.time + 0.3 };
    }
    if (dodge && sim.time > dodge.until) dodge = null;
  }

  // ------------------------------------------------------------ one step

  function decide(act) {
    if (me.state === 'fall') return { x: 0, z: 0 };
    if (me.state === 'dangle') {
      // Climb. It is slow alone, and lets a partner with a tired grip rest.
      act.pull = notice('climb', true, skill.react + 0.15) && !me.spent;
      return unit(mate.x - me.x, mate.z - me.z);
    }
    delete watches.climb;

    if (mate.state === 'dangle') {
      board.plan = null;
      const inward = unit(me.x - mate.x, me.z - mate.z);
      const r = Math.hypot(me.x, me.z) || 1;
      // Away from my partner, and never towards another edge.
      const home = sim.arena.hole ? inward : unit(inward.x * 0.7 - me.x / r * 0.6, inward.z * 0.7 - me.z / r * 0.6);
      if (!notice('haul', true, skill.haul)) return { x: home.x * 0.4, z: home.z * 0.4 };
      // Pull until the grip is gone, then lean away on foot until it is worth another go.
      act.pull = !me.spent && (pulling || me.grip > 0.35);
      return home;
    }
    delete watches.haul;
    if (me.state === 'tumble') return { x: -me.x * 0.1, z: -me.z * 0.1 };

    const flung = Math.hypot(me.vx, me.vz) > BODY.runSpeed * 1.12;
    // Heels in: pulling is also the only brake a flying sock has.
    if (notice('brake', flung && leaving(me, 0.35) && !me.spent, skill.react * 0.6, skill.save)) {
      act.pull = true;
      return unit(-me.x, -me.z);
    }
    const mateFlung = mate.state === 'tumble' || Math.hypot(mate.vx, mate.vz) > BODY.runSpeed * 1.12;
    if (!firing && notice('catch', mateFlung && leaving(mate, 0.45) && dist(me, mate) > 1.5 && !me.spent, skill.react, skill.save)) {
      act.pull = true;
      return unit(me.x - mate.x, me.z - mate.z);
    }

    const last = scramble();
    if (last) return last;

    watchForDanger();
    const plan = board.plan;
    const busy = plan && plan.type === 'sling' && plan.phase === 'fire';
    if (dodge && !busy) return dodge;

    if (human && mate.state === 'up') {
      // With the hole between us, one pull from them would post me straight down it.
      if (sim.arena.hole && !firing && crossesHole(me.x, me.z, mate.x, mate.z)) {
        const turn = me.x * mate.z - me.z * mate.x > 0 ? 1 : -1;
        const r = unit(me.x, me.z);
        return limit({ x: -r.z * turn + r.x * 0.3, z: r.x * turn + r.z * 0.3 });
      }
      const answer = answerHuman(act);
      if (answer) return answer;
      if (plan) return sweepWithHuman(plan) || loiter();
      return loiter();
    }
    if (plan && mate.state === 'up') return plan.type === 'sweep' ? doSweep(plan) : doSling(plan, act);
    // Follow through before drifting off.
    if (!human && sim.time - board.endedAt < 0.3) return { x: out.x * 0.95, z: out.z * 0.95 };
    return loiter();
  }

  function think(theSim, humanSeats) {
    if (theSim !== sim || theSim.time < lastTime) reset(theSim);
    lastTime = sim.time;
    me = sim.bodies[seat];
    mate = sim.bodies[mateSeat];
    foes = [sim.bodies[foeSeats[0]], sim.bodies[foeSeats[1]]];
    human = humanSeats ? (humanSeats.has ? humanSeats.has(mateSeat) : humanSeats.includes(mateSeat)) : false;

    skill = human ? PARTNER : SKILL[own];

    if (sim.time >= nextThink) {
      nextThink = sim.time + skill.replan * (0.85 + rng() * 0.3);
      observe();
      manage();
      if (rng() < 0.03) orbit = -orbit;
    }

    const act = { pull: false };
    let want = decide(act);
    pulling = act.pull;
    want = limit(me.state === 'up' ? mindTheGap(sidestep(want)) : want);

    // Sticks take time to move. This is also what keeps a change of mind from twitching.
    const k = 1 - Math.exp(-STEP / skill.smooth);
    out.x += (want.x - out.x) * k;
    out.z += (want.z - out.z) * k;
    const m = Math.hypot(out.x, out.z);
    if (m < 0.04) return { x: 0, z: 0, pull: act.pull };
    return { x: out.x, z: out.z, pull: act.pull };
  }

  return { think };
}
