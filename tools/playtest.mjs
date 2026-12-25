// Plays the real page in headless Chromium, by keyboard, stepping the clock by hand.
// node tools/playtest.mjs [WxH] [arena] [name]
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(execSync('npm root -g').toString().trim() + '/playwright')); }

const [size = '1280x720', arena = 'lid', name = 'play'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const port = 5190 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, ['tools/serve.js', port], { stdio: 'ignore' });
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await new Promise((r) => setTimeout(r, 400));
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => problems.push(e.stack || String(e)));
  page.on('console', (m) => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && problems.push(m.text()));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => globalThis.tether);
  // Drawing is slow without a GPU, so only frames about to be photographed are drawn.
  await page.evaluate(() => {
    tether.manual = true;
    const draw = tether.renderer.frame;
    let batch = [];
    let real = true;
    tether.renderer.frame = (view, events, o) => {
      batch.push(...events);
      if (!real) return;
      draw(view, batch, o);
      batch = [];
    };
    globalThis.run = (n, draws = true) => { for (let i = 0; i < n; i++) { real = i === n - 1 && draws; tether.frame(1 / 60); } return { phase: tether.phase, time: tether.sim.time, scores: tether.match?.scores, how: tether.sim.result }; };
  });
  const shot = async (tag) => {
    await page.evaluate(() => { for (let i = 0; i < 4; i++) run(2); });
    await page.screenshot({ path: `shots/${name}-${tag}.png` });
  };
  await page.evaluate(() => run(40));
  await shot('0menu');
  await page.evaluate((arena) => tether.actions.start({ seats: [{ kind: 'human', device: 'any' }, { kind: 'ai' }, { kind: 'ai' }, { kind: 'ai' }], level: 1, arena }), arena);
  await page.evaluate(() => run(20));
  await shot('1count');
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  let seen = '';
  let shots = 2;
  let cards = 0;
  for (let i = 0; i < 700 && cards < 9; i++) {
    const s = await page.evaluate(() => run(20, false));
    if (s.phase !== seen || (s.phase === 'play' && i % 14 === 0 && shots < 22) || (s.phase === 'replay' && i % 6 === 0 && shots < 26)) await shot(`${shots++}${s.phase}`);
    if (s.phase !== seen) console.log(s.phase, s.time.toFixed(1), JSON.stringify(s.scores), JSON.stringify(s.how));
    seen = s.phase;
    if (s.phase === 'play') {
      // A keen beginner: runs at the nearest enemy, and mashes pull now and then.
      const want = await page.evaluate(() => {
        const b = tether.sim.bodies;
        const me = b[0];
        const foe = [b[2], b[3]].filter((e) => e.state !== 'dangle').sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0] || { x: 0, z: 0 };
        return { x: foe.x - me.x, z: foe.z - me.z, haul: b[1].state === 'dangle' || me.state === 'dangle' };
      });
      const on = [want.z < -0.4, want.x < -0.4, want.z > 0.4, want.x > 0.4];
      for (let k = 0; k < 4; k++) await page.keyboard[on[k] ? 'down' : 'up'](keys[k]);
      await page.keyboard[want.haul || i % 9 < 2 ? 'down' : 'up']('Space');
    } else if (s.phase === 'card') {
      for (const k of [...keys, 'Space']) await page.keyboard.up(k);
      await page.evaluate(() => run(60));
      await page.waitForTimeout(700);
      await shot(`${shots++}card`);
      cards++;
      if (Math.max(...s.scores) >= 3) break;
      await page.keyboard.press('Enter');
    }
  }
  console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'No errors');
} finally {
  await browser.close();
  server.kill();
}
process.exitCode = problems.length ? 1 : 0;
