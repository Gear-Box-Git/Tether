// Match flow: menu -> countdown -> play -> knockout -> replay -> card -> next round or match card.
import { STEP, TEAMS, teamOf } from './config.js';
import { createSim } from './sim/sim.js';
import { createAI } from './ai.js';
import { createRenderer } from './render/index.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createUI } from './ui/index.js';
import { between, createRecorder } from './match/frames.js';
import { createBanter } from './match/banter.js';

const TARGET = 3;
const ARENA_ORDER = ['lid', 'drum', 'soap'];
const COUNT = 0.75; // seconds per countdown number
const IDLE = { x: 0, z: 0, pull: false };
const AI_SEAT = { kind: 'ai', device: null };

const canvas = document.getElementById('game');
const root = document.getElementById('ui');
const newSeed = () => (Math.random() * 0xffffffff) >>> 0;

function start() {
  const renderer = createRenderer(canvas);
  const audio = createAudio();
  const input = createInput(root);
  const recorder = createRecorder();
  const banter = createBanter();

  let phase = 'menu'; // menu | count | play | after | replay | card
  let clock = 0; // seconds in this phase
  let paused = false;
  let setup = null;
  let match = null;
  let shuffleFrom = 0;
  let sim;
  let brains = [];
  let people = [];
  let before; // views either side of the moment being drawn
  let after;
  let owed = 0; // time the sim still has to catch up on
  let freeze = 0; // a beat of stillness on a big hit
  let slow = 1;
  let counted = 0;
  let decided = null; // the `out` event that lost the round
  let replay = null;
  let podium = null;
  let podiumEvents = null;

  const actions = {
    start(chosen) {
      setup = chosen;
      shuffleFrom = Math.floor(Math.random() * ARENA_ORDER.length);
      beginMatch();
    },
    next: () => phase === 'card' && match && beginRound(),
    rematch: () => setup && beginMatch(),
    quit: toMenu,
    pause() {
      if (paused || (phase !== 'count' && phase !== 'play')) return;
      paused = true;
      ui.pause(true);
    },
    resume() {
      if (!paused) return;
      paused = false;
      ui.pause(false);
    },
    skip: () => phase === 'replay' && showCard(),
    setOption(key, value) {
      if (key === 'music') audio.setMusic(value);
      if (key === 'sfx') audio.setSfx(value);
    },
  };
  const ui = createUI(root, { input, audio, actions });

  function newSim(arena, seats, level) {
    const seed = newSeed();
    sim = createSim({ seed, arena });
    brains = seats.map((s, seat) => (s.kind === 'ai' ? createAI({ seat, level, seed: seed + seat }) : null));
    people = seats.flatMap((s, seat) => (s.kind === 'human' ? [seat] : []));
    before = after = sim.view();
    owed = freeze = 0;
    slow = 1;
    decided = null;
    renderer.setArena(arena);
    renderer.setSeats(seats);
    recorder.clear();
    banter.resetRound();
  }

  function enter(next) {
    phase = next;
    clock = 0;
  }

  function toMenu() {
    paused = false;
    match = null;
    newSim('lid', [AI_SEAT, AI_SEAT, AI_SEAT, AI_SEAT], 1);
    enter('menu');
    ui.pause(false);
    ui.showTitle();
  }

  function beginMatch() {
    match = { scores: [0, 0], target: TARGET, round: 0, seats: setup.seats, arena: setup.arena, time: 0 };
    banter.resetMatch();
    beginRound();
  }

  function beginRound() {
    match.round++;
    match.arena = setup.arena === 'shuffle' ? ARENA_ORDER[(shuffleFrom + match.round) % ARENA_ORDER.length] : setup.arena;
    paused = false;
    newSim(match.arena, setup.seats, setup.level);
    counted = 0;
    ui.replay(false);
    ui.showHud(match);
    enter('count');
  }

  function showReplay() {
    replay = recorder.cut();
    if (!replay) return showCard();
    ui.countdown(null);
    ui.replay(true);
    ui.tags([]);
    enter('replay');
  }

  /** The winners on their feet in the middle of what is left, however the round ended for them. */
  function standWinners(view, winner) {
    const bodies = view.bodies.map((b) => {
      if (winner === null || b.team !== winner) return { ...b, y: -40, state: 'fall' };
      const side = b.id % 2 ? 1 : -1;
      const r = view.arena.hole ? view.arena.hole + 1 : 0;
      return { ...b, x: side * 1.25, z: r, y: 0, vx: 0, vy: 0, vz: 0, state: 'up', bracing: false, duck: 0, grip: 1, spent: false, facing: Math.PI / 2, roll: 0, stateTime: 1, grace: 0 };
    });
    const ropes = view.ropes.map((rope, team) => {
      const a = bodies[team * 2];
      const b = bodies[team * 2 + 1];
      const n = rope.nodes.length + 1;
      return { ...rope, tension: 0, stretch: 0, touching: false, nodes: rope.nodes.map((_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, z: a.z + ((b.z - a.z) * (i + 1)) / n })) };
    });
    // A whole floor and an early clock: time running backwards also clears the replay's leftovers.
    return { ...view, time: 0.5, arena: { ...view.arena, radius: view.arena.fullRadius, nextRadius: null, dropIn: null }, bodies, ropes };
  }

  function showCard() {
    const { winner } = sim.result;
    const how = winner === null ? 'draw' : decided?.how ?? 'self';
    podium = standWinners(after, winner);
    podiumEvents = [{ type: 'roundOver', winner, time: podium.time }];
    replay = null;
    ui.replay(false);
    ui.tags([]);
    enter('card');

    const teams = new Set(people.map(teamOf));
    const onlyLosers = winner !== null && teams.size === 1 && !teams.has(winner);
    const card = { winner, how, scores: [...match.scores], target: TARGET };
    if (winner !== null && match.scores[winner] >= TARGET) {
      audio.stinger(onlyLosers ? 'roundLose' : 'matchWin');
      ui.matchCard({ ...card, line: banter.award() });
    } else {
      audio.stinger(winner === null ? 'draw' : onlyLosers ? 'roundLose' : 'roundWin');
      ui.roundCard({ ...card, line: banter.joke(how), rounds: match.round });
    }
  }

  // ---- The sim, at its own fixed rate ----
  const inputs = [IDLE, IDLE, IDLE, IDLE];
  function readInputs() {
    for (const seat of people) {
      const { x, z, pull } = input.read(match.seats[seat].device);
      inputs[seat] = { x, z, pull };
    }
  }

  function advance(dt) {
    if (freeze > 0) {
      freeze -= dt;
      return [];
    }
    owed = Math.min(owed + dt * slow, 0.1);
    if (owed >= STEP && match) readInputs();
    while (owed >= STEP) {
      owed -= STEP;
      for (let seat = 0; seat < 4; seat++) {
        if (sim.result) inputs[seat] = IDLE;
        else if (brains[seat]) inputs[seat] = brains[seat].think(sim, people);
      }
      if (owed < STEP) before = sim.view();
      sim.step(inputs);
    }
    if (sim.time > after.time) after = sim.view();
    return sim.drain();
  }

  function react(events) {
    for (const e of events) {
      if ((e.type === 'slam' || e.type === 'clothesline') && e.power > 10) freeze = Math.max(freeze, 0.055);
      if (e.type === 'out') {
        decided ??= e;
        slow = 0.4;
      }
      const device = (seat) => (seat != null && match.seats[seat].kind === 'human' ? match.seats[seat].device : null);
      if (['slam', 'clothesline', 'bonk', 'dangle'].includes(e.type)) {
        const strength = Math.min(1, (e.power ?? 10) / 14);
        if (device(e.seat)) input.rumble(device(e.seat), strength);
        if (e.by != null && device(e.by)) input.rumble(device(e.by), strength * 0.5);
      }
    }
    const said = banter.hear(events);
    if (said) ui.caption(said.text, said);
  }

  function tags(view) {
    const solo = people.length === 1;
    // Computer socks are introduced during the countdown, then drop their tags to keep the view clear.
    return view.bodies.filter((b) => phase === 'count' || people.includes(b.id)).map((b) => {
      const at = renderer.project(b.id);
      const human = people.includes(b.id);
      const label = human && solo ? 'You' : TEAMS[b.team].socks[b.id % 2];
      return { seat: b.id, label, x: at.x, y: at.y, visible: at.visible, team: b.team, grip: b.grip, human };
    });
  }

  // ---- One picture ----
  function frame(dt) {
    if (paused) {
      renderer.frame(between(before, after, owed / STEP), [], { dt: 0, mode: 'play' });
      return;
    }
    clock += dt;

    if (phase === 'replay') {
      const shot = replay.next(dt);
      audio.update(shot.view, dt, 'replay');
      audio.play(shot.events);
      renderer.frame(shot.view, shot.events, { dt: shot.dt, mode: 'replay', focus: shot.focus });
      if (shot.done) showCard();
      return;
    }

    if (phase === 'card') {
      const mode = sim.result.winner === null ? 'menu' : 'victory';
      audio.update(podium, dt, 'menu');
      renderer.frame(podium, podiumEvents, { dt, mode, focus: { x: 0, z: podium.bodies[0].team === sim.result.winner ? podium.bodies[0].z : podium.bodies[2].z } });
      podiumEvents = [];
      return;
    }

    let events = [];
    if (phase === 'count') {
      const n = 3 - Math.floor(clock / COUNT);
      if (n !== counted && n > 0) {
        counted = n;
        ui.countdown(n);
        audio.stinger('count');
      } else if (n <= 0) {
        ui.countdown('GO');
        audio.stinger('go');
        enter('play');
      }
    } else events = advance(dt);

    const view = between(before, after, owed / STEP);
    if (phase === 'menu') {
      if (sim.result) newSim('lid', [AI_SEAT, AI_SEAT, AI_SEAT, AI_SEAT], 1);
      audio.update(view, dt, 'menu');
      audio.play(events);
      renderer.frame(view, events, { dt, mode: 'menu' });
      return;
    }

    if (phase === 'play' || phase === 'after') {
      recorder.add(after, events);
      react(events);
    }
    audio.update(view, phase === 'count' ? 0 : dt * slow, 'play');
    audio.play(events);
    renderer.frame(view, events, { dt: freeze > 0 ? 0 : dt * slow, mode: 'play' });
    match.time = view.time;
    ui.updateHud(view, match, dt);
    ui.tags(tags(view));

    if (phase === 'play' && sim.result) {
      const { winner } = sim.result;
      if (winner !== null) match.scores[winner]++;
      enter('after');
    } else if (phase === 'after' && clock > 0.9) showReplay();
  }

  // ---- Size, sharpness and the clock ----
  let sharpness = Math.min(2, devicePixelRatio || 1);
  const resize = () => renderer.resize(innerWidth, innerHeight, sharpness);
  addEventListener('resize', () => {
    sharpness = Math.min(sharpness, devicePixelRatio || 1);
    resize();
  });
  resize();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  renderer.setReducedMotion(calm.matches);
  calm.addEventListener?.('change', () => renderer.setReducedMotion(calm.matches));

  // Trade sharpness for smoothness on machines that cannot keep up.
  let slowFrames = 0;
  let watched = 0;
  function watch(ms) {
    if (document.hidden || ms > 400) return;
    watched++;
    if (ms > 24) slowFrames++;
    if (watched < 90) return;
    if (slowFrames > 45 && sharpness > 0.7) {
      sharpness = Math.max(0.7, sharpness * 0.78);
      resize();
    }
    watched = slowFrames = 0;
  }

  // Tools drive the clock by hand; everyone else gets the browser's.
  const dev = { frame, renderer, actions, input, get sim() { return sim; }, get phase() { return phase; }, get match() { return match; }, manual: false };
  globalThis.tether = dev;

  toMenu();
  let last = performance.now();
  requestAnimationFrame(function tick(now) {
    requestAnimationFrame(tick);
    const ms = now - last;
    last = now;
    if (dev.manual) return;
    watch(ms);
    frame(Math.min(Math.max(ms, 0) / 1000, 0.05));
  });
}

try {
  start();
} catch (error) {
  console.error(error);
  const note = document.createElement('p');
  note.className = 'noscript';
  note.textContent = 'Tether could not start. It needs WebGL 2, which this browser has turned off or does not support.';
  root.replaceChildren(note);
}
