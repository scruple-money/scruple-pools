<script>
  import { formatHashrate, formatPct } from '$lib/format.js';

  let {
    pools = [],
    decentralization = null,
    networkHashrateHps = 0,
    poolColors = {},
    hoveredPoolId = null,
    onhover = () => {}
  } = $props();

  const FALLBACK_COLORS = [
    '#00ddff',
    '#4c8dff',
    '#9339f4',
    '#ff9f00',
    '#ff5a67',
    '#ffd43b',
    '#20c997'
  ];

  const SOLO_COLOR = '#78a47b';

  let slices = $derived.by(() => {
    const items = [];
    const sorted = [...(pools ?? [])].sort(
      (a, b) => (b.stats?.hashrate_hps ?? 0) - (a.stats?.hashrate_hps ?? 0)
    );

    sorted.forEach((pool, idx) => {
      const share = Number(pool.stats?.network_share_pct ?? 0);
      const hps = Number(pool.stats?.hashrate_hps ?? 0);
      if (share > 0 || hps > 0) {
        items.push({
          id: pool.id,
          name: pool.name,
          share: Math.max(0, share),
          hashrateHps: Math.max(0, hps),
          color: poolColors[pool.id] ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
          isSolo: false,
          href: `/pool/${pool.id}`
        });
      }
    });

    const sumPoolsShare = items.reduce((acc, s) => acc + s.share, 0);
    const soloShare =
      decentralization?.solo_unknown_share_pct != null
        ? Math.max(0, Number(decentralization.solo_unknown_share_pct))
        : Math.max(0, 100 - sumPoolsShare);
    const soloHps =
      decentralization?.solo_unknown_hashrate_hps != null
        ? Math.max(0, Number(decentralization.solo_unknown_hashrate_hps))
        : Math.max(0, Number(networkHashrateHps || 0) - items.reduce((a, s) => a + s.hashrateHps, 0));

    if (soloShare > 0.05 || items.length === 0) {
      items.push({
        id: '__solo__',
        name: 'Solo / Unknown',
        share: soloShare > 0 ? soloShare : 100,
        hashrateHps: soloHps,
        color: SOLO_COLOR,
        isSolo: true,
        href: null
      });
    }

    const totalShare = items.reduce((acc, s) => acc + s.share, 0) || 100;
    return items.map((s) => ({
      ...s,
      normPct: (s.share / totalShare) * 100
    }));
  });

  // Donut SVG math (circumference-based stroke-dasharray segments)
  const RADIUS = 74;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  let donutSegments = $derived.by(() => {
    let offset = 0;
    return slices.map((s) => {
      const len = (s.normPct / 100) * CIRCUMFERENCE;
      const seg = {
        ...s,
        dashArray: `${Math.max(0.8, len)} ${CIRCUMFERENCE}`,
        dashOffset: -offset
      };
      offset += len;
      return seg;
    });
  });

  let activeSlice = $derived.by(() => {
    if (!hoveredPoolId) return null;
    return slices.find((s) => s.id === hoveredPoolId) ?? null;
  });

  let trackedSharePct = $derived(
    decentralization?.tracked_pool_share_pct ??
      slices.filter((s) => !s.isSolo).reduce((a, s) => a + s.share, 0)
  );
</script>

<div class="dist-card panel">
  <div class="panel-head">
    <span class="panel-title">
      <span class="dot" aria-hidden="true"></span>
      Hashrate Distribution
    </span>
    <span class="tiny muted mono">Pools vs Solo / Unknown</span>
  </div>

  <div class="panel-body dist-body">
    <div class="donut-row">
      <div class="donut-wrap">
        <svg viewBox="0 0 200 200" width="190" height="190" class="donut-svg" role="img" aria-label="Network hashrate share by pool and solo miners">
          <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--panel-2)" stroke-width="22" />
          {#each donutSegments as seg}
            {@const isDimmed = hoveredPoolId !== null && hoveredPoolId !== seg.id}
            {@const isHovered = hoveredPoolId === seg.id}
            <circle
              cx="100"
              cy="100"
              r={RADIUS}
              fill="none"
              stroke={seg.color}
              stroke-width={isHovered ? 26 : 22}
              stroke-dasharray={seg.dashArray}
              stroke-dashoffset={seg.dashOffset}
              transform="rotate(-90 100 100)"
              opacity={isDimmed ? 0.32 : 1}
              class="donut-seg"
              role="presentation"
              onpointerenter={() => onhover(seg.id)}
              onpointerleave={() => onhover(null)}
            />
          {/each}
        </svg>

        <div class="donut-center">
          {#if activeSlice}
            <span class="center-name">{activeSlice.name}</span>
            <strong class="center-pct mono">{formatPct(activeSlice.share, 1)}</strong>
            <span class="center-sub mono">{formatHashrate(activeSlice.hashrateHps)}</span>
          {:else}
            <span class="center-name">Tracked Pools</span>
            <strong class="center-pct mono">{formatPct(trackedSharePct, 1)}</strong>
            <span class="center-sub mono">{formatHashrate(networkHashrateHps)} net</span>
          {/if}
        </div>
      </div>

      <div class="legend-list" role="list">
        {#each slices as slice}
          {@const isActive = hoveredPoolId === slice.id}
          <div
            class="legend-row"
            class:active={isActive}
            role="listitem"
            onpointerenter={() => onhover(slice.id)}
            onpointerleave={() => onhover(null)}
          >
            <span class="legend-left">
              <span class="legend-swatch" style={`background: ${slice.color}`}></span>
              {#if slice.href}
                <a class="legend-link" href={slice.href}>{slice.name}</a>
              {:else}
                <span class="legend-solo">{slice.name}</span>
              {/if}
            </span>
            <span class="legend-right mono">
              <span class="legend-hps">{formatHashrate(slice.hashrateHps)}</span>
              <strong class="legend-pct">{formatPct(slice.share, 1)}</strong>
            </span>
          </div>
        {/each}
      </div>
    </div>

    <div class="bar-section">
      <div class="bar-head">
        <span class="tiny muted">Proportional Network Share</span>
        <span class="tiny muted mono">Thresholds: 33% caution · 50% consensus</span>
      </div>
      <div class="stacked-wrap">
        <div class="stacked-bar" role="img" aria-label="Proportional stacked hashrate bar with 33% and 50% markers">
          {#each slices as slice}
            {@const isDimmed = hoveredPoolId !== null && hoveredPoolId !== slice.id}
            <div
              class="stacked-seg"
              role="presentation"
              style={`width: ${slice.normPct}%; background: ${slice.color}; opacity: ${isDimmed ? 0.35 : 1}`}
              title={`${slice.name}: ${formatPct(slice.share, 1)} (${formatHashrate(slice.hashrateHps)})`}
              onpointerenter={() => onhover(slice.id)}
              onpointerleave={() => onhover(null)}
            ></div>
          {/each}
        </div>
        <div class="marker marker-33" style="left: 33%" aria-hidden="true">
          <span>33%</span>
        </div>
        <div class="marker marker-50" style="left: 50%" aria-hidden="true">
          <span>50%</span>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  .dist-body {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .donut-row {
    display: grid;
    grid-template-columns: 190px minmax(0, 1fr);
    gap: 1.1rem;
    align-items: center;
  }

  .donut-wrap {
    position: relative;
    width: 190px;
    height: 190px;
    margin: 0 auto;
  }

  .donut-svg {
    width: 190px;
    height: 190px;
    overflow: visible;
  }

  .donut-seg {
    cursor: pointer;
    transition: opacity 140ms ease, stroke-width 140ms ease;
  }

  .donut-center {
    position: absolute;
    inset: 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    pointer-events: none;
    gap: 0.1rem;
  }

  .center-name {
    font-size: 0.68rem;
    font-weight: 500;
    color: var(--muted);
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .center-pct {
    font-size: 1.28rem;
    font-weight: 700;
    color: var(--ink);
    line-height: 1.1;
  }

  .center-sub {
    font-size: 0.65rem;
    color: var(--dim);
  }

  .legend-list {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    min-width: 0;
  }

  .legend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.3rem 0.45rem;
    border-radius: 4px;
    font-size: 0.78rem;
    transition: background 120ms ease;
  }

  .legend-row:hover,
  .legend-row.active {
    background: var(--surface-hover);
  }

  .legend-left {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .legend-swatch {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .legend-link {
    color: var(--ink-2);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .legend-link:hover {
    color: var(--accent);
  }

  .legend-solo {
    color: var(--sage-bright);
    font-weight: 600;
    white-space: nowrap;
  }

  .legend-right {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    flex-shrink: 0;
    font-size: 0.74rem;
  }

  .legend-hps {
    color: var(--muted);
  }

  .legend-pct {
    min-width: 44px;
    text-align: right;
    color: var(--ink);
  }

  .bar-section {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--line);
  }

  .bar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .stacked-wrap {
    position: relative;
    padding-bottom: 1.25rem;
  }

  .stacked-bar {
    display: flex;
    width: 100%;
    height: 16px;
    border-radius: 3px;
    overflow: hidden;
    background: var(--panel-2);
    border: 1px solid var(--line);
  }

  .stacked-seg {
    height: 100%;
    transition: opacity 140ms ease;
    cursor: pointer;
  }

  .marker {
    position: absolute;
    top: -3px;
    bottom: 0;
    width: 1px;
    pointer-events: none;
  }

  .marker::before {
    content: '';
    display: block;
    width: 1px;
    height: 22px;
    background: var(--orange);
  }

  .marker-50::before {
    background: var(--red);
  }

  .marker span {
    position: absolute;
    top: 22px;
    left: 0;
    transform: translateX(-50%);
    font-family: var(--mono);
    font-size: 0.62rem;
    font-weight: 600;
    color: var(--orange);
  }

  .marker-50 span {
    color: var(--red);
  }

  @media (max-width: 600px) {
    .donut-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
