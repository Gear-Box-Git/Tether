// Renders the game's sound offline in headless Chromium and checks it by numbers.
//   node tools/audio-check.mjs [--wav dir] [--minutes 5]
// --wav also saves every clip, for ears or for a spectrogram.
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const wavDir = arg('wav', null);
const minutes = Number(arg('minutes', 5));
if (wavDir) mkdirSync(wavDir, { recursive: true });

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(join(execSync('npm root -g').toString().trim(), 'playwright')));
}

const PORT = 5183;
const base = `http://localhost:${PORT}`;
const server = spawn(process.execPath, [fileURLToPath(new URL('./serve.js', import.meta.url)), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  server.stdout.once('data', ok);
  server.once('exit', () => fail(new Error(`port ${PORT} is busy`)));
});

let failures = 0;
const check = (ok, text) => {
  if (!ok) failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}`);
};
const db = (v) => (v > 0 ? (20 * Math.log10(v)).toFixed(1) : '-inf');

// ---- Runs inside the page -------------------------------------------------
async function install() {
  const { createAudio } = await import('/src/audio.js');
  const { createSim } = await import('/src/sim/sim.js');
  const { createRng } = await import('/src/sim/rng.js');
  const { TUNE } = await import('/src/audio/music.js');
  const RATE = 48000;
  const TICK = 1536; // frames; a whole number of render quanta

  function measure(buffer) {
    const chans = [buffer.getChannelData(0), buffer.getChannelData(1)];
    const n = buffer.length;
    let peak = 0, sum = 0, bad = 0, dc = 0, last = 0, first = -1;
    const win = Math.floor(RATE * 0.05);
    const energy = new Float64Array(Math.ceil(n / win));
    for (const d of chans) {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const v = d[i];
        if (!Number.isFinite(v)) { bad++; continue; }
        const a = Math.abs(v);
        if (a > peak) peak = a;
        if (a > 0.0005) { if (first < 0 || i < first) first = i; if (i > last) last = i; }
        s += v;
        energy[Math.floor(i / win)] += v * v / (2 * win);
      }
      dc = Math.max(dc, Math.abs(s / n));
    }
    for (const e of energy) sum += e;
    const loud = [...energy].sort((a, b) => b - a)[0];
    // A click is a lone kink in the waveform. Noise and drum hits are rough all
    // over, so compare each kink with the sixteen samples either side of it.
    let click = 0, clickAt = 0;
    const d = chans[0];
    const kink = (i) => Math.abs(d[i] - 2 * d[i - 1] + d[i - 2]);
    for (let i = 20; i < n - 20; i++) {
      const k = kink(i);
      if (k < 0.012) continue;
      let around = 0;
      for (let j = -16; j <= 16; j++) if (j < -1 || j > 1) around = Math.max(around, kink(i + j));
      const score = k / (around + 1e-4);
      if (score > click) { click = score; clickAt = i / RATE; }
    }
    // How much of the peak is reached within the first 8 samples.
    const start = Math.max(0, first);
    const onset = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => Math.abs(d[start + i] || 0))) / (peak || 1);
    const side = chans.map((c) => Math.sqrt(c.reduce((x, y) => x + y * y, 0) / n));
    return { peak, onset, balance: 20 * Math.log10(side[1] / side[0]), rms: Math.sqrt(sum / energy.length), loudest: Math.sqrt(loud), dc, bad, first: first / RATE, last: last / RATE, seconds: n / RATE, tail: Math.max(...d.slice(-200).map(Math.abs)), click, clickAt };
  }

  function wav(buffer) {
    const n = buffer.length;
    const out = new Int16Array(n * 2);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) out[i * 2 + c] = Math.max(-1, Math.min(1, d[i])) * 32767;
    }
    const bytes = new Uint8Array(out.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }

  // Render `seconds`, calling frame(audio, t, dt) on every tick of the audio clock.
  async function render(seconds, { setup, frame, music = false, wantWav, seed = 7 }) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
    const audio = createAudio({ context: ctx, random: createRng(seed) });
    audio.setMusic(music);
    audio.unlock();
    if (setup) setup(audio);
    const samples = [];
    const dt = TICK / RATE;
    const pump = (i) => {
      const t = i * dt;
      if (t >= seconds) return;
      ctx.suspend(t).then(() => {
        audio._test.tick();
        if (frame) frame(audio, t, dt);
        samples.push(audio._test.engine.nodeCount + audio._test.loops.nodeCount);
        pump(i + 1);
        ctx.resume();
      });
    };
    pump(1);
    const buffer = await ctx.startRendering();
    return { ...measure(buffer), nodes: samples, stats: { ...audio._test.engine.stats }, wav: wantWav ? wav(buffer) : null };
  }

  const still = () => createSim({ seed: 3 }).view();

  // Something like people: chase, circle, yank.
  function bots(rng) {
    const pulls = [0, 0, 0, 0];
    return (sim) => sim.bodies.map((b, i) => {
      const foe = sim.bodies[((b.team ^ 1) * 2) + (Math.floor(sim.time / 2 + i) % 2)];
      const ang = Math.atan2(foe.z - b.z, foe.x - b.x) + (i % 2 ? 0.7 : -0.7);
      const home = Math.hypot(b.x, b.z) > sim.arena.radius * 0.8 ? 1 : 0;
      if (rng() < 0.006) pulls[i] = 0.2 + rng() * 0.6;
      pulls[i] -= 1 / 120;
      const mate = sim.bodies[b.id ^ 1];
      return { x: Math.cos(ang) - home * b.x * 0.2, z: Math.sin(ang) - home * b.z * 0.2, pull: pulls[i] > 0 || mate.state === 'dangle' };
    });
  }

  window.kit = {
    TUNE,
    render,
    still,
    clip: (events, seconds, o = {}) => render(seconds, {
      ...o,
      // dt 0 is a frozen frame, which keeps the machine's own rumble out of the clip.
      setup: (a) => a.update(still(), 0, o.mode || 'play'),
      frame: (a, t, dt) => {
        a.update(still(), 0, o.mode || 'play');
        if (Math.abs(t - dt * 4) < dt / 2) events(a);
      },
    }),
    tune: async (time, mode, seconds, wantWav) => {
      const notes = [];
      const v = still();
      const out = await render(seconds, {
        music: true, wantWav,
        setup: (a) => {
          a._test.engine.onNote = (n) => notes.push({ ...n, chord: n.chord.tones });
          v.time = time;
          a.update(v, 0.016, mode);
        },
        frame: (a, t, dt) => a.update(v, dt, mode),
      });
      return { ...out, notes };
    },
    // Whole matches back to back, with countdowns, replays, stingers and pauses.
    match: async (seconds, { music = true, sfx = true, wantWav } = {}) => {
      const rng = createRng(11);
      let sim, think, phase = 'count', since = 0, acc = 0, round = 0, tape = [], counted = 0;
      const seen = {};
      const newRound = () => {
        sim = createSim({ seed: 100 + round++, arena: ['lid', 'soap', 'drum'][round % 3] });
        think = bots(rng);
        phase = 'count'; since = 0; counted = 0; tape = [];
      };
      newRound();
      const out = await render(seconds, {
        music, wantWav,
        setup: (a) => a.setSfx(sfx),
        frame: (a, t, dt) => {
          since += dt;
          if (phase === 'count') {
            a.update(sim.view(), dt, 'play');
            if (since > counted * 0.7) {
              if (counted < 3) a.stinger('count');
              else { a.stinger('go'); phase = 'play'; since = 0; }
              counted++;
            }
          } else if (phase === 'play') {
            acc += dt;
            while (acc > 1 / 120) { sim.step(think(sim)); acc -= 1 / 120; }
            const events = sim.drain();
            for (const e of events) seen[e.type] = (seen[e.type] || 0) + 1;
            tape.push({ view: sim.view(), events });
            if (tape.length > 60) tape.shift();
            a.update(sim.view(), dt, 'play');
            a.play(events);
            if (sim.result && since > sim.result.time + 0.8) {
              a.stinger(['roundWin', 'roundLose', 'draw', 'matchWin'][round % 4]);
              phase = 'after'; since = 0;
            }
          } else if (phase === 'after') {
            a.update(sim.view(), dt, 'victory');
            if (since > 2.4) { phase = 'replay'; since = 0; }
          } else if (phase === 'replay') {
            const i = Math.floor(since / dt / 3);
            const f = tape[i];
            if (f) {
              a.update(f.view, dt / 3, 'replay');
              if (!f.done) a.play(f.events);
              f.done = true;
            } else { phase = 'pause'; since = 0; }
          } else if (since > 1.5) newRound();
        },
      });
      return { ...out, seen, rounds: round };
    },
  };
}
// ---------------------------------------------------------------------------

const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/__audio', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audio</title><button>go</button>' }));
  await page.goto(`${base}/__audio`);
  await page.evaluate(`(${install})()`);

  const save = (name, r) => {
    if (!wavDir || !r.wav) return;
    const data = Buffer.from(r.wav, 'base64');
    const head = Buffer.alloc(44);
    head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8);
    head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
    head.writeUInt32LE(48000, 24); head.writeUInt32LE(192000, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
    head.write('data', 36); head.writeUInt32LE(data.length, 40);
    writeFileSync(join(wavDir, `${name}.wav`), Buffer.concat([head, data]));
  };
  const row = (name, r) => console.log(`       ${name.padEnd(22)} peak ${db(r.peak).padStart(6)}  loudest 50ms ${db(r.loudest).padStart(6)}  rms ${db(r.rms).padStart(6)}  dc ${r.dc.toExponential(0)}  click ${r.click.toFixed(1).padStart(4)}  ${r.first.toFixed(2)}-${r.last.toFixed(2)} s`);
  const sound = (name, r, clip = false) => {
    row(name, r);
    save(name, r);
    const wrong = [];
    if (r.bad) wrong.push('NaN');
    if (r.peak >= 0.95) wrong.push(`peak ${db(r.peak)}`);
    if (r.peak < 0.01) wrong.push('silent');
    if (r.dc > 0.003) wrong.push('DC');
    if (clip && r.onset > 0.12) wrong.push(`starts with a jump of ${r.onset.toFixed(2)} of its peak`);
    if (clip && r.tail > 0.0006) wrong.push(`still sounding at the end, ${r.tail.toExponential(1)}`);
    if (r.click > 6) wrong.push(`click at ${r.clickAt.toFixed(3)} s`);
    if (wrong.length) check(false, `${name}: ${wrong.join(', ')}`);
    return r;
  };

  console.log('\nEvents');
  const at = { seat: 1, by: 2, x: 0, z: 0 };
  const events = {
    'pull-soft': { type: 'pull', seat: 0, stretch: 0 }, 'pull-hard': { type: 'pull', seat: 3, stretch: 3 },
    'clothesline-5': { type: 'clothesline', ...at, power: 5 }, 'clothesline-18': { type: 'clothesline', ...at, power: 18 },
    'slam-7': { type: 'slam', ...at, power: 7 }, 'slam-20': { type: 'slam', ...at, power: 20 },
    bonk: { type: 'bonk', seat: 0, by: 1, power: 13, x: 0, z: 0 }, bump: { type: 'bump', ...at, power: 5 },
    land: { type: 'land', ...at, power: 9 }, dangle: { type: 'dangle', ...at, how: 'slam' }, rescue: { type: 'rescue', ...at },
    out: { type: 'out', ...at, team: 0, how: 'slam' }, shrinkWarn: { type: 'shrinkWarn', radius: 8 }, shrink: { type: 'shrink', radius: 8 },
  };
  const level = {};
  for (const [name, e] of Object.entries(events)) {
    level[name] = sound(name, await page.evaluate(([ev, w]) => kit.clip((a) => a.play([ev]), 4, { wantWav: w }), [e, !!wavDir]), true).loudest;
  }
  check(level['slam-20'] > level['slam-7'] * 1.15, 'a hard slam is louder than a soft one');
  check(level.bump < level['slam-7'] * 0.6, 'a bump is far quieter than a slam');
  const sides = [];
  for (const x of [-9, 0, 9]) sides.push((await page.evaluate((ev) => kit.clip((a) => a.play([ev]), 2), { ...events['slam-20'], x })).balance);
  check(sides[0] < -4 && Math.abs(sides[1]) < 1 && sides[2] > 4, `right minus left at x = -9, 0, 9: ${sides.map((v) => v.toFixed(1)).join(', ')} dB`);
  const slow = sound('slam-replay', await page.evaluate(([ev, w]) => kit.clip((a) => a.play([ev]), 4, { mode: 'replay', wantWav: w }), [events['slam-20'], !!wavDir]), true);
  check(slow.peak > 0.05, 'replay slam still lands');

  console.log('\nStingers and menu blips');
  for (const name of ['count', 'go', 'roundWin', 'roundLose', 'draw', 'matchWin']) sound(name, await page.evaluate(([n, w]) => kit.clip((a) => a.stinger(n), 6, { wantWav: w }), [name, !!wavDir]), true);
  for (const name of ['move', 'select', 'back']) sound(`ui-${name}`, await page.evaluate(([n, w]) => kit.clip((a) => a.ui(n), 1.2, { wantWav: w }), [name, !!wavDir]), true);

  console.log('\nMusic');
  const tunes = {};
  for (const [name, time, mode] of [['music-menu', 0, 'menu'], ['music-round', 5, 'play'], ['music-spin', 40, 'play'], ['music-frantic', 62, 'play'], ['music-replay', 20, 'replay']]) {
    tunes[name] = sound(name, await page.evaluate(([t, m, w]) => kit.tune(t, m, 78, w), [time, mode, !!wavDir]));
    const { notes } = tunes[name];
    const lead = notes.filter((n) => n.part === 'whistle' || n.part === 'organ');
    const pc = (n) => (((n.midi) % 12) + 12) % 12;
    const inChord = (n) => n.chord.includes(pc(n));
    const weight = lead.reduce((a, n) => a + n.len, 0);
    const consonant = lead.filter(inChord).reduce((a, n) => a + n.len, 0) / weight;
    const strong = lead.filter((n) => n.step % 4 === 0 || n.len >= 3);
    const clashes = strong.filter((n) => !inChord(n));
    const key = [0, 2, 4, 5, 7, 9, 11];
    // Outside C major is fine only where the chord itself steps outside.
    const stray = lead.filter((n) => !key.includes(pc(n)) && !inChord(n) && n.len > 1);
    check(consonant > 0.85 && clashes.length <= strong.length * 0.05 && !stray.length,
      `${name}: ${Math.round(notes[notes.length - 1].tempo)} bpm, ${lead.length} tune notes, ${(consonant * 100).toFixed(0)}% chord tones by length, ${clashes.length}/${strong.length} strong notes off the chord, ${stray.length} stray`);
    const bassOff = notes.filter((n) => n.part === 'bass' && n.step === 0 && !inChord(n)).length;
    if (bassOff) check(false, `${name}: ${bassOff} downbeats without a chord note in the bass`);
  }

  console.log('\nContinuous sounds');
  const loops = await page.evaluate(async (w) => {
    const v = kit.still();
    v.ropes[0].stretch = 3;
    v.bodies[2].vx = 15;
    v.arena.radius = v.arena.fullRadius * 0.4;
    return kit.render(7, { wantWav: w, frame: (a, t, dt) => {
      if (t < 3) { v.ropes[0].stretch = t * 1.4; a.update(v, dt, 'play'); }
      else if (t > 4.5 && t < 5.5) a.update(v, dt / 3, 'replay');
      else if (t >= 5.5) a.update(v, dt, 'menu');
    } });
  }, !!wavDir);
  sound('loops', loops);
  const nodeAt = (t) => loops.nodes[Math.floor(t / 0.032) - 1];
  check(nodeAt(2) > 20, `running: ${nodeAt(2)} nodes at 2 s`);
  check(loops.tail < 0.0005 && nodeAt(6.95) === 0, `stopped: ${nodeAt(6.95)} nodes and tail ${loops.tail.toExponential(1)} after leaving for the menu`);

  // The game stops calling update() when paused, without saying so.
  const pause = await page.evaluate(() => {
    const v = kit.still();
    v.ropes[0].stretch = 3;
    return kit.render(5, { frame: (a, t, dt) => { if (t < 2) a.update(v, dt, 'play'); } });
  });
  check(pause.last < 3.2 && pause.nodes.at(-1) === 0, `paused at 2 s: silent by ${pause.last.toFixed(2)} s, ${pause.nodes.at(-1)} nodes left`);

  console.log(`\nMatches, ${minutes} min`);
  const full = sound('match', await page.evaluate(([s, w]) => kit.match(s, { wantWav: w }), [minutes * 60, !!wavDir]));
  console.log(`       ${full.rounds} rounds, events ${JSON.stringify(full.seen)}`);
  const third = Math.floor(full.nodes.length / 3);
  const max = (a) => a.reduce((x, y) => Math.max(x, y), 0);
  const [early, late] = [max(full.nodes.slice(0, third)), max(full.nodes.slice(-third))];
  const mean = full.nodes.reduce((a, b) => a + b, 0) / full.nodes.length;
  check(max(full.nodes) < 900 && late < early * 1.6, `live nodes: mean ${mean.toFixed(0)}, most ${max(full.nodes)}, first third ${early}, last third ${late}; ${full.stats.peakVoices} voices at most, ${full.stats.stolen} stolen`);
  const only = await page.evaluate(async () => [await kit.match(75, { sfx: false }), await kit.match(75, { music: false })]);
  row('match, music only', only[0]);
  row('match, effects only', only[1]);
  const gap = 20 * Math.log10(only[1].loudest / only[0].loudest);
  check(gap > 6, `loudest effects sit ${gap.toFixed(1)} dB above loudest music`);

  console.log('\nManners');
  const manners = await page.evaluate(async () => {
    const { createAudio } = await import('/src/audio.js');
    const v = kit.still();
    const poke = (a) => {
      a.play([{ type: 'slam', seat: 0, by: 2, power: 12, x: 0, z: 0 }, { type: 'nonsense' }]);
      a.update(v, 0.016, 'play'); a.ui('move'); a.ui('nonsense'); a.stinger('go'); a.stinger('nonsense');
      a.setMusic(false); a.setMusic(true); a.setSfx(false); a.setSfx(true);
    };
    const tries = {};
    const attempt = (name, fn) => { try { fn(); tries[name] = true; } catch (e) { tries[name] = String(e); } };
    attempt('before unlock()', () => poke(createAudio()));
    const Real = window.AudioContext;
    window.AudioContext = undefined;
    attempt('no AudioContext', () => { const a = createAudio(); a.unlock(); poke(a); });
    window.AudioContext = class { constructor() { throw new Error('no'); } };
    attempt('AudioContext throws', () => { const a = createAudio(); a.unlock(); poke(a); });
    window.AudioContext = Real;
    attempt('autoplay refused', () => { const a = createAudio(); a.unlock(); poke(a); window.live = a; });
    await new Promise((r) => setTimeout(r, 200));
    tries['refused, state'] = window.live._test.engine.ctx.state;
    return tries;
  });
  for (const [name, result] of Object.entries(manners)) if (!name.includes('state')) check(result === true, `${name}${result === true ? '' : `: ${result}`}`);
  await page.evaluate(() => document.querySelector('button').addEventListener('click', () => { live.unlock(); live.ui('select'); }));
  await page.click('button');
  await page.waitForTimeout(700);
  const real = await page.evaluate(async () => {
    const { ctx } = live._test.engine;
    const woke = ctx.state;
    const hide = (h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    hide(true); await wait(250);
    const asleep = ctx.state;
    hide(false); await wait(250);
    return { before: 'suspended', woke, asleep, back: ctx.state, music: live._test.music.playing };
  });
  check(real.woke === 'running' && real.asleep === 'suspended' && real.back === 'running' && real.music, `live context: click ${real.woke}, tab hidden ${real.asleep}, tab back ${real.back}`);
  check(!errors.length, `page errors: ${errors.join('; ') || 'none'}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(failures ? `\n${failures} failed` : '\nAll good');
process.exitCode = failures ? 1 : 0;
