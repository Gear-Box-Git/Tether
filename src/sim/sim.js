import { STEP, BODY, LIP, BRACE, ROPE, HIT, DANGLE, ROUND, ARENAS, teamOf, partnerOf } from '../config.js';
import { createRng } from './rng.js';
import { createRope, shapeRope } from './rope.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const onFeet = (b) => b.state === 'up' || b.state === 'tumble';

/**
 * One round. Knows nothing about drawing, sound or who is human.
 * step(inputs) advances 1/120 s. inputs[seat] = { x, z, pull }.
 */
export function createSim({ seed = 1, arena: arenaId = 'lid' } = {}) {
  const rng = createRng(seed);
  const def = ARENAS[arenaId];
  const arena = { ...def, fullRadius: def.radius, nextRadius: null, dropIn: null };
  const spin = rng() * 0.5 - 0.25;

  const bodies = [0, 1, 2, 3].map((id) => {
    const side = id < 2 ? -1 : 1;
    const up = id % 2 ? 1 : -1;
    const x = side * def.radius * 0.58;
    const z = up * 1.8;
    return {
      id,
      team: teamOf(id),
      x: x * Math.cos(spin) - z * Math.sin(spin),
      z: x * Math.sin(spin) + z * Math.cos(spin),
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      facing: side < 0 ? 0 : Math.PI, // angle in the x/z plane: (cos, sin)
      state: 'up', // up | tumble | dangle | fall
      stateTime: 0,
      grace: 0, // cannot be knocked over again while this is above 0
      ropeGrace: 0, // enemy rope passes underneath
      snag: 0, // how long an enemy rope has been leaning on it
      tumbleFor: 0,
      roll: 0, // accumulated tumble angle, for drawing
      bracing: false,
      duck: 0, // set by bracing, and lasts a moment longer
      grip: 1,
      spent: false,
      hang: 0, // metres below the platform while dangling
      rim: 0, // angle of the point on the rim it hangs from
      rimInner: false, // hanging inside the hole
      missile: false, // flying since it last passed launch speed
      heft: 1, // how hard this hang pulls
      towX: 0, // a dangling partner's weight, as a drift speed under the feet
      towZ: 0,
      hitBy: null, // { team, seat, how, at }
      lastPull: false,
    };
  });

  const ropes = [createRope(bodies[0], bodies[1]), createRope(bodies[2], bodies[3])];
  const outAt = [null, null];
  let events = [];
  let time = 0;
  let shrinkIndex = 0;
  let warned = -1;
  let lastDrop = -1; // when a ring last fell
  let result = null;

  // A ring keeps the same share of the floor whether or not there is a hole in it.
  const ringAt = (share) => def.hole + (def.radius - def.hole) * share;
  // Early knocks are for laughs, late ones finish the round. 0 at the start, 1 at the end.
  const lateness = () => clamp((time - ROUND.heatFrom) / (ROUND.heatTo - ROUND.heatFrom), 0, 1);
  const finale = () => clamp((time - HIT.finale.from) / (HIT.finale.to - HIT.finale.from), 0, 1);
  const between = ([from, to]) => from + (to - from) * lateness();

  const emit = (type, data) => events.push({ type, time, ...data });
  // The last tile goes from the outside in, so that two pairs on it do not always draw.
  const footing = () => {
    if (shrinkIndex < ROUND.shrink.length) return arena.radius;
    const from = ringAt(ROUND.shrink[shrinkIndex - 2].radius);
    return arena.radius + (from - arena.radius) * (1 - (time - lastDrop) / ROUND.lastFall);
  };
  const offPlatform = (x, z) => {
    const r = Math.hypot(x, z);
    return r > footing() || r < arena.hole;
  };

  function knock(b, by, how, power) {
    b.state = 'tumble';
    b.stateTime = 0;
    b.tumbleFor = BODY.tumbleTime * clamp(0.75 + power * 0.03, 0.75, 1.3);
    b.bracing = false;
    b.snag = 0;
    if (by) b.hitBy = { team: by.team, seat: by.id, how, at: time };
  }

  function move(b, input) {
    const mag = Math.hypot(input.x, input.z);
    const ix = mag > 1 ? input.x / mag : input.x;
    const iz = mag > 1 ? input.z / mag : input.z;
    const speed = Math.hypot(b.vx, b.vz);

    if (b.y > 0.02) {
      // In the air: no grip on anything.
    } else if (b.state === 'tumble') {
      const drop = Math.min(speed, BODY.tumbleDrag * (0.6 + 0.4 * arena.grip) * STEP * (1 + speed * 0.25));
      if (speed > 0) {
        b.vx -= (b.vx / speed) * drop;
        b.vz -= (b.vz / speed) * drop;
      }
      b.vx += b.towX * 3 * STEP;
      b.vz += b.towZ * 3 * STEP;
    } else {
      const top = BODY.runSpeed * (b.bracing ? BRACE.speedScale : 1);
      // Feet must not brake a sling. Going with the flight keeps the speed, and a
      // sock whose partner has planted and pulled is yanked half off its feet.
      const yanked = bodies[partnerOf(b.id)].bracing && ropes[b.team].stretch > 0.4;
      const flying = speed > BODY.launchSpeed || (speed > BODY.runSpeed * 1.05 && ix * b.vx + iz * b.vz > 0);
      const accel = (b.bracing ? BODY.runAccel : flying ? BODY.launchedAccel : yanked ? BODY.yankedAccel : BODY.runAccel);
      const dx = ix * top + b.towX - b.vx;
      const dz = iz * top + b.towZ - b.vz;
      const d = Math.hypot(dx, dz);
      if (flying && !b.bracing && ix * b.vx + iz * b.vz > 0) {
        // Leaning into it bends the path at the usual rate, but hardly costs any speed.
        const ux = b.vx / speed;
        const uz = b.vz / speed;
        const along = clamp(dx * ux + dz * uz, -BODY.glide * STEP, accel * STEP) * arena.grip;
        const side = clamp(dz * ux - dx * uz, -accel * STEP, accel * STEP) * arena.grip;
        b.vx += ux * along - uz * side;
        b.vz += uz * along + ux * side;
      } else if (d > 0) {
        const grip = dx * b.vx + dz * b.vz >= 0 ? arena.drive ?? arena.grip : arena.grip;
        const change = Math.min(d, accel * grip * STEP);
        b.vx += (dx / d) * change;
        b.vz += (dz / d) * change;
      }
      curlToes(b, ix, iz);
      if (speed > BODY.launchSpeed) home(b);
      if (mag > 0.15) {
        const want = Math.atan2(iz, ix);
        const turn = Math.atan2(Math.sin(want - b.facing), Math.cos(want - b.facing));
        b.facing += clamp(turn, -14 * STEP, 14 * STEP);
      }
    }
  }

  function curlToes(b, ix, iz) {
    if (bodies[partnerOf(b.id)].state === 'dangle' || Math.hypot(b.vx, b.vz) > BODY.launchSpeed) return;
    const r = Math.hypot(b.x, b.z);
    if (r < 1e-6) return;
    const outer = arena.radius - r < LIP.width;
    if (!outer && !(arena.hole > 0 && r - arena.hole < LIP.width)) return;
    const s = outer ? 1 / r : -1 / r;
    const ox = b.x * s;
    const oz = b.z * s;
    const v = b.vx * ox + b.vz * oz - (ix * ox + iz * oz > 0.1 ? LIP.creep : 0);
    if (v <= 0) return;
    const stop = Math.min(v, LIP.brake * STEP);
    b.vx -= ox * stop;
    b.vz -= oz * stop;
  }

  // Only for a sock that its partner has slung. The turn is small: aim still matters.
  function home(b) {
    if (bodies[partnerOf(b.id)].duck <= 0) return;
    const dir = Math.atan2(b.vz, b.vx);
    let best = null;
    for (const e of bodies) {
      if (e.team === b.team || e.state !== 'up') continue;
      if (Math.hypot(e.x - b.x, e.z - b.z) > HIT.homing.range) continue;
      const a = Math.atan2(e.z - b.z, e.x - b.x) - dir;
      const off = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(off) < HIT.homing.cone && (best === null || Math.abs(off) < Math.abs(best))) best = off;
    }
    if (best === null) return;
    const turn = clamp(best, -HIT.homing.turn * STEP, HIT.homing.turn * STEP);
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    [b.vx, b.vz] = [b.vx * c - b.vz * s, b.vx * s + b.vz * c];
  }

  function updateGrip(b, input) {
    const wants = !!input.pull;
    if (b.grip <= 0) b.spent = true;
    if (b.spent && (b.grip >= BRACE.restart && !wants)) b.spent = false;
    const canPull = wants && !b.spent && (b.state === 'up' || b.state === 'dangle');
    const was = b.bracing;
    b.bracing = canPull;
    b.duck = canPull ? 0.45 : Math.max(0, b.duck - STEP);
    const hauling = bodies[partnerOf(b.id)].state === 'dangle';
    if (canPull) b.grip = Math.max(0, b.grip - BRACE.drain * (hauling || b.state === 'dangle' ? 0.5 : 1) * STEP);
    else b.grip = Math.min(1, b.grip + BRACE.refill * STEP);
    if (canPull && !was) emit('pull', { seat: b.id, stretch: ropes[b.team].stretch });
  }

  const massOf = (b) => (b.bracing ? BRACE.mass : 1);
  const hitMassOf = (b) => (b.bracing ? BRACE.hitMass : 1);

  function push(b, ax, az) {
    const m = massOf(b);
    b.vx += (ax / m) * STEP;
    b.vz += (az / m) * STEP;
  }

  function ropeForces(team) {
    const a = bodies[team * 2];
    const b = bodies[team * 2 + 1];
    const rope = ropes[team];
    const pulling = (a.bracing && a.state === 'up') || (b.bracing && b.state === 'up');
    // Once a slung sock is past its anchor the line runs free again, or a pull held a
    // moment too long would snatch it back just short of the enemy.
    const out = (anchor, flyer) => {
      if (!anchor.bracing) return false;
      const dx = flyer.x - anchor.x;
      const dz = flyer.z - anchor.z;
      return (flyer.vx * dx + flyer.vz * dz) / (Math.hypot(dx, dz) || 1) > BODY.runSpeed;
    };
    const slung = out(a, b) || out(b, a);
    const want = pulling && !slung ? ROPE.reeled : ROPE.rest;
    const rate = ((ROPE.rest - ROPE.reeled) / ROPE.reelTime) * STEP;
    rope.rest += clamp(want - rope.rest, -rate, rate);

    const enemies = bodies.filter((e) => e.team !== team && onFeet(e) && e.ropeGrace <= 0 && e.y < 0.9);
    shapeRope(rope, a, b, enemies, STEP);

    // A dangling sock is handled by dangle(); its rope must not also spring.
    if (!onFeet(a) || !onFeet(b)) {
      rope.tension = a.state === 'dangle' || b.state === 'dangle' ? 20 : 0;
      return;
    }

    const first = rope.nodes[0];
    const last = rope.nodes[rope.nodes.length - 1];
    const unit = (p, q) => {
      const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      return { x: (q.x - p.x) / d, z: (q.z - p.z) / d };
    };
    const ua = rope.touching ? unit(a, first) : unit(a, b);
    const ub = rope.touching ? unit(b, last) : unit(b, a);
    const k = pulling ? ROPE.pullStiffness : ROPE.stiffness;
    if (rope.stretch > 0) {
      const opening = -(a.vx * ua.x + a.vz * ua.z) - (b.vx * ub.x + b.vz * ub.z);
      rope.tension = Math.max(0, k * rope.stretch + ROPE.damping * opening);
    } else rope.tension = 0;
    const T = rope.tension;
    push(a, ua.x * T, ua.z * T);
    push(b, ub.x * T, ub.z * T);

    // The rope presses on whoever it bends around.
    for (const e of enemies) {
      let fx = 0;
      let fz = 0;
      let sweep = 0;
      let touched = false;
      rope.nodes.forEach((p, i) => {
        if (p.touch !== e.id) return;
        touched = true;
        const prev = i ? rope.nodes[i - 1] : a;
        const next = i < rope.nodes.length - 1 ? rope.nodes[i + 1] : b;
        const u = unit(p, prev);
        const v = unit(p, next);
        fx += (u.x + v.x) * T;
        fz += (u.z + v.z) * T;
      });
      if (!touched) {
        e.snag = Math.max(0, e.snag - STEP * 2);
        continue;
      }
      push(e, fx, fz);

      // How fast is the line between the two ends sweeping into this sock?
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const span = Math.hypot(dx, dz) || 1;
      const t = clamp(((e.x - a.x) * dx + (e.z - a.z) * dz) / (span * span), 0, 1);
      const lx = a.vx + (b.vx - a.vx) * t;
      const lz = a.vz + (b.vz - a.vz) * t;
      let nx = -dz / span;
      let nz = dx / span;
      const side = (e.x - a.x) * nx + (e.z - a.z) * nz;
      if (fx * nx + fz * nz < 0 || (fx === 0 && fz === 0 && side < 0)) {
        nx = -nx;
        nz = -nz;
      }
      sweep = (lx - e.vx) * nx + (lz - e.vz) * nz;
      const own = lx * nx + lz * nz;
      const taut = span / ROPE.rest > ROPE.tautAt || rope.stretch > 0.4;
      if (taut && own > ROPE.tripOwn && sweep > ROPE.tripSpeed * (1 - HIT.finale.trip * finale()) && e.state === 'up' && e.grace <= 0) {
        const lead = Math.hypot(a.vx, a.vz) > Math.hypot(b.vx, b.vz) ? a : b;
        const power = sweep + T * 0.06;
        const m = hitMassOf(e);
        const throwBy = (power * HIT.tripScale * between(HIT.heat)) / m;
        e.vx += nx * throwBy;
        e.vz += nz * throwBy;
        e.vy = HIT.tripLift * clamp(power / 9, 0.6, 1.25);
        e.y = 0.03;
        e.ropeGrace = 0.7;
        knock(e, lead, 'clothesline', power);
        emit('clothesline', { seat: e.id, by: lead.id, power, x: e.x, z: e.z });
      } else if (T > 0.5 && e.state === 'up' && (e.snag += STEP) > ROPE.snagTime) {
        // Leaning on a line is a stalemate that nobody enjoys: hop over it.
        e.snag = 0;
        e.vy = ROPE.hop;
        const back = Math.max(0, e.vx * nx + e.vz * nz) + ROPE.hopSpeed;
        e.vx -= nx * back;
        e.vz -= nz * back;
        e.y = 0.03;
        e.ropeGrace = 0.6;
      }
    }
  }

  function collide(a, b) {
    if (!onFeet(a) || !onFeet(b) || Math.abs(a.y - b.y) > 1.1) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const speedA = Math.hypot(a.vx, a.vz);
    const speedB = Math.hypot(b.vx, b.vz);
    const friendly = a.team === b.team;
    const missile = !friendly && (a.missile || b.missile);
    const overlap = BODY.radius * 2 + (missile ? HIT.slamReach : 0) - d;
    if (overlap <= 0) return;
    // An anchor ducks, so its own partner can be slung straight over the top.
    if (a.team === b.team && (a.duck > 0 || b.duck > 0)) return;
    const nx = dx / d;
    const nz = dz / d;
    const mass = missile ? hitMassOf : massOf;
    const ma = mass(a);
    const mb = mass(b);
    a.x -= (nx * overlap * mb) / (ma + mb);
    a.z -= (nz * overlap * mb) / (ma + mb);
    b.x += (nx * overlap * ma) / (ma + mb);
    b.z += (nz * overlap * ma) / (ma + mb);

    const va = a.vx * nx + a.vz * nz;
    const vb = b.vx * nx + b.vz * nz;
    const closing = va - vb;
    if (closing <= 0) return;
    const j = ((1 + HIT.restitution) * closing * (missile ? between(HIT.slamPush) : 1)) / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * nx;
    a.vz -= (j / ma) * nz;
    b.vx += (j / mb) * nx;
    b.vz += (j / mb) * nz;

    const ease = friendly ? 1 : 1 - HIT.finale.slam * finale();
    const hard = closing > (friendly ? 11 : HIT.slamSpeed * ease);
    const strike = (from, to, flying, sx, sz) => {
      if (!hard || !flying || to.grace > 0 || to.state !== 'up') return false;
      const extra = (closing * (HIT.slamScale - 1) + 2) * between(HIT.heat);
      to.vx += (sx * extra) / hitMassOf(to);
      to.vz += (sz * extra) / hitMassOf(to);
      to.vy = HIT.slamLift * clamp(closing / 11, 0.6, 1.4);
      to.y = 0.03;
      knock(to, from, friendly ? 'friendly' : 'slam', closing);
      emit(friendly ? 'bonk' : 'slam', { seat: to.id, by: from.id, power: closing, x: to.x, z: to.z });
      return true;
    };
    // Judge both from the speeds before the crash, so two flying socks floor each other.
    const flyA = a.missile || speedA > BODY.launchSpeed * ease;
    const flyB = b.missile || speedB > BODY.launchSpeed * ease;
    const hitB = strike(a, b, flyA, nx, nz);
    const hitA = strike(b, a, flyB, -nx, -nz);
    if (!hitA && !hitB && closing > 2.5) emit('bump', { seat: a.id, by: b.id, power: closing, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  }

  function goOver(b) {
    const mate = bodies[partnerOf(b.id)];
    const recent = b.hitBy && time - b.hitBy.at < 3 ? b.hitBy : null;
    const onItsFeet = b.state === 'up';
    const mateHung = mate.state === 'dangle';
    b.stateTime = 0;
    b.bracing = false;
    b.rim = Math.atan2(b.z, b.x);
    b.rimInner = arena.hole > 0 && Math.hypot(b.x, b.z) < arena.hole;
    if (onFeet(mate)) {
      b.state = 'dangle';
      b.hang = Math.max(0, -b.y);
      b.heft = 1 + (rng() * 2 - 1) * DANGLE.luck;
      emit('dangle', { seat: b.id, by: recent?.seat ?? null, how: recent?.how ?? 'self', x: b.x, z: b.z });
      return;
    }
    // Nobody left up there to hold on. Both go.
    for (const lost of [b, mate]) {
      if (lost.state === 'fall') continue;
      lost.state = 'fall';
      lost.stateTime = 0;
      const away = lost.rimInner ? -1 : 1;
      lost.vx = lost.vx * 0.5 + Math.cos(lost.rim) * 1.5 * away;
      lost.vz = lost.vz * 0.5 + Math.sin(lost.rim) * 1.5 * away;
      lost.vy = Math.min(lost.vy, 1.5);
    }
    outAt[b.team] = time;
    // Walked over the edge by the partner's weight, rather than hit or left without a floor.
    // It still counts for whoever sent the partner over.
    const credit = recent || (mate.hitBy && time - mate.hitBy.at < 6 ? mate.hitBy : null);
    const enemy = credit && credit.team !== b.team;
    const how = onItsFeet && mateHung && time - lastDrop > 0.4 ? 'dragged' : enemy ? (recent ? credit.how : 'dragged') : 'self';
    emit('out', { team: b.team, seat: b.id, by: enemy ? credit.seat : null, how, x: b.x, z: b.z });
  }

  function dangle(b, input) {
    const mate = bodies[partnerOf(b.id)];
    const edge = b.rimInner ? arena.hole : arena.radius;
    const away = b.rimInner ? -1 : 1;
    const hauled = mate.state === 'up' && mate.bracing;
    if (hauled) b.hang -= DANGLE.haulSpeed * between(DANGLE.tire) * STEP;
    else if (b.bracing) b.hang -= DANGLE.climbSpeed * STEP;
    else if (b.hang < DANGLE.depth) b.hang = Math.min(DANGLE.depth, b.hang + DANGLE.dropSpeed * STEP);

    // The dangler swings along the rim: by its own kicks, and to stay under its partner.
    const tx = -Math.sin(b.rim);
    const tz = Math.cos(b.rim);
    const mateAngle = Math.atan2(mate.z, mate.x);
    const toMate = Math.atan2(Math.sin(mateAngle - b.rim), Math.cos(mateAngle - b.rim));
    const kick = input.x * tx + input.z * tz;
    if (edge > 0.2) b.rim += ((kick * DANGLE.swingSpeed) / edge + toMate * 0.9) * STEP;

    const ox = Math.cos(b.rim) * (edge + 0.55 * away);
    const oz = Math.sin(b.rim) * (edge + 0.55 * away);
    const ease = 1 - Math.exp(-10 * STEP);
    const nx = b.x + (ox - b.x) * ease;
    const nz = b.z + (oz - b.z) * ease;
    b.vx = (nx - b.x) / STEP;
    b.vz = (nz - b.z) / STEP;
    b.x = nx;
    b.z = nz;
    b.y += (-b.hang - b.y) * (1 - Math.exp(-14 * STEP));
    b.facing = Math.atan2(mate.z - b.z, mate.x - b.x);

    // Weight on the partner, growing so that the pair has to act.
    const dx = b.x - mate.x;
    const dz = b.z - mate.z;
    const d = Math.hypot(dx, dz) || 1;
    const far = clamp((d - 1) / 2.5, 0.25, 1);
    // The weight is a drift, not a force: legs that can stop a sprint would cancel
    // any force completely until it suddenly won.
    const hold = mate.bracing ? DANGLE.braceDrag : 1;
    const tow = (DANGLE.drag + DANGLE.dragGrowth * b.stateTime) * far * hold * b.heft;
    mate.towX = (dx / d) * tow;
    mate.towZ = (dz / d) * tow;
    if (d > ROPE.rest && mate.y < 0.05) {
      const spring = (d - ROPE.rest) * ROPE.stiffness * hold;
      mate.vx += (dx / d) * spring * STEP;
      mate.vz += (dz / d) * spring * STEP;
    }

    if (b.hang <= 0 && b.stateTime > 0.35) {
      b.state = 'up';
      b.stateTime = 0;
      b.roll = 0; // it may have gone over in the middle of a tumble
      b.grace = DANGLE.grace;
      b.ropeGrace = 0.5;
      b.x = Math.cos(b.rim) * (edge - 0.5 * away);
      b.z = Math.sin(b.rim) * (edge - 0.5 * away);
      b.y = 0.1;
      b.vy = 5;
      // Land on the floor that is left, not beyond it.
      const room = arena.hole > 0 ? (arena.radius - arena.hole) / 2 : arena.radius;
      const fling = clamp((room - 0.5) / 0.42, 0.3, DANGLE.fling);
      b.vx = -Math.cos(b.rim) * fling * away;
      b.vz = -Math.sin(b.rim) * fling * away;
      b.hitBy = null;
      emit('rescue', { seat: b.id, by: hauled ? mate.id : null, x: b.x, z: b.z });
    }
  }

  function shrink() {
    const next = ROUND.shrink[shrinkIndex];
    arena.nextRadius = null;
    arena.dropIn = null;
    if (!next) return;
    if (time >= next.at - ROUND.warn) {
      arena.nextRadius = ringAt(next.radius);
      arena.dropIn = next.at - time;
      if (warned !== shrinkIndex) {
        warned = shrinkIndex;
        emit('shrinkWarn', { radius: arena.nextRadius });
      }
    }
    if (time >= next.at) {
      arena.radius = ringAt(next.radius);
      lastDrop = time;
      shrinkIndex++;
      emit('shrink', { radius: arena.radius });
    }
  }

  function step(inputs) {
    time += STEP;
    shrink();
    for (const b of bodies) {
      b.stateTime += STEP;
      b.grace = Math.max(0, b.grace - STEP);
      b.ropeGrace = Math.max(0, b.ropeGrace - STEP);
      const input = inputs[b.id] || { x: 0, z: 0, pull: false };
      if (b.state !== 'fall') updateGrip(b, input);
      if (onFeet(b)) move(b, input);
      const pace = Math.hypot(b.vx, b.vz);
      b.missile = onFeet(b) && pace > (b.missile ? BODY.landSpeed : BODY.launchSpeed);
      b.towX = b.towZ = 0;
    }
    ropeForces(0);
    ropeForces(1);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) collide(bodies[i], bodies[j]);

    for (const b of bodies) {
      if (b.state === 'dangle') {
        dangle(b, inputs[b.id] || { x: 0, z: 0, pull: false });
        continue;
      }
      if (b.state === 'fall' && b.y < -30) continue; // long gone
      const speed = Math.hypot(b.vx, b.vz);
      if (speed > BODY.maxSpeed) {
        b.vx *= BODY.maxSpeed / speed;
        b.vz *= BODY.maxSpeed / speed;
      }
      b.x += b.vx * STEP;
      b.z += b.vz * STEP;
      if (b.state === 'fall' || b.y > 0 || b.vy > 0) {
        b.vy -= BODY.gravity * STEP;
        b.y += b.vy * STEP;
      }
      if (b.state === 'fall') {
        b.roll += 9 * STEP;
        continue;
      }
      if (b.state === 'tumble') {
        b.roll += (3 + speed) * STEP;
        if (b.stateTime > b.tumbleFor && b.y <= 0.02) {
          b.state = 'up';
          b.stateTime = 0;
          b.grace = BODY.getUpGrace;
          b.roll = 0;
        }
      }
      if (b.y <= 0) {
        if (offPlatform(b.x, b.z)) goOver(b);
        else {
          if (b.vy < -5) emit('land', { seat: b.id, power: -b.vy, x: b.x, z: b.z });
          b.y = 0;
          b.vy = 0;
        }
      }
    }

    if (!result) {
      const first = Math.min(outAt[0] ?? Infinity, outAt[1] ?? Infinity);
      if (time - first >= ROUND.drawWindow) {
        const winner = outAt[0] !== null && outAt[1] !== null ? null : outAt[0] !== null ? 1 : 0;
        result = { winner, time };
        emit('roundOver', { winner });
      }
    }
  }

  return {
    arena,
    bodies,
    ropes,
    step,
    offPlatform,
    get time() {
      return time;
    },
    get result() {
      return result;
    },
    /** Events since the last call. */
    drain() {
      const out = events;
      events = [];
      return out;
    },
    /** Plain copy of all that drawing needs. Also the frame format for replays. */
    view() {
      return {
        time,
        arena: { id: arena.id, radius: arena.radius, fullRadius: arena.fullRadius, hole: arena.hole, nextRadius: arena.nextRadius, dropIn: arena.dropIn },
        bodies: bodies.map((b) => ({
          id: b.id, team: b.team, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz,
          facing: b.facing, state: b.state, stateTime: b.stateTime, roll: b.roll,
          bracing: b.bracing, duck: b.duck, grip: b.grip, spent: b.spent, grace: b.grace,
        })),
        ropes: ropes.map((r) => ({
          nodes: r.nodes.map((p) => ({ x: p.x, z: p.z })),
          tension: r.tension, stretch: r.stretch, rest: r.rest, touching: r.touching,
        })),
      };
    },
  };
}
