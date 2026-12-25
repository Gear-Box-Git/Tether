// Headless rounds, to see how a change of numbers plays.
//   node tools/tournament.js [rounds=200] [arena|all] [levelA levelB]
import { createSim } from '../src/sim/sim.js';
import { createAI } from '../src/ai.js';
import { pathToFileURL } from 'node:url';

/** Plays one round. bots[seat] may replace an AI: (sim) => input. */
export function playRound({ seed, arena = 'lid', levels = [1, 1], humans = [], bots = {}, onStep }) {
  const sim = createSim({ seed, arena });
  const ais = [0, 1, 2, 3].map((seat) => (bots[seat] ? null : createAI({ seat, level: levels[seat < 2 ? 0 : 1], seed: seed * 31 + seat })));
  const events = [];
  let bad = false;
  const inputs = [];
  while (!sim.result && sim.time < 75) {
    for (let s = 0; s < 4; s++) inputs[s] = bots[s] ? bots[s](sim) : ais[s].think(sim, humans);
    sim.step(inputs);
    for (const e of sim.drain()) events.push(e);
    for (const b of sim.bodies) if (!Number.isFinite(b.x + b.z + b.y + b.vx + b.vz + b.facing)) bad = true;
    onStep?.(sim, inputs);
    if (bad) break;
  }
  return { sim, events, bad, time: sim.time, winner: sim.result ? sim.result.winner : undefined };
}

export function runMatchup({ rounds, arena, levels, firstSeed = 1 }) {
  const times = [];
  const wins = [0, 0];
  let draws = 0;
  let nans = 0;
  let unfinished = 0;
  const count = {};
  const how = {};
  for (let i = 0; i < rounds; i++) {
    // Swap ends every other round, so a level's score is not a side's score.
    const flip = i % 2 === 1 && levels[0] !== levels[1];
    const r = playRound({ seed: firstSeed + i, arena, levels: flip ? [levels[1], levels[0]] : levels });
    times.push(r.time);
    if (r.bad) nans++;
    if (r.winner === undefined) unfinished++;
    else if (r.winner === null) draws++;
    else wins[flip ? 1 - r.winner : r.winner]++;
    for (const e of r.events) {
      count[e.type] = (count[e.type] || 0) + 1;
      if (e.type === 'out') how[e.how] = (how[e.how] || 0) + 1;
    }
  }
  times.sort((a, b) => a - b);
  const at = (p) => times[Math.min(rounds - 1, Math.floor(p * rounds))];
  const per = (t) => +((count[t] || 0) / rounds).toFixed(2);
  return {
    mean: times.reduce((a, b) => a + b, 0) / rounds, p10: at(0.1), p50: at(0.5), p90: at(0.9), max: times[rounds - 1],
    short: times.filter((t) => t < 10).length / rounds,
    draws: draws / rounds, win: wins.map((w) => w / Math.max(1, wins[0] + wins[1])), nans, unfinished,
    clothesline: per('clothesline'), slam: per('slam'), bonk: per('bonk'), bump: per('bump'), dangle: per('dangle'), rescue: per('rescue'), pull: per('pull'), how,
  };
}

function print(label, r) {
  const pc = (v) => `${Math.round(v * 100)}%`;
  console.log(`\n${label}`);
  console.log(`  time   mean ${r.mean.toFixed(1)}  p10 ${r.p10.toFixed(1)}  p50 ${r.p50.toFixed(1)}  p90 ${r.p90.toFixed(1)}  max ${r.max.toFixed(1)}  under 10 s ${pc(r.short)}`);
  console.log(`  result ${pc(r.win[0])} / ${pc(r.win[1])}  draws ${pc(r.draws)}  unfinished ${r.unfinished}  NaN ${r.nans}`);
  console.log(`  per round  clothesline ${r.clothesline}  slam ${r.slam}  bonk ${r.bonk}  bump ${r.bump}  dangle ${r.dangle}  rescue ${r.rescue}  pull ${r.pull}`);
  console.log(`  outs   ${Object.entries(r.how).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('  ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [n = '200', arena = 'all', a, b] = process.argv.slice(2);
  const rounds = Number(n);
  const arenas = arena === 'all' ? ['lid', 'soap', 'drum'] : [arena];
  const pairs = a === undefined ? [[1, 1], [2, 0], [2, 1], [0, 0], [2, 2]] : [[Number(a), Number(b ?? a)]];
  for (const id of arenas) for (const levels of pairs) print(`${id}  level ${levels[0]} v ${levels[1]}  (${rounds} rounds)`, runMatchup({ rounds, arena: id, levels }));
}
