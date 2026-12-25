// All the sound in the game. See docs/ARCHITECTURE.md for the contract.
// Every method is safe to call at any time: before unlock(), with no
// WebAudio at all, or while the browser is refusing to play anything.
import { ROUND } from './config.js';
import { createEngine } from './audio/engine.js';
import { createSfx } from './audio/sfx.js';
import { createLoops } from './audio/loops.js';
import { createMusic } from './audio/music.js';
import { createStingers } from './audio/stingers.js';

const REPLAY_RATE = 0.62;
const STALE = 0.3; // seconds without an update() before we call it a pause
const ROUND_MODES = new Set(['play', 'replay']);

/** options are for tests: { context, random }. A given context gets no timers. */
export function createAudio({ context = null, random = Math.random } = {}) {
  let ctx = null;
  let engine = null;
  let sfx = null;
  let loops = null;
  let music = null;
  let stingers = null;
  let sfxOn = true;
  let musicOn = true;
  let mode = 'menu';
  let lastView = null;
  let lastUpdate = 0;
  let paused = false;
  let earlyBlip = false;

  const hidden = () => typeof document !== 'undefined' && document.hidden && !context;
  // While the clock is stopped every sound would pile up on the same instant
  // and go off as one bang when it starts again.
  const running = () => !!engine && (context ? true : ctx.state === 'running');

  function build() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!context && !Context) return false;
    ctx = context || new Context({ latencyHint: 'interactive' });
    engine = createEngine(ctx, random);
    const { sfx: fx, loops: lp, ui, music: mu } = engine.buses;
    for (const [bus, level] of [[fx, 0.62], [lp, 0.5], [ui, 0.6], [mu, 0.27]]) {
      bus.base = level;
      bus.level.value = level;
    }
    sfx = createSfx(engine);
    loops = createLoops(engine);
    music = createMusic(engine);
    stingers = createStingers(engine, music);
    for (const bus of [fx, lp, ui]) bus.level.value = sfxOn ? bus.base * (bus === fx ? backstage(mode) : 1) : 0;
    if (!context) {
      setInterval(tick, 30);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      ctx.onstatechange = () => {
        if (ctx.state === 'running') earlyBlip = false;
      };
    }
    lastUpdate = ctx.currentTime;
    tone();
    return true;
  }

  // Demo bouts behind the title are scenery, so keep them well back.
  const backstage = (m) => (m === 'menu' ? 0.3 : 1);

  const quietly = (promise) => promise && promise.catch && promise.catch(() => {});

  function onVisibility() {
    if (ctx.state === 'closed') return;
    if (document.hidden) quietly(ctx.suspend());
    else {
      lastUpdate = ctx.currentTime;
      quietly(ctx.resume());
    }
  }

  // Set the lowpass on each bus to suit the moment.
  function tone() {
    const now = ctx.currentTime;
    const slow = mode === 'replay';
    const { sfx: fx, loops: lp, music: mu } = engine.buses;
    fx.tone.setTargetAtTime(slow ? 1500 : 18000, now, 0.05);
    lp.tone.setTargetAtTime(slow ? 900 : 18000, now, 0.05);
    mu.tone.setTargetAtTime(paused ? 480 : slow ? 750 : 18000, now, 0.12);
  }

  function setMode(next, stale) {
    if (next === mode && stale === paused) return;
    mode = next;
    paused = stale;
    tone();
  }

  function conduct(time) {
    const { shrink } = ROUND;
    if (mode === 'menu') music.set({ intensity: 0, bpm: 104 });
    else if (mode === 'victory') music.set({ intensity: 1, bpm: 138 });
    else {
      const spin = shrink[0].at;
      const panic = shrink[2].at;
      const end = shrink[shrink.length - 1].at;
      const intensity = time < spin ? 1 : time < panic ? 2 : 3;
      const bpm = time < spin ? 138 : time < panic ? 146 + (10 * (time - spin)) / (panic - spin) : Math.min(180, 162 + (18 * (time - panic)) / (end - panic));
      music.set({ intensity, bpm, slow: mode === 'replay' });
    }
  }

  function tick() {
    if (!running()) return;
    engine.sweep();
    if (musicOn) music.start();
    music.tick();
    const stale = ctx.currentTime - lastUpdate > STALE;
    if (stale) {
      // Called again until the loops have been silent long enough to be torn down.
      loops.stop();
      if (!paused && ROUND_MODES.has(mode)) setMode(mode, true);
    }
  }

  const guard = (fn) => (...args) => {
    try {
      return fn(...args);
    } catch (error) {
      // Sound is never worth stopping the game for.
      if (context) throw error;
      return undefined;
    }
  };

  return {
    /** Call from a click or key press. Safe to call on every one. */
    unlock: guard(() => {
      if (!engine && !build()) return;
      if (!context && ctx.state !== 'running' && ctx.state !== 'closed' && !hidden()) quietly(ctx.resume());
      tick();
    }),

    play: guard((events) => {
      if (!running() || !sfxOn || !events) return;
      const rate = mode === 'replay' ? REPLAY_RATE : 1;
      const attract = mode === 'menu';
      for (const e of events) {
        const body = lastView && e.seat !== undefined ? lastView.bodies[e.seat] : null;
        sfx.play(e, { x: e.x ?? body?.x ?? 0, rate, ducks: !attract });
      }
    }),

    update: guard((view, dt, nextMode = 'play') => {
      if (!running()) return;
      lastView = view || lastView;
      const now = ctx.currentTime;
      const active = nextMode === 'menu' || nextMode === 'play' || nextMode === 'replay' || nextMode === 'victory';
      // A frozen frame (dt 0) or any mode we do not know counts as a pause.
      if (active && dt > 0) lastUpdate = now;
      if (nextMode !== mode || paused) {
        const next = active ? nextMode : mode;
        if (sfxOn) engine.buses.sfx.level.setTargetAtTime(engine.buses.sfx.base * backstage(next), now, 0.08);
        if (mode === 'menu' && next === 'play') music.restart();
        setMode(next, now - lastUpdate > STALE);
      }
      conduct(view ? view.time : 0);
      if (view && dt > 0 && sfxOn && ROUND_MODES.has(nextMode)) loops.update(view, mode === 'replay' ? REPLAY_RATE : 1);
      else loops.stop();
    }),

    ui: guard((name) => {
      if (!engine || !sfxOn || hidden()) return;
      if (!running()) {
        // Let the very click that wakes the sound be heard, but only that one.
        if (earlyBlip) return;
        earlyBlip = true;
      }
      sfx.ui(name);
    }),

    stinger: guard((name) => {
      if (running() && sfxOn) stingers.play(name);
      else if (running() && name === 'go') music.restart();
    }),

    setMusic: guard((on) => {
      musicOn = !!on;
      if (!engine) return;
      if (musicOn) tick();
      else music.stop();
    }),

    setSfx: guard((on) => {
      sfxOn = !!on;
      if (!engine) return;
      const { buses } = engine;
      const now = ctx.currentTime;
      buses.sfx.level.setTargetAtTime(sfxOn ? buses.sfx.base * backstage(mode) : 0, now, 0.03);
      buses.loops.level.setTargetAtTime(sfxOn ? buses.loops.base : 0, now, 0.03);
      buses.ui.level.setTargetAtTime(sfxOn ? buses.ui.base : 0, now, 0.03);
      if (!sfxOn) loops.stop();
    }),

    /** Tests drive the clock by hand, and look inside. */
    _test: {
      tick,
      get engine() {
        return engine;
      },
      get loops() {
        return loops;
      },
      get music() {
        return music;
      },
    },
  };
}
