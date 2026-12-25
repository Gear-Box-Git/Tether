import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../src/sim/sim.js';
import { createAI } from '../src/ai.js';
import { playRound } from '../tools/tournament.js';
import { STEP } from '../src/config.js';

const still = { x: 0, z: 0, pull: false };
const idle = () => still;

test('twenty computer rounds end cleanly', () => {
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    const r = playRound({ seed: 100 + i, arena: ['lid', 'soap', 'drum'][i % 3], levels: [i % 3, (i + 1) % 3] });
    assert.ok(!r.bad, `NaN in round ${i}`);
    assert.ok(r.winner !== undefined && r.time <= 70, `round ${i} did not end`);
    for (const e of r.events) seen.add(e.type);
  }
  for (const type of ['clothesline', 'slam', 'dangle', 'rescue', 'out']) assert.ok(seen.has(type), `no ${type}`);
});

test('the same seed plays the same round', () => {
  const log = (seed) => {
    const r = playRound({ seed });
    return JSON.stringify([r.time, r.events, r.sim.view()]);
  };
  assert.equal(log(7), log(7));
  assert.notEqual(log(7), log(8));
});

test('an idle human does not break the partner', () => {
  for (let seed = 1; seed <= 4; seed++) {
    let moved = 0;
    const r = playRound({ seed, humans: [0], bots: { 0: idle }, onStep: (sim, inputs) => {
      const { x, z, pull } = inputs[1];
      assert.ok(Number.isFinite(x) && Number.isFinite(z) && Math.hypot(x, z) < 1.001 && typeof pull === 'boolean');
      moved += Math.hypot(x, z);
    } });
    assert.ok(!r.bad && r.winner !== undefined);
    assert.ok(moved > 100);
  }
});

// One human, one AI partner, and two enemies who only stand there.
function duet(human, seconds) {
  const sim = createSim({ seed: 2 });
  [[-1, 0.6], [0.5, 0], [6, 0], [6, 4]].forEach(([x, z], i) => Object.assign(sim.bodies[i], { x, z }));
  const ai = createAI({ seat: 1, level: 1, seed: 4 });
  const events = [];
  for (let i = 0; i < seconds / STEP; i++) {
    sim.step([human(sim), ai.think(sim, [0]), still, still]);
    events.push(...sim.drain());
  }
  return { sim, events };
}

test('the partner answers a human who winds up a sling', () => {
  const { events } = duet(() => ({ x: -1, z: 0, pull: false }), 2);
  const pull = events.find((e) => e.type === 'pull' && e.seat === 1);
  assert.ok(pull, 'the partner never pulled');
  assert.ok(pull.stretch > 0.8, `pulled at stretch ${pull.stretch}`);
});

test('the partner hauls a dangling human at once', () => {
  let fell = null;
  let hauled = null;
  const { events } = duet((sim) => {
    const [me, mate] = sim.bodies;
    if (sim.time < STEP * 1.5) Object.assign(me, { x: -8.95, z: 0 }), Object.assign(mate, { x: -5.5, z: 0 });
    if (me.state === 'dangle') fell ??= sim.time;
    if (fell && mate.bracing) hauled ??= sim.time;
    return fell ? still : { x: -1, z: 0, pull: false };
  }, 5);
  assert.ok(fell !== null && hauled !== null && hauled - fell < 0.5, `fell ${fell}, hauled ${hauled}`);
  assert.ok(events.some((e) => e.type === 'rescue' && e.seat === 0));
});

test('standing still and holding pull slings the partner into an enemy', () => {
  // The first thing a new player tries. The partner has to have the line ready.
  let hits = 0;
  for (const [x, z] of [[4, 0], [3.5, 2], [0, 4], [-3, 3]]) {
    const sim = createSim({ seed: 2 });
    [[0, 0], [0.5, -2.5], [x, z], [x * 1.7, z * 1.7]].forEach(([bx, bz], i) => Object.assign(sim.bodies[i], { x: bx, z: bz }));
    const ai = createAI({ seat: 1, level: 1, seed: 4 });
    let hit = false;
    while (sim.time < 4) {
      const mate = sim.bodies[1];
      const ready = Math.hypot(mate.x, mate.z) > 4;
      sim.step([{ x: 0, z: 0, pull: sim.bodies[0].bracing || ready }, ai.think(sim, [0]), still, still]);
      if (sim.drain().some((e) => e.type === 'slam' && e.by === 1)) hit = true;
    }
    if (hit) hits++;
  }
  assert.ok(hits >= 3, `${hits} of 4`);
});

test('a human who fights the sling is left to run', () => {
  const sim = createSim({ seed: 2 });
  const ai = createAI({ seat: 1, level: 1, seed: 4 });
  let yanks = 0;
  while (sim.time < 14) {
    // Always run from the enemy, who is held still in the middle.
    const [me] = sim.bodies;
    Object.assign(sim.bodies[2], { x: 0, z: 0, vx: 0, vz: 0, state: 'up' });
    Object.assign(sim.bodies[3], { x: 1, z: 1, vx: 0, vz: 0, state: 'up' });
    const r = Math.hypot(me.x, me.z) || 1;
    const out = r > 6.5 ? 0 : 1;
    sim.step([{ x: (me.x * out - me.z) / r, z: (me.z * out + me.x) / r, pull: false }, ai.think(sim, [0]), still, still]);
    for (const e of sim.drain()) if (e.type === 'pull' && e.seat === 1 && e.stretch > 0.5) yanks++;
  }
  assert.ok(yanks <= 3, `yanked ${yanks} times`);
});
