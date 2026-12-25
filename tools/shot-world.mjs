// Dev harness: renders set pieces of the game to ./shots.   node tools/shot-world.mjs [filter] [port]
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
let playwright;
try {
  playwright = createRequire(import.meta.url)('playwright');
} catch {
  playwright = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
}
const filter = process.argv[2] || '';
const port = Number(process.argv[3] || 5181);
mkdirSync(join(root, 'shots'), { recursive: true });

const L = [1280, 720];
const P = [390, 844];
// at = seconds of sim before the picture. script names the scripted inputs in the page.
const SHOTS = [
  { name: 'lid-play', arena: 'lid', at: 1.2 },
  { name: 'lid-start', arena: 'lid', at: 0.05 },
  { name: 'lid-pane', arena: 'lid', at: 1.2, size: [700, 760] },
  { name: 'lid-portrait', arena: 'lid', at: 1.2, size: P },
  { name: 'lid-hit', arena: 'lid', until: 'slam|clothesline', after: 0.1 },
  { name: 'lid-dangle', arena: 'lid', until: 'dangle', after: 0.45 },
  { name: 'lid-splash', arena: 'lid', until: 'splash', after: 0.22 },
  { name: 'lid-splash-replay', arena: 'lid', until: 'splash', after: 0.22, mode: 'replay' },
  { name: 'lid-splash-front', arena: 'lid', until: 'splash', after: 0.2, script: 'leap' },
  { name: 'splash-front-replay', arena: 'lid', until: 'splash', after: 0.32, script: 'leap', mode: 'replay' },
  { name: 'lid-warn', arena: 'lid', at: 29.4, script: 'idle' },
  { name: 'lid-fall', arena: 'lid', at: 30.5, script: 'idle' },
  { name: 'lid-fall2', arena: 'lid', at: 30.95, script: 'idle' },
  { name: 'lid-late', arena: 'lid', at: 53.6, script: 'centre' },
  { name: 'soap-play', arena: 'soap', at: 1.1 },
  { name: 'soap-warn', arena: 'soap', at: 39.3, script: 'idle' },
  { name: 'drum-play', arena: 'drum', at: 1.2 },
  { name: 'drum-late', arena: 'drum', at: 47.6, script: 'hug' },
  { name: 'drum-portrait', arena: 'drum', at: 1.2, size: P },
  { name: 'menu', arena: 'lid', at: 1.2, mode: 'menu' },
  { name: 'menu-late', arena: 'soap', at: 1.2, mode: 'menu', hold: 16 },
  { name: 'menu-portrait', arena: 'lid', at: 1.2, mode: 'menu', size: P },
  { name: 'replay-hit', arena: 'lid', until: 'slam|clothesline', after: 0.12, mode: 'replay' },
  { name: 'replay-dangle', arena: 'drum', until: 'dangle', after: 0.4, mode: 'replay' },
  { name: 'replay-portrait', arena: 'soap', until: 'slam|clothesline', after: 0.12, mode: 'replay', size: P },
  { name: 'victory', arena: 'lid', at: 1.2, mode: 'victory', hold: 2 },
  { name: 'victory-portrait', arena: 'soap', at: 1.2, mode: 'victory', hold: 2, size: P },
].filter((s) => s.name.match(filter));

const PAGE = `<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chango&family=Figtree:wght@700;800&display=swap">
<style>body{margin:0}canvas{display:block}</style><canvas id="c"></canvas><script type="module">
import { createRenderer } from '/src/render/index.js';
import { createSim } from '/src/sim/sim.js';
import { STEP } from '/src/config.js';
const r = createRenderer(document.getElementById('c'));
const scripts = {
  // Everyone goes for the nearest enemy, and one of each pair pulls when the line is long.
  brawl(sim) {
    return sim.bodies.map((b) => {
      const foe = sim.bodies.filter((e) => e.team !== b.team && e.state !== 'fall').sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (!foe) return { x: 0, z: 0, pull: false };
      const side = b.id % 2 ? 1.6 : -1.6;
      const x = foe.x - b.x, z = foe.z + side - b.z, d = Math.hypot(x, z) || 1;
      return { x: x / d, z: z / d, pull: b.id % 2 === 0 && sim.ropes[b.team].stretch > 0.7 && Math.sin(sim.time * 3 + b.id) > 0 };
    });
  },
  idle(sim) { return sim.bodies.map((b) => ({ x: -b.x * 0.35 + (b.team ? 1 : -1), z: -b.z * 0.35 + (b.id % 2 ? 1 : -1), pull: false })); },
  centre(sim) { return sim.bodies.map((b) => ({ x: ((b.team ? 1.6 : -1.6) - b.x), z: ((b.id % 2 ? 1.1 : -1.1) - b.z), pull: false })); },
  leap(sim) { return sim.bodies.map((b) => ({ x: b.team ? 0.25 : 0, z: b.team ? 1 : 0, pull: false })); },
  hug(sim) { return sim.bodies.map((b) => { const a = [2.7, 3.7, -0.5, 0.5][b.id]; return { x: Math.cos(a) * 3.9 - b.x, z: Math.sin(a) * 3.9 - b.z, pull: false }; }); },
};
window.shoot = ({ arena, at, until, after = 0, script = 'brawl', mode = 'play', size, hold = 0 }) => {
  r.resize(size[0], size[1], 1);
  const sim = createSim({ seed: 4, arena });
  let step = 0, fired = null, focus = { x: 0, z: 0 }, events = [];
  const seen = new RegExp('^(' + (until || '-') + ')$');
  const drawFrom = at != null ? Math.max(0, at - 0.6) : 0;
  let done = false;
  while (!done && step < 120 * 75) {
    const wet = sim.bodies.map((b) => b.y > -6.5);
    sim.step(scripts[script](sim));
    step++;
    const out = sim.drain();
    events.push(...out);
    for (const e of out) if (fired == null && seen.test(e.type)) { fired = sim.time; focus = { x: e.x, z: e.z }; }
    if (until === 'splash') sim.bodies.forEach((b, i) => { if (fired == null && wet[i] && b.y <= -6.5) { fired = sim.time; focus = { x: b.x, z: b.z }; } });
    done = at != null ? sim.time >= at : fired != null && sim.time >= fired + after;
    if (mode === 'victory' || (mode === 'menu')) focus = mode === 'menu' ? null : { x: (sim.bodies[0].x + sim.bodies[1].x) / 2, z: (sim.bodies[0].z + sim.bodies[1].z) / 2 };
    // Draw at 20 Hz: enough for the springs and particles, and bearable in software.
    if (sim.time >= drawFrom && (step % 6 === 0 || done) && (at != null || until)) {
      r.frame(sim.view(), events, { dt: STEP * 6, mode, focus });
      events = [];
    }
  }
  for (let t = 0; t < hold; t += 0.1) r.frame(sim.view(), [], { dt: 0.1, mode, focus });
  const cropped = sim.bodies.filter((b) => b.state !== 'fall' && !r.project(b.id).visible).map((b) => b.id);
  return { ...r.info(), time: +sim.time.toFixed(2), fired, cropped, states: sim.bodies.map((b) => b.state).join() };
};
// Plays whole rounds and looks for cropped socks, camera jumps and leaks.
window.check = async (arena, size) => {
  r.resize(size[0], size[1], 1);
  let cropped = 0, worst = 0, frames = 0, resets = 0;
  const p = r.camera.position.clone(), v = p.clone(), last = p.clone();
  for (const seed of [1, 2]) {
    const sim = createSim({ seed, arena });
    resets++;
    for (let i = 0; i < 70 * 30 && !sim.result; i++) {
      for (let k = 0; k < 4; k++) sim.step(scripts[i < 60 ? 'brawl' : 'hug'](sim));
      const view = sim.view();
      r.frame(view, sim.drain(), { dt: 4 * STEP, mode: 'play' });
      frames++;
      // Judge the framing without the fade-out of the shake.
      for (const b of sim.bodies) if (b.state !== 'fall') for (const [dx, dy] of [[-0.6, 0.2], [0.6, 0.2], [0, 2.2]]) {
        p.set(b.x + dx, b.y + dy, b.z).project(r.camera);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) cropped++;
      }
      v.copy(r.camera.position);
      if (i > 0) worst = Math.max(worst, v.distanceTo(last) / (4 * STEP));
      last.copy(v);
    }
  }
  return { arena, frames, cropped, fastestCamera: +worst.toFixed(1), ...r.info() };
};
window.ready = document.fonts.load('64px Chango').then((f) => new Promise((ok) => setTimeout(() => ok(f.length), 200)), () => 0);
</script>`;

const server = spawn(process.execPath, [join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((ok) => setTimeout(ok, 500));
const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: L[0], height: L[1] } });
  page.setDefaultTimeout(600000);
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ERR_|GL Driver/.test(m.text()) && console.log('console:', m.text().slice(0, 1500)));
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.route('**/__shot.html', (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));
  // Socks and lines may not be written yet: stand in for them with simple shapes.
  const stub = (body) => (route) => route.fulfill({ contentType: 'text/javascript', body });
  const three = "import * as THREE from '../../vendor/three.module.min.js'; const C=['#ff5a3c','#2b4be0'];";
  if (!existsSync(join(root, 'src/render/sock.js'))) await page.route('**/render/sock.js', stub(three + `export function createSock(s){const group=new THREE.Group();const m=new THREE.Mesh(new THREE.CapsuleGeometry(.5,1,6,16),new THREE.MeshStandardMaterial({color:C[s<2?0:1],roughness:.8}));m.castShadow=m.receiveShadow=true;m.position.y=1;group.add(m);return{group,update(b){group.position.set(b.x,b.y,b.z);m.rotation.z=b.roll},reset(){},setMood(){}}}`));
  if (!existsSync(join(root, 'src/render/line.js'))) await page.route('**/render/line.js', stub(three + `export const attachHeight=()=>0.75;export function createLine(t){const group=new THREE.Group();const m=new THREE.InstancedMesh(new THREE.SphereGeometry(.12,8,6),new THREE.MeshStandardMaterial({color:C[t]}),14);m.castShadow=true;m.frustumCulled=false;group.add(m);const q=new THREE.Matrix4();return{group,update(r){r.nodes.forEach((n,i)=>m.setMatrixAt(i,q.makeTranslation(n.x,.7,n.z)));m.instanceMatrix.needsUpdate=true},reset(){}}}`));
  await page.goto(`http://localhost:${port}/__shot.html`);
  await page.waitForFunction(() => window.ready);
  console.log('web fonts:', await page.evaluate(() => window.ready));
  if (filter === 'check') {
    await page.setViewportSize({ width: 320, height: 180 });
    for (const [arena, size] of [['lid', [256, 144]], ['soap', [120, 220]], ['drum', [180, 180]], ['lid', [256, 144]]]) console.log(JSON.stringify(await page.evaluate(([a, s]) => window.check(a, s), [arena, size])));
  }
  for (const shot of SHOTS) {
    const size = shot.size || L;
    await page.setViewportSize({ width: size[0], height: size[1] });
    // Draw and grab in one task, since the canvas is cleared once shown.
    const info = await page.evaluate((s) => {
      const out = window.shoot(s);
      return { ...out, png: document.getElementById('c').toDataURL('image/png').slice(22) };
    }, { ...shot, size });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(join(root, 'shots', shot.name + '.png'), Buffer.from(info.png, 'base64'));
    delete info.png;
    console.log(shot.name, JSON.stringify(info));
  }
} finally {
  await browser.close();
  server.kill();
}
