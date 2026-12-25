// Sock gibberish: a buzzy source through three moving formants, which is all a
// mouth is. Each seat has its own pitch and head size, so you learn who yelped.

const SEATS = [
  { pitch: 250, size: 1.12 }, // Lefty: the plucky one
  { pitch: 355, size: 1.28 }, // Righty: squeaky
  { pitch: 176, size: 0.98 }, // Heel: the big lad
  { pitch: 300, size: 1.38 }, // Toe: small and nasal
];

const VOWELS = {
  a: [820, 1250, 2600],
  e: [520, 1850, 2550],
  i: [310, 2200, 2900],
  o: [480, 860, 2400],
  u: [340, 760, 2300],
  w: [300, 640, 2200],
};
const FORMANT_LEVEL = [1, 0.7, 0.32];

/**
 * pitch: breakpoints as multiples of the seat's own pitch.
 * mouth: [[seconds, vowel], ...]. env: [[seconds, level], ...] from 0 to 0.
 */
export function say(g, random, seat, { at = 0, pitch, mouth, env, gain = 1, breath = 0.12, wobble = 14 }) {
  const who = SEATS[seat] || SEATS[0];
  const base = who.pitch * (0.95 + random() * 0.1);
  const mix = g.add(g.ctx.createGain());
  mix.gain.value = 1;
  const contour = pitch.map(([t, m]) => [t, base * m]);

  FORMANT_LEVEL.forEach((level, i) => {
    const track = mouth.map(([t, v]) => [t, Math.min(4200, VOWELS[v][i] * who.size)]);
    const f = g.filter('bandpass', track, i === 0 ? 4 : 7, at);
    const amp = g.add(g.ctx.createGain());
    amp.gain.value = level * 2.2;
    mix.connect(f).connect(amp).connect(g.output);
  });
  g.tone(contour, { type: 'sawtooth', at, env, gain: 0.5 * gain, vib: [6.5 + random() * 2, wobble], to: mix });
  // A little of the raw note keeps very high squeals from sounding thin.
  g.tone(contour, { type: 'triangle', at, env, gain: 0.12 * gain });
  if (breath) g.hiss('bandpass', 1900 * who.size, 0.8, { at, env, gain: breath * gain });
}

const pick = (random, list) => list[Math.floor(random() * list.length)];

export const UTTER = {
  hup(g, r, seat, at, gain = 1) {
    const top = 1.25 + r() * 0.35;
    say(g, r, seat, {
      at, gain, breath: 0.25,
      pitch: [[0, 0.85], [0.07, top], [0.14, top * 0.92]],
      mouth: [[0, 'w'], [0.05, pick(r, ['a', 'o', 'e'])], [0.14, 'u']],
      env: [[0, 0], [0.02, 0.8], [0.09, 1], [0.135, 0]],
    });
  },
  oof(g, r, seat, at, gain = 1) {
    const top = 1.5 + r() * 0.5;
    say(g, r, seat, {
      at, gain, breath: 0.3,
      pitch: [[0, top], [0.08, top * 0.9], [0.3, 0.6]],
      mouth: [[0, 'a'], [0.1, 'o'], [0.3, 'u']],
      env: [[0, 0], [0.012, 1], [0.12, 0.7], [0.3, 0]],
    });
  },
  yelp(g, r, seat, at, gain = 1) {
    const top = 2.1 + r() * 0.5;
    say(g, r, seat, {
      at, gain,
      pitch: [[0, 1.1], [0.07, top], [0.2, top * 0.86], [0.34, 1]],
      mouth: [[0, 'w'], [0.06, 'a'], [0.22, pick(r, ['a', 'e'])], [0.34, 'o']],
      env: [[0, 0], [0.02, 0.9], [0.2, 0.8], [0.34, 0]],
    });
  },
  // "Eep? ...sorry": a tiny upward squeak, then a mumbled drop.
  sheepish(g, r, seat, at, gain = 1) {
    say(g, r, seat, {
      at, gain,
      pitch: [[0, 1.7], [0.13, 2.7]],
      mouth: [[0, 'u'], [0.05, 'i'], [0.13, 'i']],
      env: [[0, 0], [0.02, 0.8], [0.09, 0.8], [0.13, 0]],
    });
    say(g, r, seat, {
      at: at + 0.24, gain: gain * 0.7, wobble: 30,
      pitch: [[0, 1.2], [0.1, 1.35], [0.3, 0.8]],
      mouth: [[0, 'o'], [0.12, 'e'], [0.3, 'i']],
      env: [[0, 0], [0.03, 0.9], [0.1, 0.45], [0.16, 0.9], [0.3, 0]],
    });
  },
  phew(g, r, seat, at, gain = 1) {
    const top = 1.9 + r() * 0.3;
    say(g, r, seat, {
      at, gain, breath: 0.3,
      pitch: [[0, 1.2], [0.1, 1.2], [0.2, top], [0.42, 1.25]],
      mouth: [[0, 'w'], [0.09, 'a'], [0.2, 'u'], [0.42, 'u']],
      env: [[0, 0], [0.02, 0.8], [0.1, 0.5], [0.18, 1], [0.42, 0]],
    });
  },
  // The long way down.
  scream(g, r, seat, at, gain = 1, length = 1.15) {
    const top = 3.1 + r() * 0.4;
    say(g, r, seat, {
      at, gain, wobble: 45, breath: 0.08,
      pitch: [[0, top * 0.75], [0.12, top], [0.35, top * 0.93], [length, 0.95]],
      mouth: [[0, 'w'], [0.08, 'a'], [length * 0.6, 'a'], [length, 'o']],
      env: [[0, 0], [0.03, 0.8], [0.3, 1], [length * 0.8, 0.6], [length, 0]],
    });
  },
  // Two to four syllables of nonsense. mood 1 = delighted, -1 = miserable.
  babble(g, r, seat, at, gain = 1, mood = 1) {
    const count = 2 + Math.floor(r() * 3);
    let t = at;
    for (let i = 0; i < count; i++) {
      const len = (mood > 0 ? 0.13 : 0.24) * (0.85 + r() * 0.4);
      const from = mood > 0 ? 1.2 + i * 0.22 + r() * 0.3 : 1.25 - i * 0.16;
      const to = mood > 0 ? from * 1.3 : from * 0.72;
      say(g, r, seat, {
        at: t, gain, wobble: 20,
        pitch: [[0, from], [len, to]],
        mouth: [[0, 'w'], [len * 0.35, pick(r, ['a', 'e', 'i', 'o'])], [len, pick(r, ['i', 'u', 'o'])]],
        env: [[0, 0], [0.02, 1], [len * 0.6, 0.8], [len, 0]],
      });
      t += len * 1.05;
    }
    return t - at;
  },
};
