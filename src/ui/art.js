// Every drawing the interface uses, as SVG strings. No image files, no icon font.

export const COLORS = {
  yellow: '#ffd23f', red: '#e23b1f', blue: '#2b4be0', white: '#ffffff', ink: '#14205c', cream: '#fff1dc', water: '#35c4c0',
};
const C = COLORS;

// Outlines of Chango (SIL Open Font License), so the wordmark is right even if the font never loads.
const GLYPHS = [
  { ch: 'T', w: 117.3, d: 'M88.1 -8.5Q87.9 -5.5 85.4 -2.9Q82.9 -0.3 78.7 0Q70.7 0.6 59.5 0.6Q48.3 0.6 38.9 0Q34.7 -0.3 32.2 -2.9Q29.7 -5.5 29.5 -8.5Q29.1 -29.8 29.1 -44.9Q29.1 -59.9 29.3 -66.9Q29.3 -72.2 24.5 -72.2H11.9Q9 -72.2 7.1 -73.6Q5.3 -75 5.1 -78.5Q4.9 -82 4.9 -85.8Q4.9 -89.6 5.1 -92.3Q5.3 -95.1 7.3 -96.5Q9.4 -98 11.8 -98Q30 -98.3 61 -98.3Q92.1 -98.3 105.6 -98Q107.9 -97.9 110 -96.5Q112 -95.1 112.2 -92.3Q112.4 -89.6 112.4 -86Q112.4 -82.3 112.3 -79Q111.9 -72.7 105.4 -72.7H92.8Q88.1 -72.7 88.1 -67.8Q88.5 -50.1 88.5 -35.8Q88.5 -21.6 88.1 -8.5Z' },
  { ch: 'e', w: 103.9, d: 'M90.4 -63.8Q98.3 -56.1 98.3 -45.8Q98.3 -29.5 70.8 -29.5Q61.2 -29.5 50.8 -31.4Q51.2 -22.1 54.2 -18.3Q57.3 -14.6 65 -14.6Q72.7 -14.6 77.7 -16.2Q82.7 -17.9 85.8 -19.7Q88.9 -21.4 91.1 -21.4Q93.2 -21.4 94.8 -19.5Q97.2 -16.9 97.2 -12.5Q97.2 -8.1 95.4 -6.5Q93.7 -4.9 89.9 -3.4Q76.6 2.2 52.1 2.2Q31.8 2.2 18.7 -7.5Q5.6 -17.2 5.6 -33.7Q5.6 -41.7 8.5 -48.4Q11.5 -55 16.4 -59.4Q21.3 -63.8 27.7 -67Q34.2 -70.1 40.9 -71.5Q47.7 -72.9 57.7 -72.9Q67.8 -72.9 76.9 -70.5Q86 -68 90.4 -63.8ZM60.2 -57Q51.7 -57 51 -43.1Q57.7 -42.6 58 -42.6Q67.2 -42.6 67.2 -48.7Q67.2 -57 60.2 -57Z' },
  { ch: 't', w: 92.5, d: 'M14.3 -51Q14.3 -53.2 11.2 -53.2Q5.7 -53.2 4.8 -56.8Q4.2 -58.7 4.2 -62.4Q4.2 -66.2 5.2 -67.8Q6.3 -69.4 9.3 -70.2Q12.3 -71 14.8 -72.9Q17.2 -74.8 24.8 -81.2Q32.5 -87.6 35.5 -89.6Q38.5 -91.6 43 -91.6H50Q54.9 -91.6 56.6 -90.4Q58.2 -89.2 58.2 -86.7V-73.4Q58.2 -70.4 60.8 -70.4H75.7Q79.4 -70.4 81 -68.9Q82.6 -67.3 82.6 -61.8Q82.6 -56.3 80.9 -54.7Q79.2 -53.2 75.9 -53.2H61.3Q59.4 -53.2 58.8 -52.2Q58.2 -51.2 58.2 -49.4V-32.6Q58.5 -27.9 61.8 -24.6Q65.1 -21.4 71.1 -21.4Q74.1 -21.4 78.4 -23Q82.7 -24.6 84.3 -24.6Q88.1 -24.6 88.1 -13.4Q88.1 -5.3 83.7 -3.6Q79.2 -2.1 71.1 -1.1Q63 -0.1 54.9 -0.1Q46.8 -0.1 39.4 -1.5Q32.1 -2.8 26 -6.2Q14.3 -13 14.3 -32.3Z' },
  { ch: 'h', w: 119.8, d: 'M9.4 -6.6 9.1 -52.4Q9.1 -73.4 9.5 -93.2Q9.7 -97.9 11.3 -100.1Q12.9 -102.3 17.5 -102.3H44.4Q49 -102.3 50.6 -100.2Q52.2 -98 52.6 -92.3Q52.9 -86.7 53.2 -62Q64.1 -73.1 79.4 -73.1Q94.8 -73.1 103.6 -65.5Q112.4 -58 112.6 -44.7Q112.8 -31.4 112.8 -20.9Q112.8 -10.4 112.7 -6.7Q112.6 -3.1 110.8 -1.5Q109.1 0.1 104 0.1L77.1 0.4Q72.7 0.4 70.9 -1.2Q69.2 -2.8 69.2 -6L69.3 -40.2Q69.3 -44.4 67.2 -46.5Q65.1 -48.6 61.9 -48.6Q58.8 -48.6 56.3 -46.4Q53.8 -44.2 53.6 -40.3L52.8 -6.6Q52.6 -3.9 50.3 -2.1Q47.9 -0.3 44.4 0Q41 0.3 36.8 0.3L17.2 0Q14.6 0 12 -1.9Q9.4 -3.8 9.4 -6.6Z' },
  { ch: 'e', w: 103.9, d: 'M90.4 -63.8Q98.3 -56.1 98.3 -45.8Q98.3 -29.5 70.8 -29.5Q61.2 -29.5 50.8 -31.4Q51.2 -22.1 54.2 -18.3Q57.3 -14.6 65 -14.6Q72.7 -14.6 77.7 -16.2Q82.7 -17.9 85.8 -19.7Q88.9 -21.4 91.1 -21.4Q93.2 -21.4 94.8 -19.5Q97.2 -16.9 97.2 -12.5Q97.2 -8.1 95.4 -6.5Q93.7 -4.9 89.9 -3.4Q76.6 2.2 52.1 2.2Q31.8 2.2 18.7 -7.5Q5.6 -17.2 5.6 -33.7Q5.6 -41.7 8.5 -48.4Q11.5 -55 16.4 -59.4Q21.3 -63.8 27.7 -67Q34.2 -70.1 40.9 -71.5Q47.7 -72.9 57.7 -72.9Q67.8 -72.9 76.9 -70.5Q86 -68 90.4 -63.8ZM60.2 -57Q51.7 -57 51 -43.1Q57.7 -42.6 58 -42.6Q67.2 -42.6 67.2 -48.7Q67.2 -57 60.2 -57Z' },
  { ch: 'r', w: 92.0, d: 'M17.4 -71.3H44.7Q49.4 -71.3 51.2 -69.2Q53.1 -67.2 53.1 -63.1V-58.1Q60.9 -72.9 78.5 -72.9Q84.4 -72.9 88.2 -69.2Q92 -65.4 92 -59.1Q92 -52.8 88.6 -46.5Q85.3 -40.3 79.2 -40.3Q76.4 -40.3 71.4 -43.2Q66.4 -46.1 63.3 -46.1Q60.2 -46.1 56.9 -43.8Q53.6 -41.6 53.6 -36.4Q53.6 -13.9 52.8 -6.6Q52.4 -4.2 50.4 -2.4Q48.4 -0.6 43.5 -0.2Q38.5 0.1 33.6 0.1Q28.7 0.1 16.9 -0.4Q13.6 -0.6 11.6 -2.4Q9.7 -4.2 9.4 -6.6Q8.4 -15.7 8.4 -34.4Q8.4 -53.2 9 -60.1Q9.5 -67.1 11.1 -69.2Q12.6 -71.3 17.4 -71.3Z' },
];

/** Star with `points` spikes; rx and ry let it stretch into a wide label. */
export function burstPath(points, rx, ry, depth = 0.82, cx = 0, cy = 0) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const k = i % 2 ? depth : 1;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`;
  }
  return d + 'Z';
}

const peg = (x, y, tilt = 0) => `
  <g transform="translate(${x} ${y}) rotate(${tilt})">
    <path d="M-7 -20 Q-7 -24 -3 -24 H3 Q7 -24 7 -20 L5 20 Q4 24 1.5 20 L0 8 L-1.5 20 Q-4 24 -5 20Z" fill="${C.yellow}" stroke="${C.ink}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M-7.5 -5 H7.5" stroke="${C.ink}" stroke-width="3.5"/>
  </g>`;

export function wordmark() {
  // Lower-case letters are hung a size up, so the word bounces instead of stepping.
  const scale = [1.08, 1.24, 1.04, 1.02, 1.24, 1.24];
  const tilt = [-4, 3, -3, 2, -4, 5];
  const total = GLYPHS.reduce((sum, g, i) => sum + g.w * scale[i] + 5, 0);
  const lineY = (x) => 44 - 0.00011 * (x - total / 2) ** 2;
  let x = 0;
  let letters = '';
  GLYPHS.forEach((g, i) => {
    const w = g.w * scale[i];
    const cx = x + w / 2;
    const y = lineY(cx);
    const top = { T: 98.3, e: 72.9, t: 91.6, h: 102.3, r: 72.9 }[g.ch] * scale[i];
    const place = `translate(${(-w / 2).toFixed(1)} ${(top + 5).toFixed(1)}) scale(${scale[i]})`;
    letters += `<g transform="translate(${cx.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt[i]})"><g class="hung" style="--i:${i}">
      <g stroke-linejoin="round">
        <path transform="translate(5 8) ${place}" d="${g.d}" fill="${C.ink}" stroke="${C.ink}" stroke-width="20"/>
        <path transform="${place}" d="${g.d}" fill="${C.ink}" stroke="${C.ink}" stroke-width="20"/>
        <path transform="${place}" d="${g.d}" fill="#fff" stroke="#fff" stroke-width="11"/>
        <path transform="${place}" d="${g.d}" fill="${C.red}"/>
      </g>
      ${g.ch === 'T' || g.ch === 'h' ? peg(-w * 0.3, 4, -3) + peg(w * (g.ch === 'T' ? 0.3 : 0.02), 4, 4) : peg(0, 4, 2)}
    </g></g>`;
    x += w + 5;
  });
  let line = '';
  for (let px = -1600; px <= total + 1600; px += 100) line += `${line ? 'L' : 'M'}${px} ${lineY(px).toFixed(1)}`;
  return `<svg class="wordmark" viewBox="-14 -2 ${(total + 32).toFixed(0)} 192" aria-hidden="true">
    <path d="${line}" fill="none" stroke="${C.ink}" stroke-width="9"/><path d="${line}" fill="none" stroke="#fff" stroke-width="4"/>
    ${letters}</svg>`;
}

// Shared shapes, put in the page once and stamped with <use>.
const SOCK = 'M14 4 H38 Q41 4 41 7 V34 Q41 39 45 43 L54 51 Q62 59 54 66 Q46 73 37 66 L16 48 Q11 43 11 36 V7 Q11 4 14 4Z';
export function sharedDefs() {
  const eyes = `<g stroke="${C.ink}" stroke-width="2.5"><circle cx="21" cy="31" r="6" fill="#fff"/><circle cx="34" cy="31" r="6" fill="#fff"/></g><circle cx="22.5" cy="32" r="2.6" fill="${C.ink}"/><circle cx="35.5" cy="32" r="2.6" fill="${C.ink}"/>`;
  const stripes = `<g clip-path="url(#sock-clip)"><path d="${SOCK}" fill="${C.cream}"/><path d="M0 4H60V13H0zM0 21H60V29.5H0zM0 38H48L36 50H0zM44 40L70 58V48zM30 72L52 46L62 54L42 78z" fill="${C.red}"/></g>`;
  const dots = `<g clip-path="url(#sock-clip)"><path d="${SOCK}" fill="${C.blue}"/><g fill="#fff"><path d="M8 4H44V11H8z"/><circle cx="19" cy="19" r="3.6"/><circle cx="33" cy="19" r="3.6"/><circle cx="26" cy="29" r="3.6"/><circle cx="17" cy="39" r="3.6"/><circle cx="33" cy="40" r="3.6"/><circle cx="29" cy="51" r="3.6"/><circle cx="41" cy="52" r="3.6"/><circle cx="50" cy="60" r="3.6"/><circle cx="39" cy="63" r="3.4"/></g></g>`;
  const outline = `<path d="${SOCK}" fill="none" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round"/>`;
  return `<svg class="defs" width="0" height="0" aria-hidden="true"><defs>
    <clipPath id="sock-clip"><path d="${SOCK}"/></clipPath>
    <symbol id="sock-0" viewBox="6 0 56 74">${stripes}${outline}</symbol>
    <symbol id="sock-1" viewBox="6 0 56 74">${dots}${outline}</symbol>
    <symbol id="face-0" viewBox="6 0 56 74">${stripes}${outline}${eyes}</symbol>
    <symbol id="face-1" viewBox="6 0 56 74">${dots}${outline}${eyes}</symbol>
    <symbol id="sock-none" viewBox="6 0 56 74"><path d="${SOCK}" fill="${C.ink}" fill-opacity=".16" stroke="${C.ink}" stroke-width="3" stroke-dasharray="5 5"/></symbol>
    <symbol id="peg" viewBox="-10 -27 20 52">${peg(0, 0)}</symbol>
  </defs></svg>`;
}
export const use = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

const icon = (body) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  sfx: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path class="on" d="M15.5 9q1.8 3 0 6M18.5 6.5q3.4 5.5 0 11"/><path class="off" d="M16 9.500l5 5M21 9.500l-5 5"/>'),
  music: icon('<circle cx="7" cy="17.5" r="2.6" fill="currentColor"/><circle cx="17" cy="15.5" r="2.6" fill="currentColor"/><path d="M9.6 17.500V6.500l10-2v11"/><path class="off" d="M3 3l18 18"/>'),
  pause: icon('<path d="M8.5 5.500v13M15.5 5.500v13" stroke-width="4.5"/>'),
  help: icon('<path d="M8 8.500q.4-4 4.2-4 4 0 4 3.7 0 2.3-2.3 3.6-1.9 1.1-1.9 3" stroke-width="3.2"/><circle cx="12" cy="19.4" r="1.1" fill="currentColor"/>'),
  replay: icon('<path d="M5 12a7 7 0 1 0 2.4-5.300M5 4v4.500h4.5"/>'),
};

/** The clock is the dial off the front of the machine. */
export function dial() {
  const at = (s, r) => {
    const a = (s / 60) * Math.PI * 2 - Math.PI / 2;
    return `${(50 + Math.cos(a) * r).toFixed(2)} ${(50 + Math.sin(a) * r).toFixed(2)}`;
  };
  const arc = (a, b, color) => `<path d="M${at(a, 38)} A38 38 0 0 1 ${at(b, 38)}" fill="none" stroke="${color}" stroke-width="11"/>`;
  let ticks = '';
  for (let s = 0; s < 60; s += 5) ticks += `<path d="M${at(s, 33)} L${at(s, s % 15 ? 37 : 43)}"/>`;
  return `<svg class="dial-face" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="47.5" fill="#fff" stroke="${C.ink}" stroke-width="5"/>
    ${arc(0, 15, C.water)}${arc(15, 30, C.yellow)}${arc(30, 60, C.red)}
    <g stroke="${C.ink}" stroke-width="2.5">${ticks}</g>
    <circle cx="50" cy="50" r="30" fill="#fff" stroke="${C.ink}" stroke-width="3"/>
    <g class="dial-hand"><path d="M50 2 L58 19 H42Z" fill="${C.ink}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></g>
  </svg>`;
}

const disc = (body) => `<svg class="arena-art" viewBox="0 0 80 52" aria-hidden="true"><ellipse cx="40" cy="31" rx="35" ry="18" fill="${C.ink}"/>${body}</svg>`;
const plate = (fill) => `<ellipse cx="40" cy="25" rx="33.5" ry="17" fill="${fill}" stroke="${C.ink}" stroke-width="3"/>`;
export const ARENA_ART = {
  lid: disc(`${plate('#fff')}<ellipse cx="40" cy="25" rx="23" ry="11" fill="none" stroke="${C.water}" stroke-width="3"/><rect x="31" y="22" width="18" height="6" rx="3" fill="${C.red}" stroke="${C.ink}" stroke-width="2.5"/>`),
  soap: disc(`${plate('#ff9d8a')}<path d="M21 23q9-9 25-7" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><g fill="#fff" stroke="${C.ink}" stroke-width="2.5"><circle cx="54" cy="29" r="6"/><circle cx="63" cy="19" r="4"/><circle cx="43" cy="33" r="3.5"/></g>`),
  drum: disc(`${plate('#cfe3ea')}<g fill="${C.ink}"><circle cx="16" cy="25" r="2"/><circle cx="21" cy="17" r="2"/><circle cx="21" cy="33" r="2"/><circle cx="32" cy="13" r="2"/><circle cx="32" cy="37" r="2"/><circle cx="48" cy="13" r="2"/><circle cx="48" cy="37" r="2"/><circle cx="59" cy="17" r="2"/><circle cx="59" cy="33" r="2"/><circle cx="64" cy="25" r="2"/></g><ellipse cx="40" cy="25" rx="12" ry="6.5" fill="${C.water}" stroke="${C.ink}" stroke-width="3"/>`),
  shuffle: `<svg class="arena-art" viewBox="0 0 80 52" aria-hidden="true"><path d="${burstPath(14, 36, 24, 0.8, 40, 26)}" fill="${C.red}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/><g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19h7q5 0 9 7t9 7h7M23 33h7q3 0 5-3M43 22q2-3 5-3h7M51 14l5 5-5 5M51 28l5 5-5 5"/></g></svg>`,
};

export const playBurst = () => `<svg class="burst" viewBox="-130 -80 260 160" aria-hidden="true">
  <path class="halo" d="${burstPath(22, 141, 88, 0.84, 1, 2)}" fill="#fff" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
  <path d="${burstPath(22, 122, 72, 0.84, 4, 6)}" fill="${C.ink}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
  <path d="${burstPath(22, 122, 72, 0.84)}" fill="${C.red}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
  <path d="${burstPath(22, 122, 72, 0.84)}" fill="${C.red}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" transform="scale(.93)"/>
</svg>`;

export const roundBurst = (fill, points = 20) => `<svg class="burst" viewBox="-104 -104 208 208" aria-hidden="true"><path d="${burstPath(points, 98, 98, 0.84)}" fill="${fill}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/></svg>`;
