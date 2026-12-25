// Everything short-lived: hits, dust, splashes, bubbles. Two pools, two draw calls:
// round lit "blobs" (suds, dust, water) and flat printed "stickers" (stars, words, rings).
import * as THREE from '../../vendor/three.module.min.js';
import { BODY, TEAMS } from '../config.js';
import { platformPieces, WATER_Y } from './world.js';

const BLOBS = 260;
const STICKERS = 220;
const AMBIENT = 18;
const CELLS = { star: 0, ring: 1, bubble: 2, sparkle: 3, streak: 4, burst: 5, drop: 6, pow: 8, bonk: 9, twang: 10, splosh: 11, thud: 12 };
const FACE = 0; // turned to the camera
const FLAT = 1; // lying on the floor
const ALONG = 2; // stretched along an axis
const INK = '#1d3b46';
const DISPLAY = '"Chango", "Arial Black", "Helvetica Neue", Impact, sans-serif';

const rand = (a, b) => a + Math.random() * (b - a);

function spikes(g, n, outer, inner, wobble = 0) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? inner : outer * (1 - wobble * ((i * 7) % 5) / 5);
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

function drawAtlas(g) {
  g.clearRect(0, 0, 1024, 1024);
  const cell = (id, draw) => {
    g.save();
    g.translate((id % 4) * 256 + 128, Math.floor(id / 4) * 256 + 128);
    g.lineJoin = 'round';
    draw();
    g.restore();
  };
  // White areas take the tint, ink stays ink.
  cell(CELLS.star, () => {
    spikes(g, 5, 104, 50);
    g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = 26; g.stroke();
    g.fillStyle = '#fff'; g.fill();
  });
  cell(CELLS.ring, () => { g.strokeStyle = '#fff'; g.lineWidth = 15; g.beginPath(); g.arc(0, 0, 108, 0, 7); g.stroke(); });
  cell(CELLS.bubble, () => {
    const f = g.createRadialGradient(0, 0, 60, 0, 0, 112);
    f.addColorStop(0, 'rgba(255,255,255,.06)'); f.addColorStop(0.8, 'rgba(220,245,255,.3)'); f.addColorStop(0.95, 'rgba(255,235,250,.95)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-46, -48, 25, 15, -0.8, 0, 7); g.fill();
    g.beginPath(); g.arc(52, 50, 8, 0, 7); g.fill();
  });
  cell(CELLS.sparkle, () => {
    g.beginPath(); g.moveTo(0, -112); g.quadraticCurveTo(12, -12, 112, 0); g.quadraticCurveTo(12, 12, 0, 112); g.quadraticCurveTo(-12, 12, -112, 0); g.quadraticCurveTo(-12, -12, 0, -112);
    g.fillStyle = '#fff'; g.fill();
  });
  cell(CELLS.streak, () => {
    const f = g.createLinearGradient(-118, 0, 118, 0);
    f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, '#fff');
    g.fillStyle = f; g.beginPath(); g.moveTo(-118, 0); g.quadraticCurveTo(70, -60, 118, 0); g.quadraticCurveTo(70, 60, -118, 0); g.fill();
  });
  cell(CELLS.burst, () => {
    spikes(g, 11, 116, 66, 0.25);
    g.strokeStyle = INK; g.lineWidth = 15; g.stroke(); g.fillStyle = '#fff'; g.fill();
    g.scale(0.6, 0.6); spikes(g, 11, 112, 62, 0.25); g.fillStyle = '#fffbe8'; g.fill();
  });
  cell(CELLS.drop, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -100); g.bezierCurveTo(20, -40, 66, 0, 60, 48); g.arc(0, 46, 60, 0, Math.PI); g.bezierCurveTo(-66, 0, -20, -40, 0, -100); g.fill(); });
  const word = (id, text, fill) => cell(id, () => {
    g.rotate(-0.14);
    spikes(g, 13, 122, 88, 0.2);
    g.strokeStyle = INK; g.lineWidth = 10; g.stroke(); g.fillStyle = fill; g.fill();
    g.font = `74px ${DISPLAY}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const k = Math.min(1, 196 / g.measureText(text).width);
    g.scale(k, k * 1.12);
    g.strokeStyle = INK; g.lineWidth = 20 / k; g.strokeText(text, 0, 4);
    g.fillStyle = '#fffdf4'; g.fillText(text, 0, 0);
  });
  word(CELLS.pow, 'POW!', '#ffc21f');
  word(CELLS.bonk, 'OI!', '#ff9fb4');
  word(CELLS.twang, 'TWANG!', '#43cfc4');
  word(CELLS.splosh, 'SPLOSH!', '#7fdcf0');
  word(CELLS.thud, 'WHAM!', '#ffa63a');
}

export function createFx(scene) {
  // ---- blobs
  const blobMaterial = new THREE.MeshStandardMaterial({ roughness: 0.45, envMapIntensity: 0.6 });
  const blobs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), blobMaterial, BLOBS);
  blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  blobs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  blobs.frustumCulled = false;
  blobs.count = 0;
  // x y z vx vy vz size life age gravity drag colour | floor
  const B = 13;
  const blob = new Float32Array(BLOBS * B);
  let nextBlob = 0;

  // ---- stickers
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  drawAtlas(ctx);
  const atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  if (document.fonts?.load) {
    document.fonts.load('64px Chango').then((f) => { if (f.length) { drawAtlas(ctx); atlas.needsUpdate = true; } }).catch(() => {});
  }
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const buffer = (n) => new THREE.InstancedBufferAttribute(new Float32Array(STICKERS * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPos = buffer(4); // xyz, mode
  const iShape = buffer(4); // width, height, turn, cell
  const iTint = buffer(4);
  const iAxis = buffer(3);
  quad.setAttribute('iPos', iPos);
  quad.setAttribute('iShape', iShape);
  quad.setAttribute('iTint', iTint);
  quad.setAttribute('iAxis', iAxis);
  quad.instanceCount = 0;
  const stickers = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { map: { value: atlas } },
    vertexShader: /* glsl */ `
      attribute vec4 iPos; attribute vec4 iShape; attribute vec4 iTint; attribute vec3 iAxis;
      varying vec2 vUv; varying vec4 vTint;
      void main() {
        float cs = cos(iShape.z), sn = sin(iShape.z);
        vec2 q = position.xy * iShape.xy;
        q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
        vec4 mv;
        if (iPos.w < 0.5) {
          mv = viewMatrix * vec4(iPos.xyz, 1.0);
          mv.xy += q;
          // Comic stickers sit just in front of the socks they describe.
          if (iShape.w < 0.5 || iShape.w > 4.5) mv.xyz *= 1.0 - 1.6 / max(4.0, -mv.z);
        } else if (iPos.w < 1.5) {
          mv = viewMatrix * vec4(iPos.xyz + vec3(q.x, 0.0, -q.y), 1.0);
        } else {
          mv = viewMatrix * vec4(iPos.xyz, 1.0);
          vec3 a = (viewMatrix * vec4(iAxis, 0.0)).xyz;
          vec3 side = normalize(cross(a, normalize(mv.xyz)));
          mv.xyz += a * position.x * iShape.x + side * position.y * iShape.y;
        }
        float col = mod(iShape.w, 4.0);
        float row = floor(iShape.w / 4.0);
        vUv = (vec2(col, 3.0 - row) + 0.5 + position.xy * 0.99) / 4.0;
        vTint = iTint;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying vec2 vUv; varying vec4 vTint;
      void main() {
        vec4 t = texture2D(map, vUv);
        gl_FragColor = vec4(t.rgb * vTint.rgb, t.a * vTint.a);
        if (gl_FragColor.a < 0.01) discard;
        #include <colorspace_fragment>
      }`,
  }));
  stickers.frustumCulled = false;
  stickers.renderOrder = 5;
  scene.add(blobs, stickers);
  // x y z vx vy vz size stretch turn spin life age cell mode r g b ax ay az pop gravity
  const S = 22;
  const stick = new Float32Array(STICKERS * S);
  let nextStick = 0;

  const WHITE = new THREE.Color('#ffffff');
  const AQUA = new THREE.Color('#a8ecec');
  const DUST = new THREE.Color('#e3efec');
  const CREAM = new THREE.Color('#fff3c4');
  const GOLD = new THREE.Color('#ffd23f');
  const TEAM = TEAMS.map((t) => new THREE.Color(t.color));
  const TINTS = [WHITE, AQUA, DUST, CREAM];

  function addBlob(x, y, z, vx, vy, vz, size, life, gravity, drag, tint, floor) {
    const k = nextBlob * B;
    nextBlob = (nextBlob + 1) % BLOBS;
    blob[k] = x; blob[k + 1] = y; blob[k + 2] = z;
    blob[k + 3] = vx; blob[k + 4] = vy; blob[k + 5] = vz;
    blob[k + 6] = size; blob[k + 7] = life; blob[k + 8] = 0;
    blob[k + 9] = gravity; blob[k + 10] = drag; blob[k + 11] = tint; blob[k + 12] = floor;
  }

  function addSticker(cell, mode, x, y, z, size, life, tint, pop) {
    const k = nextStick * S;
    nextStick = (nextStick + 1) % STICKERS;
    stick.fill(0, k, k + S);
    stick[k] = x; stick[k + 1] = y; stick[k + 2] = z;
    stick[k + 6] = size; stick[k + 7] = 1; stick[k + 10] = life;
    stick[k + 12] = cell; stick[k + 13] = mode;
    stick[k + 14] = tint.r; stick[k + 15] = tint.g; stick[k + 16] = tint.b;
    stick[k + 20] = pop; // 0 = hold then shrink, 1 = grow and fade, 2 = drift
    return k;
  }

  function sudsBurst(x, y, z, n, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
      const s = speed * rand(0.5, 1);
      addBlob(x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2, Math.cos(a) * s, rand(1.5, 4.2), Math.sin(a) * s, size * rand(0.5, 1), rand(0.35, 0.65), 9, 3.5, i % 3 ? 0 : 1, -99);
    }
  }

  function dustRing(x, z, n, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
      addBlob(x + Math.cos(a) * 0.45, 0.12, z + Math.sin(a) * 0.45, Math.cos(a) * speed, rand(0.4, 1.1), Math.sin(a) * speed, size * rand(0.6, 1), rand(0.3, 0.5), 0, 5, 2, 0);
    }
  }

  function hitStars(x, y, z, n, speed, tint) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
      const k = addSticker(CELLS.star, FACE, x, y, z, rand(0.4, 0.75), rand(0.4, 0.65), i % 2 ? tint : GOLD, 0);
      stick[k + 3] = Math.cos(a) * speed; stick[k + 4] = rand(2, 6); stick[k + 5] = Math.sin(a) * speed;
      stick[k + 8] = rand(0, 6); stick[k + 9] = rand(-9, 9); stick[k + 21] = 13;
    }
  }

  let wordWait = 0;
  function word(cell, x, y, z, size) {
    // Words are a treat. Two on the screen at once is a mess.
    if (wordWait > 0) return;
    wordWait = 0.9;
    const k = addSticker(cell, FACE, x, y, z, size, 0.72, WHITE, 0);
    stick[k + 4] = 0.8;
    stick[k + 8] = rand(-0.12, 0.12);
  }

  function ripple(x, z, size, life) {
    addSticker(CELLS.ring, FLAT, x, WATER_Y + 0.06, z, size, life, WHITE, 1);
  }

  function splash(x, z, power) {
    const r = Math.hypot(x, z);
    if (r > 17) { x *= 17 / r; z *= 17 / r; }
    const column = Math.round(6 + 11 * power);
    for (let i = 0; i < column; i++) {
      const up = i / column;
      addBlob(x + rand(-0.3, 0.3), WATER_Y + 0.1, z + rand(-0.3, 0.3), rand(-0.9, 0.9), (4 + 9.5 * up) * (0.55 + 0.5 * power), rand(-0.9, 0.9), (0.75 - 0.42 * up) * power, 1.5, 17, 0.3, i % 3 ? 0 : 1, WATER_Y - 0.4);
    }
    const crown = Math.round(7 + 9 * power);
    for (let i = 0; i < crown; i++) {
      const a = (i / crown) * Math.PI * 2;
      const s = rand(2.6, 4.4) * power;
      addBlob(x + Math.cos(a) * 0.6 * power, WATER_Y + 0.1, z + Math.sin(a) * 0.6 * power, Math.cos(a) * s, rand(4, 6.8) * power, Math.sin(a) * s, rand(0.16, 0.42) * power, 1.4, 16, 0.2, i % 2, WATER_Y - 0.4);
    }
    ripple(x, z, 5.5 * power, 0.9);
    ripple(x, z, 9 * power, 1.4);
    for (let i = 0; i < 6 * power; i++) bubble(x + rand(-1.4, 1.4), WATER_Y + rand(0.3, 1.5), z + rand(-1.4, 1.4), rand(0.25, 0.6), rand(1.4, 2.6), rand(1.4, 3));
  }

  function bubble(x, y, z, size, life, rise) {
    const k = addSticker(CELLS.bubble, FACE, x, y, z, size, life, WHITE, 2);
    stick[k + 3] = rand(-0.4, 0.4); stick[k + 4] = rise; stick[k + 5] = rand(-0.4, 0.4);
    stick[k + 8] = rand(-0.3, 0.3);
  }

  // Bubbles that are always about. They keep off the platform so that they never hide a sock.
  const ambient = Array.from({ length: AMBIENT }, (_, i) => ({ a: i * 2.4, r: 11.8 + ((i * 7) % 10) * 0.62, y: (i * 0.61) % 1, s: 0.28 + ((i * 5) % 7) * 0.075, v: 0.05 + ((i * 3) % 5) * 0.012 }));

  let clock = 0;
  let lastTime = 0;
  let pieces = [];
  let pieceArena = null;
  const lastY = new Float32Array(4);
  const stride = new Float32Array(4);
  const streakWait = new Float32Array(4);
  let crumb = 0;

  function react(e, view) {
    const b = e.seat != null ? view.bodies[e.seat] : null;
    const x = e.x ?? b?.x ?? 0;
    const z = e.z ?? b?.z ?? 0;
    const p = Math.min(1.4, Math.max(0.5, (e.power ?? 8) / 11));
    const tint = e.by != null ? TEAM[e.by < 2 ? 0 : 1] : GOLD;
    switch (e.type) {
      case 'slam':
      case 'clothesline':
      case 'bonk': {
        const k = addSticker(CELLS.burst, FACE, x, 1, z, 2.4 * p, 0.2, e.type === 'bonk' ? CREAM : GOLD, 0);
        stick[k + 8] = rand(0, 6);
        hitStars(x, 1, z, Math.round(4 + 4 * p), 5.5 * p, tint);
        sudsBurst(x, 0.5, z, Math.round(5 + 4 * p), 5 * p, 0.32);
        if (e.type === 'bonk') word(CELLS.bonk, x, 3.7, z, 1.9);
        else if ((e.power ?? 0) > 9.5) word(e.type === 'slam' ? (e.power > 14 ? CELLS.thud : CELLS.pow) : CELLS.twang, x, 3.9, z, 1.7 + p * 0.5);
        break;
      }
      case 'bump':
        hitStars(x, 0.9, z, 2, 3, CREAM);
        sudsBurst(x, 0.5, z, 3, 2.5, 0.2);
        break;
      case 'land':
        dustRing(x, z, 9, 3.2, 0.26 * p + 0.08);
        break;
      case 'pull':
        dustRing(x, z, 7, 2.6, 0.2);
        break;
      case 'dangle': {
        const r = Math.hypot(x, z) || 1;
        for (let i = 0; i < 7; i++) addBlob(x, 0, z, (x / r) * rand(0.5, 3) + rand(-1.5, 1.5), rand(0.5, 3), (z / r) * rand(0.5, 3) + rand(-1.5, 1.5), rand(0.1, 0.22), 0.8, 12, 0.5, 0, -99);
        break;
      }
      case 'rescue':
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const k = addSticker(CELLS.sparkle, FACE, x + Math.cos(a) * 0.5, 0.9, z + Math.sin(a) * 0.5, rand(0.35, 0.8), rand(0.5, 0.95), i % 3 ? GOLD : TEAM[b ? b.team : 0], 0);
          stick[k + 3] = Math.cos(a) * rand(1.2, 3); stick[k + 4] = rand(1.5, 4.5); stick[k + 5] = Math.sin(a) * rand(1.2, 3); stick[k + 21] = 4;
        }
        for (let i = 0; i < 4; i++) bubble(x + rand(-0.6, 0.6), 0.6, z + rand(-0.6, 0.6), rand(0.25, 0.5), rand(0.9, 1.5), rand(1, 2));
        break;
      default:
    }
  }

  function socks(view, dt) {
    for (const b of view.bodies) {
      const speed = Math.hypot(b.vx, b.vz);
      const i = b.id;
      if (b.y <= WATER_Y && lastY[i] > WATER_Y) {
        splash(b.x, b.z, 1.15);
        word(CELLS.splosh, b.x, WATER_Y + 6.2, b.z, 2.2);
      }
      lastY[i] = b.y;
      if (b.state === 'fall' || b.state === 'dangle') continue;
      const grounded = b.y < 0.05;
      if (grounded && speed > 2.6) {
        stride[i] += speed * dt * (b.bracing || b.state === 'tumble' ? 1.8 : 1);
        if (stride[i] > 1.05) {
          stride[i] = 0;
          for (let n = 0; n < 2; n++) addBlob(b.x - (b.vx / speed) * 0.45 + rand(-0.2, 0.2), 0.1, b.z - (b.vz / speed) * 0.45 + rand(-0.2, 0.2), -b.vx * 0.08, rand(0.5, 1), -b.vz * 0.08, rand(0.09, 0.18), 0.42, 0, 3, view.arena.id === 'soap' ? 0 : 2, 0);
          if (view.arena.id === 'soap' && Math.random() < 0.3) bubble(b.x, 0.2, b.z, rand(0.15, 0.32), 0.8, 1.2);
        }
      }
      streakWait[i] -= dt;
      if (speed > BODY.launchSpeed && streakWait[i] <= 0) {
        streakWait[i] = 0.022;
        const ux = b.vx / speed;
        const uz = b.vz / speed;
        const off = rand(-0.55, 0.55);
        const len = Math.min(3.4, speed * 0.19);
        const k = addSticker(CELLS.streak, ALONG, b.x - ux * (0.5 + len / 2) - uz * off, b.y + rand(0.25, 1.4), b.z - uz * (0.5 + len / 2) + ux * off, len, 0.2, Math.random() < 0.6 ? TEAM[b.team] : WHITE, 1);
        stick[k + 7] = rand(0.07, 0.13);
        stick[k + 17] = ux; stick[k + 19] = uz;
        stick[k + 3] = b.vx * 0.25; stick[k + 5] = b.vz * 0.25;
      }
    }
    // A line at full stretch throws off drops.
    for (const r of view.ropes) {
      if (r.stretch > 1.1 && Math.random() < dt * 22) {
        const n = r.nodes[Math.floor(Math.random() * r.nodes.length)] ?? null;
        if (n) addBlob(n.x, 0.8, n.z, rand(-1, 1), rand(0.5, 2.5), rand(-1, 1), rand(0.05, 0.1), 0.6, 12, 0.5, 1, 0);
      }
    }
  }

  function rings(view, dt) {
    const { arena, time } = view;
    if (pieceArena !== arena.id) {
      pieceArena = arena.id;
      pieces = platformPieces(arena.id);
    }
    if (time > lastTime && time - lastTime < 0.25) {
      for (const p of pieces) if (p.hitAt > lastTime && p.hitAt <= time) splash(p.hitX, p.hitZ, 0.6 + p.size * 0.16);
    }
    // Suds are shaken out of the seam while a ring rattles.
    if (arena.nextRadius != null) {
      crumb += dt;
      while (crumb > 0.035) {
        crumb -= 0.035;
        const a = Math.random() * Math.PI * 2;
        const edge = Math.random() < 0.5 ? arena.radius : Math.max(0.3, arena.nextRadius);
        addBlob(Math.cos(a) * edge, 0.05, Math.sin(a) * edge, Math.cos(a) * rand(0, 1.6), rand(1, 3.4), Math.sin(a) * rand(0, 1.6), rand(0.07, 0.17), 0.7, 12, 0.6, 0, -99);
      }
    }
  }

  let q = 0;
  const put = (x, y, z, mode, w, h, turn, cell, r, g, b, a, ax, ay, az) => {
    iPos.array[q * 4] = x; iPos.array[q * 4 + 1] = y; iPos.array[q * 4 + 2] = z; iPos.array[q * 4 + 3] = mode;
    iShape.array[q * 4] = w; iShape.array[q * 4 + 1] = h; iShape.array[q * 4 + 2] = turn; iShape.array[q * 4 + 3] = cell;
    iTint.array[q * 4] = r; iTint.array[q * 4 + 1] = g; iTint.array[q * 4 + 2] = b; iTint.array[q * 4 + 3] = a;
    iAxis.array[q * 3] = ax; iAxis.array[q * 3 + 1] = ay; iAxis.array[q * 3 + 2] = az;
    q++;
  };

  function draw(dt) {
    const m = blobs.instanceMatrix.array;
    const col = blobs.instanceColor.array;
    let n = 0;
    for (let i = 0; i < BLOBS; i++) {
      const k = i * B;
      const life = blob[k + 7];
      if (life <= 0) continue;
      const age = (blob[k + 8] += dt);
      if (age >= life || blob[k + 1] < blob[k + 12] - 0.01) { blob[k + 7] = 0; continue; }
      const drag = Math.exp(-blob[k + 10] * dt);
      blob[k + 3] *= drag; blob[k + 5] *= drag;
      blob[k + 4] -= blob[k + 9] * dt;
      blob[k] += blob[k + 3] * dt; blob[k + 1] += blob[k + 4] * dt; blob[k + 2] += blob[k + 5] * dt;
      const u = age / life;
      const s = blob[k + 6] * Math.min(1, 0.45 + u * 5) * (u > 0.45 ? 1 - ((u - 0.45) / 0.55) ** 2 : 1);
      const o = n * 16;
      m.fill(0, o, o + 16);
      m[o] = m[o + 5] = m[o + 10] = s;
      m[o + 12] = blob[k]; m[o + 13] = blob[k + 1]; m[o + 14] = blob[k + 2]; m[o + 15] = 1;
      const t = TINTS[blob[k + 11]];
      col[n * 3] = t.r; col[n * 3 + 1] = t.g; col[n * 3 + 2] = t.b;
      n++;
    }
    blobs.count = n;
    blobs.visible = n > 0;
    blobs.instanceMatrix.needsUpdate = true;
    blobs.instanceColor.needsUpdate = true;

    q = 0;
    for (const f of ambient) {
      const u = (f.y + clock * f.v) % 1;
      const s = f.s * Math.min(1, u * 8, (1 - u) * 14) * 1.5;
      const a = f.a + clock * 0.03;
      put(Math.cos(a) * f.r + Math.sin(clock * 0.8 + f.a) * 0.4, WATER_Y + 0.4 + u * 9, Math.sin(a) * f.r, FACE, s, s, 0, CELLS.bubble, 1, 1, 1, 0.9, 0, 0, 0);
    }
    for (let i = 0; i < STICKERS && q < STICKERS; i++) {
      const k = i * S;
      const life = stick[k + 10];
      if (life <= 0) continue;
      const age = (stick[k + 11] += dt);
      if (age >= life) { stick[k + 10] = 0; continue; }
      const u = age / life;
      stick[k + 4] -= stick[k + 21] * dt;
      stick[k] += stick[k + 3] * dt; stick[k + 1] += stick[k + 4] * dt; stick[k + 2] += stick[k + 5] * dt;
      stick[k + 8] += stick[k + 9] * dt;
      let size = stick[k + 6];
      let alpha = 1;
      const pop = stick[k + 20];
      if (pop === 0) {
        // Snap in with an overshoot, hold, then shrink away.
        const g = Math.min(1, age / 0.09);
        size *= g < 1 ? 0.3 + 0.9 * g : 1 + 0.2 * Math.max(0, 1 - (age - 0.09) / 0.08);
        if (u > 0.72) size *= 1 - ((u - 0.72) / 0.28) ** 2;
      } else if (pop === 1) {
        if (stick[k + 13] === FLAT) size *= 0.15 + 0.85 * (1 - (1 - u) ** 2);
        alpha = (1 - u) ** 1.3;
      } else size *= Math.min(1, u * 9) * (u > 0.93 ? 1.25 : 1);
      put(stick[k], stick[k + 1], stick[k + 2], stick[k + 13], size, stick[k + 13] === ALONG ? stick[k + 7] : size, stick[k + 8], stick[k + 12], stick[k + 14], stick[k + 15], stick[k + 16], alpha, stick[k + 17], stick[k + 18], stick[k + 19]);
    }
    quad.instanceCount = q;
    iPos.needsUpdate = iShape.needsUpdate = iTint.needsUpdate = iAxis.needsUpdate = true;
  }

  return {
    update(view, events, dt) {
      clock += dt;
      wordWait -= dt;
      for (const e of events) react(e, view);
      if (dt > 0) {
        socks(view, dt);
        rings(view, dt);
      }
      lastTime = view.time;
      draw(dt);
    },
    reset() {
      blob.fill(0);
      stick.fill(0);
      stride.fill(0);
      streakWait.fill(0);
      // A clip may begin with a sock already under water. That is not a splash.
      lastY.fill(-999);
      wordWait = 0;
      crumb = 0;
      lastTime = Infinity;
    },
  };
}
