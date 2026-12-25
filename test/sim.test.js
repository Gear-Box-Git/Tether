import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../src/sim/sim.js';
import { createRng } from '../src/sim/rng.js';
import { BODY, ROPE, STEP, ROUND } from '../src/config.js';

const still = { x: 0, z: 0, pull: false };

function place(sim, spots) {
  spots.forEach(([x, z], i) => Object.assign(sim.bodies[i], { x, z, vx: 0, vz: 0 }));
  // Lay each rope out straight between its new ends.
  sim.ropes.forEach((rope, t) => {
    const [a, b] = [sim.bodies[t * 2], sim.bodies[t * 2 + 1]];
    rope.nodes.forEach((p, i) => {
      const k = (i + 1) / (rope.nodes.length + 1);
      Object.assign(p, { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, vx: 0, vz: 0 });
    });
  });
}

function run(sim, seconds, input, each) {
  const events = [];
  for (let i = 0; i < seconds / STEP; i++) {
    sim.step(typeof input === 'function' ? input(sim) : input);
    events.push(...sim.drain());
    if (each) each(sim);
  }
  return events;
}

test('the rope stays finite and bounded under wild input', () => {
  for (const arena of ['lid', 'soap', 'drum']) {
    const sim = createSim({ seed: 5, arena });
    const rng = createRng(9);
    let stick = [];
    let n = 0;
    run(sim, 40, () => {
      if (n++ % 20 === 0) stick = [0, 1, 2, 3].map(() => ({ x: rng() * 2 - 1, z: rng() * 2 - 1, pull: rng() < 0.4 }));
      return stick;
    }, (s) => {
      for (const rope of s.ropes) {
        assert.ok(Number.isFinite(rope.tension) && Number.isFinite(rope.stretch));
        assert.ok(rope.tension < 600, `tension ${rope.tension}`);
        for (const p of rope.nodes) assert.ok(Math.hypot(p.x, p.z) < 40);
      }
    });
  }
});

test('running a taut line into a sock knocks it over', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[-3, -2.2], [-3, 2.2], [1, 0], [5, 0]]);
  const go = { x: 1, z: 0, pull: false };
  const events = run(sim, 1, [go, go, still, still]);
  const hit = events.find((e) => e.type === 'clothesline');
  assert.ok(hit, 'no clothesline');
  assert.equal(hit.seat, 2);
});

test('a slack line neither trips nor pushes', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[-3, -1], [-3, 1], [0, 0], [0, 6]]);
  const go = { x: 1, z: 0, pull: false };
  let bumped = false;
  const events = run(sim, 0.42, [go, go, still, still], (s) => {
    if (s.ropes[0].touching && Math.hypot(s.bodies[2].vx, s.bodies[2].vz) > 0.2) bumped = true;
  });
  assert.ok(!events.some((e) => e.type === 'clothesline'));
  assert.ok(!bumped, 'slack rope pushed a sock');
});

test('stretch, plant and pull launches the partner', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[2, 0], [-1, 0], [8, 1], [8, 4]]);
  run(sim, 0.8, [still, { x: -1, z: 0, pull: false }, still, still]);
  assert.ok(sim.ropes[0].stretch > 1);
  let top = 0;
  run(sim, 0.7, [{ ...still, pull: true }, { x: 1, z: 0, pull: false }, still, still], (s) => {
    top = Math.max(top, s.bodies[1].vx);
  });
  assert.ok(top > BODY.launchSpeed * 1.2, `only reached ${top}`);
  assert.ok(top <= BODY.maxSpeed + 1e-6);
});

function hangOne(inputsAfter, seconds) {
  const sim = createSim({ seed: 1 });
  place(sim, [[-7.6, 0], [-4.4, 0], [6, -2], [6, 2]]);
  let over = false;
  return run(sim, seconds, (s) => {
    over ||= s.bodies[0].state === 'dangle';
    return over ? inputsAfter : [{ x: -1, z: 0, pull: false }, still, still, still];
  });
}

test('a dangling sock is rescued by a pull', () => {
  const events = hangOne([still, { ...still, pull: true }, still, still], 4);
  assert.ok(events.some((e) => e.type === 'dangle' && e.seat === 0));
  assert.ok(events.some((e) => e.type === 'rescue' && e.seat === 0));
  assert.ok(!events.some((e) => e.type === 'out'));
});

test('ignoring a dangling sock costs the pair the round', () => {
  const events = hangOne([still, still, still, still], 9);
  assert.ok(!events.some((e) => e.type === 'rescue'));
  assert.ok(events.some((e) => e.type === 'out' && e.team === 0));
  assert.equal(events.find((e) => e.type === 'roundOver').winner, 1);
});

test('nobody is left leaning on an enemy line', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[0, -3], [0, 3], [-0.8, 0], [-4, 0]]);
  // Walking pace, so that the line holds it rather than tripping it.
  run(sim, 2.5, [still, still, { x: 0.6, z: 0, pull: false }, still]);
  assert.ok(sim.bodies[2].x > 1, 'still stuck on the line');
});

test('a round always ends, even if nobody plays', () => {
  for (const arena of ['lid', 'soap', 'drum']) {
    const sim = createSim({ seed: 3, arena });
    run(sim, 70, [still, still, still, still]);
    assert.ok(sim.result, arena);
    assert.ok(sim.result.time <= 70);
  }
  assert.ok(ROUND.shrink.at(-1).at < 70 && ROPE.reeled < ROPE.rest);
});

test('a sock steering away from the edge does not trickle over it', () => {
  for (const arena of ['lid', 'soap', 'drum']) {
    const sim = createSim({ seed: 1, arena });
    place(sim, [[sim.arena.radius - 0.7, 0], [sim.arena.radius - 3.5, 0], [-6, -2], [-6, 2]]);
    sim.bodies[0].vx = 4;
    const events = run(sim, 1, [{ x: -1, z: 0, pull: false }, still, still, still]);
    assert.ok(!events.some((e) => e.type === 'dangle'), arena);
  }
});

test('running into a parked line does not trip anybody', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[0, -2.1], [0, 2.1], [-3, 0], [-6, 0]]);
  const events = run(sim, 1, [still, still, { x: 1, z: 0, pull: false }, still]);
  assert.ok(!events.some((e) => e.type === 'clothesline'));
});

// Seat 1 stretches the line behind seat 0, who then holds pull and never lets go.
function slingPast(target, each, targetInput = still) {
  const sim = createSim({ seed: 1 });
  place(sim, [[0, 0], [-4, 0], target, [target[0] + 1.5, target[1] + 2]]);
  const back = { x: -1, z: 0, pull: false };
  const go = { x: 1, z: 0, pull: false };
  return run(sim, 1.5, (s) => (s.time < 0.5 ? [still, back, targetInput, still] : [{ ...still, pull: true }, go, targetInput, still]), each);
}

test('a held pull lets the slung sock fly on past its anchor', () => {
  let speed = 0;
  slingPast([8, -5], (s) => {
    if (s.bodies[1].x > 3 && !speed) speed = s.bodies[1].vx;
  });
  assert.ok(speed > BODY.launchSpeed, `only ${speed} three metres out`);
});

test('a slung sock floors an enemy, bracing or not, and bends towards a near miss', () => {
  for (const pull of [false, true]) {
    const events = slingPast([4, 1.3], null, { ...still, pull });
    assert.ok(events.some((e) => e.type === 'slam' && e.seat === 2 && e.by === 1), `bracing ${pull}`);
  }
});

test('a rescued sock comes back the right way up', () => {
  const sim = createSim({ seed: 1 });
  place(sim, [[-8.7, 0], [-5, 0], [6, -2], [6, 2]]);
  Object.assign(sim.bodies[0], { state: 'tumble', tumbleFor: 1, vx: -6, roll: 2 });
  const events = run(sim, 4, [still, { ...still, pull: true }, still, still]);
  assert.ok(events.some((e) => e.type === 'rescue'));
  assert.equal(sim.bodies[0].roll, 0);
});

test('the last tile goes from its edge, so standing further in wins', () => {
  // On the drum, where four socks fit on it without shoving each other off.
  const sim = createSim({ seed: 1, arena: 'drum' });
  const marks = [[2.05, 0], [0, 2.05], [-2.6, 0], [0, -2.6]];
  run(sim, 70, [still, still, still, still], (s) => {
    marks.forEach(([x, z], i) => s.bodies[i].state === 'up' && Object.assign(s.bodies[i], { x, z, vx: 0, vz: 0 }));
  });
  assert.equal(sim.result.winner, 0);
});
