// The little tunes that punctuate a match. In the band's key, wherever it is.
import { UTTER } from './voices.js';

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function createStingers(engine, music) {
  const r = engine.random;

  const brass = (g, midi, at, len, gain = 0.3, bend = null) => {
    const f = hz(midi + music.shift);
    const pitch = bend ? bend.map(([t, m]) => [t, f * m]) : [[0, f * 0.97], [0.04, f]];
    g.tone(pitch, { type: 'sawtooth', at, a: 0.018, h: len * 0.7, d: len * 0.35, gain, filter: ['lowpass', [[0, 700], [0.06, 2300], [len, 1100]], 1], vib: [5.5, [[0, 0], [len, 14]]] });
  };
  const bell = (g, midi, at, gain = 0.3) => {
    const f = hz(midi + music.shift);
    g.tone(f, { at, a: 0.003, d: 0.5, gain });
    g.tone(f * 3.01, { at, a: 0.002, d: 0.12, gain: gain * 0.25 });
  };
  const bass = (g, midi, at, len) => g.tone(hz(midi + music.shift), { type: 'triangle', at, a: 0.01, h: len * 0.6, d: len * 0.4, gain: 0.6 });
  const crash = (g, at, gain = 0.35) => g.hiss('highpass', 3800, 0.5, { at, a: 0.003, d: 0.8, gain });
  const thump = (g, at) => g.tone([[0, 150], [0.12, 48]], { at, a: 0.003, h: 0.02, d: 0.2, gain: 0.8 });
  const whistle = (g, from, to, at, len) => g.tone([[0, from], [len, to]], { at, a: 0.03, h: len - 0.1, d: 0.08, gain: 0.25, vib: [7, 25] });
  const cheer = (seats, at, gain, mood) => {
    for (const seat of seats) {
      const g = engine.voice({ bus: 'ui', x: seat < 2 ? -4 : 4, gain, wet: 0.3, priority: 5 });
      if (g) UTTER.babble(g, r, seat, at + r() * 0.12, 0.6, mood);
    }
  };

  const tunes = {
    count(g) {
      engine.duck(0.5, 0.5);
      bell(g, 67, 0, 0.55);
      g.tone([[0, 520], [0.03, 430]], { type: 'triangle', a: 0.002, d: 0.07, gain: 0.5 });
      thump(g, 0);
    },
    go(g) {
      engine.duck(0.6, 0.35, 0.12);
      music.restart();
      for (const m of [60, 64, 67, 72, 76]) brass(g, m, 0, 0.42, 0.2);
      bell(g, 84, 0, 0.3);
      thump(g, 0);
      crash(g, 0, 0.3);
      whistle(g, 700, 1700, 0.05, 0.3);
    },
    roundWin(g) {
      engine.duck(0.08, 1.9, 0.4);
      [[60, 0], [64, 0.13], [67, 0.26], [72, 0.39]].forEach(([m, t]) => brass(g, m, t, 0.13, 0.3));
      // Two bits.
      for (const m of [59, 62, 67, 71]) brass(g, m, 0.72, 0.16, 0.2);
      for (const m of [60, 64, 67, 72]) brass(g, m, 0.98, 0.62, 0.21);
      bass(g, 43, 0.72, 0.2);
      bass(g, 48, 0.98, 0.6);
      bell(g, 84, 0.98, 0.25);
      crash(g, 0.98, 0.22);
      thump(g, 0.98);
      cheer([0, 1], 1.0, 0.5, 1);
    },
    roundLose(g) {
      engine.duck(0.08, 2.2, 0.4);
      // Wah, wah, wah, waaaah.
      [[67, 0, 0.26], [66, 0.32, 0.26], [65, 0.64, 0.26]].forEach(([m, t, len]) => brass(g, m - 7, t, len, 0.42, [[0, 0.95], [0.06, 1], [len, 0.95]]));
      brass(g, 57, 0.96, 0.95, 0.46, [[0, 0.96], [0.08, 1], [0.45, 0.98], [0.95, 0.8]]);
      bass(g, 45, 0.96, 0.8);
      cheer([0, 1], 1.15, 0.36, -1);
    },
    draw(g) {
      engine.duck(0.1, 1.5, 0.4);
      // Two tries at an ending, neither of which is one.
      for (const m of [60, 64, 69]) brass(g, m, 0, 0.22, 0.24);
      for (const m of [59, 65, 68]) brass(g, m, 0.3, 0.5, 0.24);
      bass(g, 45, 0, 0.2);
      bass(g, 47, 0.3, 0.5);
      whistle(g, 620, 980, 0.95, 0.3);
      cheer([1, 2], 0.95, 0.4, 1);
    },
    matchWin(g) {
      engine.duck(0.05, 3.9, 0.6);
      // The band's own hook, slowed to a swagger, then home.
      const q = 0.155;
      const tune = [[79, 0, 2], [76, 2, 1], [79, 3, 2], [76, 5, 1], [72, 6, 2], [81, 8, 2], [76, 10, 1], [81, 11, 2], [83, 13, 1], [84, 14, 8]];
      for (const [m, s, len] of tune) {
        brass(g, m - 12, s * q, len * q * 0.9, 0.34);
        bell(g, m, s * q, 0.17);
      }
      [[48, 0], [43, 2], [48, 4], [43, 6], [53, 8], [48, 10], [43, 12]].forEach(([m, s]) => bass(g, m, s * q, q * 1.6));
      for (const m of [60, 64, 67]) brass(g, m, 14 * q, 8 * q, 0.2);
      bass(g, 36, 14 * q, 1.2);
      for (const s of [0, 4, 8, 12, 14]) thump(g, s * q);
      crash(g, 14 * q, 0.35);
      whistle(g, 600, 1900, 15 * q, 0.5);
      cheer([0, 1, 2, 3], 15 * q, 0.42, 1);
    },
  };

  return {
    play(name) {
      const tune = tunes[name];
      if (!tune) return;
      const g = engine.voice({ bus: 'ui', gain: 0.62, wet: 0.2, priority: 10 });
      if (g) tune(g);
    },
  };
}
