import { ROPE, BODY } from '../config.js';

// The rope is a light chain. The chain decides the SHAPE (and so what the rope
// is touching); one tension value, from how far the whole rope is stretched,
// decides the FORCE. That keeps a very stretchy rope stable at a fixed step.
export function createRope(a, b) {
  const nodes = [];
  for (let i = 0; i < ROPE.nodes; i++) {
    const t = (i + 1) / (ROPE.nodes + 1);
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    nodes.push({ x, z, px: x, pz: z, vx: 0, vz: 0, touch: -1 });
  }
  return { nodes, rest: ROPE.rest, tension: 0, stretch: 0, length: ROPE.rest, touching: false };
}

const touchRadius = BODY.radius + ROPE.thickness;

function link(p, q, max, wp, wq) {
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const d2 = dx * dx + dz * dz;
  if (d2 <= max * max || d2 === 0) return;
  const d = Math.sqrt(d2);
  const k = (d - max) / d / (wp + wq);
  p.x += dx * k * wp;
  p.z += dz * k * wp;
  q.x -= dx * k * wq;
  q.z -= dz * k * wq;
}

// Move the chain to follow its ends and wrap round the obstacles.
export function shapeRope(rope, a, b, obstacles, dt) {
  const { nodes } = rope;
  const n = nodes.length;
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const max = Math.max(rope.rest, span) / (n + 1);
  const keep = Math.exp(-5 * dt);

  for (const p of nodes) {
    p.px = p.x;
    p.pz = p.z;
    p.x += p.vx * keep * dt;
    p.z += p.vz * keep * dt;
    p.touch = -1;
  }

  // Socks too far from the line to matter this step are left out of the passes.
  const near = obstacles.filter((o) => {
    const reach = touchRadius + 0.4;
    if (o.x < Math.min(a.x, b.x) - reach - rope.rest || o.x > Math.max(a.x, b.x) + reach + rope.rest) return false;
    return nodes.some((p) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < reach * reach);
  });

  for (let pass = 0; pass < 14; pass++) {
    // Alternate direction so that neither end is favoured.
    if (pass % 2) for (let i = n; i >= 0; i--) link(i ? nodes[i - 1] : a, i < n ? nodes[i] : b, max, i ? 1 : 0, i < n ? 1 : 0);
    else for (let i = 0; i <= n; i++) link(i ? nodes[i - 1] : a, i < n ? nodes[i] : b, max, i ? 1 : 0, i < n ? 1 : 0);

    for (const o of near) {
      for (let i = 0; i < n; i++) {
        const p = nodes[i];
        const dx = p.x - o.x;
        const dz = p.z - o.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= touchRadius * touchRadius) continue;
        const d = Math.sqrt(d2) || 1e-6;
        // Push the point back out on the side it came from, not the nearest
        // side, or a fast rope would pop straight through.
        let nx = dx / d;
        let nz = dz / d;
        const bx = p.px - (o.x - o.vx * dt);
        const bz = p.pz - (o.z - o.vz * dt);
        const bd = Math.sqrt(bx * bx + bz * bz);
        if (bd > touchRadius * 0.8 && nx * bx + nz * bz < 0) {
          nx = bx / bd;
          nz = bz / bd;
        }
        p.x = o.x + nx * touchRadius;
        p.z = o.z + nz * touchRadius;
        p.touch = o.id;
      }
    }
  }

  let length = 0;
  let touching = false;
  for (let i = -1; i < n; i++) {
    const p = i < 0 ? a : nodes[i];
    const q = i + 1 < n ? nodes[i + 1] : b;
    length += Math.hypot(q.x - p.x, q.z - p.z);
  }
  for (const p of nodes) {
    p.vx = (p.x - p.px) / dt;
    p.vz = (p.z - p.pz) / dt;
    if (p.touch >= 0) touching = true;
  }
  rope.touching = touching;
  // A trailing chain is longer than the straight line, but that is lag, not stretch.
  rope.length = touching ? length : span;
  rope.stretch = Math.max(0, rope.length - rope.rest);
}
