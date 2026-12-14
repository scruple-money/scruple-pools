<script>
  import { formatHashrate, formatNumber, formatPct } from '$lib/format.js';

  let {
    series = [],
    height = 220,
    yUnit = 'hps',
    title = '',
    subtitle = ''
  } = $props();

  const WIDTH = 680;
  const PAD_LEFT = 64;
  const PAD_RIGHT = 14;
  const PAD_TOP = 14;
  const PAD_BOTTOM = 26;

  const uid = `ts-${Math.random().toString(36).slice(2, 9)}`;

  let hoverT = $state(null);

  let innerWidth = $derived(WIDTH - PAD_LEFT - PAD_RIGHT);
  let innerHeight = $derived(Math.max(80, height - PAD_TOP - PAD_BOTTOM));

  function normSec(t) {
    const n = Number(t);
    if (!Number.isFinite(n)) return NaN;
    return n > 1e12 ? Math.round(n / 1000) : n;
  }

  function formatY(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '—';
    if (yUnit === 'hps') return formatHashrate(n);
    if (yUnit === 'pct') return formatPct(n, 1);
    if (yUnit === 'count') return formatNumber(Math.round(n));
    return formatNumber(Math.round(n * 100) / 100);
  }

  function formatTimeLabel(sec, spanSec) {
    const d = new Date(sec * 1000);
    if (!Number.isFinite(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (spanSec > 86_400 * 1.5) {
      const m = d.toLocaleString('en-US', { month: 'short' });
      return `${m} ${d.getDate()} ${hh}:${mm}`;
    }
    return `${hh}:${mm}`;
  }

  function formatTooltipTime(sec) {
    const d = new Date(sec * 1000);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  let normalizedSeries = $derived.by(() =>
    (series ?? []).map((s, idx) => {
      const pts = (s?.points ?? [])
        .map((p) => ({ t: normSec(p?.t), v: Number(p?.v) }))
        .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
        .sort((a, b) => a.t - b.t);
      return {
        name: s?.name ?? `Series ${idx + 1}`,
        color: s?.color ?? 'var(--accent)',
        points: pts
      };
    })
  );

  let allTimestamps = $derived.by(() => {
    const set = new Set();
    for (const s of normalizedSeries) {
      for (const p of s.points) set.add(p.t);
    }
    return Array.from(set).sort((a, b) => a - b);
  });

  let hasData = $derived(allTimestamps.length > 0);

  let xBounds = $derived.by(() => {
    if (allTimestamps.length === 0) return { min: 0, max: 1, span: 1 };
    const min = allTimestamps[0];
    const max = allTimestamps[allTimestamps.length - 1];
    const span = Math.max(1, max - min);
    return { min, max, span };
  });

  let yBounds = $derived.by(() => {
    let min = 0;
    let max = -Infinity;
    for (const s of normalizedSeries) {
      for (const p of s.points) {
        if (p.v > max) max = p.v;
        if (p.v < min) min = p.v;
      }
    }
    if (!Number.isFinite(max) || max <= 0) {
      return { min: 0, max: yUnit === 'pct' ? 100 : yUnit === 'count' ? 4 : 1 };
    }
    if (yUnit === 'count') {
      const padded = Math.max(4, Math.ceil(max * 1.14));
      const cleanMax = Math.ceil(padded / 4) * 4;
      return { min: 0, max: cleanMax };
    }
    const paddedMax = max * 1.14;
    return { min, max: paddedMax > min ? paddedMax : min + 1 };
  });

  function xFor(t) {
    if (xBounds.max === xBounds.min) return PAD_LEFT + innerWidth / 2;
    return PAD_LEFT + ((t - xBounds.min) / xBounds.span) * innerWidth;
  }

  function yFor(v) {
    const ratio = (Math.max(yBounds.min, Math.min(yBounds.max, v)) - yBounds.min) / (yBounds.max - yBounds.min || 1);
    return PAD_TOP + innerHeight - ratio * innerHeight;
  }

  let yTicks = $derived.by(() => {
    const steps = 4;
    const ticks = [];
    for (let i = 0; i <= steps; i++) {
      const val = yBounds.min + ((yBounds.max - yBounds.min) * i) / steps;
      ticks.push({ value: val, y: yFor(val) });
    }
    return ticks;
  });

  let xTicks = $derived.by(() => {
    if (allTimestamps.length === 0) return [];
    if (allTimestamps.length === 1) {
      return [
        {
          x: xFor(allTimestamps[0]),
          label: formatTimeLabel(allTimestamps[0], 0),
          anchor: 'middle'
        }
      ];
    }
    const count = Math.min(5, allTimestamps.length);
    const ticks = [];
    for (let i = 0; i < count; i++) {
      const t = xBounds.min + (xBounds.span * i) / (count - 1);
      ticks.push({
        x: xFor(t),
        label: formatTimeLabel(t, xBounds.span),
        anchor: i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle'
      });
    }
    return ticks;
  });

  let geometries = $derived.by(() => {
    const baseY = PAD_TOP + innerHeight;
    return normalizedSeries.map((s) => {
      if (s.points.length === 0) return { ...s, line: '', area: '', singleDot: null };
      if (s.points.length === 1) {
        return {
          ...s,
          line: '',
          area: '',
          singleDot: { x: xFor(s.points[0].t), y: yFor(s.points[0].v) }
        };
      }
      const coords = s.points.map((p) => ({ x: xFor(p.t), y: yFor(p.v) }));
      const line = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' ');
      const area = `${line} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;
      return { ...s, line, area, singleDot: null };
    });
  });

  function nearestPoint(pts, targetT) {
    if (!pts.length) return null;
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].t < targetT) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(pts[lo - 1].t - targetT) < Math.abs(pts[lo].t - targetT)) {
      return pts[lo - 1];
    }
    return pts[lo];
  }

  let hoverDetails = $derived.by(() => {
    if (hoverT === null || !hasData) return null;
    const rows = normalizedSeries.map((s) => {
      const pt = nearestPoint(s.points, hoverT);
      return {
        name: s.name,
        color: s.color,
        point: pt,
        formatted: pt ? formatY(pt.v) : '—'
      };
    });
    return {
      t: hoverT,
      x: xFor(hoverT),
      onLeft: xBounds.span > 0 ? (hoverT - xBounds.min) / xBounds.span > 0.56 : false,
      rows
    };
  });

  function handlePointerMove(event) {
    if (!hasData) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const clampedX = Math.max(PAD_LEFT, Math.min(WIDTH - PAD_RIGHT, svgX));
    const frac = (clampedX - PAD_LEFT) / innerWidth;
    const targetT = xBounds.min + frac * xBounds.span;
    // Snap to nearest known timestamp
    let best = allTimestamps[0];
    let bestDiff = Math.abs(best - targetT);
    for (let i = 1; i < allTimestamps.length; i++) {
      const diff = Math.abs(allTimestamps[i] - targetT);
      if (diff < bestDiff) {
        best = allTimestamps[i];
        bestDiff = diff;
      }
    }
    hoverT = best;
  }

  function handlePointerLeave() {
    hoverT = null;
  }

  function latestValue(pts) {
    if (!pts.length) return '—';
    return formatY(pts[pts.length - 1].v);
  }
</script>

<div class="chart-root">
  {#if title || subtitle}
    <div class="chart-header">
      <div>
        {#if title}
          <h3 class="chart-title">{title}</h3>
        {/if}
        {#if subtitle}
          <p class="chart-sub">{subtitle}</p>
        {/if}
      </div>
    </div>
  {/if}

  {#if !hasData}
    <div class="chart-empty" style={`min-height: ${Math.max(140, height - 20)}px`}>
      <strong>Collecting live telemetry</strong>
      <p class="muted small">Historical trend points appear automatically as pool snapshots accumulate.</p>
    </div>
  {:else}
    <div class="chart-legend">
      {#each normalizedSeries as s}
        <span class="legend-item">
          <span class="swatch" style={`background: ${s.color}`}></span>
          <span class="legend-name">{s.name}</span>
          <strong class="mono">{latestValue(s.points)}</strong>
        </span>
      {/each}
    </div>

    <div class="chart-canvas">
      <svg
        class="chart-svg"
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={title || 'Time series chart'}
        onpointermove={handlePointerMove}
        onpointerleave={handlePointerLeave}
      >
        <defs>
          {#each geometries as g, idx}
            <linearGradient id={`${uid}-g-${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color={g.color} stop-opacity={idx === 0 ? '0.24' : '0.1'} />
              <stop offset="100%" stop-color={g.color} stop-opacity="0.01" />
            </linearGradient>
          {/each}
        </defs>

        {#each yTicks as tick, i}
          <line
            class={i === 0 ? 'axis-line' : 'grid-line'}
            x1={PAD_LEFT}
            y1={tick.y}
            x2={WIDTH - PAD_RIGHT}
            y2={tick.y}
          />
          <text class="tick-label" x={PAD_LEFT - 7} y={tick.y + 3.5} text-anchor="end">
            {formatY(tick.value)}
          </text>
        {/each}

        {#each geometries as g, idx}
          {#if g.area && idx === 0}
            <path d={g.area} fill={`url(#${uid}-g-${idx})`} />
          {/if}
          {#if g.line}
            <path
              d={g.line}
              fill="none"
              stroke={g.color}
              stroke-width={idx === 0 ? 2 : 1.7}
              stroke-linejoin="round"
              stroke-linecap="round"
            />
          {/if}
          {#if g.singleDot}
            <circle cx={g.singleDot.x} cy={g.singleDot.y} r="4" fill={g.color} />
          {/if}
        {/each}

        {#each xTicks as tick}
          <text class="tick-label" x={tick.x} y={height - 6} text-anchor={tick.anchor}>
            {tick.label}
          </text>
        {/each}

        {#if hoverDetails}
          <line
            class="crosshair"
            x1={hoverDetails.x}
            y1={PAD_TOP}
            x2={hoverDetails.x}
            y2={PAD_TOP + innerHeight}
          />
          {#each hoverDetails.rows as row}
            {#if row.point}
              <circle
                cx={xFor(row.point.t)}
                cy={yFor(row.point.v)}
                r="4"
                fill={row.color}
                stroke="var(--panel)"
                stroke-width="2"
              />
            {/if}
          {/each}
        {/if}
      </svg>

      {#if hoverDetails}
        <div class="tooltip" class:left={hoverDetails.onLeft} class:right={!hoverDetails.onLeft}>
          <div class="tip-time mono">{formatTooltipTime(hoverDetails.t)}</div>
          <div class="tip-rows">
            {#each hoverDetails.rows as row}
              <div class="tip-row">
                <span class="tip-name">
                  <span class="tip-dot" style={`background: ${row.color}`}></span>
                  {row.name}
                </span>
                <span class="tip-val mono">{row.formatted}</span>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .chart-root {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .chart-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .chart-title {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--ink);
  }

  .chart-sub {
    margin-top: 0.14rem;
    font-size: 0.74rem;
    color: var(--muted);
  }

  .chart-legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
    font-size: 0.72rem;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.36rem;
    color: var(--muted);
  }

  .legend-item strong {
    color: var(--ink);
    font-weight: 600;
  }

  .swatch {
    width: 10px;
    height: 3px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .chart-canvas {
    position: relative;
    width: 100%;
    touch-action: pan-y;
  }

  .chart-svg {
    width: 100%;
    height: auto;
    overflow: visible;
    cursor: crosshair;
  }

  .axis-line {
    stroke: var(--line-2);
    stroke-width: 1;
  }

  .grid-line {
    stroke: var(--line);
    stroke-width: 1;
    stroke-dasharray: 2 3;
    opacity: 0.85;
  }

  .tick-label {
    fill: var(--dim);
    font-family: var(--mono);
    font-size: 9.5px;
  }

  .crosshair {
    stroke: var(--muted);
    stroke-width: 1;
    stroke-dasharray: 3 3;
    opacity: 0.7;
    pointer-events: none;
  }

  .tooltip {
    position: absolute;
    top: 6px;
    z-index: 12;
    min-width: 170px;
    max-width: 245px;
    padding: 0.48rem 0.62rem;
    border-radius: var(--radius);
    border: 1px solid var(--line-2);
    background: var(--bg-2);
    box-shadow: var(--shadow-lg);
    pointer-events: none;
    font-size: 0.71rem;
  }

  .tooltip.right {
    right: 10px;
  }

  .tooltip.left {
    left: 68px;
  }

  .tip-time {
    font-size: 0.65rem;
    color: var(--accent);
    padding-bottom: 0.28rem;
    margin-bottom: 0.28rem;
    border-bottom: 1px solid var(--line);
  }

  .tip-rows {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .tip-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
  }

  .tip-name {
    display: inline-flex;
    align-items: center;
    gap: 0.34rem;
    color: var(--ink-2);
  }

  .tip-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .tip-val {
    color: var(--ink);
    font-weight: 600;
  }

  .chart-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    padding: 1.5rem;
    text-align: center;
    border-radius: var(--radius);
    border: 1px dashed var(--line-2);
    background: var(--panel-2);
  }

  .chart-empty strong {
    font-size: 0.85rem;
    color: var(--ink-2);
  }
</style>
