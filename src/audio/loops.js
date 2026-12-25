// Sounds that last as long as the thing making them: straining lines, wind, and
// the machine under everybody's feet. Built when first needed, torn down once
// they have been silent for a moment.
import { BODY } from '../config.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const EASE = 0.07;
const IDLE = 1.2;
const TICK = 1 / 40; // the ear cannot tell, and it saves a pile of automation

export function createLoops(engine) {
  const { ctx } = engine;

  function rig(build) {
    let live = null;
    let quietSince = 0;
    return {
      set(level, values, now) {
        if (level <= 0.001 && !live) return;
        if (!live) {
          const nodes = [];
          const add = (n) => (nodes.push(n), n);
          const out = add(ctx.createGain());
          out.gain.value = 0;
          const params = build(add, out);
          let tail = out;
          if (ctx.createStereoPanner) {
            const pan = add(ctx.createStereoPanner());
            params.pan = pan.pan;
            tail = out.connect(pan);
          }
          tail.connect(engine.buses.loops.input);
          live = { nodes, out, params };
          quietSince = now;
        }
        live.out.gain.setTargetAtTime(level, now, EASE);
        for (const key in values) if (live.params[key]) live.params[key].setTargetAtTime(values[key], now, EASE);
        if (level > 0.001) quietSince = now;
        else if (now - quietSince > IDLE) {
          for (const n of live.nodes) {
            if (n.stop) n.stop();
            n.disconnect();
          }
          live = null;
        }
      },
      get nodes() {
        return live ? live.nodes.length : 0;
      },
    };
  }

  const osc = (add, type, f) => {
    const o = add(ctx.createOscillator());
    o.type = type;
    o.frequency.value = f;
    o.start();
    return o;
  };
  const band = (add, type, f, q) => {
    const b = add(ctx.createBiquadFilter());
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  };
  const amp = (add, v) => {
    const g = add(ctx.createGain());
    g.gain.value = v;
    return g;
  };
  const hiss = (add) => {
    const s = add(ctx.createBufferSource());
    s.buffer = engine.noise;
    s.loop = true;
    s.start(0, engine.random());
    return s;
  };

  const line = (add, out) => {
    // Slow buzz through a narrow band: rubber and rope catching as they stretch.
    const creak = osc(add, 'sawtooth', 26);
    const body = band(add, 'bandpass', 500, 6);
    creak.connect(body).connect(amp(add, 1.6)).connect(out);
    const hum = osc(add, 'triangle', 170);
    hum.connect(amp(add, 0.3)).connect(out);
    const shiver = osc(add, 'sine', 8.5);
    shiver.connect(amp(add, 22)).connect(hum.detune);
    return { creak: creak.frequency, body: body.frequency, hum: hum.frequency };
  };
  const gust = (add, out) => {
    const f = band(add, 'bandpass', 500, 1.6);
    hiss(add).connect(f).connect(out);
    return { f: f.frequency };
  };
  const drum = (add, out) => {
    const sum = amp(add, 0.8);
    osc(add, 'triangle', 49).connect(sum);
    osc(add, 'sine', 98.7).connect(amp(add, 0.45)).connect(sum);
    hiss(add).connect(band(add, 'lowpass', 210, 0.8)).connect(amp(add, 1.1)).connect(sum);
    // The load going round: thump, thump, thump.
    const turn = osc(add, 'sine', 2);
    const depth = amp(add, 0.3);
    turn.connect(depth).connect(sum.gain);
    sum.connect(out);
    return { turn: turn.frequency, depth: depth.gain };
  };

  const lines = [rig(line), rig(line)];
  const wind = rig(gust);
  const machine = rig(drum);
  let last = -1;
  let stopped = true;

  function stop() {
    const now = ctx.currentTime;
    for (const r of lines) r.set(0, null, now);
    wind.set(0, null, now);
    machine.set(0, null, now);
    stopped = true;
  }

  return {
    stop,
    get stopped() {
      return stopped;
    },
    get nodeCount() {
      return lines[0].nodes + lines[1].nodes + wind.nodes + machine.nodes;
    },
    update(view, rate) {
      const now = ctx.currentTime;
      if (now - last < TICK && now >= last) return;
      last = now;
      stopped = false;

      view.ropes.forEach((rope, i) => {
        const a = view.bodies[i * 2];
        const b = view.bodies[i * 2 + 1];
        const falling = a.state === 'fall' || b.state === 'fall';
        const hanging = !falling && (a.state === 'dangle' || b.state === 'dangle');
        // Reeling in shortens the line at a stroke; that is the pull sound's job,
        // so count only stretch beyond what an ordinary jog produces.
        const s = hanging ? 0.45 : clamp((rope.stretch - 1.1) / 3, 0, 1);
        const level = falling || s <= 0 ? 0 : 0.035 + 0.11 * s;
        lines[i].set(level, {
          creak: (24 + 52 * s) * rate,
          body: (420 + 900 * s) * rate,
          hum: (150 + 330 * s) * rate,
          pan: clamp((a.x + b.x) / 26, -1, 1) * 0.7,
        }, now);
      });

      let fastest = null;
      let top = BODY.launchSpeed;
      for (const b of view.bodies) {
        const speed = Math.hypot(b.vx, b.vz);
        if (b.state !== 'dangle' && b.state !== 'fall' && speed > top) {
          top = speed;
          fastest = b;
        }
      }
      const w = clamp((top - BODY.launchSpeed) / (BODY.maxSpeed - BODY.launchSpeed), 0, 1);
      wind.set(fastest ? 0.1 + 0.42 * w : 0, fastest ? { f: (480 + 1000 * w) * rate, pan: clamp(fastest.x / 13, -1, 1) * 0.75 } : null, now);

      const { radius, fullRadius, nextRadius } = view.arena;
      const gone = clamp(1 - radius / fullRadius, 0, 1);
      const alarm = nextRadius !== null ? 0.12 : 0;
      machine.set(0.028 + 0.17 * Math.min(1, gone + alarm), { turn: (1.6 + 6 * gone) * rate, depth: 0.15 + 0.4 * gone }, now);
    },
  };
}
