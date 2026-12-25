// One recipe per game event, plus the menu blips. Times are seconds, `p` is
// the hit's power squeezed into 0..1.
import { UTTER } from './voices.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const powerOf = (e) => clamp(((e.power ?? 9) - 4) / 14, 0, 1);

export function createSfx(engine) {
  const r = engine.random;
  const vary = (amount = 0.08) => 1 + (r() * 2 - 1) * amount;
  const lastAt = new Map();

  // The same thing twice in a blink is mud, not twice as funny.
  function tooSoon(key, gap) {
    const now = engine.ctx.currentTime;
    if (now - (lastAt.get(key) ?? -9) < gap) return true;
    lastAt.set(key, now);
    return false;
  }

  function splash(g, at, size) {
    g.hiss('bandpass', [[0, 1500 * vary(0.2)], [0.12, 900], [0.6, 380]], 0.7, { at, a: 0.012, h: 0.04, d: 0.5 * size + 0.15, gain: 0.55 * size });
    g.hiss('lowpass', [[0, 420], [0.3, 160]], 0.8, { at, a: 0.008, d: 0.35, gain: 0.8 * size });
    g.tone([[0, 170], [0.16, 55]], { at, a: 0.006, d: 0.22, gain: 0.5 * size });
  }

  function bubbles(g, at, count, spread) {
    for (let i = 0; i < count; i++) {
      const t = at + (i / count) ** 1.3 * spread + r() * 0.05;
      const f = 260 + r() * 620;
      g.tone([[0, f], [0.07, f * (1.5 + r() * 0.5)]], { at: t, a: 0.006, d: 0.075, gain: 0.26 * (1 - (0.6 * i) / count) });
    }
  }

  const recipes = {
    pull(e, o) {
      if (tooSoon(`pull${e.seat}`, 0.16)) return;
      const s = clamp((e.stretch || 0) / 3, 0, 1);
      const g = engine.voice({ ...o, gain: 0.5 + 0.25 * s, priority: 1 });
      if (!g) return;
      const v = vary(0.12);
      const len = 0.17 + s * 0.14;
      // A buzz this slow is heard as separate clicks: rubber catching and slipping.
      for (const [f, q, level] of [[640, 5, 0.9], [1450, 7, 0.5]]) {
        g.tone([[0, 30 * v], [len, (62 + 45 * s) * v]], {
          type: 'sawtooth', filter: ['bandpass', [[0, f * v], [len, f * v * (1.35 + s * 0.4)]], q],
          a: 0.012, h: len * 0.6, d: len * 0.45, gain: level * 2.8,
        });
      }
      g.tone([[0, 210 * v], [len, 330 * v * (1 + s * 0.6)]], { type: 'triangle', a: 0.02, h: len * 0.4, d: 0.09, gain: 0.12 + 0.12 * s });
      if (!tooSoon(`hup${e.seat}`, 0.5)) UTTER.hup(g, r, e.seat, 0.02, 0.5 + 0.35 * s);
    },

    clothesline(e, o) {
      const p = powerOf(e);
      const g = engine.voice({ ...o, gain: 0.72 + 0.4 * p, priority: 4, wet: 0.22 });
      if (!g) return;
      const f = (138 - 22 * p) * vary(0.09);
      const len = 0.75 + 0.45 * p;
      const speed = 7.5 + r() * 1.5;
      // BOI-OI-OI-OING: the pitch AND the brightness wobble together, easing off.
      const wobble = [speed, [[0, 520 + 260 * p], [len, 25]]];
      g.tone([[0, f * 1.9], [0.05, f], [len, f * 0.94]], { type: 'sawtooth', filter: ['lowpass', [[0, 2600], [0.12, 1300], [len, 420]], 3], a: 0.003, h: 0.03, d: len, gain: 0.36, vib: wobble });
      g.tone([[0, f * 3.8], [0.05, f * 2], [len, f * 1.88]], { type: 'triangle', a: 0.003, d: len * 0.8, gain: 0.42, vib: wobble });
      // Thwack.
      g.hiss('bandpass', [[0, 2300 * vary()], [0.06, 900]], 1.1, { a: 0.002, d: 0.09, gain: 0.8 + 0.4 * p });
      g.tone([[0, 230], [0.09, 62]], { a: 0.003, d: 0.17, gain: 0.65 });
      UTTER.yelp(g, r, e.seat, 0.1, 0.42 + 0.2 * p);
    },

    slam(e, o) {
      const p = powerOf(e);
      const g = engine.voice({ ...o, gain: 0.78 + 0.45 * p, priority: 5, wet: 0.25 });
      if (!g) return;
      const v = vary(0.1);
      g.tone([[0, 250 * v], [0.05, 120 * v], [0.32, 40]], { a: 0.003, h: 0.03, d: 0.3 + 0.16 * p, gain: 1.05 });
      g.tone([[0, 420 * v], [0.09, 130 * v]], { type: 'triangle', a: 0.002, d: 0.13, gain: 0.55 });
      g.hiss('lowpass', [[0, 3000], [0.05, 1100], [0.2, 300]], 0.8, { a: 0.002, h: 0.015, d: 0.17, gain: 0.95 });
      // Birds round the head.
      if (p > 0.35) {
        for (let i = 0; i < 3; i++) g.tone([[0, (1050 + 160 * i) * v], [0.07, (1500 + 160 * i) * v]], { at: 0.34 + i * 0.12, a: 0.01, d: 0.08, gain: 0.09 });
      }
      UTTER.oof(g, r, e.seat, 0.04, 0.5 + 0.2 * p);
    },

    bonk(e, o) {
      const p = powerOf(e);
      const g = engine.voice({ ...o, gain: 0.8 + 0.25 * p, priority: 4, wet: 0.2 });
      if (!g) return;
      const v = vary(0.08);
      const clop = (at, f, level) => {
        g.tone([[0, f * 1.12], [0.02, f]], { at, a: 0.002, d: 0.13, gain: 0.8 * level });
        g.tone(f * 1.83, { at, a: 0.002, d: 0.06, gain: 0.32 * level });
        g.tone(f * 0.5, { type: 'triangle', at, a: 0.003, d: 0.09, gain: 0.4 * level });
        g.hiss('bandpass', f * 2.2, 2.5, { at, a: 0.001, d: 0.025, gain: 0.6 * level });
      };
      clop(0, 690 * v, 1);
      clop(0.085, 540 * v, 0.7);
      UTTER.sheepish(g, r, e.by ?? e.seat, 0.26, 0.55);
    },

    bump(e, o) {
      // Socks shove each other many times a second; pat only now and then,
      // unless this one is properly harder than the usual jostle.
      const p = powerOf(e);
      if (tooSoon('bump', p > 0.25 ? 0.12 : 0.3)) return;
      const g = engine.voice({ ...o, gain: 0.3 + 0.4 * p, priority: 0, wet: 0.08 });
      if (!g) return;
      g.hiss('lowpass', [[0, 1000 * vary(0.2)], [0.08, 320]], 0.7, { a: 0.004, d: 0.09, gain: 0.9 });
      g.tone([[0, 170 * vary(0.12)], [0.07, 88]], { a: 0.004, d: 0.1, gain: 0.65 });
    },

    land(e, o) {
      if (tooSoon(`land${e.seat}`, 0.12)) return;
      const p = powerOf(e);
      const g = engine.voice({ ...o, gain: 0.45 + 0.4 * p, priority: 1, wet: 0.12 });
      if (!g) return;
      const v = vary(0.14);
      g.hiss('lowpass', [[0, 1200 * v], [0.16, 230]], 0.8, { a: 0.007, h: 0.02, d: 0.17, gain: 0.85 });
      g.tone([[0, 125 * v], [0.12, 50]], { a: 0.005, d: 0.17, gain: 0.85 });
      // The toe end arrives a moment later: flump, not thud.
      g.hiss('lowpass', [[0, 700 * v], [0.1, 260]], 0.7, { at: 0.075, a: 0.012, d: 0.12, gain: 0.45 });
    },

    dangle(e, o) {
      const g = engine.voice({ ...o, gain: 0.75, priority: 5, wet: 0.25 });
      if (!g) return;
      const v = vary(0.07);
      slideWhistle(g, [[0, 1250 * v], [0.1, 1420 * v], [0.68, 430 * v]], 0.68);
      UTTER.yelp(g, r, e.seat, 0.06, 0.62);
    },

    rescue(e, o) {
      const g = engine.voice({ ...o, gain: 0.8, priority: 5, wet: 0.25 });
      if (!g) return;
      const v = vary(0.07);
      slideWhistle(g, [[0, 470 * v], [0.38, 1500 * v]], 0.38);
      g.tone([[0, 330], [0.035, 1000]], { at: 0.4, a: 0.003, d: 0.06, gain: 0.85 });
      g.hiss('bandpass', 1300, 1.5, { at: 0.4, a: 0.002, d: 0.03, gain: 0.45 });
      UTTER.phew(g, r, e.seat, 0.47, 0.6);
    },

    // A pair falls, so two voices, two splashes, and whatever air was left.
    out(e, o) {
      const g = engine.voice({ ...o, gain: 0.85, priority: 9, wet: 0.35 });
      if (!g) return;
      UTTER.scream(g, r, e.seat, 0, 0.62, 1.0);
      UTTER.scream(g, r, e.seat ^ 1, 0.13, 0.5, 1.0);
      const s = engine.voice({ ...o, gain: 0.85, priority: 8, wet: 0.35 });
      if (!s) return;
      splash(s, 0.8, 1);
      splash(s, 0.98, 0.85);
      bubbles(s, 1.2, 13, 1.1);
    },

    shrinkWarn(e, o) {
      const g = engine.voice({ ...o, x: 0, gain: 0.5, priority: 6, wet: 0.2 });
      if (!g) return;
      for (let i = 0; i < 4; i++) {
        const at = i * 0.42;
        const f = i % 2 ? 392 : 466;
        const opts = { at, a: 0.02, h: 0.2, d: 0.09, vib: [23, 90] };
        g.tone(f, { ...opts, type: 'square', filter: ['lowpass', 1500, 0.8], gain: 0.34 });
        g.tone(f / 2, { ...opts, type: 'sawtooth', filter: ['bandpass', 900, 1.5], gain: 0.5 });
        // Loose screws, all at once.
        for (let k = 0; k < 4; k++) g.hiss('bandpass', 2100 + 500 * r(), 5, { at: at + k * 0.055 + r() * 0.012, a: 0.002, d: 0.035, gain: 0.55 });
      }
    },

    shrink(e, o) {
      const g = engine.voice({ ...o, x: 0, gain: 0.8, priority: 7, wet: 0.4 });
      if (!g) return;
      const v = vary(0.06);
      // Uneven overtones are what make it a dustbin lid and not a bell.
      [[212, 0.42, 1.8], [331, 0.4, 1.6], [547, 0.36, 1.5], [787, 0.26, 1.2], [1283, 0.18, 0.8], [1890, 0.1, 0.5]].forEach(([f, level, d], i) => {
        g.tone([[0, f * v * 1.03], [0.1, f * v]], { type: i < 2 ? 'triangle' : 'sine', a: 0.002, d, gain: level, vib: [9 + i, 18] });
      });
      g.hiss('bandpass', [[0, 3200], [0.5, 1300]], 0.6, { a: 0.003, d: 0.42, gain: 0.5 });
      g.tone([[0, 150], [0.3, 38]], { a: 0.004, h: 0.05, d: 0.35, gain: 0.95 });
      const s = engine.voice({ ...o, x: 0, gain: 0.55, priority: 5, wet: 0.35 });
      if (!s) return;
      splash(s, 0.42, 0.9);
      splash(s, 0.62 + r() * 0.08, 0.7);
      splash(s, 0.86 + r() * 0.1, 0.55);
      bubbles(s, 1.0, 7, 0.7);
    },
  };

  function slideWhistle(g, contour, len) {
    const opts = { a: 0.03, h: len - 0.12, d: 0.11, vib: [7, 28] };
    g.tone(contour, { ...opts, gain: 0.42 });
    g.tone(contour.map(([t, f]) => [t, f * 2]), { ...opts, gain: 0.06 });
    g.hiss('bandpass', contour.map(([t, f]) => [t, f * 1.4]), 3, { a: 0.03, h: len - 0.12, d: 0.11, gain: 0.16 });
  }

  // How far each event pushes the music out of the way: [level, seconds].
  const DUCKS = {
    clothesline: [0.55, 0.35],
    slam: [0.5, 0.35],
    bonk: [0.6, 0.35],
    dangle: [0.7, 0.4],
    rescue: [0.65, 0.4],
    out: [0.22, 1.5],
    shrinkWarn: [0.6, 1.4],
    shrink: [0.4, 0.8],
  };

  return {
    play(event, options) {
      const recipe = recipes[event.type];
      if (!recipe) return;
      recipe(event, options);
      const d = DUCKS[event.type];
      if (d && options.ducks) engine.duck(d[0], d[1] / (options.rate || 1));
    },
    ui(name) {
      const g = engine.voice({ bus: 'ui', gain: 0.85, wet: 0.06, limit: 6 });
      if (!g) return;
      if (name === 'move') {
        const f = 620 * vary(0.05);
        g.tone([[0, f], [0.03, f * 1.12]], { a: 0.003, d: 0.05, gain: 0.5 });
        g.hiss('bandpass', 1500, 2, { a: 0.002, d: 0.02, gain: 0.2 });
      } else if (name === 'select') {
        g.tone([[0, 420], [0.04, 660]], { a: 0.003, d: 0.07, gain: 0.7 });
        g.tone([[0, 780], [0.05, 990]], { at: 0.075, a: 0.004, d: 0.16, gain: 0.55 });
        g.tone(1980, { at: 0.08, a: 0.004, d: 0.08, gain: 0.1 });
      } else if (name === 'back') {
        g.tone([[0, 640], [0.07, 400]], { a: 0.003, d: 0.08, gain: 0.6 });
        g.tone([[0, 430], [0.09, 270]], { at: 0.075, a: 0.004, d: 0.11, gain: 0.55 });
      }
    },
  };
}
