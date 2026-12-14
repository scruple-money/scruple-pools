#!/usr/bin/env node
/**
 * Generate the 1200x630 Open Graph social card at static/og-image.png.
 * Uses local headless Chromium (with bundled @fontsource-variable fonts) so
 * typography and brand styling match pools.scruple.money pixel-for-pixel.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_PATH = resolve(ROOT, 'static/og-image.png');
const ICON_PATH = resolve(ROOT, 'static/scruple-icon.svg');

const interFontPath = resolve(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
const monoFontPath = resolve(
  ROOT,
  'node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'
);

const interFontUrl = existsSync(interFontPath) ? pathToFileURL(interFontPath).href : '';
const monoFontUrl = existsSync(monoFontPath) ? pathToFileURL(monoFontPath).href : '';
const iconSvg = readFileSync(ICON_PATH, 'utf8');

// Donut math (radius 76, circumference = 477.522)
const R = 76;
const C = 2 * Math.PI * R;
const slices = [
  { name: 'Mycelium Pool', pct: 21.8, color: '#00ddff' },
  { name: 'scruple.eu', pct: 6.3, color: '#4c8dff' },
  { name: 'Argonpool', pct: 5.1, color: '#9339f4' },
  { name: 'Shaving Kiwi +2', pct: 4.7, color: '#ff9f00' },
  { name: 'Solo / Unknown', pct: 62.1, color: '#78a47b' }
];

let offset = 0;
const donutCircles = slices
  .map((s) => {
    const len = (s.pct / 100) * C;
    const circle = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${s.color}" stroke-width="24" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 100 100)" />`;
    offset += len;
    return circle;
  })
  .join('\n          ');

const stackedSegments = slices
  .map((s) => `<div style="width:${s.pct}%;height:100%;background:${s.color};"></div>`)
  .join('');

const legendRows = slices
  .map(
    (s) => `
      <div class="leg-row">
        <span class="leg-left">
          <span class="leg-dot" style="background:${s.color}"></span>
          <span class="leg-name">${s.name}</span>
        </span>
        <span class="leg-pct mono">${s.pct.toFixed(1)}%</span>
      </div>`
  )
  .join('');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${
    interFontUrl
      ? `@font-face {
    font-family: 'InterVar';
    src: url('${interFontUrl}') format('woff2');
    font-weight: 100 900;
    font-style: normal;
  }`
      : ''
  }
  ${
    monoFontUrl
      ? `@font-face {
    font-family: 'JetBrainsVar';
    src: url('${monoFontUrl}') format('woff2');
    font-weight: 100 800;
    font-style: normal;
  }`
      : ''
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #11131f;
    color: #ffffff;
    font-family: 'InterVar', 'Inter', system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .mono {
    font-family: 'JetBrainsVar', 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
  }
  .frame {
    position: relative;
    width: 1200px;
    height: 630px;
    padding: 50px 56px 46px;
    display: grid;
    grid-template-columns: 1.18fr 0.82fr;
    gap: 44px;
    align-items: center;
    background:
      radial-gradient(640px 440px at 14% 12%, rgba(120, 164, 123, 0.16), transparent 65%),
      radial-gradient(560px 420px at 88% 82%, rgba(0, 221, 255, 0.13), transparent 65%),
      #11131f;
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.024) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.024) 1px, transparent 1px);
    background-size: 40px 40px;
    pointer-events: none;
  }
  .top-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 4px;
    background: linear-gradient(90deg, #78a47b 0%, #97c69a 42%, #00ddff 100%);
  }
  .left {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 100%;
    padding-block: 4px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .brand-icon {
    width: 48px;
    height: 48px;
    flex-shrink: 0;
  }
  .brand-icon svg {
    width: 48px;
    height: 48px;
    display: block;
  }
  .brand-word {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .brand-name {
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #ffffff;
  }
  .brand-badge {
    padding: 5px 10px;
    border-radius: 5px;
    background: rgba(120, 164, 123, 0.18);
    border: 1px solid rgba(120, 164, 123, 0.48);
    color: #97c69a;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  .net-tag {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px;
    border-radius: 999px;
    background: #1d1f31;
    border: 1px solid #303654;
    font-size: 12px;
    font-weight: 600;
    color: #dce0ec;
    letter-spacing: 0.04em;
  }
  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #18983b;
    box-shadow: 0 0 0 3px rgba(24, 152, 59, 0.28);
  }
  .copy {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  h1 {
    font-size: 52px;
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.032em;
    color: #ffffff;
  }
  h1 .sage {
    color: #97c69a;
  }
  .lede {
    font-size: 19px;
    line-height: 1.48;
    color: #a6aec6;
    max-width: 560px;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 15px;
    border-radius: 7px;
    background: #1d1f31;
    border: 1px solid #313757;
    font-size: 14px;
    font-weight: 600;
    color: #e6e9f2;
  }
  .pill-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .foot-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 18px;
    border-top: 1px solid #282c44;
  }
  .domain {
    font-size: 20px;
    font-weight: 700;
    color: #00ddff;
    letter-spacing: -0.01em;
  }
  .spec {
    font-size: 13px;
    color: #939bb4;
  }

  /* Right visual telemetry card */
  .card {
    position: relative;
    z-index: 2;
    background: #1a1d2e;
    border: 1px solid #303654;
    border-radius: 12px;
    padding: 24px 26px;
    box-shadow: 0 22px 48px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 14px;
    border-bottom: 1px solid #282c44;
  }
  .card-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #dce0ec;
  }
  .card-title .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #78a47b;
  }
  .health-pill {
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(120, 164, 123, 0.18);
    border: 1px solid rgba(120, 164, 123, 0.45);
    color: #97c69a;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .donut-block {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
  }
  .donut-wrap {
    position: relative;
    width: 176px;
    height: 176px;
    flex-shrink: 0;
  }
  .donut-center {
    position: absolute;
    inset: 26px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 2px;
  }
  .dc-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #939bb4;
  }
  .dc-val {
    font-size: 28px;
    font-weight: 700;
    color: #97c69a;
    line-height: 1.1;
  }
  .dc-sub {
    font-size: 10.5px;
    color: #939bb4;
  }
  .legend {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 11px;
    min-width: 0;
  }
  .leg-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    white-space: nowrap;
  }
  .leg-left {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #dce0ec;
    font-weight: 500;
  }
  .leg-dot {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .leg-pct {
    color: #ffffff;
    font-weight: 600;
    font-size: 13px;
  }
  .bar-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 14px;
    border-top: 1px solid #282c44;
  }
  .bar-meta {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: #939bb4;
  }
  .bar-wrap {
    position: relative;
    padding-bottom: 20px;
  }
  .stacked-bar {
    display: flex;
    width: 100%;
    height: 16px;
    border-radius: 4px;
    overflow: hidden;
    background: #141625;
    border: 1px solid #2e3452;
  }
  .tick {
    position: absolute;
    top: -3px;
    width: 1px;
    height: 22px;
  }
  .tick span {
    position: absolute;
    top: 23px;
    left: 0;
    transform: translateX(-50%);
    font-size: 11px;
    font-weight: 700;
  }
  .tick-33 { left: 33%; background: #ff9f00; }
  .tick-33 span { color: #ff9f00; }
  .tick-50 { left: 50%; background: #ff5a67; }
  .tick-50 span { color: #ff5a67; }

  .mini-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .mini-stat {
    background: #141625;
    border: 1px solid #282c44;
    border-radius: 6px;
    padding: 10px 11px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .ms-k {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #939bb4;
  }
  .ms-v {
    font-size: 14px;
    font-weight: 700;
    color: #ffffff;
  }
  .ms-v.sage { color: #97c69a; }
  .ms-v.cyan { color: #00ddff; }
</style>
</head>
<body>
  <div class="frame">
    <div class="top-bar"></div>
    <div class="grid-overlay"></div>

    <div class="left">
      <div class="brand-row">
        <div class="brand-icon">${iconSvg}</div>
        <div class="brand-word">
          <span class="brand-name">scruple</span>
          <span class="brand-badge mono">POOLS</span>
        </div>
        <span class="net-tag mono">
          <span class="live-dot"></span>
          MAINNET · RANDOMX
        </span>
      </div>

      <div class="copy">
        <h1>Scruple Mining Pools &amp; <span class="sage">Decentralization</span></h1>
        <p class="lede">
          Live hashrate telemetry, Nakamoto &amp; HHI concentration analytics, pool comparison, interactive picker, and public JSON API for Scruple CLI &amp; GUI.
        </p>
        <div class="pills">
          <span class="pill"><span class="pill-dot" style="background:#00ddff"></span>Live Pool Stats</span>
          <span class="pill"><span class="pill-dot" style="background:#78a47b"></span>Pool Picker</span>
          <span class="pill"><span class="pill-dot" style="background:#9339f4"></span>CORS JSON API</span>
          <span class="pill"><span class="pill-dot" style="background:#ff9f00"></span>Solo Mining</span>
        </div>
      </div>

      <div class="foot-row">
        <span class="domain mono">pools.scruple.money</span>
        <span class="spec mono">1 XSL / block · 5m target · scruple-pool-v1</span>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <span class="card-title"><span class="dot"></span>Hashrate Share</span>
        <span class="health-pill">Healthy Consensus</span>
      </div>

      <div class="donut-block">
        <div class="donut-wrap">
          <svg viewBox="0 0 200 200" width="176" height="176">
            <circle cx="100" cy="100" r="${R}" fill="none" stroke="#141625" stroke-width="24" />
            ${donutCircles}
          </svg>
          <div class="donut-center">
            <span class="dc-label">Solo / Private</span>
            <span class="dc-val mono">62.1%</span>
            <span class="dc-sub mono">37.9% pools</span>
          </div>
        </div>

        <div class="legend">
          ${legendRows}
        </div>
      </div>

      <div class="bar-block">
        <div class="bar-meta mono">
          <span>Decentralization Thresholds</span>
          <span>33% caution · 50% majority</span>
        </div>
        <div class="bar-wrap">
          <div class="stacked-bar">${stackedSegments}</div>
          <div class="tick tick-33 mono"><span>33%</span></div>
          <div class="tick tick-50 mono"><span>50%</span></div>
        </div>
      </div>

      <div class="mini-stats">
        <div class="mini-stat">
          <span class="ms-k">51% Guard</span>
          <span class="ms-v sage mono">Safe (&lt;51%)</span>
        </div>
        <div class="mini-stat">
          <span class="ms-k">Transport</span>
          <span class="ms-v cyan mono">TLS wss://</span>
        </div>
        <div class="mini-stat">
          <span class="ms-k">Solo Fee</span>
          <span class="ms-v mono">0.00%</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

const tmpHtml = resolve(tmpdir(), `scruple-pools-og-${Date.now()}.html`);
mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(tmpHtml, html, 'utf8');

function findChromium() {
  const candidates = ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'];
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  return 'chromium';
}

try {
  const bin = findChromium();
  execFileSync(
    bin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1200,630',
      `--screenshot=${OUT_PATH}`,
      pathToFileURL(tmpHtml).href
    ],
    { stdio: 'pipe', timeout: 30_000 }
  );
  console.log(`Generated OG image: ${OUT_PATH}`);
} finally {
  try {
    unlinkSync(tmpHtml);
  } catch {
    // ignore cleanup error
  }
}
