// The How to play diagrams. Each is a little loop: pose(t) says where everything is at t in 0..1,
// and `still` is the t that explains the move best when motion is turned off.
import { COLORS as C, burstPath } from './art.js';

const clamp = (v) => Math.min(1, Math.max(0, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const mix = (a, b, k) => a + (b - a) * k;

export const MOVES = [
  {
    id: 'move', name: 'Run', text: 'You and your partner share a stretchy line. Run far enough and it tugs.',
    still: 0.25, length: 2600,
    pose(t) {
      const a = t * Math.PI * 2;
      return { you: [112 + Math.cos(a) * 32, 46 + Math.sin(a) * 22], mate: [42 + Math.cos(a) * 5, 54] };
    },
  },
  {
    id: 'pull', name: 'Pull', text: 'Hold pull to dig in and reel. Your partner comes flying past you.',
    still: 0.5, length: 2400,
    pose(t) {
      const k = ease(span(t, 0.3, 0.66));
      return { you: [78, 58], mate: [mix(146, 20, k), 34], pull: t > 0.26 && t < 0.72, trail: k > 0 && k < 1 ? [146, 34] : null };
    },
  },
  {
    id: 'sling', name: 'Slingshot', text: 'Pull while your partner runs away. The more stretch, the harder they hit.',
    still: 0.57, length: 3000,
    pose(t) {
      const out = ease(span(t, 0, 0.42));
      const fly = span(t, 0.46, 0.62);
      const hit = span(t, 0.62, 0.86);
      return {
        you: [92, 62], mate: [fly > 0 ? mix(150, 44, fly) : mix(112, 150, out), 36],
        foe: [mix(28, -34, hit), 36 - Math.sin(hit * Math.PI) * 12, hit * 300],
        pull: t > 0.42 && t < 0.75, hit: hit > 0 && hit < 0.5 ? [30, 34] : null, trail: fly > 0 && fly < 1 ? [150, 36] : null,
      };
    },
  },
  {
    id: 'clothesline', name: 'Clothesline', text: 'Run either side of an enemy with the line tight. It takes their legs out.',
    still: 0.52, length: 2800,
    pose(t) {
      const run = mix(-10, 176, span(t, 0, 0.9));
      const hit = span(t, 0.46, 0.9);
      return {
        you: [run, 74], mate: [run, 18], foe: [mix(80, 118, ease(hit)), 46 - Math.sin(hit * Math.PI) * 10, hit * 360],
        hit: hit > 0 && hit < 0.35 ? [84, 46] : null, foeOnTop: true,
      };
    },
  },
  {
    id: 'haul', name: 'Haul back', text: 'Partner over the edge? Hold pull to haul them up before they drag you off.',
    still: 0.5, length: 3000, edge: true,
    pose(t) {
      const drop = ease(span(t, 0, 0.18));
      const up = ease(span(t, 0.3, 0.76));
      const hop = span(t, 0.76, 0.9);
      const y = up > 0 ? mix(82, 30, up) : mix(30, 82, drop);
      return { you: [mix(62, 74, drop) - 6 * up, 34], mate: [mix(124, 100, hop), y + (hop ? 4 * hop - Math.sin(hop * Math.PI) * 14 : 0)], via: [112, 40], pull: t > 0.26 && t < 0.8 };
    },
  },
];

const face = (fill, ring) => `
  <circle r="12" fill="${fill}" stroke="${C.ink}" stroke-width="3"/>${ring}
  <circle cx="-4.5" cy="-3" r="4" fill="#fff" stroke="${C.ink}" stroke-width="1.5"/><circle cx="4.5" cy="-3" r="4" fill="#fff" stroke="${C.ink}" stroke-width="1.5"/>
  <circle cx="-3.5" cy="-2.5" r="1.7" fill="${C.ink}"/><circle cx="5.5" cy="-2.5" r="1.7" fill="${C.ink}"/>`;
const STRIPE = `<path d="M-9.5 3.500H9.500M-6.5 8H6.5" stroke="${C.cream}" stroke-width="2.6"/>`;
const DOTS = '<g fill="#fff"><circle cx="-5" cy="6" r="1.7"/><circle cx="0" cy="8" r="1.7"/><circle cx="5" cy="6" r="1.7"/></g>';

export function moveDiagram(move) {
  const floor = move.edge
    ? `<path d="M-2 47H112V60H100V100H-2Z" fill="#fff" stroke="${C.ink}" stroke-width="3"/>`
    : `<ellipse cx="80" cy="50" rx="${move.id === 'sling' ? 64 : 76}" ry="44" fill="#fff" stroke="${C.ink}" stroke-width="3"/>`;
  return `<svg class="move-art" data-move="${move.id}" viewBox="0 0 160 100" aria-hidden="true">
    <rect width="160" height="100" fill="${C.water}"/>${floor}
    <path data-p="trail" fill="none" stroke="${C.yellow}" stroke-width="9" stroke-linecap="round"/>
    <path data-p="lineBack" fill="none" stroke="${C.ink}" stroke-width="6" stroke-linecap="round"/><path data-p="line" fill="none" stroke="${C.yellow}" stroke-width="2.5" stroke-linecap="round"/>
    <g data-p="foe">${face(C.blue, DOTS)}</g>
    <g data-p="mate">${face(C.red, STRIPE)}</g>
    <g data-p="you"><g data-p="dig" stroke="${C.red}" stroke-width="3" stroke-linecap="round"><path d="M-18-9l-5-3M-19 0h-6M-18 9l-5 3M18-9l5-3M19 0h6M18 9l5 3"/></g>${face(C.red, STRIPE)}
      <path d="M0-16l-6-8h12z" fill="${C.ink}" stroke="#fff" stroke-width="1.5"/></g>
    <path data-p="hit" d="${burstPath(9, 19, 19, 0.5)}" fill="${C.yellow}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>
  </svg>`;
}

/** Runs every diagram inside `root` until stopped. */
export function animateMoves(root, still) {
  const list = [...root.querySelectorAll('.move-art')].map((svg) => {
    const parts = {};
    svg.querySelectorAll('[data-p]').forEach((el) => (parts[el.dataset.p] = el));
    return { move: MOVES.find((m) => m.id === svg.dataset.move), parts };
  });
  const place = (el, p, squash = 1) => {
    el.style.display = p ? '' : 'none';
    if (p) el.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${(p[2] || 0).toFixed(0)}) scale(${2 - squash} ${squash})`);
  };
  const draw = ({ move, parts }, t) => {
    const p = move.pose(t);
    place(parts.you, p.you, p.pull ? 0.8 : 1);
    place(parts.mate, p.mate);
    place(parts.foe, p.foe);
    place(parts.hit, p.hit);
    parts.dig.style.display = p.pull ? '' : 'none';
    const via = p.via && p.mate[1] > 40 ? `L${p.via}` : '';
    const d = `M${p.you[0]} ${p.you[1]}${via}L${p.mate[0]} ${p.mate[1]}`;
    parts.line.setAttribute('d', d);
    parts.lineBack.setAttribute('d', d);
    parts.trail.setAttribute('d', p.trail ? `M${p.trail}L${p.mate[0]} ${p.mate[1]}` : '');
  };
  if (still) {
    list.forEach((item) => draw(item, item.move.still));
    return () => {};
  }
  let raf = 0;
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    for (const item of list) draw(item, (now % item.move.length) / item.move.length);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
