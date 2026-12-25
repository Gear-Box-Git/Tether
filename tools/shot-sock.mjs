// Contact sheets of the socks and the line, for looking at. Images go to ./shots.
//   node tools/shot-sock.mjs [sheet ...]     sheets: faces states game sim perf (default all)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(`${execSync('npm root -g').toString().trim()}/playwright`);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = 5182;
const wanted = process.argv.slice(2);
const want = (s) => !wanted.length || wanted.includes(s);

const html = `<!doctype html><style>body{margin:0;background:#0aa}</style><canvas id=c width=1280 height=720></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createSock } from '/src/render/sock.js';
import { createLine } from '/src/render/line.js';
import { createSim } from '/src/sim/sim.js';
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#ffd23f');
scene.add(new THREE.HemisphereLight('#fff6dd', '#59c9c4', 1.7));
const sun = new THREE.DirectionalLight('#fff3d8', 2.6);
sun.position.set(-7, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 72), new THREE.MeshStandardMaterial({ color: '#f4f4ee', roughness: 0.4 }));
floor.position.y = -0.6;
floor.receiveShadow = true;
scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 200);
const socks = [0, 1, 2, 3].map(createSock);
const lines = [0, 1].map(createLine);
for (const o of [...socks, ...lines]) scene.add(o.group);
const base = (id) => ({ id, team: id >> 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0, state: 'up', stateTime: 0, roll: 0, bracing: false, duck: 0, grip: 1, spent: false, grace: 0 });
const DT = 1 / 60;
const arena = { id: 'lid', radius: 9, fullRadius: 9, hole: 0, nextRadius: null };

function setPieces(cells, cols, rows) {
  renderer.info.reset();
  renderer.setScissorTest(true);
  const w = 1280 / cols, h = 720 / rows;
  cells.forEach((cell, i) => {
    for (const o of [...socks, ...lines]) o.group.visible = false;
    cell.draw();
    const x = (i % cols) * w, y = 720 - (Math.floor(i / cols) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    cam.aspect = w / h;
    cam.fov = cell.fov || 30;
    cam.updateProjectionMatrix();
    cam.position.set(...cell.from);
    cam.lookAt(...cell.to);
    renderer.render(scene, cam);
  });
}

// Runs one sock through a little scene. pose(t, body) edits the body each frame.
function act(seat, seconds, pose, { mate, mood = null, others = [], events } = {}) {
  const s = socks[seat];
  s.reset();
  s.setMood(mood);
  const b = base(seat);
  const m = { ...base(seat ^ 1), x: 4, ...mate };
  for (let t = 0; t < seconds; t += DT) {
    b.stateTime = t;
    pose(t, b);
    s.update(b, { mate: m, bodies: [b, m, ...others], events: events ? events(t) : [], dt: DT, time: t, arena });
  }
  s.group.visible = true;
  return b;
}
window.STATES = {
  idle: (seat, yaw) => act(seat, 1.2 + seat * 0.1, (t, b) => { b.facing = yaw; }),
  run: (seat, yaw) => act(seat, 1.1 + seat * 0.07, (t, b) => { b.facing = yaw; b.vx = 6.6 * Math.cos(yaw); b.vz = 6.6 * Math.sin(yaw); }),
  skid: (seat, yaw) => act(seat, 1.15, (t, b) => { b.facing = yaw; const v = t < 1 ? 6.6 : 6.6 - (t - 1) * 40; b.vx = v * Math.cos(yaw); b.vz = v * Math.sin(yaw); }),
  strain: (seat, yaw) => act(seat, 1.2, (t, b) => { b.facing = yaw; b.vx = Math.cos(yaw); b.vz = Math.sin(yaw); }, { mate: { x: -7.4 * Math.cos(yaw), z: -7.4 * Math.sin(yaw) } }),
  brace: (seat, yaw) => act(seat, 0.7, (t, b) => { b.facing = yaw; b.bracing = true; b.duck = 0.45; b.grip = 0.85; }, { mate: { x: 4 * Math.cos(yaw), z: 4 * Math.sin(yaw) } }),
  tired: (seat, yaw) => act(seat, 1.3, (t, b) => { b.facing = yaw; b.bracing = true; b.duck = 0.45; b.grip = 0.14; }, { mate: { x: 4 * Math.cos(yaw), z: 4 * Math.sin(yaw) } }),
  duck: (seat, yaw) => act(seat, 0.6, (t, b) => { b.facing = yaw; b.duck = 0.3; }, { mate: { x: 4 * Math.cos(yaw), z: 4 * Math.sin(yaw) } }),
  launch: (seat, yaw) => act(seat, 0.8, (t, b) => { b.facing = yaw; b.vx = 14 * Math.cos(yaw); b.vz = 14 * Math.sin(yaw); }),
  tumble: (seat, yaw) => act(seat, 0.55 + seat * 0.07, (t, b) => { b.facing = yaw; b.state = 'tumble'; b.roll = t * 9; b.vx = 6 * Math.cos(yaw); b.vz = 6 * Math.sin(yaw); }),
  edge: (seat, yaw) => act(seat, 1, (t, b) => { b.facing = yaw; b.x = 8.7 * Math.cos(yaw); b.z = 8.7 * Math.sin(yaw); }, { mate: { x: 5, z: 0 } }),
  sideeye: (seat, yaw) => act(seat, 1, (t, b) => { b.facing = yaw; }, { others: [{ ...base(seat ^ 2), x: 2 * Math.cos(yaw + 1.3), z: 2 * Math.sin(yaw + 1.3) }] }),
  relief: (seat, yaw) => act(seat, 1, (t, b) => { b.facing = yaw; }, { events: (t) => (Math.abs(t - 0.5) < 0.01 ? [{ type: 'rescue', seat }] : []) }),
  fall: (seat, yaw) => act(seat, 0.35 + seat * 0.05, (t, b) => { b.facing = yaw; b.state = 'fall'; b.roll = 0; }),
  win: (seat) => act(seat, 1.35 + seat * 0.06, () => {}, { mood: 'win' }),
  lose: (seat) => act(seat, 1.5, () => {}, { mood: 'lose' }),
};
// One row a sock, one column a state, three quarter view.
window.sheet = (names, { yaw = 1.05, from = [0, 2.7, 6.6], to = [0, 1.05, 0], fov = 27, seats = [0, 1, 2, 3], cols } = {}) => {
  const cells = [];
  floor.position.x = 0;
  for (const seat of seats) for (const name of names) cells.push({
    fov, get from() { return at(this).map((v, i) => v + from[i]); }, get to() { return at(this).map((v, i) => v + to[i]); },
    draw() { this.b = STATES[name](seat, yaw); },
  });
  const at = (c) => [c.b?.x || 0, 0, c.b?.z || 0];
  setPieces(cells, cols || names.length, cols ? Math.ceil(cells.length / cols) : seats.length);
};
// A posed moment with everybody in it and the game's own camera.
window.moment = (setup, { seconds = 1, from = [0, 15, 14.5], to = [0, 0, 0.4], fov = 36 } = {}) => {
  const bodies = [0, 1, 2, 3].map(base);
  const ropes = [0, 1].map(() => ({ nodes: Array.from({ length: 14 }, () => ({ x: 0, z: 0 })), rest: 4.2, stretch: 0, tension: 0, touching: false }));
  for (const o of [...socks, ...lines]) o.reset();
  for (const s of socks) s.setMood(null);
  for (let t = 0; t < seconds; t += DT) {
    setup(bodies, t, ropes);
    ropes.forEach((r, k) => {
      const a = bodies[k * 2], b = bodies[k * 2 + 1];
      const span = Math.hypot(a.x - b.x, a.z - b.z);
      if (!r.custom) r.nodes.forEach((p, i) => {
        const f = (i + 1) / 15;
        const slack = Math.max(0, r.rest - span) * 0.35 * Math.sin(f * Math.PI);
        p.x = a.x + (b.x - a.x) * f + slack; p.z = a.z + (b.z - a.z) * f + slack;
      });
      r.stretch = Math.max(0, span - r.rest);
      lines[k].update(r, a, b, arena, DT);
    });
    for (const b of bodies) socks[b.id].update(b, { mate: bodies[b.id ^ 1], bodies, events: [], dt: DT, time: t, arena });
  }
  setPieces([{ from, to, fov, draw() { for (const o of [...socks, ...lines]) o.group.visible = true; } }], 1, 1);
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
};
// The real thing. Crude bots, and every matrix checked every frame.
window.runSim = (seed, seconds, shots, arenaId) => {
  const sim = createSim({ seed, arena: arenaId });
  for (const o of [...socks, ...lines]) o.reset();
  for (const s of socks) s.setMood(null);
  const seen = {}; let worst = 0, worstLine = 0, cost = 0, frames = 0; const pics = [];
  let next = 0;
  const wantStates = new Set(shots);
  for (let t = 0; t < seconds; t += 1 / 60) {
    for (let k = 0; k < 2; k++) sim.step(sim.bodies.map((b, i) => {
      const foe = sim.bodies[(i + 2) % 4], w = t * (1.1 + i * 0.3) + i * 2 + seed;
      return { x: Math.cos(w) * 0.7 + (foe.x - b.x) * 0.3, z: Math.sin(w * 1.3) * 0.7 + (foe.z - b.z) * 0.3, pull: Math.sin(t * 2.3 + i * 1.7) > 0.45 };
    }));
    const v = sim.view(), ev = sim.drain();
    // Awkward clocks on purpose: stalls, slow motion, huge steps.
    const dt = [1 / 60, 0, 0.004, 0.05, 1 / 60, 1 / 60][frames % 6];
    const t0 = performance.now();
    v.ropes.forEach((r, k) => lines[k].update(r, v.bodies[k * 2], v.bodies[k * 2 + 1], v.arena, dt));
    for (const b of v.bodies) socks[b.id].update(b, { mate: v.bodies[b.id ^ 1], bodies: v.bodies, events: ev, dt, time: v.time });
    cost += performance.now() - t0; frames++;
    for (const b of v.bodies) {
      const kind = b.state === 'up' ? (b.bracing ? 'brace' : 'up') : b.state;
      seen[kind] = (seen[kind] || 0) + 1;
      for (const [q, bone] of socks[b.id].group.children[0].skeleton.bones.entries()) {
        const e = bone.matrixWorld.elements;
        for (let i = 0; i < 16; i++) if (!Number.isFinite(e[i])) throw new Error('not finite: seat ' + b.id + ' bone ' + q + ' ' + kind + ' at ' + t);
        const d = Math.hypot(e[12], e[13], e[14]);
        if (d > worst) { worst = d; window.worstAt = [b.id, q, kind, t, d]; }
      }
    }
    for (const l of lines) for (const x of l.group.children[0].geometry.attributes.position.array) { if (!Number.isFinite(x)) throw new Error('line not finite at ' + t); worstLine = Math.max(worstLine, Math.abs(x)); }
    if (wantStates.size) for (const b of v.bodies) {
      const kind = b.state === 'up' ? (b.bracing ? 'brace' : Math.hypot(b.vx, b.vz) > 9 ? 'launch' : 'up') : b.state;
      if (wantStates.has(kind) && b.stateTime > 0.3 && t > next && t > 0.5) {
        wantStates.delete(kind); next = t + 0.4;
        setPieces([{ from: [0, 15, 14.5], to: [0, 0, 0.4], fov: 36, draw() { for (const o of [...socks, ...lines]) o.group.visible = true; } }], 1, 1);
        pics.push([kind, canvas.toDataURL('image/png')]);
      }
    }
  }
  return { seen, worst, worstAt: window.worstAt, worstLine, msPerFrame: cost / frames, pics, end: sim.time };
};
window.counts = () => [...socks, ...lines].map((o) => { let calls = 0, tris = 0; o.group.traverse((m) => { if (m.isMesh) { calls += m.castShadow ? 2 : 1; tris += (m.geometry.index.count / 3) * (m.count || 1) * (m.castShadow ? 2 : 1); } }); return { calls, tris }; });
window.ready = true;
</script>`;

mkdirSync(`${root}/shots`, { recursive: true });
const server = spawn(process.execPath, [`${root}/tools/serve.js`, String(PORT)], { stdio: 'pipe' });
await new Promise((ok) => server.stdout.once('data', ok));
const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log('page:', m.text().slice(0, 1500)));
  page.on('pageerror', (e) => console.log('page error:', e.stack));
  await page.route('**/__sock.html', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(`http://127.0.0.1:${PORT}/__sock.html`);
  await page.waitForFunction('window.ready', null, { timeout: 60000 });
  const shot = async (name, fn, ...args) => {
    const out = await page.evaluate(fn, ...args);
    await page.screenshot({ path: `${root}/shots/sock-${name}.png` });
    console.log(name, out ? JSON.stringify(out) : '');
  };
  if (want('faces')) {
    for (const s of [0, 1, 2, 3]) await shot(`face${s}`, (seat) => {
      sheet(['idle'], { seats: [seat], yaw: 0.95, from: [0.3, 2.3, 5.2], to: [0.1, 1.15, 0], fov: 32 });
    }, s);
  }
  if (want('close')) {
    for (const st of (process.env.STATES || 'fall,launch,tumble,tired').split(',')) await shot(`close-${st}`, (n) => sheet([n], { yaw: 0.9, from: [0, 2.2, 7.5], to: [0, 1.2, 0], fov: 30, cols: 2 }), st);
  }
  if (want('states')) {
    await shot('states-a', () => sheet(['idle', 'run', 'skid', 'strain', 'edge', 'sideeye', 'relief']));
    await shot('states-b', () => sheet(['brace', 'tired', 'duck', 'launch', 'tumble', 'fall'], { from: [0, 2.7, 8] }));
    await shot('states-c', () => sheet(['win', 'lose', 'relief', 'idle', 'run']));
    await shot('back', () => sheet(['idle', 'run', 'brace', 'launch', 'win'], { yaw: -1.9, from: [0, 5, 6] }));
  }
  if (want('game')) {
    await shot('game-spread', () => moment((b, t, r) => {
      Object.assign(b[0], { x: -6, z: -2, facing: 0.6, vx: 5, vz: 3.4 });
      Object.assign(b[1], { x: -5, z: 2.4, facing: 0 });
      Object.assign(b[2], { x: 1.4, z: -4, facing: 2.6, vx: -5, vz: 3 });
      Object.assign(b[3], { x: 5.4, z: 2.5, facing: 3, vx: 3, vz: 3 });
    }));
    await shot('game-sling', () => moment((b, t, r) => {
      Object.assign(b[0], { x: -6, z: 1, facing: 0, bracing: true, duck: 0.4, grip: 0.4 });
      Object.assign(b[1], { x: 0.4, z: -0.6, facing: 3.1, vx: -13, vz: 2.6 });
      Object.assign(b[2], { x: 3, z: 3.4, facing: 2.6, state: 'tumble', roll: t * 9, vx: 4, vz: 2, y: 0.4 });
      Object.assign(b[3], { x: 5.4, z: 1, facing: 3 });
    }));
    await shot('game-dangle', () => moment((b, t, r) => {
      Object.assign(b[0], { x: -2.6, z: 5.8, facing: 1.6, bracing: true, duck: 0.4, grip: 0.3 });
      Object.assign(b[1], { x: -3.4, z: 8.92, y: -2.0, facing: -1.35, state: 'dangle' });
      Object.assign(b[2], { x: 3.2, z: -6, facing: 0, vx: 2 });
      Object.assign(b[3], { x: 4.4, z: -8.48, y: -1.6, facing: 2, state: 'dangle' });
    }));
    await shot('dangle-close', () => moment((b, t, r) => {
      Object.assign(b[0], { x: -2.6, z: 5.8, facing: 1.6, bracing: true, duck: 0.4, grip: 0.3 });
      Object.assign(b[1], { x: -3.4, z: 8.92, y: -2.2, facing: -1.35, state: 'dangle' });
      Object.assign(b[2], { x: 5.6, z: 2, facing: 0, vx: 2 });
      Object.assign(b[3], { x: 8.92, z: 3.4, y: -1.6, facing: 2, state: 'dangle' });
    }, { from: [2.4, 2.2, 19], to: [1.6, -0.2, 6], fov: 34 }));
    await shot('sling-close', () => moment((b, t, r) => {
      Object.assign(b[0], { x: -3.4, z: 1, facing: 0, bracing: true, duck: 0.4, grip: 0.4 });
      Object.assign(b[1], { x: 3, z: 0.6, facing: 3.1, vx: -13, vz: 0.6 });
      Object.assign(b[2], { x: -1.2, z: -2.6, facing: 1.2 });
      Object.assign(b[3], { x: 2.2, z: -2.8, facing: 1.8 });
    }, { from: [0, 3.2, 11], to: [0, 1, 0], fov: 34 }));
  }
  if (want('sim')) {
    for (const [seed, arena] of [[3, 'lid'], [8, 'drum'], [5, 'soap']]) {
      const r = await page.evaluate(([s, a]) => runSim(s, 25, s === 3 ? ['up', 'brace', 'launch', 'tumble', 'dangle'] : ['dangle'], a), [seed, arena]);
      const { writeFileSync } = await import('node:fs');
      for (const [kind, url] of r.pics) writeFileSync(`${root}/shots/sock-sim${seed}-${kind}.png`, Buffer.from(url.split(',')[1], 'base64'));
      delete r.pics;
      console.log('sim', seed, arena, JSON.stringify(r));
    }
  }
  console.log('counts', JSON.stringify(await page.evaluate(() => counts())));
} finally {
  await browser.close();
  server.kill();
}
