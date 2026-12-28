// The year's contributions as an LED spectrum analyser: one column per week, lit to that week's
// count over a dim LED grid and mirrored on a glassy floor. A playhead sweeps the year; each column
// fills segment by segment, its peak-hold cap overshoots and falls back in LED steps; the busiest
// week is labelled; then the meter holds, glints and resets.
// Input: GitHub's contributionCalendar JSON:
//   { totalContributions, weeks[].contributionDays[]{ date, contributionCount } }
// Usage: node contrib-wave.mjs <calendar.json> <out.svg>
// Fails loudly on bad input, so the last good SVG stays published.
import { readFileSync, writeFileSync } from 'node:fs';

const [calPath, outPath] = process.argv.slice(2);
const fail = (msg) => { throw new Error(`contrib-wave: ${msg}`); };
if (!calPath || !outPath) fail('usage: node contrib-wave.mjs <calendar.json> <out.svg>');
const cal = JSON.parse(readFileSync(calPath, 'utf8'));
const weeks = (cal.weeks ?? []).map((w) => w.contributionDays ?? []).filter((w) => w.length);
const days = weeks.flat();
if (!Number.isInteger(cal.totalContributions) || days.length < 300) fail(`bad calendar in ${calPath}`);
if (days.some((d) => !/^\d{4}-\d\d-\d\d$/.test(d.date) || !Number.isInteger(d.contributionCount))) fail('day without date/contributionCount');

// Stats: total, longest streak, current streak (an empty today doesn't break it), best day.
const n = days.map((d) => d.contributionCount);
let longest = 0;
for (let i = 0, run = 0; i < n.length; i++) longest = Math.max(longest, (run = n[i] > 0 ? run + 1 : 0));
let ci = n.length - 1, current = 0;
if (n[ci] === 0) ci--;
while (ci >= 0 && n[ci] > 0) { current++; ci--; }
const stats = [[cal.totalContributions, 'contributions'], [longest, 'longest streak'], [current, 'current streak'], [Math.max(...n), 'most in a day']];
const fmt = (date, opts) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });

// Geometry: 844px track from x=58, one column per week. LEDs are 4px tall on a 6px pitch;
// segment s (1 = bottom) spans y = AY-6s .. AY-6s+4. Up to NS segments; caps may sit one above.
const X0 = 58, TW = 844, AY = 178, SEG = 6, LED = 4, NS = 13, MAXH = NS * SEG;
const NW = weeks.length, pitch = TW / NW, cw = 11;
const r2 = (v) => Math.round(v * 100) / 100;
const sum = weeks.map((w) => w.reduce((s, d) => s + d.contributionCount, 0));
const maxW = Math.max(...sum), peakI = sum.indexOf(maxW);
const segs = sum.map((w) => (w > 0 ? Math.max(1, Math.round(NS * Math.sqrt(w / maxW))) : 0));
const cx = (i) => r2(X0 + (i + 0.5) * pitch);
const colX = (i) => r2(cx(i) - cw / 2);
const col = (i, h) => `M${colX(i)} ${AY}v${-h}h${cw}v${h}z`;

// Timeline (ms): the playhead plays P0..P1 one column per step, hold, reset R0..R1.
const T = 10000, P0 = 600, P1 = 6400, R0 = 9400, R1 = 9800;
const pct = (ms) => +((ms / T) * 100).toFixed(3);
const playedAt = (i) => Math.round(P0 + ((i + 1) / NW) * (P1 - P0));

// Per lit column: fill keyframes (k*) and peak-cap keyframes (p*).
const lit = [], kf = [];
segs.forEach((s, i) => {
  if (!s) return;
  const ta = playedAt(i) - 30, tb = ta + 26 * s;
  const rest = s + 1, top = Math.min(s + 4, NS + 1), drop = top - rest;
  const pa = tb, pb = pa + 260, pc = pb + 90 * drop;
  kf.push(`@keyframes k${i}{0%,${pct(ta)}%{transform:scaleY(0)}${pct(tb)}%,100%{transform:scaleY(1)}}`);
  kf.push(`@keyframes p${i}{0%,${pct(pa)}%{opacity:0;transform:translateY(${-SEG * drop}px)}${pct(pa + 1)}%,${pct(pb)}%{opacity:1;transform:translateY(${-SEG * drop}px)}${pct(pc)}%,100%{opacity:1;transform:translateY(0)}}`);
  lit.push({ i, s, rest, drop });
});
const litRects = lit.map(({ i, s }) => `<rect class="k" x="${colX(i)}" y="${AY - s * SEG}" width="${cw}" height="${s * SEG}" style="animation:k${i} ${T}ms steps(${s},start) infinite"/>`).join('');
const caps = lit.map(({ i, rest, drop }) => `<rect x="${colX(i)}" y="${AY - rest * SEG}" width="${cw}" height="${LED}" style="animation:p${i} ${T}ms steps(${Math.max(drop, 1)},end) infinite"/>`).join('');
const gridPath = sum.map((_, i) => col(i, MAXH)).join('');
const litPath = lit.map(({ i, s }) => col(i, s * SEG)).join('');

// Month labels under the first week holding each month's 1st (skipping ones that would crowd).
let lastX = -99;
const months = weeks.map((w, i) => {
  const first = w.find((d) => d.date.endsWith('-01'));
  const x = colX(i);
  if (!first || x - lastX < 34 || x > X0 + TW - 20) return '';
  lastX = x;
  return `<text x="${x}" y="${AY + 44}">${fmt(first.date, { month: 'short' })}</text>`;
}).join('');

// Busiest week: a pill above the grid, tied to the column's cap.
const peak = lit.find((c) => c.i === peakI);
const peakText = `${maxW} · week of ${fmt(weeks[peakI][0].date, { month: 'short', day: 'numeric' })}`;
const pw = Math.round(peakText.length * 6.4 + 22);
const px = r2(Math.min(Math.max(cx(peakI) - pw / 2, X0), X0 + TW - pw)), py = AY - (NS + 1) * SEG - 26;
const peakDelay = peak ? playedAt(peakI) + 26 * peak.s : 0;
const range = `${fmt(days[0].date, { month: 'short', year: 'numeric' })} – ${fmt(days.at(-1).date, { month: 'short', year: 'numeric' })}`;

const sy = AY + 86, H = sy + 42;
const css = `
.sans{font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,'Segoe UI Variable Display','Segoe UI',Inter,Roboto,'Helvetica Neue',Arial,sans-serif}
.mono{font-family:ui-monospace,'SF Mono','Cascadia Code','JetBrains Mono',Menlo,Consolas,monospace}
.k{transform-box:fill-box;transform-origin:50% 100%}
${kf.join('\n')}
.played{animation:played ${T}ms ease-in-out infinite}
@keyframes played{0%,${pct(R0)}%{opacity:1}${pct(R1)}%,100%{opacity:0}}
.breathe{animation:breathe 2.6s ease-in-out infinite alternate}
@keyframes breathe{from{opacity:.35}to{opacity:.7}}
.ph{opacity:0;animation:ph ${T}ms steps(${NW}) infinite}
@keyframes ph{0%,${pct(P0 - 1)}%{opacity:0;transform:translateX(0)}${pct(P0)}%{opacity:1;transform:translateX(0)}${pct(P1)}%{opacity:1;transform:translateX(${TW}px)}${pct(P1 + 250)}%,100%{opacity:0;transform:translateX(${TW}px)}}
.best{animation:best ${T}ms ease-out infinite backwards;animation-delay:${peakDelay}ms}
@keyframes best{0%{opacity:0}${pct(350)}%,${pct(R0 - peakDelay)}%{opacity:1}${pct(R1 - peakDelay)}%,100%{opacity:0}}
.glint{animation:glint ${T}ms cubic-bezier(.4,0,.2,1) infinite}
@keyframes glint{0%,${pct(P1 + 900)}%{transform:translateX(-140px)}${pct(R0 - 200)}%,100%{transform:translateX(${TW + 140}px)}}
.drift-a{animation:driftA 17s ease-in-out infinite alternate}
.drift-b{animation:driftB 21s ease-in-out infinite alternate}
@keyframes driftA{to{transform:translate(220px,30px) scale(1.15)}}
@keyframes driftB{to{transform:translate(-260px,-20px) scale(1.2)}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2.4s cubic-bezier(0,0,.2,1) infinite}
@keyframes ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(3);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.glint,.ph{display:none}}`;

// The meter: dim LED grid, lit columns and glint, all cut into LEDs by one stripe mask.
const meter = (glint) => `<g mask="url(#leds)">
      <path d="${gridPath}" fill="url(#offG)"/>
      <g class="played" fill="url(#litG)">${litRects}</g>
      ${glint ? `<g clip-path="url(#litClip)"><g transform="skewX(-18)"><rect class="glint" x="${X0}" y="${AY - MAXH}" width="90" height="${MAXH}" fill="url(#glintG)"/></g></g>` : ''}
    </g>`;

const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${H}" width="960" height="${H}" fill="none" role="img" aria-labelledby="st sd">
<title id="st">Contribution graph</title>
<desc id="sd">The last year's ${cal.totalContributions.toLocaleString('en-US')} contributions as an LED spectrum meter, one column per week, swept by a playhead. Busiest week: ${peakText}. Longest streak ${longest} days. Generated in this repo's workflow.</desc>
<style>${css}</style>
<defs>
  <clipPath id="card"><rect width="960" height="${H}" rx="20"/></clipPath>
  <radialGradient id="ga" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(160 20) scale(420 220)"><stop stop-color="#4F46E5" stop-opacity=".26"/><stop offset="1" stop-color="#4F46E5" stop-opacity="0"/></radialGradient>
  <radialGradient id="gb" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(800 ${AY}) scale(380 200)"><stop stop-color="#22D3EE" stop-opacity=".14"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
  <linearGradient id="edge" x1="80" x2="880" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#A5B4FC" stop-opacity=".5"/><stop offset=".7" stop-color="#67E8F9" stop-opacity=".4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rule" x1="58" x2="902" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="litG" x1="0" y1="${AY}" x2="0" y2="${AY - MAXH}" gradientUnits="userSpaceOnUse"><stop stop-color="#4338CA"/><stop offset=".4" stop-color="#8B5CF6"/><stop offset=".78" stop-color="#22D3EE"/><stop offset="1" stop-color="#CFFAFE"/></linearGradient>
  <linearGradient id="offG" x1="0" y1="${AY}" x2="0" y2="${AY - MAXH}" gradientUnits="userSpaceOnUse"><stop stop-color="#272C48"/><stop offset="1" stop-color="#181B2D"/></linearGradient>
  <linearGradient id="phG" x1="0" y1="${AY - MAXH - 10}" x2="0" y2="${AY + 30}" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".25" stop-color="#fff" stop-opacity=".95"/><stop offset=".72" stop-color="#A5F3FC" stop-opacity=".9"/><stop offset="1" stop-color="#A5F3FC" stop-opacity="0"/></linearGradient>
  <linearGradient id="beamG" x1="0" y1="${AY - MAXH - 10}" x2="0" y2="${AY}" gradientUnits="userSpaceOnUse"><stop stop-color="#67E8F9" stop-opacity="0"/><stop offset="1" stop-color="#67E8F9" stop-opacity=".2"/></linearGradient>
  <linearGradient id="axisG" x1="${X0}" x2="${X0 + TW}" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".15" stop-color="#fff" stop-opacity=".12"/><stop offset=".85" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="glintG" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="fadeG" x1="0" y1="${AY}" x2="0" y2="${AY + 32}" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <pattern id="ledP" x="0" y="${AY}" width="8" height="${SEG}" patternUnits="userSpaceOnUse"><rect width="8" height="${LED}" fill="#fff"/></pattern>
  <mask id="leds" maskUnits="userSpaceOnUse" x="0" y="0" width="960" height="${AY}"><rect width="960" height="${AY}" fill="url(#ledP)"/></mask>
  <mask id="fade" maskUnits="userSpaceOnUse" x="0" y="${AY}" width="960" height="34"><rect x="0" y="${AY}" width="960" height="34" fill="url(#fadeG)"/></mask>
  <clipPath id="litClip"><path d="${litPath}"/></clipPath>
  <filter id="blur" filterUnits="userSpaceOnUse" x="0" y="0" width="960" height="${AY + 30}"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="capGlow" filterUnits="userSpaceOnUse" x="0" y="0" width="960" height="${AY}"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="soft" x="-200%" y="-50%" width="500%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>
</defs>
<g clip-path="url(#card)">
  <rect width="960" height="${H}" fill="#07080D"/>
  <g class="drift-a"><rect x="-400" y="-300" width="1760" height="880" fill="url(#ga)"/></g>
  <g class="drift-b"><rect x="-400" y="-300" width="1760" height="880" fill="url(#gb)"/></g>
  <rect width="960" height="${H}" filter="url(#grain)"/>

  <g transform="translate(58 24)">
    <circle class="ping" cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <circle cx="5" cy="11" r="3.5" fill="#22D3EE"/>
    <text class="sans" x="18" y="16" font-size="15" font-weight="700" letter-spacing="-.2" fill="#E6EDF3">Contributions<tspan class="mono" dx="10" font-size="11" font-weight="400" letter-spacing="0" fill="#94A3B8">· weekly, last 12 months</tspan></text>
  </g>
  <text class="mono" x="902" y="40" font-size="10.5" fill="#64748B" text-anchor="end">${range}</text>
  <path d="M58 60.5h844" stroke="url(#rule)"/>

  <!-- glow under the lit columns -->
  <g class="played" filter="url(#blur)"><g class="breathe" fill="url(#litG)">${litRects}</g></g>

  ${meter(true)}

  <!-- reflection on the floor -->
  <g mask="url(#fade)">
    <g transform="matrix(1 0 0 -1 0 ${2 * AY})">${meter(false)}</g>
  </g>
  <path d="M${X0} ${AY + 0.5}h${TW}" stroke="url(#axisG)"/>

  <!-- peak-hold caps -->
  <g class="played" fill="#ECFEFF" filter="url(#capGlow)">${caps}</g>

  <!-- playhead -->
  <g class="ph">
    <rect x="${X0 - 9}" y="${AY - MAXH - 10}" width="18" height="${MAXH + 10}" fill="url(#beamG)"/>
    <ellipse cx="${X0}" cy="${AY}" rx="16" ry="5" fill="#22D3EE" opacity=".45" filter="url(#soft)"/>
    <rect x="${X0 - 0.75}" y="${AY - MAXH - 10}" width="1.5" height="${MAXH + 40}" rx=".75" fill="url(#phG)"/>
    <circle cx="${X0}" cy="${AY}" r="3" fill="#ECFEFF"/>
  </g>
${peak ? `
  <!-- busiest week -->
  <g class="best">
    <path d="M${cx(peakI)} ${py + 20}V${AY - peak.rest * SEG - 2}" stroke="#A5F3FC" stroke-opacity=".6"/>
    <rect x="${px}" y="${py}" width="${pw}" height="20" rx="10" fill="#111421" stroke="#A5F3FC" stroke-opacity=".4"/>
    <text class="mono" x="${r2(px + pw / 2)}" y="${py + 13.6}" font-size="10.5" fill="#CFFAFE" text-anchor="middle">${peakText}</text>
  </g>` : ''}

  <g class="mono" font-size="10" fill="#64748B">${months}</g>

  <g transform="translate(58 ${sy})">${stats.map(([v, label], i) => `
    <g transform="translate(${i * 211} 0)">${i ? '<path d="M-22 -17v32" stroke="#fff" stroke-opacity=".08"/>' : ''}<text class="sans" font-size="20" font-weight="700" letter-spacing="-.4" fill="#E6EDF3">${v.toLocaleString('en-US')}</text><text class="mono" y="17" font-size="10.5" fill="#94A3B8">${label}</text></g>`).join('')}
  </g>

  <path d="M80 .6h800" stroke="url(#edge)"/>
</g>
<rect x=".5" y=".5" width="959" height="${H - 1}" rx="19.5" stroke="#fff" stroke-opacity=".08"/>
</svg>
`;

writeFileSync(outPath, out);
console.log(`contrib-wave: ${NW} weeks, ${lit.length} lit, total ${cal.totalContributions}, peak ${peakText}, streaks ${longest}/${current} -> ${outPath}`);
