// A sock puppet with stage fright.
//
// Each sock is ONE skinned mesh (plus a hull drawn inside out for the ink
// outline), so the whole cast costs a dozen draw calls. Eyes, pupils, lids,
// stars and sweat are all bones in that mesh: hiding one means scaling it to 0.
// Nothing here is a canned animation. Targets are chosen from the body's state
// and springs do the acting.
//
// Local space: +x is where the sock faces, +y up, +z its right hand side.
import * as THREE from '../../vendor/three.module.min.js';
import { BODY, ROPE, TEAMS, teamOf } from '../config.js';
import { danglePoint, attachHeight } from './line.js';

const { sin, cos, abs, min, max, PI, exp, hypot, atan2, floor } = Math;
const clamp = (v, lo, hi) => min(hi, max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => atan2(sin(a), cos(a));

const YARN = { mustard: '#ffa51e', pink: '#ff8f9c', skin: '#ffb59a' };

// What makes each sock itself. Heights in metres, angles in radians.
const SPECS = [
  { // Lefty: tall, thin, thinks it is a gentleman.
    neck: 1.4, fat: 0.84, head: 0.98, snout: 1.06, eyes: [0.27, 0.27], eyeGap: 0.235, eyeUp: 0.47,
    brow: [0.19, 0.05], lidRest: 0.2, tempo: 1.0, accent: 'dark', toe: 'main', cuff: 'main',
  },
  { // Righty: squat, keen, dressed by its mother.
    neck: 0.9, fat: 1.16, head: 1.12, snout: 0.94, eyes: [0.29, 0.29], eyeGap: 0.31, eyeUp: 0.4,
    brow: [0.13, 0.055], lidRest: 0.0, tempo: 1.17, accent: 'dark', toe: 'dark', cuff: 'light',
  },
  { // Heel: a slab with one eyebrow, one bad eye and one tooth.
    neck: 0.96, fat: 1.2, head: 1.16, snout: 0.96, eyes: [0.34, 0.235], eyeGap: 0.275, eyeUp: 0.4,
    brow: [0.27, 0.075], lidRest: 0.32, tempo: 0.92, accent: 'dark', toe: 'dark', cuff: 'light',
  },
  { // Toe: tall, nervous, has a hole in it.
    neck: 1.42, fat: 0.82, head: 0.97, snout: 1.04, eyes: [0.3, 0.3], eyeGap: 0.25, eyeUp: 0.48,
    brow: [0.15, 0.045], lidRest: 0.0, tempo: 1.09, accent: 'light', toe: 'light', cuff: 'dark',
  },
];

// ---------------------------------------------------------------- bones

const BONES = [
  'spine0', 'spine1', 'spine2', 'head', 'jaw', 'tongue',
  'armL0', 'armL1', 'armL2', 'armL3', 'armR0', 'armR1', 'armR2', 'armR3', 'handL', 'handR',
  'legL0', 'legL1', 'legL2', 'legR0', 'legR1', 'legR2', 'footL', 'footR',
  'eyeL', 'eyeR', 'pupilL', 'pupilR', 'swirlL', 'swirlR', 'lidL', 'lidR', 'browL', 'browR',
  'cheekL', 'cheekR', 'hat', 'bow',
  'star0', 'star1', 'star2', 'star3', 'star4', 'drop0', 'drop1', 'drop2', 'drop3',
];
const B = Object.fromEntries(BONES.map((name, i) => [name, i]));
const HIP = 0.34;

// ---------------------------------------------------------------- texture atlas

const ATLAS = 1024;
const BODY_H = 736;
const COLS = 52;
const ROWS = 42;
const TILE = 128;
const TILES = ['limb', 'mitt', 'shoe', 'lining', 'tongue', 'white', 'black', 'swirl',
  'lid', 'brow', 'cheek', 'star', 'drop', 'rope', 'accA', 'accB'];
const KNITTED = new Set(['limb', 'mitt', 'shoe', 'lid', 'brow', 'cheek', 'accA', 'rope']);
function tileUV(name, u, v, out) {
  const i = TILES.indexOf(name);
  out[0] = ((i % 8) * TILE + 10 + clamp(u, 0, 1) * (TILE - 20)) / ATLAS;
  out[1] = (BODY_H + 16 + floor(i / 8) * TILE + 10 + clamp(v, 0, 1) * (TILE - 20)) / ATLAS;
  return out;
}

const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// Things seen small and round want finer wool, or they look like brains.
const gauge = (name) => (name === 'lid' || name === 'cheek' ? 16 : 10);

// One knit stitch is a V: two fat strokes leaning together.
function stitch(g, x, y, w, h, colour) {
  g.fillStyle = colour;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(x + w * (0.5 + side * 0.24), y + h * 0.5, w * 0.23, h * 0.66, side * 0.42, 0, PI * 2);
    g.fill();
  }
}

function shade(hex, k) {
  if (hex[0] !== '#') return hex;
  const c = parseInt(hex.slice(1), 16);
  const f = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
  return `rgb(${f(c >> 16)},${f((c >> 8) & 255)},${f(c & 255)})`;
}

// Where the heel sits along the sock, as a fraction of the way from cuff to toe.
const HEEL_V = 0.565;

function bodyColour(seat, col, row) {
  const team = TEAMS[teamOf(seat)];
  const spec = SPECS[seat];
  const tone = { main: team.color, light: team.light, dark: team.dark };
  const v = (row + 0.5) / ROWS;
  const a = (col + 0.5) / COLS; // 0.25 is the back and crown, 0.75 the chest and chin
  if (row === 0) return shade(team.dark, -0.55); // the dark up inside the sock
  if (v < 0.15) return row === 4 ? tone[spec.cuff === 'main' ? 'light' : 'main'] : tone[spec.cuff];
  if (v > 0.865) return tone[spec.toe];
  if (hypot((v - HEEL_V) / 0.1, (a - 0.25) / 0.17) < 1) return tone[spec.accent];
  if (teamOf(seat) === 0) {
    // Lefty wears narrow hoops and Righty broad ones.
    const period = seat === 0 ? 4 : 6;
    return row % period < period / 2 ? tone.main : tone.light;
  }
  return tone.main;
}

// Dots are clipped to true circles: knitted square by square they turn to mush.
function dots(seat, fn) {
  const w = ATLAS / COLS;
  const h = BODY_H / ROWS;
  const [across, stepY, r] = seat === 2 ? [5, 6.6, 2.5] : [7, 4.7, 1.55];
  const squash = seat === 2 ? 0.92 : 0.7; // slim socks stretch their dots
  const sx = COLS / across;
  for (let line = 0; line < 9; line++) {
    const y = 8.4 + line * stepY;
    if (y > ROWS * 0.865 - r * 0.4) break;
    for (let i = -1; i <= across; i++) fn((i + (line & 1 ? 0.5 : 0)) * sx * w, y * h, r * w, r * h * squash);
  }
}

function tileColour(seat, name) {
  const team = TEAMS[teamOf(seat)];
  return {
    limb: teamOf(seat) ? team.color : team.color, mitt: team.light, shoe: team.dark, lining: '#5b1020', tongue: '#ff6f86',
    white: '#ffffff', black: '#17121c', swirl: '#ffffff', lid: teamOf(seat) ? '#2340c4' : '#ee4a2c', brow: '#2a1a24',
    cheek: YARN.pink, star: '#ffd83a', drop: '#58d5ff', rope: team.light,
    accA: seat === 1 ? team.color : YARN.mustard, accB: seat === 3 ? YARN.skin : '#fff4d6',
  }[name];
}

let normalAtlas = null;
// Every sock shares one normal map: they are all knitted on the same needles.
function getNormalAtlas() {
  if (normalAtlas) return normalAtlas;
  const c = makeCanvas(ATLAS, ATLAS);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080';
  g.fillRect(0, 0, ATLAS, ATLAS);
  const blob = (x, y, w, h) => {
    stitch(g, x, y, w, h, '#8a8a8a');
    stitch(g, x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.8, '#b4b4b4');
    stitch(g, x + w * 0.22, y + h * 0.2, w * 0.56, h * 0.6, '#d0d0d0');
  };
  g.fillStyle = '#404040';
  g.fillRect(0, 0, ATLAS, BODY_H);
  const w = ATLAS / COLS;
  const h = BODY_H / ROWS;
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) blob(q * w, r * h, w, h);
  TILES.forEach((name, i) => {
    if (!KNITTED.has(name)) return;
    const x0 = (i % 8) * TILE;
    const y0 = BODY_H + 16 + floor(i / 8) * TILE;
    g.fillStyle = '#404040';
    g.fillRect(x0, y0, TILE, TILE);
    const n = gauge(name);
    const d = TILE / n;
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) blob(x0 + q * d, y0 + r * d, d, d);
  });
  const src = g.getImageData(0, 0, ATLAS, ATLAS);
  const height = new Uint8Array(ATLAS * ATLAS);
  for (let i = 0; i < height.length; i++) height[i] = src.data[i * 4];
  for (let y = 0; y < ATLAS; y++) {
    const up = max(0, y - 1) * ATLAS;
    const dn = min(ATLAS - 1, y + 1) * ATLAS;
    for (let x = 0; x < ATLAS; x++) {
      const dx = (height[y * ATLAS + min(ATLAS - 1, x + 1)] - height[y * ATLAS + max(0, x - 1)]) / 90;
      const dy = (height[dn + x] - height[up + x]) / 90;
      const k = 127 / hypot(dx, dy, 1);
      const o = (y * ATLAS + x) * 4;
      src.data[o] = 128 - dx * k;
      src.data[o + 1] = 128 - dy * k;
      src.data[o + 2] = 128 + k;
    }
  }
  g.putImageData(src, 0, 0);
  normalAtlas = new THREE.CanvasTexture(c);
  normalAtlas.flipY = false;
  normalAtlas.anisotropy = 4;
  return normalAtlas;
}

function paintAtlas(seat) {
  const c = makeCanvas(ATLAS, ATLAS);
  const g = c.getContext('2d');
  const w = ATLAS / COLS;
  const h = BODY_H / ROWS;
  let salt = seat * 77 + 5;
  const noise = () => ((salt = (salt * 16807) % 2147483647) / 2147483647 - 0.5) * 0.09;
  const knit = (pick) => {
    for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) {
      const colour = pick(q, r);
      if (!colour) continue;
      // The gaps between stitches are the same yarn in shadow.
      g.fillStyle = shade(colour, -0.2);
      g.fillRect(q * w - 0.5, r * h - 0.5, w + 1, h + 1);
      // Ribbing: every other pair of columns sinks.
      const rib = r / ROWS < 0.15 && q % 4 > 1 ? -0.2 : 0;
      stitch(g, q * w, r * h, w, h, shade(colour, rib + noise()));
    }
  };
  knit((q, r) => bodyColour(seat, q, r));
  if (teamOf(seat) === 1) {
    const { color, light } = TEAMS[1];
    g.save();
    g.beginPath();
    dots(seat, (x, y, rx, ry) => {
      g.moveTo(x + rx, y);
      g.ellipse(x, y, rx, ry, 0, 0, PI * 2);
    });
    g.clip();
    knit((q, r) => (bodyColour(seat, q, r) === color ? light : null));
    g.restore();
  }
  TILES.forEach((name, i) => {
    const x0 = (i % 8) * TILE;
    const y0 = BODY_H + 16 + floor(i / 8) * TILE;
    const colour = tileColour(seat, name);
    g.fillStyle = KNITTED.has(name) ? shade(colour, -0.18) : colour;
    g.fillRect(x0, y0, TILE, TILE);
    if (KNITTED.has(name)) {
      const n = gauge(name);
      const d = TILE / n;
      for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) stitch(g, x0 + q * d, y0 + r * d, d, d, shade(colour, noise()));
    }
    if (name === 'swirl') {
      g.save();
      g.translate(x0 + TILE / 2, y0 + TILE / 2);
      g.strokeStyle = '#17121c';
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.beginPath();
      for (let k = 0; k <= 90; k++) {
        const t = k / 90;
        const a = t * PI * 5;
        g.lineTo(cos(a) * t * 50, sin(a) * t * 50);
      }
      g.stroke();
      g.restore();
    }
    if (name === 'tongue') {
      g.fillStyle = '#d94a66';
      g.fillRect(x0 + TILE * 0.47, y0, TILE * 0.06, TILE);
    }
  });
  if (seat === 2) patch(g, 0.25 * ATLAS, 0.8 * BODY_H, 190, 104);

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// A darned patch: a square of the wrong wool held on by enormous stitches.
function patch(g, cx, cy, w, h) {
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.09);
  g.fillStyle = '#e29a12';
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = YARN.mustard;
  for (let y = -h / 2 + 3; y < h / 2 - 4; y += 13) for (let x = -w / 2 + 3; x < w / 2 - 4; x += 18) g.fillRect(x + ((y / 13) & 1) * 4, y, 13, 9);
  g.strokeStyle = '#2a1a24';
  g.lineWidth = 7;
  g.lineCap = 'round';
  const tick = (x, y, dx, dy) => {
    g.beginPath();
    g.moveTo(x - dx, y - dy);
    g.lineTo(x + dx, y + dy);
    g.stroke();
  };
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / 5;
    tick(x, -h / 2, 0, 10);
    tick(x, h / 2, 0, 10);
  }
  for (let i = 0; i < 3; i++) {
    const y = -h / 2 + (h * (i + 0.5)) / 3;
    tick(-w / 2, y, 10, 0);
    tick(w / 2, y, 10, 0);
  }
  g.restore();
}

// ---------------------------------------------------------------- geometry

// Collects parts into one skinned geometry.
function createBuilder() {
  const pos = [];
  const nor = [];
  const uv = [];
  const si = [];
  const sw = [];
  const fin = []; // x: glossiness, y: ink outline width
  const index = [];
  const inked = []; // the outline and the shadow skip whatever has no outline

  function push(geo, { uvs, bones, weights, gloss = 0, ink = 1, flip = false }) {
    const base = pos.length / 3;
    const p = geo.positions;
    const n = p.length / 3;
    const normals = new Float32Array(p.length);
    // Weld by place, so that seams and poles shade smoothly.
    const key = new Map();
    const id = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(p[i * 3] * 2000)},${Math.round(p[i * 3 + 1] * 2000)},${Math.round(p[i * 3 + 2] * 2000)}`;
      if (!key.has(k)) key.set(k, i);
      id[i] = key.get(k);
    }
    for (let t = 0; t < geo.index.length; t += 3) {
      const a = geo.index[t] * 3;
      const b = geo.index[t + (flip ? 2 : 1)] * 3;
      const c = geo.index[t + (flip ? 1 : 2)] * 3;
      index.push(base + a / 3, base + b / 3, base + c / 3);
      if (ink > 0) inked.push(base + a / 3, base + b / 3, base + c / 3);
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a / 3, b / 3, c / 3]) {
        const o = id[q] * 3;
        normals[o] += nx;
        normals[o + 1] += ny;
        normals[o + 2] += nz;
      }
    }
    for (let i = 0; i < n; i++) {
      const o = id[i] * 3;
      const l = hypot(normals[o], normals[o + 1], normals[o + 2]) || 1;
      pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      nor.push(normals[o] / l, normals[o + 1] / l, normals[o + 2] / l);
      uv.push(uvs[i * 2], uvs[i * 2 + 1]);
      for (let k = 0; k < 4; k++) {
        si.push(bones.length > 4 ? bones[i * 4 + k] : bones[k] ?? 0);
        sw.push(weights ? weights[i * 4 + k] : k ? 0 : 1);
      }
      fin.push(gloss, ink);
    }
  }

  return {
    push,
    /** A rigid part: a stock geometry, bent by a matrix, stuck to one bone. */
    part(geometry, bone, tile, { m, gloss, ink, flatUV } = {}) {
      if (m) geometry.applyMatrix4(m);
      const src = geometry.attributes.uv;
      const uvs = [];
      const t = [0, 0];
      const count = geometry.attributes.position.count;
      for (let i = 0; i < count; i++) {
        tileUV(tile, src && !flatUV ? src.getX(i) : 0.5, src && !flatUV ? src.getY(i) : 0.5, t);
        uvs.push(t[0], t[1]);
      }
      const idx = geometry.index ? geometry.index.array : Array.from({ length: count }, (_, i) => i);
      push({ positions: geometry.attributes.position.array, index: idx }, { uvs, bones: [bone, 0, 0, 0], gloss, ink });
      geometry.dispose();
    },
    /** A tube one unit long up +y, to be bent along a curve by a run of bones. */
    noodle(first, count, tile, r0, r1, rings, sides) {
      const positions = [];
      const uvs = [];
      const bones = [];
      const weights = [];
      const idx = [];
      const t = [0, 0];
      for (let i = 0; i <= rings; i++) {
        const f = i / rings;
        const k = min(count - 2, floor(f * (count - 1)));
        const w = f * (count - 1) - k;
        for (let j = 0; j <= sides; j++) {
          const a = (j / sides) * PI * 2;
          const r = lerp(r0, r1, f);
          positions.push(cos(a) * r, f, -sin(a) * r);
          tileUV(tile, j / sides, f, t);
          uvs.push(t[0], t[1]);
          bones.push(first + k, first + k + 1, 0, 0);
          weights.push(1 - w, w, 0, 0);
          if (i && j) {
            const q = i * (sides + 1) + j;
            idx.push(q - sides - 2, q - sides - 1, q, q - sides - 2, q, q - 1);
          }
        }
      }
      push({ positions, index: idx }, { uvs, bones, weights });
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      g.setAttribute('finish', new THREE.Float32BufferAttribute(fin, 2));
      g.setIndex(index);
      const outline = new THREE.BufferGeometry();
      for (const name in g.attributes) outline.setAttribute(name, g.attributes[name]);
      outline.setIndex(inked);
      return { geometry: g, outline };
    },
  };
}

const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

const MOUTH_Q = 9.75; // the corner of the mouth, in key rings
const SKIN_KEYS = 14;

// The sock itself, swept from the cuff, round the heel (the back of the head)
// to the toe (the snout). Columns: x, y, tangent angle, radius to the
// back/crown, radius to the chest/chin, radius to the side.
function skinKeys(spec) {
  const N = spec.neck;
  const f = spec.fat;
  const h = spec.head;
  const s = spec.snout * h;
  return [
    [0, 0.4, 90, 0.02, 0.02, 0.02],
    [0, 0.37, 90, 0.38 * f, 0.38 * f, 0.4 * f],
    [0, 0.26, 90, 0.47 * f, 0.47 * f, 0.5 * f],
    [0, 0.42, 90, 0.5 * f, 0.5 * f, 0.53 * f],
    [0, 0.57, 90, 0.48 * f, 0.48 * f, 0.51 * f],
    [0, 0.62, 90, 0.4 * f, 0.4 * f, 0.43 * f],
    [0, lerp(0.62, N, 0.36), 90, 0.38 * f, 0.4 * f, 0.41 * f],
    [0, lerp(0.62, N, 0.74), 88, 0.4 * f, 0.38 * f, 0.42 * f],
    [-0.02, N + 0.03, 70, 0.45 * lerp(f, h, 0.5), 0.36 * lerp(f, h, 0.5), 0.46 * lerp(f, h, 0.5)],
    [0.02 * h, N + 0.21 * h, 38, 0.5 * h, 0.35 * h, 0.53 * h],
    [0.2 * s, N + 0.28 * h, 10, 0.45 * h, 0.36 * h, 0.57 * h],
    [0.46 * s, N + 0.27 * h, 0, 0.37 * h, 0.35 * h, 0.56 * h],
    [0.72 * s, N + 0.25 * h, -3, 0.31 * h, 0.29 * h, 0.48 * h],
    [0.89 * s, N + 0.24 * h, -5, 0.2 * h, 0.2 * h, 0.33 * h],
    [0.96 * s, N + 0.235 * h, -5, 0.001, 0.001, 0.001],
  ];
}

function buildSkin(b, spec) {
  const keys = skinKeys(spec);
  const PER = [1, 1, 1, 1, 1, 2, 3, 3, 4, 4, 3, 2, 3, 3];
  const qs = [];
  PER.forEach((n, i) => {
    for (let k = 0; k < n; k++) qs.push(i + k / n);
  });
  qs.push(SKIN_KEYS);
  const at = (q) => {
    const i = min(SKIN_KEYS - 1, floor(q));
    const t = q - i;
    const row = (k) => keys[clamp(k, 0, SKIN_KEYS)];
    const out = [];
    for (let c = 0; c < 6; c++) {
      out.push(i < 5 ? lerp(row(i)[c], row(i + 1)[c], t) : catmull(row(i - 1)[c], row(i)[c], row(i + 1)[c], row(i + 2)[c], t));
    }
    // Round off the end of the toe: radius falls like a circle, not a cone.
    if (i === SKIN_KEYS - 1) {
      const k = Math.sqrt(max(0, 1 - t * t));
      for (let c = 3; c < 6; c++) out[c] = row(i)[c] * k;
    }
    return out;
  };
  const rings = qs.map(at);
  const dist = [0];
  for (let i = 1; i < rings.length; i++) {
    const p = rings[i];
    const o = rings[i - 1];
    // Measured along the crown, where the camera looks and stitches show.
    const step = qs[i] <= 2 ? 0 : hypot(p[0] - o[0], p[1] - o[1]) + (qs[i] > 13 ? 0.07 : 0);
    dist.push(dist[i - 1] + step * (qs[i] > 8 && qs[i] <= 10 ? 1.5 : 1));
  }
  const total = dist[dist.length - 1];

  const cut = (q) => (q < MOUTH_Q ? 0.34 : lerp(0.34, -0.16, smooth(MOUTH_Q, 13.5, q)));
  const point = (r, a, out) => {
    const th = (r[2] * PI) / 180;
    const c = cos(a);
    const s = sin(a);
    // A slightly squared section reads as stuffed cloth, not as a balloon.
    const n = Math.sign(s) * abs(s) ** 0.92 * (s > 0 ? r[3] : r[4]);
    const side = Math.sign(c) * abs(c) ** 0.92 * r[5];
    out.push(r[0] - sin(th) * n, r[1] + cos(th) * n, side);
  };
  const spineWeights = (r, q, jawW, bones, weights) => {
    const s = q >= 8.5 ? 3 : clamp(((r[1] - HIP) / (spec.neck - HIP)) * 3, 0, 3);
    const k = min(2, floor(s));
    const w = smooth(0, 1, s - k);
    bones.push(k, k + 1, B.jaw, 0);
    weights.push((1 - w) * (1 - jawW), w * (1 - jawW), jawW, 0);
  };
  const jawWeight = (q) => smooth(MOUTH_Q, MOUTH_Q + 1.3, q);

  const TOP = 13;
  const LOW = 9;
  for (const lower of [false, true]) {
    const n = lower ? LOW : TOP;
    const positions = [];
    const uvs = [];
    const bones = [];
    const weights = [];
    const idx = [];
    rings.forEach((r, i) => {
      const c = cut(qs[i]);
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        const a = lower ? lerp(PI - c, 2 * PI + c, t) : lerp(c, PI - c, t);
        point(r, a, positions);
        uvs.push(a / (PI * 2), (dist[i] / total) * (BODY_H - 3) / ATLAS + 0.001);
        spineWeights(r, qs[i], lower ? jawWeight(qs[i]) : 0, bones, weights);
        if (i && j) {
          const q = i * (n + 1) + j;
          idx.push(q - n - 2, q, q - n - 1, q - n - 2, q - 1, q);
        }
      }
    });
    b.push({ positions, index: idx }, { uvs, bones, weights });

    // The inside of the mouth: a hollow slung between the two lips.
    const pp = [];
    const pu = [];
    const pb = [];
    const pw = [];
    const pi = [];
    const M = 5;
    let row = 0;
    const t2 = [0, 0];
    rings.forEach((r, i) => {
      if (qs[i] < MOUTH_Q) return;
      const c = cut(qs[i]);
      const L = [];
      point(r, PI - c, L);
      point(r, c, L);
      // The roof bulges down to hide the undersides of the eyes, and fits the
      // hollow below it when the mouth is shut.
      const depth = lower ? -r[4] * 0.45 : -r[3] * 0.2;
      for (let j = 0; j <= M; j++) {
        const t = j / M;
        pp.push(lerp(L[0], L[3], t), lerp(L[1], L[4], t) + depth * sin(PI * t) ** 0.6, lerp(L[2], L[5], t));
        tileUV('lining', t, 0.5, t2);
        pu.push(t2[0], t2[1]);
        spineWeights(r, qs[i], lower ? jawWeight(qs[i]) : 0, pb, pw);
        if (row && j) {
          const q = row * (M + 1) + j;
          pi.push(q - M - 2, q - M - 1, q, q - M - 2, q, q - 1);
        }
      }
      row++;
    });
    b.push({ positions: pp, index: pi }, { uvs: pu, bones: pb, weights: pw, flip: !lower, ink: 0 });
  }
}

const M4 = () => new THREE.Matrix4();
const place = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => M4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// Part of a sphere of radius r, centred on the +x axis.
const cap = (r, angle, wide, tall) => new THREE.SphereGeometry(r, wide, tall, 0, PI * 2, 0, angle).applyMatrix4(place(0, 0, 0, 1, 1, 1, 0, 0, -PI / 2));
const disc = (r, angle, wide, tall) => {
  const g = cap(r, angle, wide, tall);
  const p = g.attributes.position;
  const k = 0.5 / (r * sin(angle));
  for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, 0.5 + p.getZ(i) * k, 0.5 - p.getY(i) * k);
  return g;
};

function buildGeometry(seat) {
  const spec = SPECS[seat];
  const b = createBuilder();
  buildSkin(b, spec);
  const N = spec.neck;
  const h = spec.head;
  const f = spec.fat;

  // The end of the washing line, tied round the middle like a dressing gown.
  const waist = 0.5 * f * 0.86;
  b.part(new THREE.TorusGeometry(waist, 0.055, 5, 16), 1, 'rope', { m: place(0, 0.72, 0, 1, 1, 1, PI / 2) });
  b.part(new THREE.SphereGeometry(0.095, 8, 6), 1, 'rope', { m: place(waist + 0.02, 0.72, 0.04, 1, 1.15, 1.2) });

  // Tongue, authored pointing along +x from its root.
  b.part(new THREE.SphereGeometry(1, 10, 6), B.tongue, 'tongue', { m: place(0.27, 0, 0, 0.32, 0.05, 0.2), gloss: 0.6, ink: 0.6 });

  for (const side of [-1, 1]) {
    const L = side < 0;
    b.noodle(L ? B.armL0 : B.armR0, 4, 'limb', 0.085, 0.07, 8, 6);
    b.noodle(L ? B.legL0 : B.legR0, 3, 'limb', 0.1, 0.085, 4, 6);
    const hand = L ? B.handL : B.handR;
    b.part(new THREE.SphereGeometry(1, 9, 6), hand, 'mitt', { m: place(0, 0.11, 0, 0.13, 0.18, 0.155) });
    b.part(new THREE.SphereGeometry(1, 6, 4), hand, 'mitt', { m: place(0.1, 0.08, -side * 0.07, 0.06, 0.11, 0.06, 0, 0, -0.6) });
    const foot = L ? B.footL : B.footR;
    b.part(new THREE.SphereGeometry(1, 9, 6), foot, 'shoe', { m: place(0.08, 0, 0, 0.25, 0.14, 0.165) });
    b.part(new THREE.SphereGeometry(1, 7, 4), foot, 'mitt', { m: place(0.22, 0.01, 0, 0.125, 0.115, 0.14) });

    // Eyes are unit spheres. Everything on them shares that scale.
    const eye = L ? B.eyeL : B.eyeR;
    b.part(new THREE.SphereGeometry(1, 14, 10), eye, 'white', { gloss: 1 });
    b.part(cap(1.055, 0.15, 8, 1), eye, 'white', { m: place(0, 0, 0, 1, 1, 1, 0, 0.42, 0.62), gloss: 1, ink: 0, flatUV: true });
    b.part(cap(1.02, 0.5, 14, 3), L ? B.pupilL : B.pupilR, 'black', { gloss: 1, ink: 0, flatUV: true });
    b.part(disc(1.03, 1.1, 14, 3), L ? B.swirlL : B.swirlR, 'swirl', { gloss: 1, ink: 0 });
    b.part(new THREE.SphereGeometry(1.08, 13, 5, 0, PI * 2, 0, PI * 0.53), L ? B.lidL : B.lidR, 'lid', { ink: 0.8 });

    const [bw, bt] = spec.brow;
    b.part(new THREE.CapsuleGeometry(bt, bw * 2, 2, 6), L ? B.browL : B.browR, 'brow', { m: place(0, 0, 0, 1, 1, 1, PI / 2), ink: 0.4 });
    b.part(new THREE.SphereGeometry(1, 9, 6), L ? B.cheekL : B.cheekR, 'cheek');
  }

  // Wardrobe.
  if (seat === 0) {
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.2, 0.05, 0.36, 4, 1);
      g.applyMatrix4(place(0, 0, 0, 1, 1, 1, 0, PI / 4));
      g.applyMatrix4(place(0, 0, side * 0.2, 0.55, 1, 1, side * PI / 2));
      b.part(g, B.bow, 'accA');
    }
    b.part(new THREE.SphereGeometry(0.095, 8, 6), B.bow, 'accA', { m: place(0.03, 0, 0) });
    // Three hairs, carefully combed.
    [[-0.1, 0.34, 0.24], [0, 0.44, 0.02], [0.1, 0.32, -0.22]].forEach(([z, len, tilt]) => {
      b.part(new THREE.CapsuleGeometry(0.045, len, 2, 6), B.hat, 'accA', { m: place(-0.03 - len * 0.12, len / 2, z - tilt * len * 0.2, 1, 1, 1, -tilt * 1.6, 0, 0.3) });
    });
  }
  if (seat === 1) {
    b.part(new THREE.SphereGeometry(0.42, 16, 6, 0, PI * 2, 0, PI * 0.5), B.hat, 'accA', { m: place(0, 0, 0, 1, 0.86, 1.05) });
    b.part(new THREE.TorusGeometry(0.42, 0.075, 6, 18), B.hat, 'mitt', { m: place(0, 0.02, 0, 1, 1, 1.05, PI / 2) });
    b.part(new THREE.IcosahedronGeometry(0.19, 1), B.bow, 'mitt', { m: place(0, 0.12, 0) });
  }
  if (seat === 2) {
    b.part(new THREE.BoxGeometry(0.07, 0.17, 0.14), B.jaw, 'accB', { m: place(0.83 * h * spec.snout, N + 0.27 * h, -0.17), gloss: 0.8, ink: 0.7 });
  }
  if (seat === 3) {
    // A big toe, out through the hole and enjoying the air.
    const x = 0.93 * h * spec.snout;
    b.part(new THREE.SphereGeometry(1, 12, 8), B.head, 'accB', { m: place(x + 0.02, N + 0.36 * h, 0, 0.21, 0.165, 0.175, 0, 0, 0.35), gloss: 0.25 });
    b.part(new THREE.SphereGeometry(1, 8, 5), B.head, 'mitt', { m: place(x + 0.13, N + 0.36 * h + 0.13, 0, 0.09, 0.05, 0.1, 0, 0, -0.35), gloss: 0.8, ink: 0.5, flatUV: true });
    b.part(new THREE.TorusGeometry(0.175, 0.045, 5, 14), B.head, 'shoe', { m: place(x - 0.06, N + 0.335 * h, 0, 1, 1, 1, 0, PI / 2, 0.35), ink: 0.6 });
    // One thread working loose from the crown.
    const curve = new THREE.CatmullRomCurve3([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => new THREE.Vector3(sin(i * 1.9) * 0.02 * i, i * 0.055, cos(i * 1.9) * 0.02 * i)));
    b.part(new THREE.TubeGeometry(curve, 18, 0.036, 4), B.hat, 'mitt');
  }

  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.085 : 0.19;
    star.lineTo(sin((i / 10) * PI * 2) * r, cos((i / 10) * PI * 2) * r);
  }
  for (let i = 0; i < 5; i++) b.part(new THREE.ExtrudeGeometry(star, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035), B.star0 + i, 'star', { gloss: 0.5, flatUV: true });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.SphereGeometry(0.075, 6, 4);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) if (p.getY(k) > 0.02) p.setXYZ(k, p.getX(k) * 0.7, p.getY(k) * 2.1, p.getZ(k) * 0.7);
    b.part(g, B.drop0 + i, 'drop', { gloss: 1, flatUV: true });
  }
  return b.build();
}

// ---------------------------------------------------------------- materials

function createMaterials(seat) {
  const yarn = new THREE.MeshStandardMaterial({
    map: paintAtlas(seat), normalMap: getNormalAtlas(), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.92, metalness: 0, emissive: '#ff2a12', emissiveIntensity: 0,
  });
  yarn.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 finish;\nvarying float vGloss;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = finish.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16, vGloss);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= 1.0 - step(0.9, vGloss);')
      // Wool has a halo of loose fibres that catches the light at the edges.
      // The eyes get a lift instead, so they stay the brightest thing in frame.
      .replace('#include <opaque_fragment>', `
        float fuzz = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.6);
        outgoingLight += diffuseColor.rgb * mix(fuzz * 0.55, 0.16, vGloss);
        #include <opaque_fragment>`);
  };
  yarn.customProgramCacheKey = () => 'tether-yarn';

  const ink = new THREE.MeshBasicMaterial({ color: teamOf(seat) ? '#0b1450' : '#5a0f12', side: THREE.BackSide, shadowSide: THREE.BackSide });
  ink.onBeforeCompile = (s) => {
    // Grown before skinning, so a part hidden by scaling to 0 loses its outline
    // too. Wider with distance: the line keeps its weight on screen.
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 finish;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float inkFar = length((modelViewMatrix * vec4(0.0, 1.0, 0.0, 1.0)).xyz);
        vec3 inkScale = vec3(length(boneMatX[0].xyz), length(boneMatX[1].xyz), length(boneMatX[2].xyz));
        transformed += normal * finish.y * clamp(0.008 + inkFar * 0.0016, 0.012, 0.05) / max(inkScale, vec3(0.05));`);
  };
  ink.customProgramCacheKey = () => 'tether-ink';
  return { yarn, ink };
}

// ---------------------------------------------------------------- springs

// Backward Euler, so it cannot blow up whatever dt it is handed.
class Spring {
  constructor(k, c, x = 0) {
    this.k = k;
    this.c = c;
    this.rest = x;
    this.x = x;
    this.v = 0;
    this.to = x;
  }
  step(dt) {
    this.v = (this.v + dt * this.k * (this.to - this.x)) / (1 + dt * this.c + dt * dt * this.k);
    this.x += this.v * dt;
  }
  reset(x = this.rest) {
    this.x = x;
    this.to = x;
    this.v = 0;
  }
}

const NO_CTX = {};

export function createSock(seat) {
  const spec = SPECS[seat];
  const { geometry, outline } = buildGeometry(seat);
  const { yarn, ink } = createMaterials(seat);
  const group = new THREE.Group();

  // The bones never enter the scene graph. Their matrices are written straight
  // into sock space every frame, which is what a 'detached' bind expects.
  const bones = BONES.map(() => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = false;
    return bone;
  });
  const mats = bones.map((b) => b.matrixWorld);
  const neck = spec.neck;
  const jawPivot = { x: 0.12 * spec.head * spec.snout, y: 0.24 * spec.head };
  const inverses = BONES.map((name, i) => {
    if (i < 4) return M4().makeTranslation(0, -lerp(HIP, neck, i / 3), 0);
    if (i === B.jaw) return M4().makeTranslation(-jawPivot.x, -(neck + jawPivot.y), 0);
    const limb = /^(arm|leg)[LR](\d)$/.exec(name);
    if (limb) return M4().makeTranslation(0, -Number(limb[2]) / (limb[1] === 'arm' ? 3 : 2), 0);
    return M4();
  });
  const skeleton = new THREE.Skeleton(bones, inverses);
  const add = (geo, material) => {
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(skeleton, M4());
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const body = add(geometry, yarn);
  body.receiveShadow = true;
  const hull = add(outline, ink);
  hull.castShadow = true; // it has fewer triangles

  // Springs. Stiffness first, then damping: low damping is where the comedy is.
  const S = {
    st: new Spring(230, 13, 1), // height, 1 is at rest
    leanX: new Spring(90, 13), leanZ: new Spring(90, 13),
    bendX: new Spring(70, 8), bendZ: new Spring(70, 8), twist: new Spring(110, 13),
    hy: new Spring(110, 9), hp: new Spring(120, 11), hr: new Spring(100, 8), hs: new Spring(260, 14, 1),
    jaw: new Spring(260, 15, 0.12), tongue: new Spring(90, 5),
    lid: new Spring(500, 34, spec.lidRest), puff: new Spring(200, 12),
    browY: new Spring(260, 15), browA: new Spring(220, 16), pupil: new Spring(200, 15, 1), eye: new Spring(240, 12, 1),
    gy: new Spring(150, 15), gp: new Spring(150, 15), // where it means to look
    ply: new Spring(190, 6.5), plp: new Spring(190, 6.5), pry: new Spring(150, 5.5), prp: new Spring(150, 5.5), // where the loose pupils are
    hatX: new Spring(120, 6), hatZ: new Spring(120, 6), bow: new Spring(140, 6),
    lift: new Spring(160, 18), offX: new Spring(120, 16), offZ: new Spring(120, 16), pivot: new Spring(160, 25),
    hlx: new Spring(210, 17), hly: new Spring(210, 17, 0.7), hlz: new Spring(210, 17, -0.5),
    hrx: new Spring(210, 17), hry: new Spring(210, 17, 0.7), hrz: new Spring(210, 17, 0.5),
    dizzy: new Spring(170, 20), strain: new Spring(60, 15),
    ax: new Spring(1200, 62), az: new Spring(1200, 62),
  };
  const springs = Object.values(S);
  const feet = [{ x: 0, y: 0.13, z: 0, p: 0 }, { x: 0, y: 0.13, z: 0, p: 0 }];
  const hand = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];

  // Everybody blinks, glances and bounces to their own seeded clock.
  let salt = 0;
  const rand = () => ((salt = (salt * 48271) % 2147483647) / 2147483647);
  let clock, stride, yaw, was, wasState, lastTime, blinkAt, blinkFor, glanceAt, glanceYaw, relief, wince, rollVis, rollDir, pvx, pvz, arenaRadius, fresh, flap;
  let mood = null;

  function reset() {
    salt = 9973 * (seat + 3) + 17;
    for (const s of springs) s.reset();
    clock = seat * 7.31 + rand();
    stride = rand() * PI * 2;
    was = 'idle';
    wasState = 'up';
    lastTime = -1;
    blinkAt = clock + 0.6 + rand() * 2;
    blinkFor = 0;
    glanceAt = clock + rand() * 1.5;
    glanceYaw = 0;
    relief = 0;
    wince = 0;
    rollVis = 0;
    rollDir = 0;
    pvx = pvz = 0;
    arenaRadius = 9;
    fresh = true;
    yaw = 0;
    flap = 0;
  }
  reset();

  // Scratch, so that a frame allocates nothing.
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
  const root = M4(), tmp = M4(), tmp2 = M4();
  const hang = { x: 0, y: 0, z: 0 };

  const local = (out, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, order = 'YZX') => {
    q1.setFromEuler(e1.set(rx, ry, rz, order));
    return out.compose(v1.set(x, y, z), q1, v2.set(sx, sy, sz)).premultiply(parent);
  };

  // Lay a run of noodle bones along a quadratic curve.
  const p0 = new THREE.Vector3(), pc = new THREE.Vector3(), p2 = new THREE.Vector3();
  const xAxis = new THREE.Vector3(), yAxis = new THREE.Vector3(), zAxis = new THREE.Vector3();
  function noodle(first, count, end) {
    const len = max(0.05, p0.distanceTo(pc) * 0.5 + pc.distanceTo(p2) * 0.5);
    // Stretched arms go thin.
    const r = clamp(Math.sqrt(0.62 / max(0.2, len)), 0.6, 1.15);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const u = 1 - t;
      v1.set(0, 0, 0).addScaledVector(p0, u * u).addScaledVector(pc, 2 * u * t).addScaledVector(p2, t * t);
      yAxis.set(0, 0, 0).addScaledVector(p0, -2 * u).addScaledVector(pc, 2 * u - 2 * t).addScaledVector(p2, 2 * t);
      const l = yAxis.length();
      if (l < 1e-5) yAxis.set(0, 1, 0);
      else yAxis.divideScalar(l);
      zAxis.set(0, 0, 1).addScaledVector(yAxis, -yAxis.z);
      if (zAxis.lengthSq() < 0.02) zAxis.set(1, 0, 0).addScaledVector(yAxis, -yAxis.x);
      zAxis.normalize();
      xAxis.crossVectors(yAxis, zAxis);
      const m = mats[first + i];
      m.makeBasis(xAxis, yAxis, zAxis);
      if (i === count - 1 && end >= 0) mats[end].copy(m).setPosition(v1);
      v2.set(r, max(0.05, l), r);
      m.scale(v2).setPosition(v1);
    }
  }

  function react(events) {
    if (!events) return;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'shrink') arenaRadius = e.radius;
      if (e.type === 'rescue' && (e.seat === seat || e.by === seat)) relief = 1.3;
      if (e.type === 'bump' && (e.seat === seat || e.by === seat)) {
        S.st.v -= min(6, e.power * 0.7);
        S.hs.v -= min(6, e.power * 0.6);
        wince = 0.22;
      }
      if (e.seat !== seat) continue;
      if (e.type === 'land') S.st.v -= min(9, e.power * 0.8);
      if (e.type === 'clothesline' || e.type === 'slam' || e.type === 'bonk') {
        S.st.v += 4;
        S.jaw.v += 14;
        S.ply.v += 14;
        S.pry.v -= 14;
        S.eye.v += 9;
      }
    }
  }

  function update(b, ctx = NO_CTX) {
    const { mate, bodies, events, time, arena } = ctx;
    if (time !== undefined && time < lastTime - 1e-4) reset();
    if (time !== undefined) lastTime = time;
    const dt = clamp(ctx.dt ?? 0, 0, 0.05);
    if (arena) arenaRadius = arena.radius;
    clock += dt * spec.tempo;
    react(events);

    const vx = b.vx;
    const vz = b.vz;
    const speed = hypot(vx, vz);
    const T = clock;
    const mx = mate ? mate.x - b.x : 0;
    const mz = mate ? mate.z - b.z : 0;
    const mateDist = hypot(mx, mz);
    const tension = mate && mate.state !== 'fall' && b.state !== 'fall' ? clamp((mateDist - ROPE.rest) / 3, 0, 1) : 0;
    const mateDown = mate && mate.state === 'dangle';

    let act = b.state;
    if (act === 'up') {
      if (mood) act = mood;
      else if (b.bracing) act = 'brace';
      else if (speed > BODY.launchSpeed) act = 'launch';
      else if (b.duck > 0) act = 'duck';
      else act = speed > 0.5 ? 'run' : 'idle';
    }
    if (mood === 'lose' && act === 'tumble') act = 'lose';

    // ---- which way round
    let wantYaw = b.facing;
    if ((act === 'brace' || act === 'duck') && mateDist > 0.4) wantYaw = atan2(mz, mx);
    else if (act === 'launch') wantYaw = atan2(vz, vx);
    else if (act === 'win' || act === 'lose') wantYaw = PI / 2 + (act === 'win' ? sin(T * 2.1) * 0.7 : 0.2 * (seat % 2 ? 1 : -1));
    if (fresh) {
      yaw = wantYaw;
      pvx = vx;
      pvz = vz;
    }
    yaw = wrap(yaw + wrap(wantYaw - yaw) * (1 - exp(-dt * (act === 'brace' ? 22 : 17))));
    const cy = cos(yaw);
    const sy = sin(yaw);
    const fwd = vx * cy + vz * sy;
    const side = -vx * sy + vz * cy;

    // Acceleration in the sock's own frame, smoothed. Crashes are clipped.
    if (dt > 0) {
      const axw = clamp((vx - pvx) / dt, -90, 90);
      const azw = clamp((vz - pvz) / dt, -90, 90);
      S.ax.to = axw * cy + azw * sy;
      S.az.to = -axw * sy + azw * cy;
      pvx = vx;
      pvz = vz;
    }
    const ax = b.state === 'dangle' ? 0 : S.ax.x;
    const az = b.state === 'dangle' ? 0 : S.az.x;

    if (act !== was) {
      if (act === 'brace') {
        S.st.v -= 5;
        S.puff.v += 8;
      }
      if (act === 'launch') {
        S.st.v += 6;
        S.jaw.v += 10;
      }
      if (b.state === 'tumble' && wasState !== 'tumble') rollDir = atan2(vz, vx);
      if (was === 'tumble' && b.state === 'up') S.st.v += 5;
      if (act === 'dangle') S.jaw.v += 12;
    }

    // ---- defaults, then what each state changes
    let st = 1, lx = 0, lz = 0, bx = 0, bz = 0, tw = 0, lift = 0, pivot = 0, offX = 0, offZ = 0;
    let headP = 0, headY = 0, headR = 0, headS = 1, jaw = 0.12, tongue = 0;
    let lid = spec.lidRest, puff = 0, browY = 0, browA = 0, pupil = 1, eye = 1, gazeP = 0.06, dizzy = 0, strain = 0;
    // Hands are in root space unless `gripping`, feet always in sock space.
    let hx0 = 0.12, hy0 = 0.6, hz0 = 0.52 * spec.fat + 0.06, hx1 = hx0, hy1 = hy0, hz1 = hz0;
    let gripping = false;
    let fx0 = 0.04, fy0 = 0.13, fz0 = 0.23 * spec.fat, fp0 = 0, fx1 = fx0, fy1 = fy0, fz1 = fz0, fp1 = 0;
    let shake = 0;

    // Who is worth looking at? Enemies up close, or the partner.
    let watch = 0;
    let threat = 0;
    let watchYaw = yaw;
    if (bodies) {
      let best = 5.2;
      for (let i = 0; i < bodies.length; i++) {
        const o = bodies[i];
        if (o.team === b.team || o.state === 'fall' || o.state === 'dangle') continue;
        const d = hypot(o.x - b.x, o.z - b.z);
        if (d < best) {
          best = d;
          watch = 1;
          watchYaw = atan2(o.z - b.z, o.x - b.x);
          threat = clamp((3.4 - d) / 2, 0, 1);
        }
      }
    }
    if (T > glanceAt) {
      glanceAt = T + 0.5 + rand() * 1.9;
      glanceYaw = rand() < 0.35 ? PI / 2 - yaw : (rand() - 0.5) * 2;
    }
    if (!watch) watchYaw = mateDown || (tension > 0.3 && act !== 'launch') ? atan2(mz, mx) : yaw + glanceYaw * (act === 'run' ? 0.35 : 1);

    const edge = b.state === 'up' ? clamp((hypot(b.x, b.z) - (arenaRadius - 1.5)) / 1.1, 0, 1) : 0;

    if (act === 'idle' || act === 'run' || act === 'duck') {
      const go = clamp(speed / 3.2, 0, 1);
      stride += dt * (go > 0.02 ? 3.5 + speed * 1.12 : 0);
      const s = sin(stride);
      const c = cos(stride);
      const air = abs(s);
      // Bouncing from foot to foot. Tall on the way up, flat on landing.
      lift = go * air * 0.3;
      st = 1 + go * (air * 0.2 - 0.13) + (1 - go) * sin(T * 5.2) * 0.022;
      lx = clamp(ax * 0.0085 + fwd * 0.035, -0.6, 0.6);
      lz = clamp(az * 0.0085 + side * 0.03, -0.5, 0.5) + go * c * 0.1;
      bx = clamp(-ax * 0.006, -0.35, 0.3) + go * 0.1;
      tw = go * c * 0.3;
      headR = go * -c * 0.16 + (1 - go) * sin(T * 1.7) * 0.05;
      headP = go * (air - 0.5) * 0.22;
      jaw = 0.1 + go * (0.12 + air * 0.3);
      const reach = 0.44 * go;
      fx0 += c * reach;
      fx1 -= c * reach;
      fy0 += max(0, s) * 0.42 * go;
      fy1 += max(0, -s) * 0.42 * go;
      fp0 = go * -c * 0.7;
      fp1 = go * c * 0.7;
      hx0 += -c * 0.42 * go;
      hx1 += c * 0.42 * go;
      hy0 += go * (0.2 + s * 0.12) + sin(T * 5.2) * 0.02;
      hy1 += go * (0.2 - s * 0.12) + sin(T * 5.2) * 0.02;
      hz0 += go * 0.05;
      hz1 += go * 0.05;

      // Skidding: feet out in front, everything else catching up.
      const skid = clamp((-ax * Math.sign(fwd) - 14) / 16, 0, 1);
      if (skid > 0) {
        lx = lerp(lx, -0.5, skid);
        st -= 0.12 * skid;
        lift *= 1 - skid;
        fx0 = lerp(fx0, 0.42, skid);
        fx1 = lerp(fx1, 0.3, skid);
        fy0 = lerp(fy0, 0.13, skid);
        fy1 = lerp(fy1, 0.13, skid);
        fp0 = lerp(fp0, 0.45, skid);
        fp1 = lerp(fp1, 0.45, skid);
        hy0 += 0.5 * skid;
        hy1 += 0.5 * skid;
        browY = 0.6 * skid;
        eye = 1 + 0.12 * skid;
        jaw += 0.25 * skid;
      }
      if (tension > 0 && act !== 'duck') {
        // Straining away from the partner, waist held back by the line.
        const ux = -(mx * cy + mz * sy) / (mateDist || 1);
        const uz = -(-mx * sy + mz * cy) / (mateDist || 1);
        lx = lerp(lx, ux * 0.5, tension);
        headP += 0.42 * tension;
        lz = lerp(lz, uz * 0.5, tension);
        bx += ux * 0.35 * tension;
        bz += uz * 0.35 * tension;
        st += 0.24 * tension;
        strain = tension * 0.55;
        browA = 0.5 * tension;
        puff = tension * 0.6;
        shake = tension * 0.012;
        hx0 += ux * 0.3 * tension;
        hx1 += ux * 0.3 * tension;
      }
      if (act === 'duck') {
        st = 0.56;
        lift = 0;
        headS = 0.86;
        headP = -0.1;
        hy0 = hy1 = 1.0; // hands over its head
        hx0 = hx1 = 0.2;
        hz0 = hz1 = 0.3;
        fz0 = fz1 = 0.36;
        lid = 0.75;
        browY = -0.4;
      }
      if (threat > 0) {
        browA = max(browA, 0.35 * threat);
        lid = max(lid, 0.28 * threat);
      }
      if (edge > 0.02) {
        // It has seen the drop.
        eye = 1 + 0.18 * edge;
        pupil = 1 - 0.45 * edge;
        lid *= 1 - edge;
        browY = max(browY, 0.9 * edge);
        browA = lerp(browA, -0.7, edge);
        jaw = max(jaw, 0.32 * edge);
        gazeP = -0.3 * edge;
        shake = max(shake, 0.012 * edge);
        const dx = cos(atan2(b.z, b.x) - yaw);
        const dz = sin(atan2(b.z, b.x) - yaw);
        lx -= dx * 0.24 * edge;
        lz -= dz * 0.24 * edge;
        hy0 += 0.45 * edge * (0.7 + 0.5 * sin(T * 21));
        hy1 += 0.45 * edge * (0.7 - 0.5 * sin(T * 21));
        if (!watch) watchYaw = atan2(b.z, b.x) + sin(T * 7) * 0.4;
      }
    } else if (act === 'brace') {
      const tired = 1 - b.grip;
      st = 0.6 - tired * 0.05;
      headS = 0.9;
      lx = -0.5 - tired * 0.12;
      bx = 0.3;
      offX = -0.12;
      headP = -0.2 + tired * 0.1;
      strain = 0.35 + tired * 0.75;
      shake = 0.01 + tired * tired * 0.05;
      headR = sin(T * 31) * 0.05 * tired;
      gripping = true;
      const gy = attachHeight(b);
      hx0 = 0.74;
      hx1 = 0.98;
      hz0 = hz1 = 0.05;
      hy0 = hy1 = gy + 0.02;
      fx0 = 0.52;
      fx1 = 0.36;
      fz0 = fz1 = 0.34 * spec.fat;
      fp0 = fp1 = 0.5;
      jaw = 0.02 + tired * 0.1 * (0.5 + 0.5 * sin(T * 40));
      puff = 1 + tired * 0.35 + 0.06 * sin(T * 26);
      lid = 0.44 + 0.2 * tired;
      browA = 1;
      browY = -0.35;
      pupil = 0.8;
      watchYaw = atan2(mz, mx);
      if (tired > 0.75) {
        // Nearly gone. The eyes come open.
        lid = 0.1;
        eye = 1.16;
        pupil = 0.55;
        browA = 0.3;
        browY = 0.5;
      }
    } else if (act === 'launch') {
      const over = clamp((speed - BODY.launchSpeed) / 5, 0.35, 1);
      lx = 1.22 * over;
      headP = 1.12 * over;
      st = 1.22 + over * 0.26;
      pivot = 0.8;
      lift = 0.18 + sin(T * 17) * 0.03;
      jaw = 0.95;
      tongue = 1;
      eye = 1.18;
      pupil = 0.62;
      browY = 0.9;
      browA = -0.5;
      lid = 0;
      gazeP = 0;
      watchYaw = yaw;
      flap += dt * 26;
      // One fist out in front, like it meant to. The other just flaps.
      hx0 = 0.45;
      hy0 = neck + 0.75;
      hz0 = 0.55;
      hx1 = -0.25 + sin(flap) * 0.12;
      hy1 = 0.45 + cos(flap * 0.83) * 0.16;
      hz1 = 0.75;
      fx0 = -1.05 * over + sin(flap) * 0.08;
      fx1 = -0.98 * over - sin(flap) * 0.08;
      fy0 = 0.62 * over + cos(flap) * 0.16;
      fy1 = 0.62 * over - cos(flap) * 0.16;
      fz0 = fz1 = 0.18;
      fp0 = fp1 = -1.5;
    } else if (act === 'tumble') {
      st = 0.86;
      dizzy = 1;
      jaw = 0.5 + 0.25 * sin(T * 13);
      tongue = 0.8;
      eye = 1.12;
      lid = 0;
      browY = 0.6;
      browA = sin(T * 9) * 0.8;
      headR = sin(T * 11) * 0.4;
      headP = cos(T * 9) * 0.3;
      bx = sin(T * 12) * 0.25;
      bz = cos(T * 10) * 0.25;
      hx0 = sin(T * 19) * 0.5;
      hx1 = -sin(T * 17) * 0.5;
      hy0 = 1.05 + cos(T * 16) * 0.45;
      hy1 = 1.05 - cos(T * 18) * 0.45;
      hz0 = hz1 = 0.8;
      watchYaw = yaw;
    } else if (act === 'dangle') {
      danglePoint(b, mate, hang);
      // Hang clear of the wall, so that the face is not inside the enamel.
      const inX = hang.x - b.x;
      const inZ = hang.z - b.z;
      const l = hypot(inX, inZ) || 1;
      offX = (-(inX * cy + inZ * sy) / l) * 0.42;
      offZ = (-(-inX * sy + inZ * cy) / l) * 0.42;
      hx0 = hx1 = inX * cy + inZ * sy;
      hz0 = -(-inX * sy + inZ * cy);
      hz1 = -hz0;
      gripping = true;
      hy0 = hang.y - b.y + 0.02;
      hy1 = hy0 - 0.14;
      const kick = b.bracing ? 7 : 13;
      const c = sin(T * kick);
      lz = sin(T * 2.6) * 0.16;
      lx = -0.08 + sin(T * 2.1) * 0.07;
      pivot = 2;
      st = 1.13 + sin(T * 5) * 0.03;
      headP = 0.52;
      headR = sin(T * 4.3) * 0.14;
      fx0 = 0.1 + c * 0.4;
      fx1 = 0.1 - c * 0.4;
      fy0 = 0.1 + max(0, c) * 0.24;
      fy1 = 0.1 + max(0, -c) * 0.24;
      fp0 = c * 0.8;
      fp1 = -c * 0.8;
      eye = 1.24;
      pupil = 0.5;
      lid = 0;
      browY = 1;
      browA = -1;
      jaw = 0.42 + 0.2 * sin(T * 15);
      gazeP = 0.35;
      watchYaw = yaw + sin(T * 6) * 0.35;
      shake = 0.014;
      if (b.bracing) {
        strain = 0.5 + (1 - b.grip) * 0.5;
        puff = 1;
        jaw = 0.05;
        browA = 0.8;
        browY = 0;
        lid = 0.3;
      }
    } else if (act === 'fall') {
      flap += dt * 24;
      st = 1.28;
      pivot = 0.9;
      jaw = 1.1;
      tongue = 1;
      eye = 1.32;
      pupil = 0.42;
      lid = 0;
      browY = 1.3;
      browA = -1;
      headP = 0.35;
      gazeP = 0.3;
      hx0 = cos(flap) * 0.35;
      hx1 = -cos(flap) * 0.35;
      hy0 = neck + 0.75 + sin(flap) * 0.3;
      hy1 = neck + 0.75 - sin(flap) * 0.3;
      hz0 = hz1 = 0.75;
      fx0 = sin(flap * 0.9) * 0.4;
      fx1 = -fx0;
      fy0 = 0.2 + cos(flap) * 0.15;
      fy1 = 0.2 - cos(flap) * 0.15;
      fz0 = fz1 = 0.32;
      watchYaw = yaw;
    } else if (act === 'win') {
      // No two of them know the same dance, but they all know a dance.
      const beat = T * (7.2 + (seat % 2) * 0.9);
      const s = sin(beat);
      lift = abs(s) * 0.42;
      st = 0.92 + abs(s) * 0.24;
      lz = sin(beat) * 0.22;
      bz = -sin(beat) * 0.35;
      tw = cos(beat * 0.5) * 0.5;
      headR = sin(beat) * 0.28;
      jaw = 0.55 + 0.2 * s;
      lid = 0.5 + 0.12 * sin(T * 3);
      browY = 1;
      if (seat % 2) {
        hy0 = neck + 0.8 + s * 0.28;
        hy1 = neck + 0.8 - s * 0.28;
        hz0 = hz1 = 0.62;
      } else {
        hy0 = s > 0 ? neck + 1.0 : 0.62;
        hy1 = s > 0 ? 0.62 : neck + 1.0;
        hz0 = hz1 = 0.7;
      }
      fz0 += max(0, s) * 0.3;
      fz1 += max(0, -s) * 0.3;
      fy0 += max(0, s) * 0.4;
      fy1 += max(0, -s) * 0.4;
      watchYaw = PI / 2;
    } else if (act === 'lose') {
      const sob = max(0, sin(T * 6)) * 0.05;
      st = 0.76 + sob;
      lx = 0.12;
      bx = 0.62;
      headP = -0.35 + sob;
      headR = sin(T * 0.9) * 0.12;
      jaw = 0.16 + sob;
      lid = 0.42;
      browY = 0.1;
      browA = -1;
      gazeP = -0.45;
      hx0 = hx1 = 0.42;
      hy0 = hy1 = 0.22;
      hz0 = hz1 = 0.42;
      watchYaw = yaw;
    }

    if (relief > 0) {
      relief -= dt;
      if (act === 'idle' || act === 'run') {
        // A long, slow blink and a sigh.
        lid = relief > 0.4 ? 1 : 0.3;
        eye = 1;
        pupil = 1.25;
        browY = 0.5;
        browA = -0.5;
        jaw = relief > 0.75 ? 0.08 : 0.4;
        puff = relief > 0.75 ? 0.9 : 0;
      }
    }
    if (wince > 0) {
      wince -= dt;
      lid = max(lid, 0.9);
    }
    if (blinkFor > 0) {
      blinkFor -= dt;
      if (dizzy < 0.5 && act !== 'fall') lid = 1;
    } else if (T > blinkAt) {
      blinkFor = 0.1;
      blinkAt = T + (rand() < 0.2 ? 0.28 : 1.1 + rand() * 3.2);
    }

    // ---- looking
    const rel = wrap(watchYaw - yaw);
    const steady = act === 'launch' || act === 'tumble' || act === 'fall' || act === 'lose' ? 0 : 1;
    // The head does half the turning and the eyes do the rest: a side-eye.
    headY += clamp(rel * 0.45, -0.6, 0.6) * steady * (act === 'brace' ? 0 : 1);
    S.gy.to = clamp(rel - S.hy.x, -0.62, 0.62);
    S.gp.to = clamp(gazeP, -0.45, 0.45);

    // ---- hand everything to the springs
    const Z = S;
    Z.st.to = st;
    Z.leanX.to = lx;
    Z.leanZ.to = lz;
    Z.bendX.to = bx;
    Z.bendZ.to = bz;
    Z.twist.to = tw;
    Z.hy.to = headY;
    Z.hp.to = headP;
    Z.hr.to = headR;
    Z.hs.to = headS;
    Z.jaw.to = jaw;
    Z.tongue.to = tongue;
    Z.lid.to = lid;
    Z.puff.to = puff;
    Z.browY.to = browY;
    Z.browA.to = browA;
    Z.pupil.to = pupil;
    Z.eye.to = eye;
    Z.lift.to = lift;
    Z.pivot.to = pivot;
    Z.offX.to = offX;
    Z.offZ.to = offZ;
    Z.dizzy.to = dizzy;
    Z.strain.to = strain;
    // Loose pupils: thrown about by the head's acceleration.
    Z.ply.to = Z.pry.to = Z.gy.x;
    Z.plp.to = Z.prp.to = Z.gp.x;
    const jolt = clamp(-Z.st.v * 1.6, -14, 14);
    Z.ply.v -= az * dt * 0.55;
    Z.pry.v -= az * dt * 0.7;
    Z.plp.v += jolt * dt * 9;
    Z.prp.v += jolt * dt * 11;
    Z.hatX.to = clamp(-ax * 0.012 - Z.leanX.v * 0.05 - (act === 'launch' ? 0.9 : 0), -1, 1);
    Z.hatZ.to = clamp(-az * 0.012 - Z.leanZ.v * 0.05, -1, 1);
    Z.bow.to = clamp(Z.st.v * 0.08, -0.5, 0.5);

    for (let i = 0; i < springs.length; i++) springs[i].step(dt);
    if (fresh) {
      for (let i = 0; i < springs.length; i++) {
        const s = springs[i];
        if (s !== S.ax && s !== S.az) {
          s.x = s.to;
          s.v = 0;
        }
      }
    }
    const stretch = clamp(S.st.x, 0.42, 1.65);
    const wide = clamp(stretch ** -0.6, 0.72, 1.5);

    // ---- the rolling of a tumble or a fall
    if (b.state === 'tumble') rollVis = b.roll;
    else if (b.state === 'fall') rollVis = b.roll * 0.42;
    else if (rollVis !== 0) {
      // The sim zeroes the roll the moment it is up. Finish the turn instead.
      const home = Math.round(rollVis / (PI * 2) + 0.2) * PI * 2;
      rollVis = home + (rollVis - home) * exp(-dt * 13);
      if (abs(rollVis - home) < 0.01) rollVis = 0;
    }
    if (b.state === 'tumble' && speed > 1.5) rollDir = atan2(vz, vx);
    const rolling = rollVis !== 0;
    const pv = rolling ? 0.85 : S.pivot.x;
    // Rolling about the middle must not push the head through the floor.
    const cr = cos(rollVis);
    const top = (neck + 0.85) * stretch - 0.85;
    const clear = rolling && b.state !== 'fall' ? max(0, -cr) * top + max(0, cr) * 0.8 + abs(sin(rollVis)) * 0.6 - 0.85 : 0;

    const jx = shake * sin(T * 97 + seat);
    const jz = shake * sin(T * 113 + seat * 2);

    // ---- root: off the floor, roll, lean
    root.makeTranslation(S.offX.x + jx, max(-0.05, S.lift.x) + clear + pv, S.offZ.x + jz);
    if (rolling) {
      const a = rollDir - yaw;
      root.multiply(tmp.makeRotationAxis(v1.set(sin(a), 0, -cos(a)), rollVis));
    }
    const lean = hypot(S.leanX.x, S.leanZ.x);
    if (lean > 1e-4) root.multiply(tmp.makeRotationAxis(v1.set(S.leanZ.x / lean, 0, -S.leanX.x / lean), min(1.5, lean)));
    root.multiply(tmp.makeTranslation(0, -pv, 0));

    // ---- spine
    const hip = HIP * lerp(1, stretch, 0.55);
    const seg = ((neck - HIP) / 3) * stretch;
    p0.set(0, hip, 0);
    q2.identity();
    for (let i = 0; i < 4; i++) {
      const k = i / 3;
      q1.setFromEuler(e1.set(S.bendZ.x * k, -S.twist.x * k, -S.bendX.x * k, 'YZX'));
      if (i) p0.add(v1.set(0, seg, 0).applyQuaternion(q2));
      q2.copy(q1);
      if (i < 3) {
        // Breathing in for a pull swells the chest.
        const w = wide * (1 + (i === 2 ? 0.1 : 0) * clamp(S.puff.x, 0, 1.4));
        mats[i].compose(p0, q1, v2.set(w, stretch, w)).premultiply(root);
      }
    }
    tmp.compose(p0, q2, one).premultiply(root);
    const hs = clamp(S.hs.x * lerp(1, stretch, 0.3), 0.6, 1.4);
    const hw = hs ** -0.5;
    const H = local(mats[B.head], tmp, 0, 0, 0, S.hr.x, -S.hy.x, S.hp.x, hw, hs, hw);

    // ---- face
    const open = clamp(S.jaw.x, 0, 1.25);
    // The top of the head tips back as the mouth opens, like a hand in a puppet.
    local(H, tmp, 0, 0, 0, S.hr.x, -S.hy.x, S.hp.x + open * 0.42, hw, hs, hw);
    local(mats[B.jaw], H, jawPivot.x + open * 0.1, jawPivot.y, 0, 0, 0, -open * 0.86);
    const wag = S.tongue.x;
    local(mats[B.tongue], mats[B.jaw], 0.2 * spec.head, -0.08 + 0.03 * wag, 0, 0, wag * sin(T * 23) * 0.35, 0.06 + wag * (0.42 + 0.3 * sin(T * 29)), 0.9 + wag * 0.75, 1, 1);

    const dz2 = clamp(S.dizzy.x, 0, 1);
    for (let i = 0; i < 2; i++) {
      const sgn = i ? 1 : -1;
      const r = spec.eyes[i] * clamp(S.eye.x, 0.7, 1.5) * spec.head;
      const ez = sgn * spec.eyeGap * spec.head;
      const ex = 0.27 * spec.head;
      const ey = (spec.eyeUp + 0.22) * spec.head + max(0, S.eye.x - 1) * spec.eyes[i] * 0.85; // grow upwards, away from the mouth
      const E = local(mats[B.eyeL + i], H, ex, ey, ez, 0, -sgn * 0.14, 0.2, r);
      const py = (i ? S.pry.x : S.ply.x) - sgn * 0.1;
      const pp = i ? S.prp.x : S.plp.x;
      const ps = clamp(S.pupil.x, 0.3, 1.45) * (1 - dz2);
      const rim = min(0.98, ps * sin(0.5));
      local(mats[B.pupilL + i], E, 0, 0, 0, 0, -clamp(py, -0.85, 0.85), clamp(pp, -0.7, 0.7));
      // A smaller pupil has to come forward to stay on the ball.
      mats[B.pupilL + i].multiply(tmp2.makeTranslation(1.02 * (Math.sqrt(1 - rim * rim) - cos(0.5)), 0, 0)).scale(v2.set(1, max(ps, 1e-4), max(ps, 1e-4)));
      local(mats[B.swirlL + i], E, 0, 0, 0, T * 9 * sgn, 0, 0, max(1e-4, dz2 > 0.05 ? 1 : 0));
      const L = clamp(S.lid.x, -0.05, 1.05);
      const angry = S.browA.x * 0.3 * clamp(L * 3, 0, 1);
      local(mats[B.lidL + i], E, 0, 0, 0, sgn * angry, 0, lerp(1.32, -0.78, L), 1, 1, 1, 'XYZ');
      // Brows ride on the lid, and tell you everything from twenty metres off.
      local(mats[B.browL + i], H, ex + r * 0.62, ey + r * (0.92 + S.browY.x * 0.42 - L * 0.12), ez * (seat === 2 ? 0.86 : 1.02),
        sgn * clamp(S.browA.x, -1.2, 1.2) * -0.5, 0, 0);
      const cp = clamp(S.puff.x, 0, 1.5);
      local(mats[B.cheekL + i], H, 0.3 * spec.head, 0.17 * spec.head, sgn * (0.4 + 0.1 * cp) * spec.head, 0, 0, 0, max(1e-4, 0.29 * cp * spec.head), max(1e-4, 0.25 * cp * spec.head), max(1e-4, 0.25 * cp * spec.head));
    }

    // ---- wardrobe
    if (seat === 0) {
      local(mats[B.hat], H, -0.12, 0.68, 0, S.hatZ.x * 0.8, 0, -S.hatX.x * 0.8);
      local(mats[B.bow], mats[2], 0.4 * spec.fat, 0.2, 0, S.bow.x * 0.5, 0, -0.1, 1.15);
    } else if (seat === 1) {
      local(mats[B.hat], H, -0.19, 0.62, 0, 0, 0, 0.42);
      local(mats[B.bow], mats[B.hat], 0, 0.3, 0, S.hatZ.x, 0, -S.hatX.x);
    } else {
      local(mats[B.hat], H, -0.14, 0.66 * spec.head, 0, S.hatZ.x * 1.2, 0, 0.35 - S.hatX.x * 1.2);
      mats[B.bow].copy(mats[B.hat]);
    }

    // ---- limbs
    if (!gripping) {
      v1.set(hx0, hy0 * (act === 'launch' || act === 'fall' || act === 'win' ? 1 : lerp(1, stretch, 0.7)), -hz0).applyMatrix4(root);
      v3.set(hx1, hy1 * (act === 'launch' || act === 'fall' || act === 'win' ? 1 : lerp(1, stretch, 0.7)), hz1).applyMatrix4(root);
    } else {
      v1.set(hx0, hy0, -hz0);
      v3.set(hx1, hy1, hz1);
    }
    S.hlx.to = v1.x;
    S.hly.to = v1.y;
    S.hlz.to = v1.z;
    S.hrx.to = v3.x;
    S.hry.to = v3.y;
    S.hrz.to = v3.z;
    if (fresh) for (const s of [S.hlx, S.hly, S.hlz, S.hrx, S.hry, S.hrz]) s.reset(s.to);
    // A gripping hand is on the line, not near it.
    const snap = gripping ? 1 - exp(-dt * 30) : 0;
    hand[0].x = S.hlx.x += (S.hlx.to - S.hlx.x) * snap;
    hand[0].y = S.hly.x += (S.hly.to - S.hly.x) * snap;
    hand[0].z = S.hlz.x += (S.hlz.to - S.hlz.x) * snap;
    hand[1].x = S.hrx.x += (S.hrx.to - S.hrx.x) * snap;
    hand[1].y = S.hry.x += (S.hry.to - S.hry.x) * snap;
    hand[1].z = S.hrz.x += (S.hrz.to - S.hrz.x) * snap;

    const grounded = b.state === 'up' && !rolling;
    const footEase = fresh ? 1 : 1 - exp(-dt * 34);
    for (let i = 0; i < 2; i++) {
      const sgn = i ? 1 : -1;
      p0.set(0.02, 0.24, sgn * 0.36 * spec.fat).applyMatrix4(tmp2.copy(mats[2]));
      p2.set(hand[i].x, hand[i].y, hand[i].z);
      const slack = clamp(1 - p0.distanceTo(p2) / 0.85, 0, 1);
      pc.copy(p0).lerp(p2, 0.5);
      pc.y -= 0.42 * slack;
      pc.z += sgn * 0.4 * slack;
      noodle(i ? B.armR0 : B.armL0, 4, i ? B.handR : B.handL);

      const F = feet[i];
      v1.set(i ? fx1 : fx0, i ? fy1 : fy0, sgn * (i ? fz1 : fz0));
      if (!grounded && act !== 'launch') v1.applyMatrix4(root);
      else if (act === 'launch') v1.y += 0.5;
      F.x += (v1.x - F.x) * footEase;
      F.y += (v1.y - F.y) * footEase;
      F.z += (v1.z - F.z) * footEase;
      F.p += ((i ? fp1 : fp0) - F.p) * footEase;
      if (rolling) mats[i ? B.footR : B.footL].copy(root).setPosition(v1.set(F.x, F.y, F.z));
      else mats[i ? B.footR : B.footL].makeRotationFromEuler(e1.set(0, -sgn * 0.22, F.p, 'YZX')).setPosition(v1.set(F.x, F.y, F.z));
      p0.set(0, 0.06, sgn * 0.2 * spec.fat).applyMatrix4(mats[0]);
      p2.set(F.x, F.y + 0.05, F.z);
      pc.copy(p0).lerp(p2, 0.5);
      pc.x += 0.1;
      noodle(i ? B.legR0 : B.legL0, 3, -1);
    }

    // ---- stars and sweat, which ignore the lean and keep upright
    v3.set(0.1, 0.55, 0).applyMatrix4(H);
    for (let i = 0; i < 5; i++) {
      const a = T * 5.2 + (i / 5) * PI * 2;
      const s = dz2 * (1 + 0.15 * sin(T * 12 + i));
      local(mats[B.star0 + i], tmp2.identity(), v3.x + cos(a) * 0.82, max(1.2, v3.y + 0.42) + sin(a * 2 + i) * 0.09, v3.z + sin(a) * 0.82, -0.6, yaw, sin(T * 8 + i) * 0.5, max(1e-4, s * 1.1), max(1e-4, s * 1.1), max(1e-4, s * 1.1), 'YXZ');
    }
    const sweat = clamp((S.strain.x - 0.42) / 0.3, 0, 1);
    for (let i = 0; i < 4; i++) {
      const t = (T * 1.7 + i * 0.27) % 1;
      const a = i * 1.7 + floor(T * 1.7 + i * 0.27) * 2.4;
      const s = sweat * smooth(0, 0.15, t) * (1 - smooth(0.75, 1, t));
      local(mats[B.drop0 + i], tmp2.identity(), v3.x + cos(a) * (0.4 + t * 0.75), v3.y + 0.1 + t * 1.5 - t * t * 1.7, v3.z + sin(a) * (0.4 + t * 0.75), sin(a) * t * 1.8, 0, -cos(a) * t * 1.8, max(1e-4, s * 1.25));
    }

    // Going red in the face, and the rest of it.
    // Blue wool must not go purple, or the teams blur.
    yarn.emissiveIntensity = clamp(S.strain.x - 0.25, 0, 1) * (0.34 + 0.12 * sin(T * 14)) * (b.team ? 0.08 : 0.6);

    group.position.set(b.x, b.y, b.z);
    group.rotation.y = -yaw;
    group.visible = b.y > -30; // long since sunk
    was = act;
    wasState = b.state;
    fresh = false;
  }

  return {
    group,
    update,
    reset,
    setMood(m) {
      mood = m || null;
    },
    dispose() {
      geometry.dispose();
      outline.dispose();
      yarn.map.dispose();
      yarn.dispose();
      ink.dispose();
      skeleton.dispose();
    },
  };
}
