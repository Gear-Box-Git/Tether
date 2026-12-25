// The set: a butter yellow washing machine seen from above, with a sea of suds in its open top
// and the fighting platform standing on the agitator in the middle.
import * as THREE from '../../vendor/three.module.min.js';
import { ARENAS, ROUND } from '../config.js';

export const WATER_Y = -6.5;
const TUB_R = 19;
const DECK_Y = -4.1;
const FALL_G = 22;
const SHARES = [1, ...ROUND.shrink.map((s) => s.radius)];
const RINGS = ROUND.shrink.length;
const LAST = ROUND.shrink[RINGS - 1].at;
const SECTORS = [12, 11, 10, 9, 8, 6, 5];
/** Outer radius of a ring. Shares are of the floor between the hole and the rim. */
const edgeOf = (ring, full, hole) => hole + (full - hole) * SHARES[ring];

const INK = '#1d3b46';
const PAL = {
  butter: '#ffd23f', cream: '#fff3d9', teal: '#2bb7b3', tealDark: '#0f7f86', mint: '#a9e5cf',
  pink: '#ffb7c5', lilac: '#c9b6f2', tangerine: '#ff9d2e', wood: '#eab774', woodDark: '#c98f4c', chrome: '#dfe9ea',
};
const DISPLAY = '"Chango", "Arial Black", "Helvetica Neue", Impact, sans-serif';
const TEXT = '"Figtree", "Helvetica Neue", Arial, sans-serif';

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const linear = (c) => new THREE.Color(c);

/**
 * Every piece of a platform and the moment it reaches the water. Shared with fx.js, so that
 * splashes meet the pieces and a replay repeats them exactly.
 */
export function platformPieces(arenaId) {
  const def = ARENAS[arenaId];
  const out = [];
  for (let ring = 0; ring < RINGS; ring++) {
    const r1 = edgeOf(ring, def.radius, def.hole);
    const r0 = edgeOf(ring + 1, def.radius, def.hole);
    // The very middle is one round piece.
    const n = r0 < 0.01 ? 1 : SECTORS[Math.min(ring, SECTORS.length - 1)];
    const twist = ring * 0.37;
    for (let i = 0; i < n; i++) {
      const seed = hash(ring * 31 + i * 7.3);
      const a0 = twist + (i / n) * Math.PI * 2;
      const a1 = twist + ((i + 1) / n) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const rm = n > 1 ? (r0 + r1) / 2 : 0;
      const t = Math.sqrt((-WATER_Y * 2) / FALL_G);
      const x = Math.cos(am) * rm;
      const z = Math.sin(am) * rm;
      out.push({ ring, r0: n > 1 ? r0 : 0, r1, a0, a1, seed, x, z, hitAt: ROUND.shrink[ring].at + seed * 0.3 + t,
        hitX: x + Math.cos(am) * 2.4 * t, hitZ: z + Math.sin(am) * 2.4 * t, size: Math.min(r1 - r0, 1.6) });
    }
  }
  return out;
}

// ---------------------------------------------------------------- geometry helpers

/** Collects coloured parts into one geometry, so a whole prop costs one draw call. */
class Kit {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.sway = [];
  }
  add(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], parent = null, colorAt = null, sway = null } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
    if (parent) m.premultiply(parent);
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const local = g.attributes.position.clone();
    g.applyMatrix4(m);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const c = linear(color);
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (colorAt) tmp.copy(colorAt(local.getX(i), local.getY(i), local.getZ(i), Math.floor(i / 6)));
      else tmp.copy(c);
      this.col.push(tmp.r, tmp.g, tmp.b);
      this.sway.push(sway ? sway(local.getX(i), local.getY(i)) : 0);
    }
    g.dispose();
    geo.dispose();
    return this;
  }
  build(withSway) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withSway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    return g;
  }
}

const roundedRect = (w, h, r) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0);
  s.lineTo(w / 2, h / 2 - r);
  s.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-w / 2, -h / 2 + r);
  s.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
const slab = (w, h, d, r = 0.3, bevel = 0.12) =>
  new THREE.ExtrudeGeometry(roundedRect(w - bevel * 2, h - bevel * 2, r), { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 5 }).translate(0, 0, -(d - bevel * 2) / 2);
const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/**
 * All sectors of the platform in one mesh. Each vertex knows its piece, and the vertex shader
 * rattles and drops the pieces, so the whole floor is one draw call in every state.
 */
function platformGeometry(arenaId, style) {
  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const piece = [];
  const lips = [];
  const index = [];
  const full = ARENAS[arenaId].radius;
  const { bevel, thick, gap } = style;
  const tint = { top: linear('#ffffff'), seam: linear(style.seam), lip: linear(style.lip), side: linear(style.side), band: linear(style.band), under: linear(style.under) };
  // Down the edge: [inset, y, outward part of the normal, up part of the normal, colour]
  const profile = [];
  const steps = style.bevelSteps;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 0.5;
    profile.push([bevel * (1 - Math.sin(a)), -bevel * (1 - Math.cos(a)), Math.sin(a), Math.cos(a), 'lip']);
  }
  const b0 = -thick * 0.52;
  const b1 = -thick * 0.74;
  const low = 0.12;
  profile.push([0, -bevel, 1, 0, 'side'], [0, b0, 1, 0, 'side'], [0, b0, 1, 0, 'band'], [0, b1, 1, 0, 'band'], [0, b1, 1, 0, 'side'], [0, -thick + low, 1, 0, 'side'], [low, -thick, 0.6, -0.8, 'under']);

  for (const p of platformPieces(arenaId)) {
    const disc = p.r0 === 0;
    const N = disc ? 36 : Math.max(5, Math.ceil(((p.a1 - p.a0) * p.r1) / 0.5));
    const vert = (x, y, z, nx, ny, nz, t, planar, lipless) => {
      pos.push(x, y, z);
      nor.push(nx, ny, nz);
      // Edges use the plain white corner of the print.
      if (planar) uv.push(0.5 + (x / full) * 0.5, 0.5 - (z / full) * 0.5);
      else uv.push(0.004, 0.996);
      const c = tint[t === 'lip' && lipless ? 'seam' : t];
      col.push(c.r, c.g, c.b);
      piece.push(p.ring, p.seed, p.x, p.z);
      lips.push(t === 'lip' && !lipless ? 1 : 0);
      return pos.length / 3 - 1;
    };
    const angleAt = (r, inset, k) => {
      if (disc) return p.a0 + (p.a1 - p.a0) * k;
      const d = Math.asin(Math.min(0.9, (inset + gap) / r));
      return p.a0 + d + (p.a1 - p.a0 - 2 * d) * k;
    };
    const rOut = (inset) => p.r1 - gap - inset;
    const rIn = (inset) => p.r0 + gap + inset;
    // `cap` closes the top or bottom between the outer and inner arcs.
    const cap = (inset, y, up, t) => {
      let last = null;
      for (let i = 0; i <= N; i++) {
        const ao = angleAt(rOut(inset), inset, i / N);
        const ai = disc ? ao : angleAt(rIn(inset), inset, i / N);
        const ri = disc ? 0 : rIn(inset);
        const o = vert(Math.cos(ao) * rOut(inset), y, Math.sin(ao) * rOut(inset), 0, up, 0, t, up > 0);
        const n = vert(Math.cos(ai) * ri, y, Math.sin(ai) * ri, 0, up, 0, t, up > 0);
        if (last) {
          if (up > 0) index.push(last[0], last[1], o, o, last[1], n);
          else index.push(last[0], o, last[1], o, n, last[1]);
        }
        last = [o, n];
      }
    };
    cap(bevel, 0, 1, 'top');
    cap(low, -thick, -1, 'under');
    const strip = (count, at, flip, lipless) => {
      let prev = null;
      for (const row of profile) {
        const cur = [];
        for (let i = 0; i <= count; i++) {
          const q = at(row[0], i / count);
          cur.push(vert(q.x, row[1], q.z, q.nx * row[2], row[3], q.nz * row[2], row[4], false, lipless));
        }
        if (prev) {
          for (let i = 0; i < count; i++) {
            if (flip) index.push(prev[i], prev[i + 1], cur[i], cur[i], prev[i + 1], cur[i + 1]);
            else index.push(prev[i], cur[i], prev[i + 1], cur[i], cur[i + 1], prev[i + 1]);
          }
        }
        prev = cur;
      }
    };
    const arc = (radius, sign) => (inset, k) => {
      const r = radius(inset);
      const a = angleAt(r, inset, k);
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, nx: Math.cos(a) * sign, nz: Math.sin(a) * sign };
    };
    strip(N, arc(rOut, 1), true, false);
    if (!disc) {
      strip(N, arc(rIn, -1), false, p.r0 !== ARENAS[arenaId].hole);
      const end = (k, sign) => (inset, s) => {
        const r = rIn(inset) + (rOut(inset) - rIn(inset)) * s;
        const a = angleAt(r, inset, k);
        const edge = k ? p.a1 : p.a0;
        return { x: Math.cos(a) * r, z: Math.sin(a) * r, nx: -Math.sin(edge) * sign, nz: Math.cos(edge) * sign };
      };
      strip(1, end(0, -1), true, true);
      strip(1, end(1, 1), false, true);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPiece', new THREE.Float32BufferAttribute(piece, 4));
  g.setAttribute('aLip', new THREE.Float32BufferAttribute(lips, 1));
  g.setIndex(index);
  return g;
}

// ---------------------------------------------------------------- printed surfaces

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function texture(c, { wrap = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Text running clockwise round a circle, letters standing on the inside. */
function arcText(g, text, r, start, spacing = 0) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let a = start;
  for (const ch of text) {
    const w = (g.measureText(ch).width + spacing) / r;
    g.save();
    g.rotate(a + w / 2 + Math.PI / 2);
    g.translate(0, -r);
    g.fillText(ch, 0, 0);
    g.restore();
    a += w;
  }
  return a - start;
}
function arcRepeat(g, text, r, times, offset = 0) {
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width;
  const spacing = Math.max(0, ((Math.PI * 2 * r) / times - w) / text.length);
  for (let i = 0; i < times; i++) arcText(g, text, r, offset + (i / times) * Math.PI * 2, spacing);
}

/** Laundry care symbols, drawn in a box of size s around the origin. */
const SYMBOLS = [
  (g, s) => { // wash tub
    g.beginPath();
    g.moveTo(-s, -s * 0.6); g.lineTo(-s * 0.75, s * 0.7); g.lineTo(s * 0.75, s * 0.7); g.lineTo(s, -s * 0.6);
    g.moveTo(-s * 0.9, -s * 0.2);
    for (let i = 0; i < 3; i++) g.quadraticCurveTo(-s * 0.9 + s * (0.15 + i * 0.6), -s * 0.55, -s * 0.9 + s * (0.3 + i * 0.6), -s * 0.2), g.quadraticCurveTo(-s * 0.9 + s * (0.45 + i * 0.6), s * 0.1, -s * 0.9 + s * (0.6 + i * 0.6), -s * 0.2);
    g.stroke();
  },
  (g, s) => { // tumble dry
    g.strokeRect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6);
    g.beginPath(); g.arc(0, 0, s * 0.62, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, 0, s * 0.14, 0, 7); g.fill();
  },
  (g, s) => { // bleach
    g.beginPath(); g.moveTo(0, -s * 0.85); g.lineTo(s * 0.95, s * 0.75); g.lineTo(-s * 0.95, s * 0.75); g.closePath(); g.stroke();
  },
  (g, s) => { // iron
    g.beginPath(); g.moveTo(-s, s * 0.6); g.lineTo(s * 0.95, s * 0.6); g.lineTo(s * 0.75, -s * 0.55); g.lineTo(-s * 0.35, -s * 0.55);
    g.moveTo(-s, s * 0.6); g.quadraticCurveTo(-s * 0.8, -s * 0.05, s * 0.8, -s * 0.05); g.stroke();
  },
  (g, s) => { // dry clean
    g.beginPath(); g.arc(0, 0, s * 0.8, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(-s * 0.95, s * 0.95); g.lineTo(s * 0.95, -s * 0.95); g.stroke();
  },
];

function ringLine(g, r, w, color) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
}

const PRINTS = {
  lid(g, R) {
    const base = g.createRadialGradient(0, 0, 0, 0, 0, R);
    base.addColorStop(0, '#ffffff');
    base.addColorStop(1, '#fbf9f0');
    g.fillStyle = base;
    g.fillRect(-R, -R, R * 2, R * 2);
    const print = '#a7d6d0';
    // Dial ticks round the outside ring.
    g.fillStyle = print;
    for (let i = 0; i < 120; i++) {
      g.save();
      g.rotate((i / 120) * Math.PI * 2);
      const long = i % 10 === 0;
      g.fillRect(R * (long ? 0.945 : 0.96), -R * 0.0025, R * (long ? 0.03 : 0.015), R * (long ? 0.006 : 0.004));
      g.restore();
    }
    g.font = `${R * 0.058}px ${DISPLAY}`;
    arcRepeat(g, 'SPIN CYCLE ✦ KEEP CLEAR OF THE EDGE ✦ ', R * 0.905, 2, -2.6);
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = print;
    g.lineWidth = R * 0.0085;
    for (let i = 0; i < 15; i++) {
      g.save();
      g.rotate((i / 15) * Math.PI * 2 - Math.PI / 2);
      g.translate(0, -R * 0.65);
      SYMBOLS[i % 5](g, R * 0.034);
      g.restore();
    }
    ringLine(g, R * 0.78, R * 0.004, '#c5e5df');
    ringLine(g, R * 0.515, R * 0.004, '#c5e5df');
    // The maker's mark.
    g.fillStyle = '#bfe3dc';
    g.beginPath(); g.arc(0, 0, R * 0.3, 0, 7); g.fill();
    g.save();
    g.rotate(-0.1);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fffdf6';
    g.font = `${R * 0.125}px ${DISPLAY}`;
    g.fillText('Tether', 0, -R * 0.01, R * 0.5);
    g.strokeStyle = '#fffdf6';
    g.lineWidth = R * 0.012;
    g.beginPath();
    for (let x = -0.19; x <= 0.19; x += 0.005) g.lineTo(x * R, R * (0.1 + Math.sin(x * 50) * 0.012));
    g.stroke();
    g.font = `800 ${R * 0.032}px ${TEXT}`;
    g.fillText('AUTOMATIC', 0, -R * 0.115);
    g.restore();
  },

  soap(g, R) {
    const base = g.createRadialGradient(-R * 0.2, -R * 0.2, 0, 0, 0, R);
    base.addColorStop(0, '#ffeef1');
    base.addColorStop(1, '#ffd9e1');
    g.fillStyle = base;
    g.fillRect(-R, -R, R * 2, R * 2);
    // Milky swirls in the bar.
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(255,190,204,.2)';
      g.lineWidth = R * (0.02 + hash(i) * 0.05);
      g.beginPath();
      const r = R * (0.12 + hash(i + 9) * 0.85);
      const a = hash(i + 20) * 7;
      g.ellipse(0, 0, r, r * 0.86, hash(i + 50) * 3, a, a + 0.8 + hash(i + 3));
      g.stroke();
    }
    // Moulded relief: a lit edge, a shaded edge, then the face, all matching the sun.
    const emboss = (draw) => {
      const d = R * 0.0055;
      for (const [dx, dy, c] of [[d, -d * 0.7, '#eda9b8'], [-d, d * 0.7, '#ffffff'], [0, 0, '#ffe3e9']]) {
        g.save();
        g.translate(dx, dy);
        g.fillStyle = g.strokeStyle = c;
        draw();
        g.restore();
      }
    };
    emboss(() => { g.lineWidth = R * 0.02; g.beginPath(); g.arc(0, 0, R * 0.93, 0, 7); g.stroke(); });
    emboss(() => { g.font = `${R * 0.078}px ${DISPLAY}`; arcRepeat(g, 'PURE AND SLIPPERY ✦ ', R * 0.79, 2, -2.7); });
    emboss(() => { g.lineWidth = R * 0.012; g.beginPath(); g.arc(0, 0, R * 0.65, 0, 7); g.stroke(); });
    emboss(() => {
      g.save();
      g.rotate(-0.1);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `${R * 0.2}px ${DISPLAY}`;
      g.fillText('Tether', 0, 0, R * 0.8);
      g.restore();
    });
    // Standing water, so the floor looks as slippery as it is.
    for (let i = 0; i < 22; i++) {
      const a = hash(i + 70) * 7;
      const r = R * Math.sqrt(hash(i + 90)) * 0.9;
      const s = R * (0.012 + hash(i + 40) * 0.028);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      g.fillStyle = 'rgba(235,150,170,.35)';
      g.beginPath(); g.ellipse(x + s * 0.12, y - s * 0.1, s, s * 0.8, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,240,244,.95)';
      g.beginPath(); g.ellipse(x, y, s * 0.94, s * 0.74, 0, 0, 7); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(x - s * 0.35, y + s * 0.2, s * 0.24, s * 0.14, 0.4, 0, 7); g.fill();
    }
  },

  drum(g, R) {
    const steel = g.createConicGradient(0.4, 0, 0);
    for (let i = 0; i <= 16; i++) steel.addColorStop(i / 16, i % 2 ? '#d3e0e6' : '#f6fafb');
    g.fillStyle = steel;
    g.fillRect(-R, -R, R * 2, R * 2);
    for (let i = 0; i < 90; i++) ringLine(g, R * (0.22 + (i / 90) * 0.78), R * 0.0015, i % 2 ? 'rgba(255,255,255,.5)' : 'rgba(120,150,155,.13)');
    // One enamelled stripe, for a little cheer.
    ringLine(g, R * (edgeOf(2, 1, ARENAS.drum.hole / ARENAS.drum.radius) - 0.052), R * 0.075, 'rgba(120,205,205,.42)');
    // Drain holes, small and grey so that they never compete with a spotted sock.
    const { radius, hole } = ARENAS.drum;
    for (let ring = 0; ring < 6; ring++) {
      const r = (edgeOf(ring, 1, hole / radius) + edgeOf(ring + 1, 1, hole / radius)) / 2;
      const parts = SECTORS[Math.min(ring, SECTORS.length - 1)];
      const each = Math.max(2, Math.round((r * 62) / parts));
      // Set out within each piece, so that no seam cuts a hole in half.
      for (let i = 0; i < parts * each; i++) {
        const a = ring * 0.37 + ((Math.floor(i / each) + ((i % each) + 0.5) / each) / parts) * Math.PI * 2;
        const x = Math.cos(a) * r * R;
        const y = Math.sin(a) * r * R;
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(x - R * 0.002, y + R * 0.0025, R * 0.0125, 0, 7); g.fill();
        g.fillStyle = '#9fb9bc';
        g.beginPath(); g.arc(x, y, R * 0.0105, 0, 7); g.fill();
        g.fillStyle = '#7fa0a5';
        g.beginPath(); g.arc(x + R * 0.0015, y - R * 0.002, R * 0.008, 0, 7); g.fill();
      }
    }
  },
};

const STYLES = {
  lid: { seam: '#f3f3ea', edge: '#2bb7b3', bevel: 0.1, bevelSteps: 4, thick: 1.15, gap: 0.012, lip: '#dff0ea', side: '#fffdf6', band: '#2bb7b3', under: '#86b9bd', rough: 0.24, metal: 0, env: 0.55 },
  soap: { seam: '#ffd3dc', edge: '#ff9fb3', bevel: 0.13, bevelSteps: 5, thick: 1.5, gap: 0.004, lip: '#ffd3dc', side: '#ffc9d5', band: '#ffc0ce', under: '#e594a8', rough: 0.12, metal: 0, env: 0.75 },
  drum: { seam: '#dfe9ec', edge: '#8fc9cc', bevel: 0.08, bevelSteps: 3, thick: 0.95, gap: 0.016, lip: '#dfe9ec', side: '#d3dfe0', band: '#9db7ba', under: '#6f9298', rough: 0.3, metal: 0.25, env: 0.9 },
};

/** Tiling noise for the water: r = cell edges, g = cell middles, b = soft clouds. */
function waterNoise() {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const cells = 7;
  const mod = (n, m) => ((n % m) + m) % m;
  const value = (x, y, f) => {
    const xi = Math.floor(x * f), yi = Math.floor(y * f);
    const u = x * f - xi, v = y * f - yi;
    const s = (t) => t * t * (3 - 2 * t);
    const at = (a, b) => hash(mod(a, f) * 17.3 + mod(b, f) * 91.7 + f);
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * s(u);
    const bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * s(u);
    return top + (bot - top) * s(v);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const px = (x / S) * cells, py = (y / S) * cells;
      let f1 = 9, f2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(px) + i, cy = Math.floor(py) + j;
          const id = mod(cx, cells) * 13.1 + mod(cy, cells) * 57.3;
          const d = Math.hypot(cx + 0.1 + hash(id) * 0.8 - px, cy + 0.1 + hash(id + 5) * 0.8 - py);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
      }
      const u = x / S, v = y / S;
      const n = value(u, v, 4) * 0.55 + value(u, v, 8) * 0.28 + value(u, v, 16) * 0.17;
      const k = (y * S + x) * 4;
      data[k] = Math.min(255, (f2 - f1) * 255);
      data[k + 1] = Math.min(255, f1 * 255);
      data[k + 2] = n * 255;
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- shader patches

const PIECE_VERTEX = /* glsl */ `
  attribute vec4 aPiece;
  attribute float aLip;
  uniform float uEdge; // the ring that is the edge just now
  varying float vLip;
  uniform vec2 uRing[${RINGS}]; // x = how hard it rattles, y = seconds since it broke loose, or -1
  uniform float uClock;
  uniform float uShake;
  varying float vWarn;
  varying vec3 vFlat;
  mat3 turn(vec3 a, float t) {
    float c = cos(t), s = sin(t), k = 1.0 - c;
    return mat3(k*a.x*a.x+c, k*a.x*a.y+s*a.z, k*a.x*a.z-s*a.y, k*a.x*a.y-s*a.z, k*a.y*a.y+c, k*a.y*a.z+s*a.x, k*a.x*a.z+s*a.y, k*a.y*a.z-s*a.x, k*a.z*a.z+c);
  }
  void movePiece(inout vec3 p, inout vec3 n) {
    vec2 st = uRing[int(aPiece.x + 0.5)];
    vFlat = p;
    vWarn = st.x;
    vLip = aLip * step(abs(aPiece.x - uEdge), 0.5);
    vec3 pivot = vec3(aPiece.z, 0.0, aPiece.w);
    vec3 outward = normalize(vec3(aPiece.z + 0.0001, 0.0, aPiece.w));
    vec3 along = vec3(-outward.z, 0.0, outward.x);
    float s = aPiece.y;
    if (st.y >= 0.0) {
      float t = max(0.0, st.y - s * 0.3);
      vec3 axis = normalize(-along + outward * (s - 0.5) * 1.6);
      mat3 m = turn(axis, t * t * (1.2 + s * 2.2) + t * 0.5);
      p = pivot + m * (p - pivot) + outward * 2.4 * t;
      p.y -= 0.5 * ${FALL_G.toFixed(1)} * t * t + 0.16;
      n = m * n;
      if (t > 2.0) p = vec3(0.0, -60.0, 0.0);
    } else if (st.x > 0.0) {
      float w = st.x;
      float q = uClock * 46.0 + s * 60.0;
      mat3 m = turn(along, sin(q) * 0.05 * w * uShake - 0.02 * w);
      m = m * turn(outward, sin(q * 0.83 + 1.7) * 0.035 * w * uShake);
      p = pivot + m * ((p - pivot) * vec3(1.0 - 0.045 * w, 1.0, 1.0 - 0.045 * w));
      p.y += (-0.17 + sin(q * 1.31) * 0.07 * uShake) * w;
      n = m * n;
    }
  }
`;

function patchPieces(material, uniforms, paint) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + PIECE_VERTEX);
    if (paint) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal); vec3 moved = vec3(position); movePiece(moved, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = moved;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWarn;\nvarying vec3 vFlat;\nvarying float vLip;\nuniform vec3 uLip;\nuniform float uBlink;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, uLip, vLip);
          if (vWarn > 0.0) {
            // Hazard tape in amber: neither team owns that colour.
            float a = atan(vFlat.z, vFlat.x) * 60.0 / 6.28318 + length(vFlat.xz) * 1.1;
            float w = fwidth(a) + 0.02;
            float f = abs(fract(a) - 0.5);
            float stripe = smoothstep(0.25 - w, 0.25 + w, f);
            vec3 tape = mix(vec3(1.0, 0.42, 0.02), vec3(1.0, 0.72, 0.12), stripe);
            diffuseColor.rgb = mix(diffuseColor.rgb, tape, uBlink * step(-0.6, vFlat.y));
          }`);
    } else {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 moved = vec3(position); vec3 unused = vec3(0.0, 1.0, 0.0); movePiece(moved, unused); vec3 transformed = moved;');
    }
  };
  return material;
}

// ---------------------------------------------------------------- the set

export function createWorld(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const uTime = { value: 0 };
  const pieceUniforms = { uRing: { value: Array.from({ length: RINGS }, () => new THREE.Vector2(0, -1)) }, uClock: { value: 0 }, uShake: { value: 1 }, uBlink: { value: 0 }, uEdge: { value: 0 }, uLip: { value: new THREE.Color() } };
  let clock = 0;
  let reduced = false;

  // Light: one sun from the upper left, and a soft fill that is warm above and turquoise below.
  const sun = new THREE.DirectionalLight('#fff8ec', 3.0);
  sun.position.set(-13, 24, 8);
  sun.target.position.set(1, -2, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14.5, right: 14.5, top: 14, bottom: -14, near: 6, far: 48 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 5;
  sun.shadow.intensity = 0.95;
  const fill = new THREE.HemisphereLight('#eef8ff', '#9fd9e4', 1.2);
  // A low bounce from the front, so that faces and labels never go grey. It hardly touches the floor.
  const bounce = new THREE.DirectionalLight('#fff4e0', 0.95);
  bounce.position.set(5, 3, 30);
  root.add(sun, sun.target, fill, bounce);

  // ---- backdrop: the sunburst from the front of the box
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(220, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { a: { value: linear('#ffd23f') }, b: { value: linear('#ffdf6e') }, c: { value: linear('#fff0b0') } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform vec3 a; uniform vec3 b; uniform vec3 c;
        void main() {
          vec3 d = normalize(vDir);
          float ang = atan(d.y + 0.06, d.x) * 28.0 / 6.28318;
          float f = abs(fract(ang) - 0.5);
          float w = fwidth(ang) + 0.001;
          float ray = w > 0.5 ? 0.5 : smoothstep(0.25 - w, 0.25 + w, f);
          vec3 col = mix(a, b, ray);
          col = mix(col, c, smoothstep(0.42, 0.0, length(vec2(d.x, d.y + 0.06))) * 0.75);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -10;
  root.add(dome);

  // ---- the machine's top deck, with the round opening
  const deck = new THREE.Mesh(
    new THREE.RingGeometry(TUB_R + 0.6, 150, 96, 6).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { a: { value: linear('#ffd23f') }, b: { value: linear('#ffda59') }, dark: { value: linear('#e79a1c') } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform vec3 a; uniform vec3 b; uniform vec3 dark;
        // Soft contact shadows, painted by hand under the things that never move.
        float pool(vec2 c, vec2 s, float t) {
          vec2 q = vP - c; float co = cos(t), si = sin(t);
          q = abs(vec2(co * q.x - si * q.y, si * q.x + co * q.y)) - s;
          return 1.0 - smoothstep(-0.4, 2.2, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
        }
        void main() {
          float r = length(vP);
          float ang = atan(vP.y, vP.x) * 28.0 / 6.28318;
          float f = abs(fract(ang) - 0.5);
          float w = fwidth(ang) + 0.001;
          vec3 col = mix(a, b, smoothstep(0.25 - w, 0.25 + w, f));
          float s = (1.0 - smoothstep(${(TUB_R + 1).toFixed(1)}, ${(TUB_R + 4.2).toFixed(1)}, r - vP.x * 0.045)) * 0.75;
          s = max(s, pool(vec2(-24.3, -15.6), vec2(4.2, 2.0), 0.5));
          s = max(s, pool(vec2(26.4, 12.6), vec2(4.6, 1.0), -0.7) * 0.8);
          s = max(s, pool(vec2(1.4, -29.6), vec2(24.5, 1.8), 0.0) * 0.9);
          s = max(s, pool(vec2(25.2, -15.4), vec2(1.6, 1.6), 0.0) * 0.8);
          col = mix(col, dark, s * 0.62);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  deck.position.y = DECK_Y;
  root.add(deck);

  const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, envMapIntensity: 0.8 });
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const props = new Kit();

  // Rolled chrome lip and the wall going down to the water.
  props.add(new THREE.TorusGeometry(TUB_R + 0.55, 0.72, 14, 96), PAL.cream, { rot: [Math.PI / 2, 0, 0], at: [0, DECK_Y + 0.12, 0] });
  props.add(new THREE.TorusGeometry(TUB_R + 1.55, 0.2, 8, 96), PAL.teal, { rot: [Math.PI / 2, 0, 0], at: [0, DECK_Y + 0.08, 0] });
  const wall = new THREE.CylinderGeometry(TUB_R, TUB_R, 4.4, 72, 1, true);
  wall.scale(-1, 1, 1);
  const flip = wall.attributes.normal;
  for (let i = 0; i < flip.count; i++) flip.setXYZ(i, -flip.getX(i), 0, -flip.getZ(i));
  props.add(wall, '#cfe9e4', { at: [0, DECK_Y - 2.1, 0], colorAt: (x, y) => linear(y > 0 ? '#fff3d9' : '#5fc7c6') });

  // Control panel along the back, with the wash dial.
  const panelTilt = new THREE.Matrix4().makeRotationX(-0.16).setPosition(0, DECK_Y + 4.6, -30.5);
  props.add(slab(48, 10.4, 2.6, 1.6, 0.4), PAL.cream, { parent: panelTilt });
  props.add(slab(45.6, 8, 0.5, 1.1, 0.12), PAL.teal, { parent: panelTilt, at: [0, 0, 1.25] });
  for (const [x, c] of [[-17.5, PAL.butter], [-12.5, PAL.pink], [12.5, PAL.mint], [17.5, PAL.tangerine]]) {
    props.add(new THREE.CylinderGeometry(1.75, 1.9, 0.5, 32), PAL.cream, { parent: panelTilt, at: [x, 0.7, 1.7], rot: [Math.PI / 2, 0, 0] });
    props.add(new THREE.CylinderGeometry(1.2, 1.4, 1.1, 32), c, { parent: panelTilt, at: [x, 0.7, 2.3], rot: [Math.PI / 2, 0, 0] });
    props.add(slab(0.3, 1.1, 0.3, 0.1, 0.04), '#fffdf6', { parent: panelTilt, at: [x, 1.05, 2.9], rot: [0, 0, x * 0.07] });
    props.add(slab(3.2, 0.34, 0.2, 0.12, 0.04), '#d5f3ea', { parent: panelTilt, at: [x, -2.4, 1.5] });
  }

  // Poles for the washing lines, striped like a barber's pole in mint so no team owns them.
  for (const x of [-33, 33]) {
    props.add(new THREE.CylinderGeometry(0.62, 0.7, 30, 16, 30), PAL.cream, { at: [x, DECK_Y + 11.4, -35], colorAt: (px, py) => linear(Math.floor((py + 15) / 3) % 2 ? '#fff3d9' : '#7fd3c4') });
    props.add(new THREE.SphereGeometry(1.15, 20, 14), PAL.tangerine, { at: [x, DECK_Y + 26.8, -35] });
  }

  // A cotton reel on the deck, and a peg somebody dropped.
  const reel = new THREE.Matrix4().setPosition(24.6, DECK_Y, -16);
  props.add(lathe([[0, 0], [2.4, 0], [2.5, 0.2], [2.4, 0.6], [1.5, 0.95], [1.5, 1]], 32), PAL.wood, { parent: reel });
  props.add(lathe([[1.5, 0.95], [2.0, 1.2], [2.05, 1.5], [2.0, 1.8], [2.07, 2.1], [2.0, 2.4], [2.07, 2.7], [2.0, 3.0], [2.07, 3.3], [2.0, 3.6], [1.5, 3.9]], 32), PAL.lilac, { parent: reel });
  props.add(lathe([[1.5, 3.85], [2.4, 4.2], [2.5, 4.6], [2.4, 4.8], [0.6, 4.8], [0.55, 4.2], [0, 4.2]], 32), PAL.wood, { parent: reel });

  const peg = (kit, parent) => {
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(-3.6, 0.12); shape.lineTo(-3.3, 0.02); shape.lineTo(-0.2, 0.06); shape.lineTo(3.2, 0.5); shape.lineTo(3.5, 0.95);
      shape.lineTo(3.1, 1.12); shape.lineTo(-0.2, 0.95); shape.lineTo(-3.2, 0.72); shape.lineTo(-3.6, 0.5);
      kit.add(new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }).translate(0, 0, -0.5), s > 0 ? PAL.wood : '#f3c98c', { parent, rot: [s < 0 ? Math.PI : 0, 0, 0] });
    }
    for (let i = -1; i <= 1; i++) kit.add(new THREE.TorusGeometry(0.62, 0.13, 8, 20), PAL.chrome, { parent, at: [0, 0, i * 0.27] });
    kit.add(new THREE.CylinderGeometry(0.09, 0.09, 2.1, 6), PAL.chrome, { parent, at: [0.75, 0.55, 0.62], rot: [0, 0, 1.2] });
  };
  const pegMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const pegKit = new Kit();
  peg(pegKit, new THREE.Matrix4());
  const pegGeometry = pegKit.build();
  root.add(new THREE.Mesh(props.build(), toy));

  const deckPeg = new THREE.Mesh(pegGeometry, pegMaterial);
  deckPeg.position.set(25.6, DECK_Y + 0.62, 12);
  deckPeg.rotation.set(Math.PI / 2, 0, 0.75);
  root.add(deckPeg);

  // Printed band round the opening.
  const [bandCanvas, bandCtx] = canvas(2048, 128);
  const bandTexture = texture(bandCanvas, { wrap: true });
  const band = new THREE.Mesh(
    new THREE.RingGeometry(TUB_R + 3.1, TUB_R + 5.1, 120, 1),
    new THREE.MeshBasicMaterial({ map: bandTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  {
    const p = band.geometry.attributes.position;
    const uv = band.geometry.attributes.uv;
    const per = 121;
    for (let i = 0; i < p.count; i++) uv.setXY(i, -((i % per) / 120) * 4 + 0.27, i < per ? 0 : 1);
  }
  band.rotation.x = -Math.PI / 2;
  band.position.y = DECK_Y + 0.03;
  root.add(band);

  // Wash dial. The hand runs from WASH to SPIN with the round.
  const [dialCanvas, dialCtx] = canvas(512);
  const dialTexture = texture(dialCanvas);
  const dialRoot = new THREE.Group();
  dialRoot.applyMatrix4(panelTilt);
  const dialFace = new THREE.Mesh(new THREE.CircleGeometry(3.7, 48), new THREE.MeshStandardMaterial({ map: dialTexture, roughness: 0.3 }));
  dialFace.position.z = 1.62;
  const handKit = new Kit();
  handKit.add(new THREE.CylinderGeometry(1.25, 1.5, 0.9, 32), PAL.butter, { rot: [Math.PI / 2, 0, 0] });
  handKit.add(slab(0.5, 2.3, 0.5, 0.2, 0.08), PAL.tangerine, { at: [0, 0.7, 0.45] });
  const dialHand = new THREE.Mesh(handKit.build(), toy);
  dialHand.position.z = 2;
  dialRoot.add(dialFace, dialHand);
  root.add(dialRoot);

  // The washing powder.
  const [boxCanvas, boxCtx] = canvas(1024);
  const boxTexture = texture(boxCanvas);
  const boxGeometry = new THREE.BoxGeometry(8.6, 12.4, 3.6);
  {
    // Atlas: the front is the left 0.7 of the canvas, sides and top use the right strip.
    const uv = boxGeometry.attributes.uv;
    const rects = [[0.71, 0.16, 0.29, 0.84], [0.71, 0.16, 0.29, 0.84], [0.71, 0.01, 0.29, 0.13], [0.71, 0.01, 0.29, 0.13], [0, 0, 0.7, 1], [0, 0, 0.7, 1]];
    for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, rects[f][0] + uv.getX(i) * rects[f][2], rects[f][1] + uv.getY(i) * rects[f][3]);
  }
  const box = new THREE.Mesh(boxGeometry, new THREE.MeshStandardMaterial({ map: boxTexture, roughness: 0.55 }));
  box.position.set(-24.6, DECK_Y + 6.2, -16.4);
  box.rotation.y = 0.5;
  root.add(box);

  // ---- laundry
  const lines = new Kit();
  const rail = (y, z, sag) => (x) => new THREE.Vector3(x, y - sag * (1 - (x / 33) ** 2), z);
  const hang = (at, x, w, h, colorAt, top = 0) => {
    const p = at(x);
    const g = new THREE.PlaneGeometry(w, h, Math.max(4, Math.round(w)), 12);
    lines.add(g, '#fff', { at: [p.x, p.y - h / 2 + top, p.z], colorAt, sway: (px, py) => (h / 2 - py) / 12 });
    for (const s of [-0.42, 0.42]) lines.add(slab(0.42, 1.5, 0.5, 0.1, 0.06), PAL.wood, { at: [p.x + w * s, at(x + w * s).y + 0.1, p.z + 0.1] });
  };
  const plain = (c) => () => linear(c);
  const bands = (a, b, n) => (x, y, z, q) => linear(Math.floor(Math.floor(q / n.cols) / n.rows) % 2 ? a : b);
  const back = rail(21, -36, 4.5);
  const front = rail(15.6, -34, 4.4);
  const curve = (at) => new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => at(-33 + i * 5.5)));
  for (const at of [back, front]) lines.add(new THREE.TubeGeometry(curve(at), 48, 0.14, 6), '#fffaf0');
  const shirt = (at, x, c, trim) => {
    hang(at, x, 7, 8, plain(c));
    const p = at(x);
    for (const s of [-1, 1]) {
      const sleeve = new THREE.PlaneGeometry(3.4, 3, 4, 4);
      const v = sleeve.attributes.position;
      for (let i = 0; i < v.count; i++) v.setY(i, v.getY(i) - (v.getX(i) * s + 1.7) * 0.62);
      lines.add(sleeve, c, { at: [p.x + s * 5, p.y - 1.5, p.z], sway: () => 0.25, colorAt: (px) => linear(px * s > 0.9 ? trim : c) });
    }
    lines.add(new THREE.CircleGeometry(1.35, 20, Math.PI, Math.PI), trim, { at: [p.x, p.y + 0.02, p.z + 0.06] });
  };
  hang(front, -23, 9, 13, bands('#fff6e2', '#8fdcc6', { cols: 9, rows: 3 }));
  shirt(front, -9.5, '#ffc2cd', '#fff6e2');
  hang(front, 4.6, 11, 9.5, plain('#fff8ea'));
  shirt(front, 17.5, '#8adacf', '#fff6e2');
  hang(front, 27, 5, 7, bands('#ffb25c', '#fff1d0', { cols: 5, rows: 2 }));
  hang(back, -16, 12, 9, plain('#d9ccf6'));
  hang(back, 11, 13, 11, bands('#fff6e2', '#ffcf6b', { cols: 13, rows: 1 }));
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway; uniform float uTime;')
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal);
        float ph = position.x * 0.55 + uTime * 1.5 + position.y * 0.16;
        objectNormal = normalize(objectNormal + vec3(-cos(ph) * 0.45 * step(0.001, aSway), 0.0, 0.0));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.z += (sin(ph) * 0.55 + sin(uTime * 0.9) * 0.9) * aSway; transformed.x += sin(uTime * 0.7 + position.y * 0.2) * 0.25 * aSway;');
    // Sun through cotton.
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.34;');
  };
  root.add(new THREE.Mesh(lines.build(true), cloth));

  // ---- water
  const noise = waterNoise();
  const water = new THREE.Mesh(new THREE.CircleGeometry(TUB_R + 0.1, 72).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  const uPillar = { value: 4 };
  water.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime, uNoise: { value: noise }, uPillar });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP; uniform float uTime; uniform float uPillar; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', /* glsl */ `
        float r = length(vP);
        float t = uTime;
        // The whole tub turns slowly, like a machine on its gentle setting.
        float an = -t * 0.035;
        vec2 q = mat2(cos(an), -sin(an), sin(an), cos(an)) * vP;
        vec3 n0 = texture2D(uNoise, q * 0.021 + vec2(t * 0.004, 0.0)).rgb;
        vec2 warp = (n0.bg - 0.5) * 0.09;
        vec3 n1 = texture2D(uNoise, q * 0.05 + warp + vec2(0.0, t * 0.008)).rgb;
        vec3 n2 = texture2D(uNoise, q * 0.041 - warp + vec2(t * 0.007, 0.37)).rgb;
        float glint = smoothstep(0.15, 0.05, n1.r) * smoothstep(0.4, 0.1, n2.r);
        float lace = smoothstep(0.09, 0.03, n1.r) * 0.2;
        vec3 deep = vec3(0.012, 0.42, 0.47);
        vec3 lit = vec3(0.055, 0.63, 0.64);
        vec3 col = mix(deep, lit, smoothstep(0.3, 0.7, n0.b));
        col = mix(col, vec3(0.36, 0.88, 0.85), clamp(glint * 0.85 + lace, 0.0, 1.0));
        // Suds: a collar at the wall and round the agitator, and rafts that wander between.
        float cloud = texture2D(uNoise, q * 0.017 + vec2(0.31, t * 0.0025)).b;
        float bias = smoothstep(3.4, 0.0, ${TUB_R.toFixed(1)} - r) * 0.32 + smoothstep(1.7, 0.0, abs(r - uPillar)) * 0.13;
        float raft = cloud * 0.8 + bias + (n1.g - 0.4) * 0.12;
        float foam = smoothstep(0.655, 0.675, raft);
        float rim = smoothstep(0.62, 0.655, raft) * 0.45;
        // Bubbles in the suds: round, two sizes, and only just there.
        vec3 fine = texture2D(uNoise, q * 0.16).rgb;
        vec3 finer = texture2D(uNoise, q * 0.34 + 0.4).rgb;
        vec3 suds = mix(vec3(1.0), vec3(0.8, 0.95, 0.97), smoothstep(0.42, 0.62, fine.g) * 0.8 + smoothstep(0.45, 0.6, finer.g) * 0.3);
        col = mix(col, vec3(0.55, 0.93, 0.92), rim);
        col = mix(col, suds, foam);
        diffuseColor.rgb = col;`);
  };
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  root.add(water);

  // ---- foam piles: heaps of round suds, one instanced draw per ball size
  const suds = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, envMapIntensity: 0.5 });
  suds.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH; varying vec3 vN2;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 where = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        transformed.y += sin(uTime * 1.1 + where.x * 0.5 + where.z * 0.7) * 0.12;
        vH = (instanceMatrix * vec4(transformed, 1.0)).y; vN2 = normalize(normalMatrix * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH; varying vec3 vN2;')
      .replace('#include <color_fragment>', `
        float low = smoothstep(${(WATER_Y + 2.6).toFixed(1)}, ${(WATER_Y - 0.1).toFixed(1)}, vH);
        diffuseColor.rgb = mix(vec3(1.0), vec3(0.62, 0.89, 0.93), low * 0.8);
        float edge = 1.0 - abs(vN2.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.86, 1.0), edge * edge * 0.5);`);
  };
  const heaps = [
    // angle, distance, width, height
    [2.62, 17.0, 3.4, 2.6], [2.95, 17.6, 2.6, 1.7], [2.2, 17.4, 2.6, 1.7], [-2.35, 16.9, 3.3, 2.7], [-2.72, 17.7, 2.3, 1.5],
    [-1.95, 17.4, 2.8, 2.1], [-1.55, 17.8, 2.6, 1.6], [-1.15, 17.5, 2.9, 2.2], [-0.22, 17.3, 2.8, 1.9], [0.12, 17.6, 2.3, 1.4],
    [0.62, 16.8, 3.4, 2.7], [0.98, 17.6, 2.4, 1.6], [1.35, 17.9, 2.2, 1.2], [1.78, 17.9, 2.2, 1.2], [-0.62, 14.2, 1.7, 0.5], [2.45, 13.4, 1.8, 0.8], [0.4, 13.6, 1.3, 0.6],
  ];
  const balls = [[], []];
  heaps.forEach(([a, d, w, h], k) => {
    const count = Math.round(9 + w * h * 2.2);
    for (let i = 0; i < count; i++) {
      const s = k * 50 + i;
      const u = Math.sqrt((i + 0.5) / count);
      const t = i * 2.4 + k;
      const size = (0.95 - u * 0.45) * (0.65 + hash(s) * 0.6) * (0.55 + w * 0.2);
      const along = Math.cos(t) * u * w;
      const across = Math.sin(t) * u * w * 0.55;
      const x = Math.cos(a) * (d + across) - Math.sin(a) * along;
      const z = Math.sin(a) * (d + across) + Math.cos(a) * along;
      const r = Math.hypot(x, z);
      const keep = Math.min(1, (TUB_R - size * 0.7) / r);
      balls[size > 0.85 ? 0 : 1].push([x * keep, WATER_Y + h * (1 - u * u) * (0.55 + hash(s + 9) * 0.5) + size * 0.05, z * keep, size]);
    }
  });
  balls.forEach((list, k) => {
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, k ? 2 : 4), suds, list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, y, z, s], i) => mesh.setMatrixAt(i, m.makeScale(s, s * 0.94, s).setPosition(x, y, z)));
    mesh.frustumCulled = false;
    root.add(mesh);
  });

  // ---- things adrift
  const adrift = [];
  const float = (mesh, x, z, y, tilt, turn, size, seed) => {
    mesh.scale.setScalar(size);
    root.add(mesh);
    adrift.push({ mesh, x, z, y, tilt, turn, seed });
  };
  const duck = new Kit();
  duck.add(new THREE.SphereGeometry(1, 32, 22), '#ffcb1f', { scale: [2.05, 1.35, 1.6], at: [0, 0.35, 0] });
  duck.add(new THREE.SphereGeometry(1, 24, 16), '#ffcb1f', { scale: [0.95, 0.85, 0.85], at: [-1.75, 1.05, 0], rot: [0, 0, 0.7] });
  duck.add(new THREE.SphereGeometry(1.12, 28, 20), '#ffd533', { at: [1.15, 2.25, 0] });
  duck.add(new THREE.SphereGeometry(1, 20, 14), '#ff8a1f', { scale: [0.72, 0.2, 0.55], at: [2.2, 2.2, 0], rot: [0, 0, 0.12] });
  duck.add(new THREE.SphereGeometry(1, 20, 14), '#f0700f', { scale: [0.55, 0.16, 0.45], at: [2.12, 1.98, 0], rot: [0, 0, -0.12] });
  for (const s of [-1, 1]) {
    duck.add(new THREE.SphereGeometry(1, 20, 14), '#ffbe0a', { scale: [1.05, 0.72, 0.35], at: [-0.35, 0.72, s * 1.42], rot: [s * 0.2, 0, 0.32] });
    duck.add(new THREE.SphereGeometry(0.21, 14, 10), INK, { at: [1.92, 2.58, s * 0.56] });
    duck.add(new THREE.SphereGeometry(0.075, 8, 6), '#ffffff', { at: [2.06, 2.68, s * 0.58] });
  }
  float(new THREE.Mesh(duck.build(), toy), 13.4, -7.4, 0.1, 0.05, 0.75 + Math.PI, 1.12, 1);

  const button = (c, rim) => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 1.45, 0, Math.PI * 2);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const h = new THREE.Path();
      h.absarc(x * 0.42, y * 0.42, 0.22, 0, Math.PI * 2, true);
      shape.holes.push(h);
    }
    const k = new Kit();
    k.add(new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false, curveSegments: 32 }), c, { rot: [-Math.PI / 2, 0, 0] });
    k.add(new THREE.TorusGeometry(1.6, 0.27, 12, 40), rim, { rot: [Math.PI / 2, 0, 0], at: [0, 0.14, 0] });
    return new THREE.Mesh(k.build(), toy);
  };
  float(button('#c9b6f2', '#b59cec'), 12.9, 7.6, 0.12, 0.16, 0.3, 1.05, 2);
  float(button('#ffc2cd', '#ffa9ba'), -14.6, -3.4, 0.12, -0.14, 0.9, 0.85, 3);
  float(button('#ffb648', '#ff9d2e'), -7.4, 14.3, 0.1, 0.1, 0.2, 0.7, 4);
  const pegMesh = (r) => { const m = new THREE.Mesh(pegGeometry, pegMaterial); m.userData.lie = r; return m; };
  float(pegMesh(1), -13.8, 5.4, 0.2, 0.05, 1.05, 0.85, 5);
  float(pegMesh(1), 5.8, -14.6, 0.2, 0.05, -0.35, 0.72, 6);

  // ---- platform and what holds it up
  let arenaId = null;
  let platform = null;
  let pillar = null;
  let topTexture = null;
  let topCtx = null;
  const depth = patchPieces(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), pieceUniforms, false);

  function printTop() {
    if (!topCtx) return;
    const S = topCtx.canvas.width;
    topCtx.setTransform(1, 0, 0, 1, S / 2, S / 2);
    PRINTS[arenaId](topCtx, S / 2);
    topCtx.setTransform(1, 0, 0, 1, 0, 0);
    // The plain corner that the edges sample.
    topCtx.fillStyle = '#ffffff';
    topCtx.fillRect(0, 0, 48, 48);
    topTexture.needsUpdate = true;
  }

  function buildPillar(id) {
    const k = new Kit();
    if (id === 'drum') {
      // Open legs, so the hole really does show the water.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        k.add(new THREE.CylinderGeometry(0.2, 0.3, 7, 10), '#e4eeee', { at: [Math.cos(a) * 3, -4, Math.sin(a) * 3] });
      }
      for (const y of [-1.2, -3.6, -6.2]) k.add(new THREE.TorusGeometry(3, 0.24, 10, 48), y === -3.6 ? '#2bb7b3' : '#e4eeee', { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
    } else {
      const [body, trim] = id === 'soap' ? ['#fff3d9', '#a9e5cf'] : ['#fff3d9', '#2bb7b3'];
      k.add(lathe([[2.75, -1.1], [2.75, -1.6], [1.9, -2.0], [1.55, -3.2], [1.6, -4.2], [2.1, -5.3], [3.3, -6.2], [4.4, -6.6], [4.6, -7.2]], 40), body);
      k.add(lathe([[2.95, -1.0], [3.0, -1.25], [2.95, -1.5]], 40), trim);
      k.add(lathe([[1.62, -3.3], [1.8, -3.6], [1.64, -3.95]], 40), trim);
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Shape();
        fin.moveTo(1.2, -3.4); fin.quadraticCurveTo(2.6, -3.7, 3.3, -5.0); fin.quadraticCurveTo(3.9, -6.0, 4.9, -6.4); fin.lineTo(4.9, -7.2); fin.lineTo(1.2, -7.2);
        k.add(new THREE.ExtrudeGeometry(fin, { depth: 0.4, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }).translate(0, 0, -0.2), trim, { rot: [0, (i * Math.PI) / 2 + 0.6, 0] });
      }
    }
    const mesh = new THREE.Mesh(k.build(), toy);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function setArena(id) {
    if (id === arenaId || !ARENAS[id]) return;
    arenaId = id;
    if (platform) {
      root.remove(platform, pillar);
      platform.geometry.dispose();
      platform.material.dispose();
      pillar.geometry.dispose();
      topTexture.dispose();
    }
    const style = STYLES[id];
    pieceUniforms.uLip.value.set(style.edge);
    const [c, g] = canvas(2048);
    topCtx = g;
    topTexture = texture(c);
    printTop();
    platform = new THREE.Mesh(
      platformGeometry(id, style),
      patchPieces(new THREE.MeshStandardMaterial({ map: topTexture, vertexColors: true, roughness: style.rough, metalness: style.metal, envMapIntensity: style.env }), pieceUniforms, true),
    );
    platform.customDepthMaterial = depth;
    platform.castShadow = platform.receiveShadow = true;
    platform.frustumCulled = false;
    pillar = buildPillar(id);
    uPillar.value = id === 'drum' ? 3.2 : 4.6;
    root.add(platform, pillar);
  }

  function printSet() {
    // Band round the opening.
    let g = bandCtx;
    g.clearRect(0, 0, 2048, 128);
    g.fillStyle = '#f0a51e';
    g.font = `92px ${DISPLAY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['WASH', 'RINSE', 'SPIN', 'REPEAT'].forEach((w, i) => g.fillText(w, 256 + i * 512, 68, 440));
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(i * 512, 64, 20, 0, 7); g.fill(); }
    g.beginPath(); g.arc(2048, 64, 20, 0, 7); g.fill();
    bandTexture.needsUpdate = true;

    // Dial.
    g = dialCtx;
    g.setTransform(1, 0, 0, 1, 256, 256);
    g.fillStyle = '#fffaf0';
    g.fillRect(-256, -256, 512, 512);
    ringLine(g, 244, 14, '#ffd23f');
    g.fillStyle = INK;
    for (let i = 0; i < 48; i++) {
      g.save(); g.rotate((i / 48) * Math.PI * 2); g.fillRect(-2, -228, i % 4 ? 3 : 7, i % 4 ? 12 : 24); g.restore();
    }
    g.font = `40px ${DISPLAY}`;
    ['WASH', 'RINSE', 'SPIN'].forEach((w, i) => arcText(g, w, 172, -Math.PI / 2 + (i * Math.PI * 2) / 3 + 0.15, 4));
    g.setTransform(1, 0, 0, 1, 0, 0);
    dialTexture.needsUpdate = true;

    // Box of powder.
    g = boxCtx;
    const W = 717;
    g.fillStyle = '#17a7a8';
    g.fillRect(0, 0, 1024, 1024);
    g.save();
    g.beginPath(); g.rect(0, 0, W, 1024); g.clip();
    g.translate(W / 2, 430);
    for (let i = 0; i < 32; i++) {
      g.fillStyle = i % 2 ? '#ffd23f' : '#fff3d9';
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 1100, (i / 32) * Math.PI * 2, ((i + 1) / 32) * Math.PI * 2); g.fill();
    }
    g.fillStyle = '#17a7a8';
    g.beginPath(); g.ellipse(0, 0, 330, 250, 0, 0, 7); g.fill();
    g.strokeStyle = '#fffaf0'; g.lineWidth = 14;
    g.beginPath(); g.ellipse(0, 0, 300, 222, 0, 0, 7); g.stroke();
    g.rotate(-0.1);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `140px ${DISPLAY}`;
    g.fillStyle = INK; g.fillText('Tether', 6, 8, 540);
    g.fillStyle = '#fffaf0'; g.fillText('Tether', 0, 0, 540);
    g.font = `800 40px ${TEXT}`;
    g.fillText('WASHING POWDER', 0, 104, 420);
    g.restore();
    g.fillStyle = '#17a7a8';
    g.fillRect(0, 790, W, 234);
    g.fillStyle = '#fffaf0';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(i * 90, 792, 52, 0, 7); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `60px ${DISPLAY}`;
    g.fillText('STRONG HOLD', W / 2, 910, 620);
    g.font = `700 32px ${TEXT}`;
    g.fillText('For pairs that stick together', W / 2, 968, 620);
    g.fillStyle = '#fff3d9'; g.fillRect(W + 10, 0, 307, 860);
    g.fillStyle = '#17a7a8'; g.fillRect(W + 10, 600, 307, 260);
    g.save(); g.translate(W + 163, 300); g.rotate(-Math.PI / 2);
    g.font = `110px ${DISPLAY}`; g.fillText('Tether', 0, 0, 480); g.restore();
    g.fillStyle = '#ffd23f'; g.fillRect(W + 10, 864, 307, 160);
    boxTexture.needsUpdate = true;
  }
  printSet();

  // Canvas text drawn before the web fonts arrive would keep the fallback for ever.
  if (document.fonts?.load) {
    Promise.all([document.fonts.load('64px Chango'), document.fonts.load('800 32px Figtree')])
      .then((sets) => { if (sets.some((s) => s.length)) { printSet(); printTop(); } })
      .catch(() => {});
  }

  function update(view, events, dt) {
    clock += dt;
    uTime.value = clock;
    const { arena, time } = view;
    if (arena.id && arena.id !== arenaId) setArena(arena.id);
    pieceUniforms.uClock.value = time;
    // Everything about the rings comes from the view, so a replay can jump about in time.
    let blink = 0;
    pieceUniforms.uEdge.value = -1;
    for (let i = 0; i < RINGS; i++) {
      const outer = edgeOf(i, arena.fullRadius, arena.hole);
      const inner = edgeOf(i + 1, arena.fullRadius, arena.hole);
      const state = pieceUniforms.uRing.value[i];
      const fallen = arena.radius < outer - 0.01;
      state.y = fallen ? Math.max(0, time - ROUND.shrink[i].at) : -1;
      state.x = 0;
      if (!fallen && pieceUniforms.uEdge.value < 0) pieceUniforms.uEdge.value = i;
      if (!fallen && arena.nextRadius != null && Math.abs(arena.nextRadius - inner) < 0.01) {
        const k = 1 - Math.min(1, Math.max(0, (arena.dropIn ?? 0) / ROUND.warn));
        state.x = 0.45 + 0.55 * k;
        // Blinks faster as the drop comes closer. Steady for people who asked for less motion.
        const phase = k * ROUND.warn * (2.2 + k * 1.6);
        blink = reduced ? 0.8 : phase % 1 < 0.6 ? 0.95 : 0.35;
      }
    }
    pieceUniforms.uBlink.value = blink;
    if (pillar) {
      const gone = arena.radius <= arena.hole + 0.01 ? Math.max(0, time - LAST - 0.25) : 0;
      pillar.position.y = -Math.min(12, gone * gone * 9);
      pillar.visible = pillar.position.y > -8;
    }
    dialHand.rotation.z = -Math.min(1, time / LAST) * Math.PI * 1.98;
    for (const f of adrift) {
      const t = clock * 0.8 + f.seed * 1.9;
      f.mesh.position.set(f.x + Math.sin(t * 0.31) * 0.5, WATER_Y + f.y + Math.sin(t) * 0.16, f.z + Math.cos(t * 0.27) * 0.5);
      f.mesh.rotation.set((f.mesh.userData.lie ? Math.PI / 2 : 0) + Math.sin(t * 0.9) * 0.06, 0, 0);
      f.mesh.rotation.order = 'YXZ';
      f.mesh.rotation.y = f.turn + Math.sin(t * 0.23) * 0.2;
      f.mesh.rotation.z = f.tilt + Math.sin(t * 0.7) * 0.07;
    }
  }

  return {
    setArena,
    update,
    reset() {
      for (const s of pieceUniforms.uRing.value) s.set(0, -1);
    },
    setReducedMotion(on) {
      reduced = on;
      pieceUniforms.uShake.value = on ? 0.25 : 1;
    },
    /** Small screens get a smaller shadow map. */
    setShadowSize(size) {
      if (sun.shadow.mapSize.x === size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
  };
}
