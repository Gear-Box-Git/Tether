// The renderer: owns the camera, the shake and the socks, and puts the scene together.
import * as THREE from '../../vendor/three.module.min.js';
import { partnerOf } from '../config.js';
import { createWorld, WATER_Y } from './world.js';
import { createFx } from './fx.js';
import { createSock } from './sock.js';
import { createLine } from './line.js';

const TAU = Math.PI * 2;
const TAG_HEIGHT = 2.75;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => t * t * (3 - 2 * t);

/** A studio to reflect: warm room, one big soft window, turquoise from below. */
function studio(renderer) {
  const room = new THREE.Scene();
  const add = (geo, color, power, x, y, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  add(new THREE.SphereGeometry(30, 24, 16), '#fff3da', 0.75, 0, 0, 0.001);
  add(new THREE.PlaneGeometry(14, 9), '#ffffff', 5, -9, 13, -7);
  add(new THREE.PlaneGeometry(5, 16), '#ffffff', 2.4, 16, 6, -6);
  add(new THREE.PlaneGeometry(60, 60), '#4fc4c4', 0.6, 0, -9, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(room, 0.035).texture;
  pmrem.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return map;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps printed colours true, and only rolls off the highlights.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor('#ffd23f');

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.42;
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 420);
  const world = createWorld(scene);
  const fx = createFx(scene);
  const socks = [0, 1, 2, 3].map((seat) => createSock(seat));
  const lines = [0, 1].map((team) => createLine(team));
  for (const part of [...socks, ...lines]) scene.add(part.group);

  let width = 1;
  let height = 1;
  let reduced = false;
  let view = null;
  let mode = null;
  let trauma = 0;
  let punch = 0;
  let shakeClock = 0;
  const context = { mate: null, bodies: null, events: null, dt: 0, time: 0 };

  // ---------------------------------------------------------------- camera
  // Each mode fills in a pose. `now` is what was last shown, before shake.
  const pose = () => ({ eye: new THREE.Vector3(), aim: new THREE.Vector3(), fov: 36 });
  const want = pose();
  const now = pose();
  const from = pose();
  let blend = 1; // 0 -> 1 while moving from the old mode's pose to the new one
  let blendTime = 1;
  let cut = true; // take the next pose without smoothing
  const fit = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ring: 0 };
  const focus = new THREE.Vector3();
  let orbit = 0;
  let winner = null;
  let sink = 0; // 0 = looking at the platform, 1 = at the water, to follow a sock down
  let reach = 0; // how far apart the winners stand, so that both fit

  /** Critically damped spring, stable at any dt. */
  function chase(key, vel, goal, time, dt) {
    const w = 2 / time;
    const e = Math.exp(-w * dt);
    const d = fit[key] - goal;
    const t = (fit[vel] + w * d) * dt;
    fit[vel] = (fit[vel] - w * t) * e;
    fit[key] = goal + (d + t) * e;
  }

  const bounds = { r: 0, l: 0, t: 0, b: 0 };
  const tilt = { s: 0, c: 1 };
  /**
   * Widens the bounds to hold a ball. The camera keeps one direction, so "in the frame" is four
   * linear limits on where it may stand, and the closest place that meets them all is exact.
   */
  function hold(x, y, z, radius, tx, tt, tb) {
    const up = y * tilt.c - z * tilt.s;
    const deep = -y * tilt.s - z * tilt.c;
    bounds.r = Math.max(bounds.r, x - deep * tx + radius * Math.hypot(1, tx));
    bounds.l = Math.max(bounds.l, -x - deep * tx + radius * Math.hypot(1, tx));
    bounds.t = Math.max(bounds.t, up - deep * tt + radius * Math.hypot(1, tt));
    bounds.b = Math.max(bounds.b, -up - deep * tb + radius * Math.hypot(1, tb));
  }

  function playPose(dt) {
    const aspect = width / height;
    const tall = clamp((1.15 - aspect) / 0.6, 0, 1);
    const fov = 34 + 12 * tall;
    const pitch = ((49 + 4 * tall) * Math.PI) / 180;
    tilt.s = Math.sin(pitch);
    tilt.c = Math.cos(pitch);
    const half = Math.tan((fov * Math.PI) / 360);
    // Room for the scores along the top and for thumbs along the bottom.
    const tt = half * (0.73 + 0.05 * tall);
    const tb = half * (0.93 - 0.05 * tall);
    const tx = half * aspect * 0.95;
    bounds.r = bounds.l = bounds.t = bounds.b = -Infinity;

    const { arena } = view;
    const edge = Math.max(5, arena.radius);
    if (cut) fit.ring = edge;
    else fit.ring += (edge - fit.ring) * (1 - Math.exp(-dt * 1.6));
    const ring = Math.max(edge, fit.ring);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      hold(Math.cos(a) * ring, -0.5, Math.sin(a) * ring, 0.25, tx, tt, tb);
    }
    for (const b of view.bodies) if (b.state !== 'fall') hold(b.x, b.y + 1, b.z, 1.3, tx, tt, tb);

    const z = Math.min(-(bounds.r + bounds.l) / (2 * tx), -(bounds.t + bounds.b) / (tt + tb));
    const x = (bounds.r - bounds.l) / 2;
    const y = (bounds.t + z * tt - bounds.b - z * tb) / 2;
    if (cut) {
      Object.assign(fit, { x, y, z, vx: 0, vy: 0, vz: 0 });
    } else {
      chase('x', 'vx', x, 0.5, dt);
      chase('y', 'vy', y, 0.5, dt);
      // Pull back quickly, and creep in slowly.
      chase('z', 'vz', z, z < fit.z ? 0.3 : 0.9, dt);
    }
    const { s, c } = tilt;
    // Back from camera axes to the world: up = (0, c, -s), forward = (0, -s, -c).
    want.eye.set(fit.x, fit.y * c - fit.z * s, -fit.y * s - fit.z * c);
    want.aim.set(want.eye.x, want.eye.y - s * 20, want.eye.z - c * 20);
    want.fov = fov;
  }

  function around(aim, distance, pitch, yaw) {
    want.aim.copy(aim);
    want.eye.set(aim.x + Math.sin(yaw) * Math.cos(pitch) * distance, aim.y + Math.sin(pitch) * distance, aim.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  }

  const spot = new THREE.Vector3();
  function closePose(point, dt) {
    const portrait = clamp((1.2 - width / height) / 0.7, 0, 1);
    spot.set(point?.x ?? 0, 0, point?.z ?? 0);
    if (cut) focus.copy(spot);
    else focus.lerp(spot, 1 - Math.exp(-dt * 7));
    orbit += dt;
    if (mode === 'replay') {
      // Always from the front of the machine, so the laundry is behind the action.
      const yaw = clamp(focus.x * 0.06, -0.55, 0.55) - 0.35 + orbit * 0.16;
      let low = 0;
      for (const b of view.bodies) {
        if (b.y < -0.5 && Math.hypot(b.x - focus.x, b.z - focus.z) < 5) low = Math.max(low, Math.min(1, -b.y / -WATER_Y));
      }
      sink = cut ? low : sink + (low - sink) * (1 - Math.exp(-dt * 5));
      // A fall at the front is watched from below the rim. Behind the platform, look over the top.
      const near = clamp((focus.z + 1) / 5, 0, 1);
      spot.copy(focus).setY(1.15 - sink * (near * 4 + (1 - near) * 1.5));
      around(spot, 12 + portrait * 5 + sink * 3.5, 0.34 + sink * (0.08 + (1 - near) * 0.5), yaw);
      want.fov = 34 + portrait * 8;
    } else {
      const yaw = 0.42 * Math.sin(orbit * 0.3 + 0.5);
      let far = 0;
      for (const b of view.bodies) {
        if (b.state !== 'fall' && (winner === null || b.team === winner)) far = Math.max(far, Math.min(5, Math.hypot(b.x - focus.x, b.z - focus.z)));
      }
      reach = cut ? far : reach + (far - reach) * (1 - Math.exp(-dt * 3));
      // The result card covers the bottom of the frame, so aim below their feet.
      spot.copy(focus).setY(-0.1 + portrait * 0.6);
      around(spot, 9.6 + reach * (1.3 + portrait * 2.2) + portrait * 2 - 1.1 * smooth(Math.min(1, orbit / 3)), 0.2, yaw);
      want.fov = 34 + portrait * 6;
    }
  }

  function menuPose(dt) {
    orbit += dt;
    const portrait = clamp((1.2 - width / height) / 0.7, 0, 1);
    // The title panel covers the bottom third, so aim low to lift the lid above it.
    spot.set(0, -2.2 + portrait * 2, 0);
    around(spot, 34 + portrait * 20, 0.36 + 0.05 * Math.sin(orbit * 0.17), 0.8 * Math.sin(orbit * 0.11 - 0.35));
    want.fov = 36 + portrait * 6;
  }

  function moveCamera(dt, point) {
    if (mode === 'replay' || mode === 'victory') closePose(point, dt);
    else if (mode === 'menu') menuPose(dt);
    else playPose(dt);

    if (blend < 1) {
      blend = Math.min(1, blend + dt / blendTime);
      const k = smooth(blend);
      now.eye.lerpVectors(from.eye, want.eye, k);
      now.aim.lerpVectors(from.aim, want.aim, k);
      now.fov = from.fov + (want.fov - from.fov) * k;
    } else {
      now.eye.copy(want.eye);
      now.aim.copy(want.aim);
      now.fov = want.fov;
    }
    cut = false;

    trauma = Math.max(0, trauma - dt * 1.7);
    punch *= Math.exp(-dt * 7);
    shakeClock += dt;
    camera.position.copy(now.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(now.aim);
    if (!reduced && trauma > 0) {
      const t = shakeClock * 31;
      const k = trauma * trauma * 0.02;
      camera.rotateX(k * (Math.sin(t * 1.13) + Math.sin(t * 2.37 + 1)) * 0.6);
      camera.rotateY(k * (Math.sin(t * 1.31 + 2) + Math.sin(t * 2.11 + 4)) * 0.6);
      camera.rotateZ(k * Math.sin(t * 1.07 + 5) * 0.7);
    }
    camera.fov = now.fov * (1 - (reduced ? 0 : punch * 0.045));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function setMode(next) {
    if (next === mode) return;
    const old = mode;
    mode = next;
    orbit = 0;
    cut = true;
    trauma = 0;
    // Replays are cuts, as on television. Everything else glides.
    if (old === null || next === 'replay' || old === 'replay') blend = 1;
    else {
      from.eye.copy(now.eye);
      from.aim.copy(now.aim);
      from.fov = now.fov;
      blend = 0;
      blendTime = next === 'victory' ? 0.9 : 1.2;
    }
  }

  function feel(events) {
    for (const e of events) {
      if (e.type === 'slam' || e.type === 'clothesline' || e.type === 'bonk') {
        trauma = Math.min(1, trauma + clamp((e.power ?? 8) / 17, 0.35, 0.85));
        punch = Math.min(1, punch + clamp((e.power ?? 8) / 14, 0.3, 1));
      } else if (e.type === 'roundOver') winner = e.winner;
      if (e.type === 'shrink') trauma = Math.min(1, trauma + 0.6);
      else if (e.type === 'out') trauma = Math.min(1, trauma + 0.4);
      else if (e.type === 'bump') trauma = Math.min(1, trauma + 0.12);
      else if (e.type === 'roundOver' && e.winner != null) {
        for (let i = 0; i < 4; i++) socks[i].setMood((i < 2 ? 0 : 1) === e.winner ? 'win' : 'lose');
      }
    }
  }

  function reset() {
    world.reset();
    fx.reset();
    for (const s of socks) {
      s.reset();
      s.setMood(null);
    }
    for (const l of lines) l.reset();
    trauma = punch = 0;
    winner = null;
    // The arena may have grown back. Go there at once, unless a glide is already covering it.
    cut = true;
  }

  const NONE = [];
  const point = new THREE.Vector3();

  return {
    setArena(id) {
      world.setArena(id);
    },
    setSeats() {},
    frame(next, events, { dt = 0, mode: nextMode = 'play', focus: at = null } = {}) {
      const happened = events || NONE;
      setMode(nextMode);
      if (view && (next.time < view.time - 1e-4 || next.arena.id !== view.arena.id)) reset();
      view = next;
      dt = Math.min(dt, 0.1);
      feel(happened);
      world.update(view, happened, dt);
      context.bodies = view.bodies;
      context.events = happened;
      context.dt = dt;
      context.time = view.time;
      for (const b of view.bodies) {
        context.mate = view.bodies[partnerOf(b.id)];
        socks[b.id].update(b, context);
        // Nothing to draw once it has sunk.
        socks[b.id].group.visible = b.y > WATER_Y - 3;
      }
      for (let t = 0; t < 2; t++) {
        const a = view.bodies[t * 2];
        const b = view.bodies[t * 2 + 1];
        lines[t].update(view.ropes[t], a, b, view.arena, dt);
        lines[t].group.visible = a.y > WATER_Y - 1 || b.y > WATER_Y - 1;
      }
      fx.update(view, happened, dt);
      moveCamera(dt, at);
      renderer.render(scene, camera);
    },
    resize(w, h, dpr = 1) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setPixelRatio(Math.min(2, dpr));
      renderer.setSize(width, height, false);
      world.setShadowSize(Math.min(width, height) < 500 ? 1024 : 2048);
      camera.aspect = width / height;
      cut = true;
    },
    project(seat) {
      const b = view?.bodies[seat];
      if (!b) return { x: 0, y: 0, visible: false };
      point.set(b.x, b.y + TAG_HEIGHT, b.z).project(camera);
      return {
        x: (point.x * 0.5 + 0.5) * width,
        y: (0.5 - point.y * 0.5) * height,
        visible: b.state !== 'fall' && point.z < 1 && Math.abs(point.x) < 1.05 && Math.abs(point.y) < 1.1,
      };
    },
    setReducedMotion(on) {
      reduced = !!on;
      world.setReducedMotion(reduced);
    },
    /** For the dev tools. */
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    camera,
  };
}
