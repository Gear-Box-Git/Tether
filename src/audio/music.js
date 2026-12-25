// "Forty Degrees, Non-Bio": a 32-bar AABA surf-ska number, played live by a
// tiny band so that it can speed up, thicken and change key with the round.
// Notes are scheduled a little ahead on the audio clock, so a slow frame
// never makes the drummer stumble.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10] };

function chord(symbol) {
  const [, letter, sharp, quality] = symbol.match(/^([A-G])(#|b)?(.*)$/);
  const root = NAMES[letter] + (sharp === '#' ? 1 : sharp === 'b' ? -1 : 0);
  return { symbol, root: (root + 12) % 12, tones: QUALITY[quality].map((i) => (root + i + 12) % 12) };
}

// 'G5:2' is a G lasting two quavers; '-:1' is a rest. Eight quavers to a bar.
function line(text) {
  return text.split('|').map((bar) => {
    const notes = [];
    let step = 0;
    for (const word of bar.trim().split(/\s+/)) {
      const [name, len] = word.split(':');
      if (name !== '-') {
        const [, letter, sharp, octave] = name.match(/^([A-G])(#|b)?(\d)$/);
        notes.push({ step, len: +len, midi: NAMES[letter] + (sharp === '#' ? 1 : sharp === 'b' ? -1 : 0) + 12 * (+octave + 1) });
      }
      step += +len;
    }
    if (step !== 8) throw new Error(`bar of ${step} quavers: ${bar}`);
    return notes;
  });
}

const HOOK = `G5:2 E5:1 G5:2 E5:1 C5:2 | A5:2 E5:1 A5:2 G5:1 E5:2 | F5:2 D5:1 F5:2 D5:1 A4:2 | B4:1 D5:1 F5:1 A5:1 G5:3 -:1
 | G5:2 E5:1 G5:2 E5:1 C5:2 | A5:2 E5:1 A5:2 G5:1 E5:2`;

export const TUNE = {
  chords: `C|A7|Dm|G7|C|A7|Dm G7|C
    |C|A7|Dm|G7|C|A7|Dm G7|C C7
    |F|Fm|C|A7|D7|D7|G7|G7
    |C|A7|Dm|G7|C|A7|C F|G7 C`
    .split('|')
    .map((bar) => {
      const parts = bar.trim().split(/\s+/).map(chord);
      return [parts[0], parts[1] || parts[0]]; // one chord for each half bar
    }),
  melody: line(`${HOOK} | F5:1 E5:1 D5:1 F5:1 B4:1 D5:1 G5:1 B4:1 | C5:2 E5:1 C5:3 -:2
    | ${HOOK} | F5:1 E5:1 D5:1 F5:1 B4:1 D5:1 G5:1 B4:1 | C5:2 E5:1 G5:1 Bb5:3 -:1
    | A5:4 C6:2 A5:2 | Ab5:4 C6:2 Ab5:2 | G5:3 E5:1 C5:2 E5:2 | C#5:2 E5:2 G5:3 -:1
    | F#5:3 A5:1 F#5:2 D5:2 | C5:2 D5:2 F#5:2 A5:2 | G5:2 F5:2 D5:2 B4:2 | G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 F5:1 F#5:1
    | ${HOOK} | C5:2 G4:1 G4:1 A4:2 G4:2 | -:2 B4:2 C5:3 -:1`),
  bars: 32,
};

// The nearest close-harmony note under the tune.
function under(midi, tones) {
  for (let n = midi - 3; n > midi - 12; n--) if (tones.includes(((n % 12) + 12) % 12)) return n;
  return midi - 12;
}

// Chop chords sit in one small patch of the keyboard, so the hand barely moves.
const voicing = (tones) => tones.slice(-3).map((t) => (t < 4 ? 64 + t + 8 : 60 + t)).sort((a, b) => a - b);
const near = (pitchClass, target) => {
  let n = target - 6;
  while (((n % 12) + 12) % 12 !== pitchClass) n++;
  return n;
};

const LOOKAHEAD = 0.22;
const SWING = 0.56; // how much of each beat the first quaver takes
const REPLAY_RATE = 0.75; // a fourth down

export function createMusic(engine) {
  const { ctx } = engine;
  const r = engine.random;

  // One channel strip for each player, so a note itself is only two or three nodes.
  const strip = (gain, pan, filters, wet = 0) => {
    const input = ctx.createGain();
    input.gain.value = gain;
    let node = input;
    for (const [type, f, q] of filters) {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      node = node.connect(b);
    }
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(engine.buses.music.input);
    if (wet) {
      const send = ctx.createGain();
      send.gain.value = wet;
      // After the duck, or the echo would give the ducking away.
      node.connect(send).connect(engine.buses.music.input);
    }
    return input;
  };
  const band = {
    bass: strip(0.34, -0.08, [['lowpass', 900, 0.7]]),
    chop: strip(0.27, 0.35, [['highpass', 380, 0.6], ['lowpass', 2400, 0.8]]),
    whistle: strip(0.2, -0.12, [['lowpass', 4200, 0.5]]),
    organ: strip(0.17, 0.16, [['lowpass', 2800, 0.6]]),
    drums: strip(0.55, 0, []),
  };
  const organWave = ctx.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, 0.55, 0.32, 0.22, 0, 0.1, 0, 0.09]));
  const tubaWave = ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.5, 0.26, 0.1, 0.05]));

  let playing = false;
  let step = 0;
  let nextTime = 0;
  let tempo = 104;
  let target = 104;
  let level = 0;
  let shift = 0;
  let wantShift = 0;
  let rate = 1;
  let restart = false;

  function drums(g, s, bar, lv, sixteenth) {
    const to = band.drums;
    const kick = (at, v = 1) => g.tone([[0, 140], [0.05, 62], [0.14, 46]], { at, a: 0.003, h: 0.02, d: 0.15, gain: 1.1 * v, to });
    const snare = (at, v = 1) => {
      g.hiss('bandpass', 1900, 0.7, { at, a: 0.002, h: 0.012, d: 0.15, gain: 1.0 * v, to });
      g.tone([[0, 240], [0.04, 180]], { at, type: 'triangle', a: 0.002, d: 0.07, gain: 0.4 * v, to });
    };
    const hat = (at, v = 1) => g.hiss('highpass', 6500, 0.6, { at, a: 0.002, d: 0.05, gain: 0.5 * v, to });
    const scrape = (at, v = 1) => g.hiss('bandpass', 3100, 3, { at, a: 0.006, d: 0.045, gain: 0.6 * v, to });

    if (lv === 0) {
      if (s === 0) kick(0, 0.5);
      if (s % 2) hat(0, 0.7);
      if (s === 4) scrape(0, 0.5);
      return;
    }
    const fill = bar % 8 === 7 && s >= 4;
    if (fill) {
      snare(0, 0.55 + s * 0.06);
      if (s === 7 || lv > 1) snare(sixteenth, 0.45);
      if (s === 4) kick(0);
      return;
    }
    if (lv === 3) {
      if (s % 2 === 0) kick(0, 0.9);
      else snare(0, 0.75);
      hat(0, 0.8);
    } else {
      if (s === 0 || s === 4 || (lv === 2 && s === 5)) kick(0);
      // The surf beat: boom, bap-bap, boom, bap.
      if (s === 2 || s === 6 || (s === 3 && (lv === 2 || bar % 2))) snare(0, s === 3 ? 0.6 : 0.85);
      if (s % 2) hat(0, 0.9);
    }
    if (lv > 1) {
      scrape(0, s % 2 ? 0.9 : 0.5);
      scrape(sixteenth, 0.45);
    }
  }

  function schedule(time, quaver) {
    const bar = Math.floor(step / 8) % TUNE.bars;
    const chorus = Math.floor(step / (8 * TUNE.bars));
    const s = step % 8;
    if (s === 0) shift = wantShift;
    const now = TUNE.chords[bar][s >> 2];
    const lv = level;
    const g = engine.voice({ bus: 'music', at: time - ctx.currentTime, out: band.drums });
    const note = (part, midi, len, opts) => {
      const f = hz(midi + shift) * rate;
      if (engine.onNote) engine.onNote({ part, midi, len, bar, step: s, time, chord: now, shift, tempo, level: lv });
      g.tone(opts.slide ? [[0, f * 0.94], [0.045, f]] : f, { ...opts, to: opts.to || band[part] });
    };
    const loud = 0.92 + r() * 0.16;
    // The turnaround is "shave and a haircut": the band drops out for the two bits.
    const twoBits = bar === 31;

    // Bass: walks in crotchets, aiming a semitone under wherever it goes next.
    if (s % 2 === 0) {
      const beat = s / 2;
      const next = beat === 1 ? TUNE.chords[bar][1] : TUNE.chords[(bar + 1) % TUNE.bars][0];
      const root = near(now.root, 41);
      let midi = root;
      if (beat === 1 || beat === 3) {
        const fifth = near(now.tones[2], root + 5);
        const nextRoot = near(next.root, 41);
        const walks = lv > 0 && beat === 3 && next.root !== now.root;
        midi = walks ? nextRoot + (nextRoot > root ? -1 : 1) : fifth;
      } else if (beat === 2 && TUNE.chords[bar][1] === TUNE.chords[bar][0]) {
        midi = lv > 1 ? near(now.tones[1], root + 4) : root;
      }
      if (twoBits) midi = root;
      if (!twoBits || s === 2 || s === 4) {
        note('bass', midi, 2, { wave: tubaWave, a: 0.012, h: quaver * 0.8, d: quaver * 0.8, gain: 0.95 * loud });
        if (lv === 3) note('bass', midi + 12, 1, { wave: tubaWave, at: quaver, a: 0.008, h: quaver * 0.2, d: quaver * 0.5, gain: 0.5 });
      }
    } else if (!twoBits) {
      // Chops on every off-beat. This is the ska.
      const soft = lv === 0 ? 0.55 : 0.85;
      for (const midi of voicing(now.tones)) note('chop', midi, 1, { type: 'sawtooth', a: 0.004, h: 0.018, d: lv === 0 ? 0.11 : 0.075, gain: soft * loud });
    }

    if (twoBits) {
      if (s === 2 || s === 4) drums(g, s === 4 ? 0 : 2, 0, Math.max(1, lv), quaver / 2);
    } else drums(g, s, bar, lv, quaver / 2);

    for (const n of TUNE.melody[bar]) {
      if (n.step !== s) continue;
      const len = n.len * quaver;
      const section = Math.floor(bar / 8);
      // Trade the tune about: whistle, organ, whistle, then everybody.
      const lead = lv === 0 ? (chorus % 2 && section !== 2 ? 'organ' : 'whistle') : (section + chorus) % 2 ? 'organ' : 'whistle';
      const both = lv === 3 || (lv > 0 && section === 3);
      const parts = [[lead, n.midi, 1]];
      if (both) parts.push([lead === 'organ' ? 'whistle' : 'organ', lead === 'organ' ? n.midi : under(n.midi, now.tones), 0.65]);
      if (lv >= 2 && !both) parts.push(['organ', under(n.midi, now.tones), 0.5]);
      for (const [part, midi, v] of parts) {
        if (part === 'whistle') {
          note(part, midi, n.len, { slide: true, a: 0.025, h: Math.max(0.01, len * 0.62), d: len * 0.35, gain: v * loud, vib: [5.8, n.len > 1 ? [[0, 0], [len * 0.4, 8], [len, 26]] : 5] });
          g.hiss('bandpass', hz(midi + shift) * rate, 9, { a: 0.02, h: len * 0.5, d: 0.05, gain: 0.35 * v, to: band.whistle });
        } else {
          note(part, midi, n.len, { wave: organWave, a: 0.008, h: Math.max(0.01, len * 0.55), d: len * 0.3, gain: 0.8 * v * loud, vib: [6.4, 9] });
        }
      }
    }
  }

  return {
    /** How many semitones the band has moved up; stingers follow it. */
    get shift() {
      return shift;
    },
    get playing() {
      return playing;
    },
    get tempo() {
      return tempo;
    },
    start() {
      if (playing) return;
      playing = true;
      nextTime = ctx.currentTime + 0.06;
      const p = engine.buses.music.level;
      p.cancelScheduledValues(ctx.currentTime);
      p.setTargetAtTime(engine.buses.music.base, ctx.currentTime, 0.05);
    },
    stop() {
      if (!playing) return;
      playing = false;
      const p = engine.buses.music.level;
      p.cancelScheduledValues(ctx.currentTime);
      p.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    /** Back to bar one at the next quaver. */
    restart() {
      restart = true;
    },
    /** intensity: 0 menu, 1 round, 2 spin cycle, 3 frantic. */
    set({ intensity, bpm, slow }) {
      if (intensity !== undefined) {
        level = intensity;
        wantShift = intensity === 3 ? 2 : 0;
      }
      if (bpm) target = bpm;
      rate = slow ? REPLAY_RATE : 1;
    },
    tick() {
      if (!playing) return;
      const now = ctx.currentTime;
      // After a long stall, carry on from here and do not cram in what was missed.
      if (nextTime < now) nextTime = now + 0.03;
      while (nextTime < now + LOOKAHEAD) {
        if (restart) {
          restart = false;
          step = 0;
          tempo = target;
        }
        tempo += clamp(target - tempo, -5, 1.5);
        const beat = 60 / (tempo * rate);
        const swing = step % 2 ? 1 - SWING : SWING;
        schedule(nextTime, beat / 2);
        nextTime += beat * swing;
        step++;
      }
    },
  };
}
