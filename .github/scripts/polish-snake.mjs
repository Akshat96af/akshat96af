// Wraps Platane/snk's SVG in a premium dark card: glowing gradient snake with a
// longer comet tail, a light halo that travels with the head, a burst on every
// eaten cell, header + legend, and a rounded progress track.
// --3d: the grid becomes a tilted floor of blocks (taller = more contributions),
// the snake hovers above it as a voxel snake with a ground shadow, each eaten block
// fades out under a beam of light, and the progress bar runs along the floor's edge.
// --total=N (required with --3d): the year's contribution count, shown under the floor.
// Usage: node polish-snake.mjs <in.svg> [out.svg] [--3d --total=N]
// Fails loudly if snk's output format changes, so the last good SVG stays published.
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const is3d = args.includes('--3d');
const total = Number(args.find((a) => a.startsWith('--total='))?.slice(8));
const [inPath, outPath = inPath] = args.filter((a) => !a.startsWith('--'));
if (is3d && !(Number.isInteger(total) && total >= 0)) throw new Error('polish-snake: --3d needs --total=<contribution count>');
const src = readFileSync(inPath, 'utf8');
const need = (ok, msg) => { if (!ok) throw new Error(`polish-snake: ${msg} (did snk's output format change?)`); };

const style = src.match(/<style>([\s\S]*?)<\/style>/)?.[1];
need(style, 'no <style> block');
const T = Number(style.match(/(\d+)ms/)?.[1]);
need(T > 0, 'no animation duration');

// Head path -> ms per cell step (the snake moves one 16px cell per step).
const s0 = style.match(/@keyframes s0\{(.*?)\}\}/)?.[1];
need(s0, 'no head keyframes');
const pts = [];
for (const [, sel, x, y] of s0.matchAll(/([\d.,%]+)\{transform:translate\((-?[\d.]+)px,(-?[\d.]+)px\)/g))
  for (const p of sel.split(',')) pts.push([parseFloat(p), +x, +y]);
pts.sort((a, b) => a[0] - b[0]);
let dist = 0;
for (let i = 1; i < pts.length; i++) dist += Math.abs(pts[i][1] - pts[i - 1][1]) + Math.abs(pts[i][2] - pts[i - 1][2]);
const steps = dist / 16;
need(steps > 20, `implausible path (${steps} steps)`);
const step = T / steps;

// Eaten cells: class -> { p: % when it starts emptying, t: ms when it is gone, level }.
const eaten = new Map();
for (const [, cls, p, lvl, q] of style.matchAll(/@keyframes (c[0-9a-z]+)\{([\d.]+)%\{fill:var\(--(c\d)\)\}([\d.]+)%,100%\{fill:var\(--ce\)\}\}/g))
  eaten.set(cls, { p: parseFloat(p), t: (parseFloat(q) / 100) * T, lvl });
need(eaten.size > 0, 'no eaten-cell keyframes');

let body = src.slice(src.indexOf('</style>') + 8, src.lastIndexOf('</svg>'));
const segs = body.match(/<rect class="s s\d+"[^>]*\/>/g) ?? [];
need(segs.length >= 2, 'no snake segments');
const stack = body.match(/<rect class="u u\d+"[^>]*\/>/g) ?? [];
body = body.replace(/<rect class="[su] [su]\d+"[^>]*\/>/g, '');
need(/class="c/.test(body), 'no grid cells');

const bursts = [...body.matchAll(/<rect class="c (c[0-9a-z]+)" x="([\d.]+)" y="([\d.]+)"/g)]
  .filter(([, c]) => eaten.has(c))
  .map(([, c, x, y]) => {
    const { t, lvl } = eaten.get(c);
    return `<rect class="b" x="${x}" y="${y}" width="12" height="12" rx="3" style="animation-delay:${Math.round(t)}ms;--k:var(--${lvl})"/>`;
  }).join('');

// Snake: snk's segments, then a tail of extra segments that replay the last one,
// each lagging one more step behind. Head-to-tail cyan -> indigo -> violet.
const last = segs.length - 1;
const TAIL = 7;
const colors = ['#ECFEFF', '#A5F3FC', '#67E8F9', '#38BDF8', '#60A5FA', '#818CF8', '#8B5CF6', '#A855F7', '#C084FC', '#D8B4FE', '#F0ABFC'];
const segSpec = Array.from({ length: segs.length + TAIL }, (_, i) => {
  const k = Math.max(0, i - last);
  const size = Math.max(3.6, 14.6 - i * 1.1);
  return {
    cls: `s s${Math.min(i, last)}`, size, o: (16 - size) / 2,
    op: i <= last ? 1 : +(0.92 - k * 0.11).toFixed(2),
    delay: k ? `animation-delay:-${Math.round(T - k * step)}ms;` : '',
    fill: colors[Math.min(i, colors.length - 1)],
  };
}).reverse(); // draw tail first so the head sits on top
const segRect = (s, fill = s.fill, op = s.op) =>
  `<rect class="${s.cls}" x="${s.o.toFixed(2)}" y="${s.o.toFixed(2)}" width="${s.size.toFixed(2)}" height="${s.size.toFixed(2)}" rx="${(s.size * 0.34).toFixed(2)}" style="${s.delay}fill:${fill};opacity:${op}"/>`;
const snake = segSpec.map((s) => segRect(s)).join('');

const burstSpan = ((400 / T) * 100).toFixed(3);
const css = `
:root{--ce:#10121A;--c0:#10121A;--cb:#ffffff07}
.sans{font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,'Segoe UI Variable Display','Segoe UI',Inter,Roboto,'Helvetica Neue',Arial,sans-serif}
.mono{font-family:ui-monospace,'SF Mono','Cascadia Code','JetBrains Mono',Menlo,Consolas,monospace}
.b{fill:var(--k);fill-opacity:.45;stroke:var(--k);stroke-width:1.2;opacity:0;transform-box:fill-box;transform-origin:center;animation:burst ${T}ms cubic-bezier(.1,.6,.3,1) infinite}
@keyframes burst{0%{opacity:1;transform:scale(1)}${burstSpan}%,100%{opacity:0;transform:scale(2.6)}}
.halo{fill:url(#halo)!important}
.drift-a{animation:driftA 17s ease-in-out infinite alternate}
.drift-b{animation:driftB 21s ease-in-out infinite alternate}
@keyframes driftA{to{transform:translate(220px,30px) scale(1.15)}}
@keyframes driftB{to{transform:translate(-260px,-20px) scale(1.2)}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2.4s cubic-bezier(0,0,.2,1) infinite}
@keyframes ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(3);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.s,.b,.halo{display:none}}`;

const legend = [0, 1, 2, 3, 4].map((i) =>
  `<rect x="${i * 14}" y="0" width="10" height="10" rx="2.5" style="fill:var(--c${i})" stroke="#fff" stroke-opacity=".06"/>`).join('');

const main2d = `  <g transform="translate(56 96)">
    ${body}
    <circle class="s s0 halo" cx="8" cy="8" r="60"/>
    ${bursts}
    <g transform="translate(0 -14)">
      <rect x="0" y="147" width="846" height="6" rx="3" fill="#fff" fill-opacity=".045"/>
      <g clip-path="url(#track)">${stack.join('')}</g>
    </g>
    <g filter="url(#glow)">${snake}</g>
  </g>`;

const card = ({ H, desc, css3 = '', defs3 = '', legendSw, main }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${H}" width="960" height="${H}" fill="none" role="img" aria-labelledby="st sd">
<title id="st">Contribution graph</title>
<desc id="sd">${desc}</desc>
<style>${style}${css}${css3}</style>
<defs>
  <clipPath id="card"><rect width="960" height="${H}" rx="20"/></clipPath>
  <radialGradient id="ga" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(160 20) scale(420 220)"><stop stop-color="#4F46E5" stop-opacity=".26"/><stop offset="1" stop-color="#4F46E5" stop-opacity="0"/></radialGradient>
  <radialGradient id="gb" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(800 250) scale(380 200)"><stop stop-color="#22D3EE" stop-opacity=".14"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
  <radialGradient id="halo"><stop stop-color="#67E8F9" stop-opacity=".22"/><stop offset=".4" stop-color="#6366F1" stop-opacity=".08"/><stop offset="1" stop-color="#6366F1" stop-opacity="0"/></radialGradient>
  <linearGradient id="edge" x1="80" x2="880" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".5"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rule" x1="58" x2="902" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <filter id="glow" filterUnits="userSpaceOnUse" x="-60" y="-80" width="1000" height="300"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>
  <clipPath id="track"><rect x="0" y="147" width="846" height="6" rx="3"/></clipPath>
${defs3}</defs>
<g clip-path="url(#card)">
  <rect width="960" height="${H}" fill="#07080D"/>
  <g class="drift-a"><rect x="-400" y="-300" width="1760" height="880" fill="url(#ga)"/></g>
  <g class="drift-b"><rect x="-400" y="-300" width="1760" height="880" fill="url(#gb)"/></g>
  <rect width="960" height="${H}" filter="url(#grain)"/>

  <g transform="translate(58 30)">
    <circle class="ping" cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <circle cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <text class="sans" x="18" y="16" font-size="15" font-weight="700" letter-spacing="-.2" fill="#E6EDF3">Contributions<tspan class="mono" dx="10" font-size="11" font-weight="400" letter-spacing="0" fill="#94A3B8">· last 12 months</tspan></text>
  </g>
  <g transform="translate(804 36)" class="mono" font-size="10.5" fill="#94A3B8">
    <text x="-8" y="9" text-anchor="end">Less</text>
    <g>${legendSw}</g>
    <text x="74" y="9">More</text>
  </g>
  <path d="M58 66.5h844" stroke="url(#rule)"/>

${main}

  <path d="M80 .6h800" stroke="url(#edge)"/>
</g>
<rect x=".5" y=".5" width="959" height="${H - 1}" rx="19.5" stroke="#fff" stroke-opacity=".08"/>
</svg>
`;

function build3d() {
  // Floor projection: rotate the grid A degrees, squash it by K (a ~37deg camera tilt).
  // An affine map, so snk's own CSS translate animations still move the snake across it.
  const A = (7 * Math.PI) / 180, K = 0.6, ca = Math.cos(A), sa = Math.sin(A);
  const HT = { c1: 6, c2: 11, c3: 17, c4: 24 }; // block height per level
  const HOVER = 33; // snake flies just above the tallest block
  const r2 = (n) => Math.round(n * 100) / 100;
  const P = (x, y) => [r2(x * ca - y * sa), r2(K * (x * sa + y * ca))];
  const M = `matrix(${[ca, K * sa, -sa, K * ca, 0, 0].map((n) => +n.toFixed(4)).join(' ')})`;
  const at = ([x, y], h = 0) => `${x} ${r2(y - h)}`;
  const quad = (...q) => `M${q.join('L')}Z`;
  // Footprint s*s at (x,y), raised h px. Visible sides face +y (front) and +x (right).
  const prism = (x, y, s, h) => {
    const a = P(x, y), b = P(x + s, y), c = P(x + s, y + s), d = P(x, y + s);
    return { r: quad(at(b, h), at(c, h), at(c), at(b)), f: quad(at(d, h), at(c, h), at(c), at(d)), t: quad(at(a, h), at(b, h), at(c, h), at(d, h)) };
  };

  const pal = Object.fromEntries([...style.matchAll(/--(c[1-4]):(#[0-9a-fA-F]{6})\b/g)].map(([, k, v]) => [k, v]));
  need(Object.keys(pal).length === 4, 'no --c1..--c4 palette');
  const tone = (hex, m) => '#' + [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(m > 1 ? v + (255 - v) * (m - 1) : v * m).toString(16).padStart(2, '0');
  }).join('');

  const level = new Map([...style.matchAll(/\.c\.(c[0-9a-z]+)\{fill:var\(--(c[1-4])\)/g)].map(([, c, l]) => [c, l]));
  const cells = [...body.matchAll(/<rect class="c(?: (c[0-9a-z]+))?" x="([\d.]+)" y="([\d.]+)"/g)].map(([, c, x, y]) => ({ c, x: +x, y: +y }));
  need(cells.length > 300, `only ${cells.length} grid cells`);
  const tiles = cells.map(({ x, y }) => `<rect x="${x}" y="${y}" width="12" height="12" rx="2"/>`).join('');

  const fade = (260 / T) * 100;
  const kf = [], blocks = [], beams = [], flashes = [];
  const depth = ({ x, y }) => x * sa + y * ca;
  for (const { c, x, y } of cells.filter((c) => level.has(c.c)).sort((p, q) => depth(p) - depth(q))) {
    const lvl = level.get(c), h = HT[lvl], { r, f, t } = prism(x, y, 12, h), e = eaten.get(c);
    let anim = '';
    if (e) {
      kf.push(`@keyframes p${c}{${e.p}%{opacity:1}${Math.min(100, e.p + fade).toFixed(2)}%,100%{opacity:0}}`);
      anim = ` style="animation-name:p${c}"`;
      const [cx, cy] = P(x + 6, y + 6), d = `animation-delay:${Math.round(e.t)}ms`;
      beams.push(`<rect class="bm" x="${r2(cx - 3)}" y="${r2(cy - h - 46)}" width="6" height="46" rx="3" fill="url(#bm-${lvl})" style="${d}"/>`);
      flashes.push(`<rect class="b" x="${x}" y="${y}" width="12" height="12" rx="3" style="${d};--k:var(--${lvl})"/>`);
    }
    blocks.push(`<g class="p l${lvl[1]}"${anim}><path class="pr" d="${r}"/><path class="pf" d="${f}"/><path class="pt" d="${t}"/></g>`);
  }

  // Slab under the grid; its front face carries the progress bar.
  const L = -6, R = 854, TP = -6, B = 118, TH = 9;
  const tl = P(L, TP), tr = P(R, TP), br = P(R, B), bl = P(L, B), o = P(0, B);
  const front = quad(at(bl), at(br), at(br, -TH), at(bl, -TH));
  const ox = Math.round((960 - (tr[0] - bl[0])) / 2 - bl[0]), oy = 112;
  const H = Math.round(oy + br[1] + TH + 30);
  const barH = 3.5, trackM = `matrix(${[ca, K * sa, 0, barH / 12, o[0], o[1] + (TH - barH) / 2 - 144 * (barH / 12)].map((n) => +n.toFixed(4)).join(' ')})`;

  const lift = (dy, inner) => `<g transform="translate(0 ${dy})"><g transform="${M}">${inner}</g></g>`;
  const side = segSpec.map((s) => segRect(s, tone(s.fill, 0.5))).join('');
  const shadow = segSpec.map((s) => segRect(s, '#000', 0.7)).join('');

  const legendSw = [0, 1, 2, 3, 4].map((i) => {
    const { r, f, t } = prism(0, 0, 9, i ? HT[`c${i}`] * 0.45 : 0);
    return `<g class="l${i}" transform="translate(${i * 14} ${r2(11 - P(9, 9)[1])})">${i ? `<path class="pr" d="${r}"/><path class="pf" d="${f}"/>` : ''}<path class="pt" d="${t}"/></g>`;
  }).join('');

  const shades = Object.entries(pal).map(([k, v]) =>
    `.l${k[1]} .pt{fill:${tone(v, 1.08)}}.l${k[1]} .pf{fill:${tone(v, 0.62)}}.l${k[1]} .pr{fill:${tone(v, 0.4)}}`).join('');
  const css3 = `
.p{animation:${T}ms linear infinite}
.l0 .pt{fill:#161925}.pt{stroke:#fff;stroke-opacity:.14;stroke-width:.5;stroke-linejoin:round}${shades}
.bm{opacity:0;transform-box:fill-box;transform-origin:50% 100%;animation:beam ${T}ms cubic-bezier(.2,.7,.3,1) infinite}
@keyframes beam{0%{opacity:.95;transform:scaleY(.2)}${((650 / T) * 100).toFixed(3)}%,100%{opacity:0;transform:scaleY(1)}}
${kf.join('')}
@media (prefers-reduced-motion:reduce){.bm{display:none}}`;

  const defs3 = `  <filter id="soft" filterUnits="userSpaceOnUse" x="-60" y="-80" width="1000" height="300"><feGaussianBlur stdDeviation="3"/></filter>
  <linearGradient id="slabF" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1A1D30"/><stop offset="1" stop-color="#08090E"/></linearGradient>
  <linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="${bl[0]}" y1="${bl[1]}" x2="${br[0]}" y2="${br[1]}"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".55"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="track3"><rect x="0" y="144" width="846" height="12"/></clipPath>
${Object.entries(pal).map(([k, v]) => `  <linearGradient id="bm-${k}" x1="0" y1="1" x2="0" y2="0"><stop stop-color="${tone(v, 1.25)}" stop-opacity=".9"/><stop offset="1" stop-color="${tone(v, 1.25)}" stop-opacity="0"/></linearGradient>\n`).join('')}`;

  const main = `  <g transform="translate(${ox} ${oy})">
    <path d="${front}" transform="translate(0 10)" fill="#000" fill-opacity=".6" filter="url(#soft)"/>
    <path d="${quad(at(tr), at(br), at(br, -TH), at(tr, -TH))}" fill="#0B0D16"/>
    <path d="${front}" fill="url(#slabF)"/>
    <path d="${quad(at(tl), at(tr), at(br), at(bl))}" fill="#090B11" stroke="#fff" stroke-opacity=".06"/>
    <g transform="${trackM}"><rect x="0" y="144" width="846" height="12" fill="#fff" fill-opacity=".05"/><g clip-path="url(#track3)">${stack.join('')}</g></g>
    <path d="M${at(bl)}L${at(br)}" stroke="url(#rim)"/>
    <g transform="${M}">
      <g fill="#10121A" stroke="#fff" stroke-opacity=".035" stroke-width=".8">${tiles}</g>
      <circle class="s s0 halo" cx="8" cy="8" r="72"/>
      ${flashes.join('')}
    </g>
    <g filter="url(#soft)">${lift(0, shadow)}</g>
    ${blocks.join('')}
    ${beams.join('')}
    <g filter="url(#glow)">${[3, 2, 1].map((d) => lift(d - HOVER, side)).join('')}${lift(-HOVER, snake)}</g>
  </g>
  <g transform="translate(58 ${H - 50})">
    <text class="sans" y="18" font-size="24" font-weight="700" letter-spacing="-.5" fill="#E6EDF3">${total.toLocaleString('en-US')}</text>
    <text class="mono" y="36" font-size="10.5" fill="#94A3B8">contributions</text>
  </g>`;

  return card({
    H, css3, defs3, legendSw, main,
    desc: `A glowing snake hovers over a 3D floor of the last year's ${total.toLocaleString('en-US')} contributions, eating every block. Generated with Platane/snk, polished in this repo's workflow.`,
  });
}

const out = is3d ? build3d() : card({
  H: 268, legendSw: legend, main: main2d,
  desc: 'A glowing snake eats the last year of contributions. Generated with Platane/snk, polished in this repo\'s workflow.',
});

writeFileSync(outPath, out);
console.log(`polish-snake${is3d ? ' --3d' : ''}: ${steps} steps @ ${step.toFixed(1)}ms, ${eaten.size} bursts, ${segs.length}+${TAIL} segments -> ${outPath}`);
