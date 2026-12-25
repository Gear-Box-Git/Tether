// Looks at the interface on its own: a stub game over a flat backdrop, photographed at four sizes.
//   node tools/shot-ui.mjs [screen,screen] [WxH,WxH]      images go to ./shots/ui-*.png
//   node tools/shot-ui.mjs test                           drives it with keys, touch and a fake gamepad
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const globalModules = execSync('npm root -g').toString().trim();
const { chromium } = createRequire(`${globalModules}/`)('playwright');
const PORT = 5184;
const PAGE = `http://localhost:${PORT}/ui-harness.html`;

// index.html with main.js swapped for a stub, so the markup and styles under test are the real ones.
const STUB = `
import { createInput } from './src/input.js';
import { createUI } from './src/ui/index.js';
const c = document.getElementById('game');
c.style.background = 'radial-gradient(ellipse 34% 26% at 50% 56%, #fff 98%, #cfd8e6 99% 100%, transparent), linear-gradient(#ffd23f 38%, #35c4c0 38.5%)';
const root = document.getElementById('ui');
const input = createInput(root);
const calls = (window.calls = []);
const actions = new Proxy({}, { get: (_, name) => (...a) => calls.push([name, ...a]) });
const audio = new Proxy({}, { get: (_, name) => () => {} });
window.input = input;
window.ui = createUI(root, { input, audio, actions });
window.match = { scores: [1, 2], target: 3, round: 1, arena: 'lid', time: 0, seats: [{ kind: 'human', device: 'any' }, { kind: 'ai' }, { kind: 'ai' }, { kind: 'ai' }] };
window.view = (time = 12, states = {}) => ({ time, arena: { nextRadius: null }, bodies: [0, 1, 2, 3].map((id) => ({ id, state: states[id] || 'up', grip: 1, spent: false })) });
window.tagList = () => {
  const w = innerWidth, h = innerHeight;
  const at = [[.38, .5], [.45, .66], [.6, .48], [1.2, .6]];
  return at.map(([x, y], seat) => ({ seat, label: ['You', 'Righty', 'Heel', 'Toe'][seat], x: x * w, y: y * h, visible: true, team: seat < 2 ? 0 : 1, grip: [0.7, 1, 1, .2][seat], human: seat === 0 || seat === 3 }));
};
window.play = (time, states, dt = 0.001) => { ui.updateHud(view(time, states), match, dt); ui.tags(tagList()); };
ui.showTitle();
`;

const SCREENS = {
  title: () => {},
  versus: () => document.querySelector('[data-value=versus]').click(),
  seats: () => document.querySelector('[data-value=custom]').click(),
  help: () => document.querySelector('[data-do=help]').click(),
  count: () => { ui.showHud(match); play(0); ui.countdown(3); },
  hud: () => { ui.showHud(match); play(9); },
  hud2: () => { match.seats[2] = { kind: 'human', device: 'arrows' }; match.seats[0].device = 'wasd'; ui.showHud(match); play(34); },
  haul: () => { ui.showHud(match); play(24, { 1: 'dangle' }); ui.caption('Hanging by a thread!', { tone: 0 }); },
  caption: () => { ui.showHud(match); play(41); ui.caption('Clotheslined!', { tone: 1, big: true }); },
  replay: () => { ui.showHud(match); play(20); ui.replay(true); },
  round: () => { ui.showHud(match); ui.roundCard({ winner: 0, how: 'clothesline', line: 'That is going to need a hot wash.', scores: [2, 2], rounds: 4 }); },
  draw: () => { ui.showHud(match); ui.roundCard({ winner: null, how: 'self', line: 'Everyone is wet and nobody is happy.', scores: [1, 2], rounds: 4 }); },
  match: () => { ui.showHud(match); ui.matchCard({ winner: 1, how: 'slam', line: 'Lefty and Righty are being separated for the good of the drawer.', scores: [2, 3], rounds: 5 }); },
  pause: () => { ui.showHud(match); play(9); ui.pause(true); },
};

mkdirSync(`${root}shots`, { recursive: true });
const server = spawn(process.execPath, [`${root}tools/serve.js`, String(PORT)], { stdio: 'ignore' });
const browser = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined });
let failed = 0;

async function open(size, extra = {}) {
  const [width, height] = size.split('x').map(Number);
  const phone = Math.min(width, height) < 500;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone, ...extra });
  const page = await context.newPage();
  page.on('pageerror', (e) => { failed++; console.log('PAGE ERROR', e.message); });
  page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
  await page.route('**/ui-harness.html', async (route) => {
    const real = await (await fetch(`http://localhost:${PORT}/index.html`)).text();
    await route.fulfill({ contentType: 'text/html', body: real.replace(/<script type="module".*<\/script>/, `<script type="module">${STUB}</script>`) });
  });
  await page.goto(PAGE);
  await page.waitForFunction(() => window.ui);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

// Buttons that are cut off, too small or lying on each other, and text that spills out of its box.
const audit = () => {
  const out = [];
  const seen = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.closest('[inert]'));
  const boxes = seen.map((b) => [b, b.getBoundingClientRect()]);
  const name = (b) => b.textContent.trim().slice(0, 24) || b.getAttribute('aria-label');
  for (const [b, r] of boxes) {
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off screen: ${name(b)}`);
    if (r.width < 44 || r.height < 44) out.push(`small ${r.width | 0}x${r.height | 0}: ${name(b)}`);
    if (b.scrollWidth > b.clientWidth + 2) out.push(`spills: ${name(b)}`);
    for (const [c, q] of boxes) if (b !== c && seen.indexOf(b) < seen.indexOf(c) && r.left < q.right - 4 && q.left < r.right - 4 && r.top < q.bottom - 4 && q.top < r.bottom - 4) out.push(`overlap: ${name(b)} / ${name(c)}`);
  }
  for (const el of document.querySelectorAll('#ui *')) {
    if (el.children.length || !el.textContent.trim() || !el.offsetParent || el.closest('.sr, svg')) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 13) out.push(`tiny text: ${el.textContent}`);
  }
  for (const el of document.querySelectorAll('.sheet-body')) if (el.offsetParent && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) out.push(`sheet scrolls by ${el.scrollHeight - el.clientHeight}`);
  if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) out.push('page scrolls');
  return out;
};

async function shots(names, sizes) {
  for (const size of sizes) {
    for (const name of names) {
      const page = await open(size);
      await page.evaluate(SCREENS[name]);
      await page.waitForTimeout(name === 'count' || name === 'caption' || name === 'haul' ? 450 : 1300);
      await page.screenshot({ path: `${root}shots/ui-${name}-${size}.png` });
      const problems = await page.evaluate(audit);
      if (problems.length) console.log(`${name} ${size}:\n  ${problems.join('\n  ')}`);
      await page.context().close();
    }
  }
}

async function test() {
  const ok = (what, pass, detail = '') => { if (!pass) failed++; console.log(pass ? 'ok  ' : 'FAIL', what, pass ? '' : detail); };
  const calls = (page) => page.evaluate(() => calls.splice(0).map((c) => [c[0], ...c.slice(1)]));
  const read = (page, id) => page.evaluate((d) => ({ ...input.read(d) }), id);

  let page = await open('1440x810');
  await calls(page);
  await page.keyboard.press('Enter');
  const [start] = await calls(page);
  ok('Enter on a fresh page starts a solo game', start?.[0] === 'start' && start[1].seats[0].device === 'any' && start[1].seats.filter((s) => s.kind === 'ai').length === 3, JSON.stringify(start));
  await page.keyboard.press('ArrowLeft');
  ok('arrows move the focus', await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.matches('.play')));
  // Every button on the title can be reached with the direction keys alone.
  const reach = await page.evaluate(async () => {
    const all = [...document.querySelectorAll('.title button')];
    const seen = new Set();
    const queue = [document.querySelector('.play')];
    while (queue.length) {
      const b = queue.pop();
      if (seen.has(b)) continue;
      seen.add(b);
      for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
        b.focus();
        dispatchEvent(new KeyboardEvent('keydown', { code }));
        dispatchEvent(new KeyboardEvent('keyup', { code }));
        queue.push(document.activeElement);
      }
    }
    return all.filter((b) => !seen.has(b)).map((b) => b.textContent.trim() || b.title);
  });
  ok('every title button is reachable', !reach.length, reach.join(', '));

  await page.evaluate(() => { ui.showHud(match); play(3); });
  await page.keyboard.down('KeyW'); await page.keyboard.down('Space');
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('ControlRight');
  const [a, b] = [await read(page, 'wasd'), await read(page, 'arrows')];
  ok('two people share the keyboard', a.z === -1 && a.pull && b.x === 1 && b.pull, JSON.stringify([a, b]));
  await page.keyboard.up('ControlRight');
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  ok('blur lets go of everything', !(await read(page, 'any')).pull);
  for (const k of ['KeyW', 'Space', 'ArrowRight']) await page.keyboard.up(k);
  await calls(page);
  await page.keyboard.press('Escape');
  ok('Escape pauses', (await calls(page))[0]?.[0] === 'pause');
  await page.evaluate(() => ui.pause(true));
  await page.keyboard.press('Escape');
  ok('Escape resumes', (await calls(page))[0]?.[0] === 'resume');
  await page.evaluate(() => { ui.pause(false); ui.roundCard({ winner: 0, how: 'slam', line: 'x', scores: [1, 0], rounds: 1 }); });
  await page.keyboard.press('Space');
  ok('a pull held into the round card does not skip it', !(await calls(page)).length);
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');
  ok('then Space goes on', (await calls(page))[0]?.[0] === 'next');

  // Hints fade once used.
  await page.evaluate(() => { ui.showHud(match); play(1); });
  await page.keyboard.down('KeyD'); await page.keyboard.down('Space');
  const used = await page.evaluate(() => { for (let i = 0; i < 50; i++) play(2, {}, 1 / 60); return document.querySelectorAll('.hint .used').length; });
  ok('hints fade once used', used === 2, used);
  await page.context().close();

  // A pretend gamepad.
  page = await open('1440x810');
  await page.evaluate(() => {
    window.pad = { connected: true, index: 0, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [pad, null, null, null];
    dispatchEvent(new Event('gamepadconnected'));
  });
  await calls(page);
  const tap = async (i) => { await page.evaluate((n) => (pad.buttons[n].pressed = true), i); await page.waitForTimeout(60); await page.evaluate((n) => (pad.buttons[n].pressed = false), i); await page.waitForTimeout(60); };
  await tap(0);
  ok('gamepad A presses Play', (await calls(page))[0]?.[0] === 'start');
  await page.evaluate(() => { ui.showHud(match); pad.axes = [0.9, 0]; pad.buttons[7].pressed = true; });
  await page.waitForTimeout(50);
  const p = await read(page, 'any');
  ok('stick and trigger play', p.x > 0.9 && p.pull, JSON.stringify(p));
  await page.evaluate(() => { pad.axes = [0, 0]; pad.buttons[7].pressed = false; });
  await tap(9);
  ok('Start pauses', (await calls(page))[0]?.[0] === 'pause');
  await page.evaluate(() => input.rumble('any', 1));
  await page.context().close();

  // Two thumbs.
  page = await open('844x390');
  await page.evaluate(() => { ui.showHud(match); play(3); });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [{ x: 200, y: 250, id: 1 }]);
  await touch('touchMove', [{ x: 260, y: 250, id: 1 }]);
  await touch('touchStart', [{ x: 260, y: 250, id: 1 }, { x: 700, y: 200, id: 2 }]);
  let t = await read(page, 'touch');
  ok('stick and pull together', t.x === 1 && t.pull, JSON.stringify(t));
  await page.screenshot({ path: `${root}shots/ui-touching-844x390.png` });
  await touch('touchEnd', [{ x: 700, y: 200, id: 2 }]);
  t = await read(page, 'touch');
  ok('letting go of pull keeps the stick', t.x === 1 && !t.pull, JSON.stringify(t));
  await touch('touchEnd', []);
  await calls(page);
  await page.tap('.pause-button');
  ok('the pause button works above the touch controls', (await calls(page))[0]?.[0] === 'pause');
  await page.context().close();

  // Storage that throws must not matter.
  page = await open('700x800', { reducedMotion: 'reduce' });
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }));
  await page.reload();
  await page.waitForFunction(() => window.ui);
  await page.click('[data-value=drum]');
  await page.click('.play');
  ok('works with storage blocked', (await calls(page)).some((c) => c[0] === 'start' && c[1].arena === 'drum'));
  await page.context().close();
}

try {
  const [what, sizes] = process.argv.slice(2);
  if (what === 'test') await test();
  else await shots(what && what !== 'all' ? what.split(',') : Object.keys(SCREENS), sizes ? sizes.split(',') : ['1440x810', '700x800', '390x844', '844x390']);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
