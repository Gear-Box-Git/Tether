// The washing line: elastic, team-coloured, and the thing everybody has to be
// able to read at a glance. Fat and candy-striped when slack; thin, straight,
// humming and white hot when it is about to ruin somebody's day.
import * as THREE from '../../vendor/three.module.min.js';
import { ROPE, TEAMS } from '../config.js';

const { sin, cos, abs, min, max, PI, exp, hypot, floor } = Math;
const clamp = (v, lo, hi) => min(hi, max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Height above a sock's feet at which the line is tied on. */
export function attachHeight(b) {
  if (b.state === 'tumble') return 0.8;
  if (b.bracing || b.duck > 0) return 0.56;
  return 0.75;
}

/** Where a dangling sock clutches the line: just outside the rim, just below it. */
export function danglePoint(b, mate, out) {
  const r = hypot(b.x, b.z) || 1;
  // Inwards is towards the partner, which is outwards when it hangs in the drum's hole.
  const s = mate && (mate.x - b.x) * b.x + (mate.z - b.z) * b.z > 0 ? 1 : -1;
  out.x = b.x + (b.x / r) * s * 0.27;
  out.z = b.z + (b.z / r) * s * 0.27;
  out.y = max(-0.2, b.y + 0.72);
  return out;
}

const SEGMENTS = 64;
const SIDES = 7;
const PEG_AT = [0.2, 0.445, 0.555, 0.7, 0.83];
const PEGS = PEG_AT.length;
const MAX_POINTS = ROPE.nodes + 8;
const RIM_TOP = 0.17; // clears the platform's lip

function ropeTexture(team) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = team.color;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = team.light;
  if (team.id === 0) {
    // A twist of cream through the red. Drawn three times so that it tiles.
    for (const o of [-64, 0, 64]) {
      g.beginPath();
      g.moveTo(o, 0);
      g.lineTo(o + 20, 0);
      g.lineTo(o + 84, 64);
      g.lineTo(o + 64, 64);
      g.fill();
    }
  } else {
    for (const [x, y] of [[16, 16], [48, 48]]) {
      g.beginPath();
      g.ellipse(x, y, 10, 11, 0, 0, PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Somebody's best underwear.
function pantsTexture(team) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const shape = () => {
    g.beginPath();
    g.moveTo(14, 8);
    g.lineTo(114, 8);
    g.lineTo(122, 112);
    g.quadraticCurveTo(98, 124, 72, 112);
    g.lineTo(65, 72);
    g.lineTo(56, 112);
    g.quadraticCurveTo(30, 124, 6, 112);
    g.closePath();
  };
  shape();
  g.fillStyle = team.light;
  g.fill();
  g.save();
  shape();
  g.clip();
  g.fillStyle = team.color;
  if (team.id === 0) {
    // Hearts, for luck.
    for (const [x, y] of [[32, 46], [92, 46], [62, 52], [30, 88], [96, 88]]) {
      g.beginPath();
      g.moveTo(x, y + 13);
      g.bezierCurveTo(x - 20, y - 2, x - 9, y - 14, x, y - 4);
      g.bezierCurveTo(x + 9, y - 14, x + 20, y - 2, x, y + 13);
      g.fill();
    }
  } else {
    for (let y = 40; y < 130; y += 22) for (let x = ((y / 22) & 1) * 12; x < 130; x += 25) {
      g.beginPath();
      g.arc(x, y, 7, 0, PI * 2);
      g.fill();
    }
  }
  g.fillRect(0, 0, 128, 24);
  g.restore();
  shape();
  g.strokeStyle = team.id ? '#0b1450' : '#5a0f12';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A dolly peg: two prongs and a round head, astride the line.
function pegGeometry() {
  const parts = [
    new THREE.CapsuleGeometry(0.042, 0.24, 1, 5).rotateX(0.13).translate(0, -0.05, 0.06),
    new THREE.CapsuleGeometry(0.042, 0.24, 1, 5).rotateX(-0.13).translate(0, -0.05, -0.06),
    new THREE.SphereGeometry(0.088, 7, 5).translate(0, 0.17, 0),
  ];
  const pos = [];
  const nor = [];
  const idx = [];
  for (const p of parts) {
    const base = pos.length / 3;
    pos.push(...p.attributes.position.array);
    nor.push(...p.attributes.normal.array);
    for (const i of p.index.array) idx.push(base + i);
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function createLine(teamId) {
  const team = TEAMS[teamId];
  const group = new THREE.Group();

  // ---- the tube, whose buffers are rewritten in place
  const count = (SEGMENTS + 1) * (SIDES + 1);
  const geometry = new THREE.BufferGeometry();
  const attribute = (size) => new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  const position = attribute(3);
  const normal = attribute(3);
  const uv = attribute(2);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', uv);
  const index = [];
  for (let i = 1; i <= SEGMENTS; i++) {
    for (let j = 1; j <= SIDES; j++) {
      const q = i * (SIDES + 1) + j;
      const p = q - SIDES - 1;
      index.push(p - 1, q, p, p - 1, q - 1, q);
    }
  }
  geometry.setIndex(index);

  const cord = new THREE.MeshStandardMaterial({ map: ropeTexture(team), roughness: 0.6, emissive: team.id ? '#a8e2ff' : '#ffdf80', emissiveIntensity: 0 });
  const tube = new THREE.Mesh(geometry, cord);
  const ink = new THREE.MeshBasicMaterial({ color: team.dark, side: THREE.BackSide, shadowSide: THREE.BackSide });
  const inkWidth = { value: 0.035 };
  ink.onBeforeCompile = (s) => {
    s.uniforms.inkWidth = inkWidth;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float inkWidth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * inkWidth;');
  };
  const inkTeam = new THREE.Color(team.id ? '#0b1450' : '#5a0f12');
  const inkHot = new THREE.Color(team.color);
  const hull = new THREE.Mesh(geometry, ink);
  hull.castShadow = true;

  // ---- laundry
  const pegs = new THREE.InstancedMesh(pegGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.55 }), PEGS);
  pegs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pegColours = [new THREE.Color(team.color), new THREE.Color(team.light)];
  for (let i = 0; i < PEGS; i++) pegs.setColorAt(i, pegColours[i % 2]);
  const pantsGeometry = new THREE.PlaneGeometry(0.74, 0.62, 6, 6).translate(0, -0.31, 0);
  const pantsRest = pantsGeometry.attributes.position.array.slice();
  pantsGeometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const pantsMaterial = new THREE.MeshStandardMaterial({ map: pantsTexture(team), side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.85 });
  const pants = new THREE.Mesh(pantsGeometry, pantsMaterial);
  pants.matrixAutoUpdate = false;
  pants.castShadow = true;
  for (const m of [tube, hull, pegs, pants]) {
    m.frustumCulled = false;
    group.add(m);
  }

  // Control points, and how far along the line each one is.
  const px = new Float64Array(MAX_POINTS);
  const py = new Float64Array(MAX_POINTS);
  const pz = new Float64Array(MAX_POINTS);
  const along = new Float64Array(MAX_POINTS);
  // Centre line of the tube, kept so that pegs can sit on it.
  const cx = new Float64Array(SEGMENTS + 1);
  const cyy = new Float64Array(SEGMENTS + 1);
  const cz = new Float64Array(SEGMENTS + 1);
  let n = 0;
  let clock, heat, hum, humV, ya, yb, fresh, wasTight;
  const swing = new Float64Array(PEGS + 1);
  const swingV = new Float64Array(PEGS + 1);
  let drag = 1;
  let oldX = 0;
  let oldZ = 0;
  let velX = 0;
  let velZ = 0;

  function reset() {
    clock = teamId * 3.7;
    heat = 0;
    hum = 0;
    humV = 0;
    ya = yb = 0.75;
    fresh = true;
    wasTight = 0;
    velX = velZ = 0;
    swing.fill(0);
    swingV.fill(0);
  }
  reset();

  const put = (x, y, z) => {
    if (n && hypot(x - px[n - 1], y - py[n - 1], z - pz[n - 1]) < 0.07) return;
    if (n >= MAX_POINTS) return;
    px[n] = x;
    py[n] = y;
    pz[n] = z;
    n++;
  };
  const hang = { x: 0, y: 0, z: 0 };
  const m = new THREE.Matrix4();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3();

  // Go over the lip and down to the hands, rather than through the enamel.
  function rimPoint(b, arena, k) {
    const inner = arena.hole > 0 && hypot(b.x, b.z) < arena.hole + 0.3;
    const edge = inner ? arena.hole : arena.radius;
    const r = hypot(b.x, b.z) || 1;
    const s = inner ? -1 : 1;
    const at = edge + s * k;
    P.set((b.x / r) * at, 0, (b.z / r) * at);
    return P;
  }

  function update(rope, a, b, arena, dtRaw) {
    if (!rope || !a || !b) return;
    const dt = clamp(dtRaw || 0, 0, 0.05);
    clock += dt;
    const da = a.state === 'dangle';
    const db = b.state === 'dangle';
    const hanging = da || db;
    const falling = a.state === 'fall' || b.state === 'fall';
    const span = hypot(a.x - b.x, a.z - b.z);
    const tight = falling ? 0 : hanging ? 0.8 : smooth(ROPE.tautAt - 0.12, 1.02, span / rope.rest);
    const stretch = falling ? 0 : clamp((rope.stretch || 0) / 2.6, 0, 1);

    const ease = fresh ? 1 : 1 - exp(-dt * 20);
    ya += (attachHeight(a) - ya) * ease;
    yb += (attachHeight(b) - yb) * ease;
    heat += ((hanging ? 0.16 : stretch) - heat) * (fresh ? 1 : 1 - exp(-dt * 14));
    // Plucked whenever it snaps tight, and never quite still while it is.
    if (tight > 0.7 && wasTight <= 0.7) humV += 1;
    wasTight = tight;
    humV *= exp(-dt * 3.2);
    hum = clamp(humV * 0.09 + heat * 0.035, 0, 0.12) * tight;

    // ---- control points: end, chain, end
    const nodes = rope.nodes;
    n = 0;
    const ay = a.y + ya;
    const by = b.y + yb;
    if (da) {
      danglePoint(a, b, hang);
      put(hang.x, hang.y, hang.z);
      rimPoint(a, arena, 0.13);
      put(P.x, max(hang.y + 0.05, RIM_TOP * 0.65), P.z);
      rimPoint(a, arena, -0.12);
      put(P.x, RIM_TOP, P.z);
    } else put(a.x, ay, a.z);

    const sag = falling ? 0 : 1 - tight;
    for (let i = 0; i < nodes.length; i++) {
      const f = (i + 1) / (nodes.length + 1);
      let { x, z } = nodes[i];
      const ends = sin(PI * f);
      let y = lerp(da ? RIM_TOP : ay, db ? RIM_TOP : by, f);
      y -= sag * ends * 0.36;
      if (falling) y += sin(f * 9 + clock * 11) * 0.3 * ends;
      if (hanging) {
        // Chain points past the rim belong to the overhang drawn above.
        const h = da ? a : b;
        const near = da ? f : 1 - f;
        rimPoint(h, arena, -0.35);
        const outX = h.x - P.x;
        const outZ = h.z - P.z;
        const l = hypot(outX, outZ) || 1;
        if (((x - P.x) * outX + (z - P.z) * outZ) / l > 0 && near < 0.75) continue;
        y = max(y, RIM_TOP);
      } else if (a.y >= 0 && b.y >= 0) y = max(y, 0.14);
      put(x, y, z);
    }
    if (db) {
      danglePoint(b, a, hang);
      rimPoint(b, arena, -0.12);
      put(P.x, RIM_TOP, P.z);
      rimPoint(b, arena, 0.13);
      put(P.x, max(hang.y + 0.05, RIM_TOP * 0.65), P.z);
      put(hang.x, hang.y, hang.z);
    } else put(b.x, by, b.z);
    if (n < 2) put(px[0] + 0.1, py[0], pz[0]);
    along[0] = 0;
    for (let i = 1; i < n; i++) along[i] = along[i - 1] + hypot(px[i] - px[i - 1], py[i] - py[i - 1], pz[i] - pz[i - 1]);
    const length = along[n - 1];

    // ---- centre line
    let k = 0;
    const nx = -(b.z - a.z) / (span || 1);
    const nz = (b.x - a.x) / (span || 1);
    for (let i = 0; i <= SEGMENTS; i++) {
      const f = i / SEGMENTS;
      const d = f * length;
      while (k < n - 2 && along[k + 1] < d) k++;
      const gap = along[k + 1] - along[k] || 1;
      const t = clamp((d - along[k]) / gap, 0, 1);
      const p = max(0, k - 1);
      const q = min(n - 1, k + 2);
      // Hermite with chord-length tangents: uneven points must not loop.
      const span1 = along[k + 1] - along[p] || 1;
      const span2 = along[q] - along[k] || 1;
      const h1 = t * t * (3 - 2 * t);
      const h0 = 1 - h1;
      const g0 = t * (1 - t) * (1 - t) * gap;
      const g1 = -t * t * (1 - t) * gap;
      const w = hum * sin(PI * f);
      const buzz = w * sin(clock * 97) * cos(f * PI * 3) + w * 0.6 * sin(clock * 71);
      cx[i] = h0 * px[k] + h1 * px[k + 1] + g0 * ((px[k + 1] - px[p]) / span1) + g1 * ((px[q] - px[k]) / span2) + nx * buzz;
      cyy[i] = h0 * py[k] + h1 * py[k + 1] + g0 * ((py[k + 1] - py[p]) / span1) + g1 * ((py[q] - py[k]) / span2) + w * 0.7 * sin(clock * 83 + f * 6);
      cz[i] = h0 * pz[k] + h1 * pz[k + 1] + g0 * ((pz[k + 1] - pz[p]) / span1) + g1 * ((pz[q] - pz[k]) / span2) + nz * buzz;
    }

    // ---- skin it
    const radius = lerp(0.105, 0.052, smooth(0, 1, heat)) * lerp(1, 0.9, tight);
    const pos = position.array;
    const nor = normal.array;
    const tex = uv.array;
    const repeats = 9;
    let o = 0;
    let u = 0;
    for (let i = 0; i <= SEGMENTS; i++) {
      const p = max(0, i - 1);
      const q = min(SEGMENTS, i + 1);
      let tx = cx[q] - cx[p];
      let ty = cyy[q] - cyy[p];
      let tz = cz[q] - cz[p];
      const l = hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      // Side vector in the ground plane, unless the line is heading straight down.
      let sx = -tz;
      let sz = tx;
      const sl = hypot(sx, sz);
      if (sl > 0.05) {
        sx /= sl;
        sz /= sl;
      } else {
        sx = nx;
        sz = nz;
      }
      const ux = -sz * ty;
      const uy = sz * tx - sx * tz;
      const uz = sx * ty;
      const f = i / SEGMENTS;
      // Pulled elastic necks down in the middle and stays fat at the knots.
      const r = radius * (1 + 0.45 * heat * abs(2 * f - 1) ** 6);
      for (let j = 0; j <= SIDES; j++) {
        const c = cos((j / SIDES) * PI * 2);
        const s = sin((j / SIDES) * PI * 2);
        const x = sx * c + ux * s;
        const y = uy * s;
        const z = sz * c + uz * s;
        pos[o] = cx[i] + x * r;
        pos[o + 1] = cyy[i] + y * r;
        pos[o + 2] = cz[i] + z * r;
        nor[o] = x;
        nor[o + 1] = y;
        nor[o + 2] = z;
        o += 3;
        tex[u++] = f * repeats;
        tex[u++] = j / SIDES;
      }
    }
    position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
    const glow = smooth(0.12, 1, heat);
    cord.emissiveIntensity = glow * (0.62 + 0.18 * sin(clock * 40) * heat);
    ink.color.lerpColors(inkTeam, inkHot, smooth(0.1, 0.6, heat));
    inkWidth.value = lerp(0.034, 0.075, glow);

    // ---- laundry, thrown about by how fast the middle of the line is moving
    const mid = SEGMENTS >> 1;
    if (dt > 0) {
      const follow = 1 - exp(-dt * 12);
      velX += (clamp((cx[mid] - oldX) / dt, -14, 14) * (fresh ? 0 : 1) - velX) * follow;
      velZ += (clamp((cz[mid] - oldZ) / dt, -14, 14) * (fresh ? 0 : 1) - velZ) * follow;
    }
    oldX = cx[mid];
    oldZ = cz[mid];
    const drift = velX * nx + velZ * nz;
    for (let i = 0; i <= PEGS; i++) {
      const isPants = i === PEGS;
      const target = clamp(-drift * (isPants ? 0.17 : 0.09), -1.35, 1.35) + sin(clock * (2.3 + i * 0.4) + i * 2) * 0.09;
      const stiff = isPants ? 60 : 150;
      const damp = isPants ? 5 : 7;
      swingV[i] = (swingV[i] + dt * stiff * (target - swing[i])) / (1 + dt * damp + dt * dt * stiff);
      swing[i] += swingV[i] * dt;
      // Two of the pegs are busy with the pants.
      const f = isPants ? 0.5 : PEG_AT[i];
      const s = clamp(floor(f * SEGMENTS), 1, SEGMENTS - 1);
      X.set(cx[s + 1] - cx[s - 1], (cyy[s + 1] - cyy[s - 1]) * 0.8, cz[s + 1] - cz[s - 1]).normalize();
      Z.set(-X.z, 0, X.x).normalize();
      Y.crossVectors(Z, X);
      let angle = swing[i];
      if (isPants && !falling && !hanging) {
        // Too low to hang: trail along the floor.
        const need = Math.acos(clamp((cyy[s] - 0.05) / 0.62, 0, 1));
        if (abs(angle) < need) angle = drag * need;
      }
      if (isPants && abs(swing[i]) > 0.12) drag = swing[i] < 0 ? -1 : 1;
      const co = cos(angle);
      const si = sin(angle);
      // Swing about the line itself.
      P.copy(Y).multiplyScalar(co).addScaledVector(Z, si);
      Z.multiplyScalar(co).addScaledVector(Y, -si);
      m.makeBasis(X, P, Z).setPosition(cx[s], cyy[s], cz[s]);
      if (isPants) {
        pants.matrix.copy(m);
        pants.matrixWorldNeedsUpdate = true;
      } else pegs.setMatrixAt(i, m);
    }
    pegs.instanceMatrix.needsUpdate = true;

    const flutter = 0.035 + clamp(hypot(velX, velZ) * 0.016, 0, 0.13);
    const verts = pantsGeometry.attributes.position;
    for (let i = 0; i < verts.count; i++) {
      const x = pantsRest[i * 3];
      const y = pantsRest[i * 3 + 1];
      const down = -y / 0.62;
      verts.array[i * 3 + 2] = sin(clock * 9 + x * 7 + down * 5) * flutter * down;
      verts.array[i * 3] = x * (1 + 0.05 * sin(clock * 6 + down * 4) * down);
    }
    verts.needsUpdate = true;
    pantsGeometry.computeVertexNormals();
    group.visible = max(a.y, b.y) > -30;
    fresh = false;
  }

  return {
    group,
    update,
    reset,
    dispose() {
      for (const mesh of [tube, pegs, pants]) mesh.geometry.dispose();
      for (const mat of [cord, ink, pegs.material, pantsMaterial]) {
        mat.map?.dispose();
        mat.dispose();
      }
      pegs.dispose();
    },
  };
}
