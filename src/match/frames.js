// Drawing between sim steps, and the recording that replays are cut from.

const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const BLENDED = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'roll', 'grip', 'duck'];

/** The view part way from `a` to `b`. Anything that is not a position comes from `b`. */
export function between(a, b, t) {
  if (t >= 1 || a === b) return b;
  return {
    ...b,
    time: lerp(a.time, b.time, t),
    bodies: b.bodies.map((q, i) => {
      const p = a.bodies[i];
      const out = { ...q, facing: lerpAngle(p.facing, q.facing, t) };
      // A new state restarts its clock and roll, so those two only blend within one state.
      for (const key of BLENDED) out[key] = key === 'roll' && p.state !== q.state ? q.roll : lerp(p[key], q[key], t);
      if (p.state === q.state && q.stateTime >= p.stateTime) out.stateTime = lerp(p.stateTime, q.stateTime, t);
      return out;
    }),
    ropes: b.ropes.map((q, i) => ({
      ...q,
      tension: lerp(a.ropes[i].tension, q.tension, t),
      stretch: lerp(a.ropes[i].stretch, q.stretch, t),
      nodes: q.nodes.map((n, j) => ({ x: lerp(a.ropes[i].nodes[j].x, n.x, t), z: lerp(a.ropes[i].nodes[j].z, n.z, t) })),
    })),
  };
}

/** Keeps the last few seconds of a round. */
export function createRecorder(seconds = 8) {
  let frames = [];
  return {
    clear() {
      frames = [];
    },
    add(view, events) {
      const last = frames[frames.length - 1];
      if (last && view.time <= last.view.time) return;
      frames.push({ view, events });
      while (frames.length && view.time - frames[0].view.time > seconds) frames.shift();
    },
    /** The moment that lost the round, or null if there is nothing worth showing. */
    cut() {
      if (frames.length < 10) return null;
      const all = frames.flatMap((f) => f.events);
      const out = all.find((e) => e.type === 'out');
      if (!out) return null;
      // Start from the knock that did it, if that was recent enough to belong to the story.
      const seats = [out.team * 2, out.team * 2 + 1];
      const hit = all.filter((e) => ['clothesline', 'slam', 'bonk'].includes(e.type) && seats.includes(e.seat) && e.time <= out.time && out.time - e.time < 2.6).pop();
      const key = hit || out;
      const from = Math.max(frames[0].view.time, key.time - 0.9);
      const to = Math.min(frames[frames.length - 1].view.time, out.time + 1);
      return createReplay(frames.filter((f) => f.view.time >= from && f.view.time <= to), key, out);
    },
  };
}

function createReplay(frames, key, out) {
  let clock = frames[0].view.time;
  let index = 0;
  let sent = -1;
  const end = frames[frames.length - 1].view.time;
  const speedAt = (t) => (Math.abs(t - key.time) < 0.22 || Math.abs(t - out.time) < 0.18 ? 0.22 : t > key.time + 0.8 && t < out.time - 0.4 ? 0.95 : 0.55);
  return {
    /** Advances by real time. Returns { view, events, dt, focus, done }. */
    next(realDt) {
      const dt = realDt * speedAt(clock);
      clock = Math.min(end, clock + dt);
      while (index < frames.length - 2 && frames[index + 1].view.time <= clock) index++;
      const a = frames[index];
      const b = frames[Math.min(index + 1, frames.length - 1)];
      const span = b.view.time - a.view.time;
      const view = between(a.view, b.view, span > 0 ? Math.min(1, (clock - a.view.time) / span) : 1);
      const events = [];
      while (sent < index) events.push(...frames[++sent].events);
      // Follow the victim of the knock, then whoever goes over the edge.
      const star = view.bodies[clock < key.time + 0.5 ? key.seat : out.seat];
      return { view, events, dt, focus: { x: star.x, z: star.z }, done: clock >= end };
    },
  };
}
