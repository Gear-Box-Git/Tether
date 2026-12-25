// The mixing desk: buses, ducking, limiter, and short-lived "voices" that
// clean up after themselves. Knows nothing about the game.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const SILENT = 0.0001; // exponential ramps cannot reach zero

// Linear up to the knee, then bends so that nothing can ever pass the ceiling.
function softClipCurve(knee = 0.6, ceiling = 0.92) {
  const n = 2049;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee));
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

function noiseBuffer(ctx, random) {
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

// A small tiled laundry room.
function roomBuffer(ctx, random) {
  const length = Math.floor(ctx.sampleRate * 0.7);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // The tail loses its top end as it fades, as real rooms do.
      low += ((random() * 2 - 1) - low) * (0.55 - 0.4 * t);
      data[i] = low * (1 - t) ** 3 * Math.min(1, i / 200);
    }
  }
  return buffer;
}

export function createEngine(ctx, random = Math.random) {
  const master = ctx.createGain();
  master.gain.value = 0.72;
  const rumbleCut = ctx.createBiquadFilter();
  rumbleCut.type = 'highpass';
  rumbleCut.frequency.value = 32;
  const softTop = ctx.createBiquadFilter();
  softTop.type = 'highshelf';
  softTop.frequency.value = 5500;
  softTop.gain.value = -4;
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.knee.value = 12;
  squash.ratio.value = 5;
  squash.attack.value = 0.004;
  squash.release.value = 0.16;
  const clip = ctx.createWaveShaper();
  clip.curve = softClipCurve();
  master.connect(rumbleCut).connect(softTop).connect(squash).connect(clip).connect(ctx.destination);

  const room = ctx.createConvolver();
  room.buffer = roomBuffer(ctx, random);
  const roomLevel = ctx.createGain();
  roomLevel.gain.value = 0.5;
  room.connect(roomLevel).connect(master);

  // Each bus: input -> tone (lowpass) -> duck -> level -> master
  function createBus(level) {
    const input = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 18000;
    tone.Q.value = 0.3;
    const duck = ctx.createGain();
    const out = ctx.createGain();
    out.gain.value = level;
    input.connect(tone).connect(duck).connect(out).connect(master);
    return { input, tone: tone.frequency, duck: duck.gain, level: out.gain, base: level };
  }
  const buses = { sfx: createBus(1), loops: createBus(1), ui: createBus(1), music: createBus(1) };

  const noise = noiseBuffer(ctx, random);
  const voices = new Set();
  const stats = { peakNodes: 0, peakVoices: 0, stolen: 0 };
  let nodeCount = 0;

  function release(voice) {
    if (!voices.delete(voice)) return;
    for (const node of voice.nodes) node.disconnect();
    nodeCount -= voice.nodes.length;
    voice.nodes.length = 0;
  }

  function sweep() {
    const cutoff = ctx.currentTime - 0.05;
    for (const voice of voices) if (voice.end < cutoff) release(voice);
  }

  /**
   * One sound made of several parts. Times inside it are seconds from its start
   * and frequencies are nominal: `rate` below 1 slows it and drops the pitch,
   * the way a slowed tape would, without any recipe having to know.
   */
  function voice({ bus = 'sfx', at = 0, x = 0, gain = 1, rate = 1, wet = 0.15, priority = 1, out = null, limit = 22 } = {}) {
    sweep();
    const start = ctx.currentTime + at + 0.004;
    const nodes = [];
    const add = (node) => {
      nodes.push(node);
      nodeCount++;
      stats.peakNodes = Math.max(stats.peakNodes, nodeCount);
      return node;
    };
    const sources = [];
    let output = out;
    let level = null;

    const self = { nodes, end: start, start, bus, priority, ctx, output, add, tone, hiss, param, filter, stop };

    if (!output) {
      let same = 0;
      let weakest = null;
      for (const v of voices) {
        if (v.bus !== bus || v.dying) continue;
        same++;
        if (!weakest || v.priority < weakest.priority || (v.priority === weakest.priority && v.start < weakest.start)) weakest = v;
      }
      if (same >= limit) {
        if (weakest.priority > priority) return null;
        weakest.stop();
        stats.stolen++;
      }
      level = add(ctx.createGain());
      level.gain.value = gain;
      output = level;
      self.output = level;
      let tail = level;
      if (ctx.createStereoPanner) {
        const pan = add(ctx.createStereoPanner());
        pan.pan.value = clamp(x / 13, -1, 1) * 0.75;
        tail = level.connect(pan);
      }
      tail.connect(buses[bus].input);
      if (wet > 0) {
        const send = add(ctx.createGain());
        send.gain.value = wet;
        tail.connect(send).connect(room);
      }
    }
    voices.add(self);
    stats.peakVoices = Math.max(stats.peakVoices, voices.size);

    const when = (t) => start + t / rate;

    // value: a number, or breakpoints [[seconds, value], ...]
    function param(target, value, t0 = 0, scale = 1, curve = 'exp') {
      if (!Array.isArray(value)) {
        target.setValueAtTime(value * scale, Math.max(ctx.currentTime, when(t0)));
        return;
      }
      value.forEach(([t, v], i) => {
        const time = when(t0 + t);
        if (i === 0) target.setValueAtTime(v * scale, time);
        else if (curve === 'exp') target.exponentialRampToValueAtTime(Math.max(SILENT, v * scale), time);
        else target.linearRampToValueAtTime(v * scale, time);
      });
    }

    // Every part starts and ends at exactly zero, so nothing can click.
    function shape(node, { at: t0 = 0, a = 0.004, h = 0, d = 0.2, gain: g = 1, env = null }) {
      const amp = add(ctx.createGain());
      amp.gain.value = 0;
      amp.gain.setValueAtTime(0, when(t0));
      let length;
      if (env) {
        param(amp.gain, env, t0, g, 'linear');
        length = env[env.length - 1][0];
      } else {
        amp.gain.linearRampToValueAtTime(g, when(t0 + a));
        if (h > 0) amp.gain.setValueAtTime(g, when(t0 + a + h));
        amp.gain.exponentialRampToValueAtTime(Math.max(SILENT, g * 0.002), when(t0 + a + h + d));
        length = a + h + d;
      }
      const stopAt = when(t0 + length) + 0.012;
      amp.gain.linearRampToValueAtTime(0, stopAt - 0.004);
      node.connect(amp);
      self.end = Math.max(self.end, stopAt);
      return { amp, from: when(t0), to: stopAt };
    }

    function filter(type, f, q = 1, t0 = 0) {
      const node = add(ctx.createBiquadFilter());
      node.type = type;
      node.Q.value = q;
      param(node.frequency, f, t0, rate);
      return node;
    }

    function run(source, from, to) {
      source.start(from);
      source.stop(to);
      sources.push(source);
    }

    function tone(f, opts = {}) {
      const osc = add(ctx.createOscillator());
      if (opts.wave) osc.setPeriodicWave(opts.wave);
      else osc.type = opts.type || 'sine';
      if (opts.detune) osc.detune.value = opts.detune;
      param(osc.frequency, f, opts.at || 0, rate);
      let last = osc;
      if (opts.filter) last = osc.connect(filter(opts.filter[0], opts.filter[1], opts.filter[2], opts.at || 0));
      const { amp, from, to } = shape(last, opts);
      amp.connect(opts.to || output);
      if (opts.vib) {
        // vib: [speed Hz, depth in cents or [[t, cents]...]]
        const lfo = add(ctx.createOscillator());
        const depth = add(ctx.createGain());
        param(lfo.frequency, opts.vib[0], opts.at || 0, rate);
        param(depth.gain, opts.vib[1], opts.at || 0, 1, 'linear');
        lfo.connect(depth).connect(osc.detune);
        run(lfo, from, to);
      }
      run(osc, from, to);
      return osc;
    }

    function hiss(type, f, q, opts = {}) {
      const source = add(ctx.createBufferSource());
      source.buffer = noise;
      source.loop = true;
      source.playbackRate.value = rate;
      const { amp, from, to } = shape(source.connect(filter(type, f, q, opts.at || 0)), opts);
      amp.connect(opts.to || output);
      source.start(from, random() * 1.8);
      source.stop(to);
      sources.push(source);
    }

    function stop() {
      const now = ctx.currentTime;
      self.dying = true;
      if (level) level.gain.setTargetAtTime(0, now, 0.008);
      for (const s of sources) {
        try {
          s.stop(now + 0.06);
        } catch {
          // Already finished.
        }
      }
      self.end = Math.min(self.end, now + 0.06);
    }

    return self;
  }

  // Ducking. A small hit must not lift the music back up in the middle of a deep duck.
  let ducked = { depth: 1, until: 0 };
  function duck(depth, hold, recover = 0.25) {
    const now = ctx.currentTime;
    if (now < ducked.until && depth > ducked.depth) return;
    ducked = { depth, until: now + hold };
    const p = buses.music.duck;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(depth, now, 0.02);
    p.setTargetAtTime(1, now + hold, recover);
  }

  return {
    ctx, random, noise, buses, room, voice, sweep, duck, stats,
    get nodeCount() {
      return nodeCount;
    },
    get voiceCount() {
      return voices.size;
    },
  };
}
