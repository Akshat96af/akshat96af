// Wraps Platane/snk's SVG in a premium dark card: glowing gradient snake with a
// longer comet tail, a light halo that travels with the head, a burst on every
// eaten cell, header + legend, and a rounded progress track.
// Usage: node polish-snake.mjs <in.svg> [out.svg]
// Fails loudly if snk's output format changes, so the last good SVG stays published.
import { readFileSync, writeFileSync } from 'node:fs';

const [, , inPath, outPath = inPath] = process.argv;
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

// Eaten cells: class -> { time, level }.
const eaten = new Map();
for (const [, cls, lvl, q] of style.matchAll(/@keyframes (c[0-9a-z]+)\{[\d.]+%\{fill:var\(--(c\d)\)\}([\d.]+)%,100%\{fill:var\(--ce\)\}\}/g))
  eaten.set(cls, { t: (parseFloat(q) / 100) * T, lvl });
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
const snake = Array.from({ length: segs.length + TAIL }, (_, i) => {
  const k = Math.max(0, i - last);
  const size = Math.max(3.6, 14.6 - i * 1.1);
  const o = (16 - size) / 2;
  const op = i <= last ? 1 : +(0.92 - k * 0.11).toFixed(2);
  const delay = k ? `animation-delay:-${Math.round(T - k * step)}ms;` : '';
  return `<rect class="s s${Math.min(i, last)}" x="${o.toFixed(2)}" y="${o.toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" rx="${(size * 0.34).toFixed(2)}" style="${delay}fill:${colors[Math.min(i, colors.length - 1)]};opacity:${op}"/>`;
}).reverse().join(''); // draw tail first so the head sits on top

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

const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 268" width="960" height="268" fill="none" role="img" aria-labelledby="st sd">
<title id="st">Contribution graph</title>
<desc id="sd">A glowing snake eats the last year of contributions. Generated with Platane/snk, polished in this repo's workflow.</desc>
<style>${style}${css}</style>
<defs>
  <clipPath id="card"><rect width="960" height="268" rx="20"/></clipPath>
  <radialGradient id="ga" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(160 20) scale(420 220)"><stop stop-color="#4F46E5" stop-opacity=".26"/><stop offset="1" stop-color="#4F46E5" stop-opacity="0"/></radialGradient>
  <radialGradient id="gb" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(800 250) scale(380 200)"><stop stop-color="#22D3EE" stop-opacity=".14"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
  <radialGradient id="halo"><stop stop-color="#67E8F9" stop-opacity=".22"/><stop offset=".4" stop-color="#6366F1" stop-opacity=".08"/><stop offset="1" stop-color="#6366F1" stop-opacity="0"/></radialGradient>
  <linearGradient id="edge" x1="80" x2="880" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".5"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rule" x1="58" x2="902" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <filter id="glow" filterUnits="userSpaceOnUse" x="-60" y="-80" width="1000" height="300"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>
  <clipPath id="track"><rect x="0" y="147" width="846" height="6" rx="3"/></clipPath>
</defs>
<g clip-path="url(#card)">
  <rect width="960" height="268" fill="#07080D"/>
  <g class="drift-a"><rect x="-400" y="-300" width="1760" height="880" fill="url(#ga)"/></g>
  <g class="drift-b"><rect x="-400" y="-300" width="1760" height="880" fill="url(#gb)"/></g>
  <rect width="960" height="268" filter="url(#grain)"/>

  <g transform="translate(58 30)">
    <circle class="ping" cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <circle cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <text class="sans" x="18" y="16" font-size="15" font-weight="700" letter-spacing="-.2" fill="#E6EDF3">Contributions<tspan class="mono" dx="10" font-size="11" font-weight="400" letter-spacing="0" fill="#94A3B8">· last 12 months</tspan></text>
  </g>
  <g transform="translate(804 36)" class="mono" font-size="10.5" fill="#94A3B8">
    <text x="-8" y="9" text-anchor="end">Less</text>
    <g>${legend}</g>
    <text x="74" y="9">More</text>
  </g>
  <path d="M58 66.5h844" stroke="url(#rule)"/>

  <g transform="translate(56 96)">
    ${body}
    <circle class="s s0 halo" cx="8" cy="8" r="60"/>
    ${bursts}
    <g transform="translate(0 -14)">
      <rect x="0" y="147" width="846" height="6" rx="3" fill="#fff" fill-opacity=".045"/>
      <g clip-path="url(#track)">${stack.join('')}</g>
    </g>
    <g filter="url(#glow)">${snake}</g>
  </g>

  <path d="M80 .6h800" stroke="url(#edge)"/>
</g>
<rect x=".5" y=".5" width="959" height="267" rx="19.5" stroke="#fff" stroke-opacity=".08"/>
</svg>
`;

writeFileSync(outPath, out);
console.log(`polish-snake: ${steps} steps @ ${step.toFixed(1)}ms, ${eaten.size} bursts, ${segs.length}+${TAIL} segments -> ${outPath}`);
