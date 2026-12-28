// The year's contributions as a 3D print: a laser gantry sweeps the floor week by week
// and each day's block extrudes behind it (height = that day's count, colour = GitHub's
// quartile). The busiest day gets a label, a glint passes over the finished print, then it
// melts back and prints again. Header, legend and a stats row frame it.
// Input: GitHub's contributionCalendar JSON:
//   { totalContributions, weeks[].contributionDays[]{ date, weekday, contributionCount, contributionLevel } }
// Usage: node contrib-3d.mjs <calendar.json> <out.svg>
// Fails loudly on bad input, so the last good SVG stays published.
import { readFileSync, writeFileSync } from 'node:fs';

const [calPath, outPath] = process.argv.slice(2);
const fail = (msg) => { throw new Error(`contrib-3d: ${msg}`); };
if (!calPath || !outPath) fail('usage: node contrib-3d.mjs <calendar.json> <out.svg>');
const cal = JSON.parse(readFileSync(calPath, 'utf8'));
const weeks = cal.weeks ?? [];
const days = weeks.flatMap((w, wi) => (w.contributionDays ?? []).map((d) => ({ ...d, wi })));
if (!Number.isInteger(cal.totalContributions) || weeks.length < 50 || days.length < 300) fail(`bad calendar in ${calPath}`);
if (days.some((d) => !Number.isInteger(d.weekday) || !Number.isInteger(d.contributionCount))) fail('day without weekday/contributionCount');

// Stats: total, longest streak, current streak (an empty today doesn't break it), best day.
days.sort((a, b) => a.date.localeCompare(b.date));
const n = days.map((d) => d.contributionCount);
let longest = 0;
for (let i = 0, run = 0; i < n.length; i++) longest = Math.max(longest, (run = n[i] > 0 ? run + 1 : 0));
let ci = n.length - 1, current = 0;
if (n[ci] === 0) ci--;
while (ci >= 0 && n[ci] > 0) { current++; ci--; }
const maxN = Math.max(1, ...n);
const best = days.find((d) => d.contributionCount === maxN) ?? days[days.length - 1];
const stats = [[cal.totalContributions, 'contributions'], [longest, 'longest streak'], [current, 'current streak'], [Math.max(...n), 'most in a day']];

// Oblique (cabinet) floor: rows recede up-right; the grid is 16px per day like GitHub's.
const S = 0.92, SX = 0.45, K = 0.55;
const r2 = (v) => Math.round(v * 100) / 100;
const P = (x, y) => [r2(S * (x - SX * y)), r2(S * K * y)];
const M = `matrix(${[S, 0, -S * SX, S * K, 0, 0].map((v) => +v.toFixed(4)).join(' ')})`;
const at = ([x, y], h = 0) => `${x} ${r2(y - h)}`;
const quad = (...q) => `M${q.join('L')}Z`;
const prism = (x, y, s, h) => {
  const a = P(x, y), b = P(x + s, y), c = P(x + s, y + s), d = P(x, y + s);
  return {
    r: quad(at(b, h), at(c, h), at(c), at(b)), f: quad(at(d, h), at(c, h), at(c), at(d)),
    t: quad(at(a, h), at(b, h), at(c, h), at(d, h)),
    hull: quad(at(a, h), at(b, h), at(b), at(c), at(d), at(d, h)), // silhouette, for the extrude clip
  };
};
const tone = (hex, m) => '#' + [1, 3, 5].map((i) => {
  const v = parseInt(hex.slice(i, i + 2), 16);
  return Math.round(m > 1 ? v + (255 - v) * (m - 1) : v * m).toString(16).padStart(2, '0');
}).join('');

const LEVELS = ['FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const PAL = ['#34317E', '#5046CB', '#818CF8', '#22D3EE'];
const hOf = (count) => r2(6 + 34 * Math.sqrt(count / maxN));

// One 12s loop: gantry sweeps T0..T1, print holds, melts SINK0.. in a left-to-right wave.
const T = 12000, T0 = 500, T1 = 7000, RISE = 380, SINK0 = 10500, SINKW = 700, MELT = 450;
const span = 16 * weeks.length;
const pct = (ms) => +((ms / T) * 100).toFixed(3);
const CH = 48; // gantry height

const kf = [], clips = [], towers = [], tops = [];
const tiles = days.map((d) => `<rect x="${16 * d.wi + 2}" y="${16 * d.weekday + 2}" width="12" height="12" rx="2"/>`).join('');
days.filter((d) => d.contributionCount > 0)
  .sort((a, b) => a.weekday - b.weekday || a.wi - b.wi) // back rows first, then left to right
  .forEach((d, i) => {
    const x = 16 * d.wi + 2, y = 16 * d.weekday + 2, h = hOf(d.contributionCount);
    const lvl = Math.max(1, LEVELS.indexOf(d.contributionLevel) + 1);
    const { r, f, t, hull } = prism(x, y, 12, h);
    const tr = T0 + ((x + 6) / span) * (T1 - T0), ts = SINK0 + ((x + 6) / span) * SINKW;
    kf.push(`@keyframes r${i}{0%,${pct(tr)}%{transform:translateY(${h}px);animation-timing-function:cubic-bezier(.2,.8,.2,1)}` +
      `${pct(tr + RISE)}%,${pct(ts)}%{transform:translateY(0);animation-timing-function:cubic-bezier(.6,0,.8,.3)}${pct(ts + MELT)}%,100%{transform:translateY(${h}px)}}`);
    clips.push(`<clipPath id="k${i}"><path d="${hull}"/></clipPath>`);
    towers.push(`<g clip-path="url(#k${i})"><g class="rz l${lvl}" style="animation-name:r${i}"><path class="pr" d="${r}"/><path class="pf" d="${f}"/><path class="pt" d="${t}"/></g></g>`);
    tops.push(`<path d="${t}"/>`);
  });

// Slab; the print progress bar runs along its front face.
const L = -6, R = span - 10, TP = -6, B = 118, TH = 9;
const tl = P(L, TP), tr_ = P(R, TP), br = P(R, B), bl = P(L, B), o = P(0, B);
const front = quad(at(bl), at(br), at(br, -TH), at(bl, -TH));
const ox = Math.round((960 - (tr_[0] - bl[0])) / 2 - bl[0]), oy = 120;
const sy = Math.round(oy + br[1] + TH + 36);
const H = sy + 42;

// Gantry at x=0, swept by translateX. A print head zig-zags along its rail; its laser
// always lands on the floor line because the rail is the floor line raised by CH.
const g0 = P(0, TP), g1 = P(0, B), dx = r2(S * span);
const rail = [g1[0] - g0[0], g1[1] - g0[1]].map(r2);

// Busiest day: label with an elbow leader, shown once the print is done.
const bx = 16 * best.wi + 2, byy = 16 * best.weekday + 2, bh = hOf(maxN);
const [cx, cy] = P(bx + 6, byy + 6);
const when = new Date(`${best.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const labelText = `${maxN} on ${when}`;
const lw = Math.round(labelText.length * 6.4 + 22);
const lx = Math.min(cx + 18, 902 - ox - lw), ly = 78 - oy; // above the skyline, under the header rule

const legend = [0, 1, 2, 3, 4].map((i) => {
  const { r, f, t } = prism(0, 0, 9, i ? [5, 9, 14, 20][i - 1] * 0.45 : 0);
  return `<g class="l${i}" transform="translate(${i * 14} ${r2(11 - P(9, 9)[1])})">${i ? `<path class="pr" d="${r}"/><path class="pf" d="${f}"/>` : ''}<path class="pt" d="${t}"/></g>`;
}).join('');

const shades = PAL.map((v, i) => `.l${i + 1} .pt{fill:${tone(v, 1.2)}}.l${i + 1} .pf{fill:${tone(v, 0.74)}}.l${i + 1} .pr{fill:${tone(v, 0.5)}}`).join('');
const css = `
.sans{font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,'Segoe UI Variable Display','Segoe UI',Inter,Roboto,'Helvetica Neue',Arial,sans-serif}
.mono{font-family:ui-monospace,'SF Mono','Cascadia Code','JetBrains Mono',Menlo,Consolas,monospace}
.pt{stroke:#fff;stroke-opacity:.14;stroke-width:.5;stroke-linejoin:round}.l0 .pt{fill:#161925}${shades}
.rz{animation:${T}ms linear infinite}
.gz{opacity:0;animation:gantry ${T}ms infinite}
@keyframes gantry{0%,${pct(T0 - 300)}%{opacity:0;transform:translateX(0)}${pct(T0)}%{opacity:1;transform:translateX(0);animation-timing-function:linear}${pct(T1)}%{opacity:1;transform:translateX(${dx}px)}${pct(T1 + 400)}%,100%{opacity:0;transform:translateX(${dx}px)}}
.noz{animation:noz 640ms ease-in-out infinite alternate}
@keyframes noz{to{transform:translate(${rail[0]}px,${rail[1]}px)}}
.bar{transform-box:fill-box;transform-origin:0 50%;animation:bar ${T}ms infinite}
@keyframes bar{0%,${pct(T0)}%{transform:scaleX(0);animation-timing-function:linear}${pct(T1)}%,${pct(SINK0)}%{transform:scaleX(1)}${pct(SINK0 + SINKW + MELT)}%,100%{transform:scaleX(0)}}
.lbl{animation:lbl ${T}ms ease-out infinite}
@keyframes lbl{0%,${pct(T1 + 300)}%{opacity:0}${pct(T1 + 700)}%,${pct(SINK0 - 300)}%{opacity:1}${pct(SINK0)}%,100%{opacity:0}}
.glint{animation:glint ${T}ms cubic-bezier(.4,0,.2,1) infinite}
@keyframes glint{0%,${pct(T1 + 900)}%{transform:translateX(-160px)}${pct(T1 + 2600)}%,100%{transform:translateX(${dx + 160}px)}}
.drift-a{animation:driftA 17s ease-in-out infinite alternate}
.drift-b{animation:driftB 21s ease-in-out infinite alternate}
@keyframes driftA{to{transform:translate(220px,30px) scale(1.15)}}
@keyframes driftB{to{transform:translate(-260px,-20px) scale(1.2)}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2.4s cubic-bezier(0,0,.2,1) infinite}
@keyframes ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(3);opacity:0}}
${kf.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.gz,.glint{display:none}}`;

const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${H}" width="960" height="${H}" fill="none" role="img" aria-labelledby="st sd">
<title id="st">Contribution graph</title>
<desc id="sd">The last year's ${cal.totalContributions.toLocaleString('en-US')} contributions, 3D-printed week by week: each day is a block as tall as its contribution count. Busiest day: ${labelText}. Generated in this repo's workflow.</desc>
<style>${css}</style>
<defs>
  <clipPath id="card"><rect width="960" height="${H}" rx="20"/></clipPath>
  <radialGradient id="ga" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(160 20) scale(420 220)"><stop stop-color="#4F46E5" stop-opacity=".26"/><stop offset="1" stop-color="#4F46E5" stop-opacity="0"/></radialGradient>
  <radialGradient id="gb" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(800 250) scale(380 200)"><stop stop-color="#22D3EE" stop-opacity=".14"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
  <linearGradient id="edge" x1="80" x2="880" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".5"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rule" x1="58" x2="902" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>
  <filter id="soft" filterUnits="userSpaceOnUse" x="-80" y="-100" width="1100" height="320"><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="glow" filterUnits="userSpaceOnUse" x="-80" y="-100" width="1100" height="320"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <linearGradient id="slabF" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1A1D30"/><stop offset="1" stop-color="#08090E"/></linearGradient>
  <linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="${bl[0]}" y1="0" x2="${br[0]}" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".55"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="barG" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#5046CB"/><stop offset="1" stop-color="#22D3EE"/></linearGradient>
  <linearGradient id="curtain" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#22D3EE" stop-opacity=".34"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></linearGradient>
  <linearGradient id="glintG" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="tops">${tops.join('')}</clipPath>
  ${clips.join('')}
</defs>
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
    <g>${legend}</g>
    <text x="74" y="9">More</text>
  </g>
  <path d="M58 66.5h844" stroke="url(#rule)"/>

  <g transform="translate(${ox} ${oy})">
    <path d="${front}" transform="translate(0 10)" fill="#000" fill-opacity=".6" filter="url(#soft)"/>
    <path d="${quad(at(tr_), at(br), at(br, -TH), at(tr_, -TH))}" fill="#0B0D16"/>
    <path d="${front}" fill="url(#slabF)"/>
    <path d="${quad(at(tl), at(tr_), at(br), at(bl))}" fill="#090B11" stroke="#fff" stroke-opacity=".06"/>
    <g transform="translate(${o[0]} ${r2(o[1] + 2.75)})"><rect width="${r2(S * (span - 4))}" height="3.5" rx="1.75" fill="#fff" fill-opacity=".05"/><rect class="bar" width="${r2(S * (span - 4))}" height="3.5" rx="1.75" fill="url(#barG)"/></g>
    <path d="M${at(bl)}L${at(br)}" stroke="url(#rim)"/>
    <g transform="${M}" fill="#10121A" stroke="#fff" stroke-opacity=".035" stroke-width=".8">${tiles}</g>

    ${towers.join('\n    ')}
    <g clip-path="url(#tops)"><g transform="skewX(-25)"><rect class="glint" x="0" y="-60" width="90" height="200" fill="url(#glintG)" opacity=".5"/></g></g>

    <g class="gz">
      <path d="M${at(g0)}L${at(g1)}L${at(g1, CH)}L${at(g0, CH)}Z" fill="url(#curtain)"/>
      <g filter="url(#glow)">
        <path d="M${at(g0)}L${at(g1)}" stroke="#67E8F9" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M${at(g0, CH)}L${at(g1, CH)}" stroke="#A5F3FC" stroke-opacity=".55" stroke-linecap="round"/>
        <g class="noz">
          <path d="M${at(g0, CH)}L${at(g0)}" stroke="#ECFEFF" stroke-opacity=".7"/>
          <rect x="${r2(g0[0] - 4)}" y="${r2(g0[1] - CH - 3)}" width="8" height="6" rx="1.5" fill="#ECFEFF"/>
          <ellipse cx="${g0[0]}" cy="${g0[1]}" rx="5" ry="2.4" fill="#A5F3FC"/>
        </g>
      </g>
    </g>

    <g class="lbl">
      <path d="M${cx} ${r2(cy - bh - 3)}V${r2(ly + 10)}H${r2(lx)}" stroke="#A5B4FC" stroke-opacity=".5"/>
      <circle cx="${cx}" cy="${r2(cy - bh - 3)}" r="2" fill="#A5F3FC"/>
      <rect x="${r2(lx)}" y="${ly}" width="${lw}" height="20" rx="10" fill="#111421" stroke="#A5B4FC" stroke-opacity=".35"/>
      <text class="mono" x="${r2(lx + lw / 2)}" y="${r2(ly + 13.6)}" font-size="10.5" fill="#C7D2FE" text-anchor="middle">${labelText}</text>
    </g>
  </g>

  <g transform="translate(58 ${sy})">${stats.map(([v, label], i) => `
    <g transform="translate(${i * 211} 0)">${i ? '<path d="M-22 -17v32" stroke="#fff" stroke-opacity=".08"/>' : ''}<text class="sans" font-size="20" font-weight="700" letter-spacing="-.4" fill="#E6EDF3">${v.toLocaleString('en-US')}</text><text class="mono" y="17" font-size="10.5" fill="#94A3B8">${label}</text></g>`).join('')}
  </g>

  <path d="M80 .6h800" stroke="url(#edge)"/>
</g>
<rect x=".5" y=".5" width="959" height="${H - 1}" rx="19.5" stroke="#fff" stroke-opacity=".08"/>
</svg>
`;

writeFileSync(outPath, out);
console.log(`contrib-3d: ${days.length} days, ${towers.length} blocks, total ${cal.totalContributions}, best ${labelText} -> ${outPath}`);
