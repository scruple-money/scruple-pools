<script>
  import { onMount } from 'svelte';
  import {
    buildSoloCommands,
    formatHashrate,
    formatNumber,
    formatPct,
    formatSats
  } from '$lib/format.js';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import StatCard from '$lib/components/StatCard.svelte';
  import Age from '$lib/components/Age.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import TimeSeriesChart from '$lib/components/TimeSeriesChart.svelte';
  import DecentralizationBanner from '$lib/components/DecentralizationBanner.svelte';
  import ShareDonutChart from '$lib/components/ShareDonutChart.svelte';
  import PoolTable from '$lib/components/PoolTable.svelte';
  import PoolCompareDrawer from '$lib/components/PoolCompareDrawer.svelte';
  import MineCommandModal from '$lib/components/MineCommandModal.svelte';

  let { data } = $props();

  const REFRESH_INTERVAL_SECS = 30;
  const PALETTE = ['#00ddff', '#4c8dff', '#9339f4', '#ff9f00', '#ff5a67', '#ffd43b', '#20c997'];

  let liveSnapshot = $state(null);
  let snapshot = $derived(liveSnapshot ?? data.snapshot);

  let hoveredPoolId = $state(null);
  let selectedIds = $state([]);
  let minePool = $state(null);
  let soloModalOpen = $state(false);
  let soloThreads = $state(4);
  let soloFullMem = $state(true);
  let chartMode = $state('hashrate');

  let countdown = $state(REFRESH_INTERVAL_SECS);
  let refreshing = $state(false);
  let refreshError = $state('');

  let pools = $derived(snapshot?.pools ?? []);
  let net = $derived(snapshot?.network_stats ?? {});
  let dec = $derived(snapshot?.decentralization ?? {});
  let summary = $derived(snapshot?.summary ?? {});
  let networkHistory = $derived(snapshot?.network_history ?? []);

  // Deterministic color mapping per pool (ranked by hashrate descending)
  let poolColors = $derived.by(() => {
    const sorted = [...pools].sort(
      (a, b) => (b.stats?.hashrate_hps ?? 0) - (a.stats?.hashrate_hps ?? 0)
    );
    const map = {};
    sorted.forEach((p, idx) => {
      map[p.id] = PALETTE[idx % PALETTE.length];
    });
    return map;
  });

  let onlineCount = $derived(summary.online_pools ?? pools.filter((p) => p.status === 'online').length);
  let totalCount = $derived(summary.total_pools ?? pools.length);
  let totalMiners = $derived(summary.total_miners ?? pools.reduce((s, p) => s + (p.stats?.miners ?? 0), 0));
  let totalWorkers = $derived(summary.total_workers ?? pools.reduce((s, p) => s + (p.stats?.workers ?? 0), 0));

  let nakamotoValue = $derived.by(() => {
    if (dec.tracked_pools_can_51pct === false) return 'Safe (<51%)';
    if (dec.nakamoto_network != null) return `${dec.nakamoto_network} pool${dec.nakamoto_network === 1 ? '' : 's'}`;
    return '—';
  });

  let nakamotoTone = $derived.by(() => {
    if (dec.risk_level === 'critical') return 'bad';
    if (dec.risk_level === 'warning' || dec.risk_level === 'caution') return 'warn';
    return 'good';
  });

  let nakamotoSub = $derived.by(() => {
    const hhi = dec.hhi_network ?? dec.hhi ?? 0;
    const hhiLabel = dec.hhi_network_label ?? (hhi < 1500 ? 'Healthy' : hhi < 2500 ? 'Moderate' : 'Concentrated');
    const trackedNak = dec.nakamoto_tracked_pools != null ? ` · N=${dec.nakamoto_tracked_pools}` : '';
    return `HHI ${formatNumber(hhi)} · ${hhiLabel}${trackedNak}`;
  });

  let chartSeries = $derived.by(() => {
    if (!Array.isArray(networkHistory) || networkHistory.length === 0) return [];
    if (chartMode === 'workers') {
      return [
        {
          name: 'Active Workers',
          color: '#00ddff',
          points: networkHistory
            .filter((p) => p.active_workers != null)
            .map((p) => ({ t: p.timestamp, v: Number(p.active_workers) }))
        }
      ];
    }
    return [
      {
        name: 'Network Total',
        color: '#00ddff',
        points: networkHistory.map((p) => ({ t: p.timestamp, v: Number(p.network_hashrate_hps ?? 0) }))
      },
      {
        name: 'Solo / Unknown',
        color: '#78a47b',
        points: networkHistory.map((p) => ({ t: p.timestamp, v: Number(p.solo_unknown_hashrate_hps ?? 0) }))
      },
      {
        name: 'Tracked Pools',
        color: '#ff9f00',
        points: networkHistory.map((p) => ({ t: p.timestamp, v: Number(p.tracked_hashrate_hps ?? 0) }))
      }
    ];
  });

  let soloCmdText = $derived.by(() => {
    const res = buildSoloCommands({
      threads: Number(soloThreads) || 4,
      fullMem: soloFullMem
    });
    return typeof res === 'string' ? res : res?.combined ?? '';
  });

  function toggleCompare(poolId) {
    if (selectedIds.includes(poolId)) {
      selectedIds = selectedIds.filter((id) => id !== poolId);
    } else if (selectedIds.length < 4) {
      selectedIds = [...selectedIds, poolId];
    }
  }

  function removeCompare(poolId) {
    selectedIds = selectedIds.filter((id) => id !== poolId);
  }

  async function refreshData() {
    if (refreshing) return;
    refreshing = true;
    refreshError = '';
    try {
      const res = await fetch('/api/v1/pools', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json && Array.isArray(json.pools)) {
        liveSnapshot = {
          ...(snapshot ?? {}),
          ...json,
          network_history: json.network_history ?? snapshot?.network_history ?? []
        };
      }
    } catch (err) {
      refreshError = err instanceof Error ? err.message : 'Refresh failed';
    } finally {
      refreshing = false;
      countdown = REFRESH_INTERVAL_SECS;
    }
  }

  onMount(() => {
    const tick = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (countdown <= 1) {
        refreshData();
      } else {
        countdown -= 1;
      }
    }, 1000);
    return () => clearInterval(tick);
  });
</script>

<SeoHead
  title="Scruple Pools — Live XSL Mining Pool Telemetry & Decentralization"
  description="Real-time Scruple (XSL) RandomX mining pool tracker with hashrate distribution, Nakamoto & HHI decentralization analytics, pool comparison, and CLI/GUI quick-start commands."
  path="/"
  jsonLd={[
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Scruple Pools',
      url: 'https://pools.scruple.money/',
      description:
        'Live Scruple (XSL) RandomX mining pool telemetry, decentralization tracker, pool picker, and public JSON API.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Scruple Pools Telemetry & Decentralization Dashboard',
      url: 'https://pools.scruple.money/',
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'All',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD'
      }
    }
  ]}
/>

<div class="container section dashboard-stack" class:has-compare-dock={selectedIds.length > 0}>
  <!-- Header Title & Live Refresh Controls -->
  <div class="dash-head">
    <div>
      <p class="eyebrow">Scruple Mainnet · RandomX CPU Mining</p>
      <h1>Mining Pool Telemetry &amp; Decentralization</h1>
    </div>

    <div class="refresh-controls">
      <span class="updated-meta tiny muted">
        Updated <Age timestamp={snapshot?.updated_at} />
        {#if refreshError}
          <span class="red"> · {refreshError}</span>
        {/if}
      </span>
      <button
        type="button"
        class="btn btn-sm"
        onclick={refreshData}
        disabled={refreshing}
        title="Refresh live pool telemetry now"
      >
        <svg
          class:spin={refreshing}
          viewBox="0 0 16 16"
          width="13"
          height="13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7M13.5 2.5v2.8h-2.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="mono">{refreshing ? 'Refreshing…' : `${countdown}s`}</span>
      </button>
      <a class="btn btn-accent btn-sm" href="/api">JSON API</a>
    </div>
  </div>

  <!-- Decentralization Alert Banner -->
  <DecentralizationBanner
    decentralization={dec}
    onopensolo={() => (soloModalOpen = true)}
  />

  <!-- Top KPI Row -->
  <div class="grid-6">
    <StatCard
      label="Network Hashrate"
      value={formatHashrate(net.network_hashrate_hps)}
      sub={net.difficulty_hashes ? `Diff ${formatNumber(Math.round(net.difficulty_hashes / 1e6))}M · 5m target` : '5m target · RandomX'}
      tone="accent"
    />
    <StatCard
      label="Tracked Pools"
      value={formatHashrate(dec.tracked_hashrate_hps)}
      sub={`${formatPct(dec.tracked_pool_share_pct, 1)} of net · ${onlineCount}/${totalCount} online`}
    />
    <StatCard
      label="Solo / Unknown"
      value={formatPct(dec.solo_unknown_share_pct, 1)}
      sub={`${formatHashrate(dec.solo_unknown_hashrate_hps)} · self-hosted`}
      tone="good"
    />
    <StatCard
      label="Miners / Workers"
      value={`${formatNumber(totalMiners)} / ${formatNumber(totalWorkers)}`}
      sub={`Across ${onlineCount} live pool${onlineCount === 1 ? '' : 's'}`}
    />
    <StatCard
      label="Chain Height"
      value={net.height != null ? `#${formatNumber(net.height)}` : '—'}
      sub={net.price_sats ? `1 XSL = ${formatSats(net.price_sats)}` : `${formatNumber(net.circulating_supply_xsl)} XSL supply`}
    />
    <StatCard
      label="51% Resistance / HHI"
      value={nakamotoValue}
      sub={nakamotoSub}
      tone={nakamotoTone}
    />
  </div>

  <!-- Visual Distribution Row (2-col) -->
  <div class="grid-2 dist-grid">
    <ShareDonutChart
      {pools}
      decentralization={dec}
      networkHashrateHps={net.network_hashrate_hps ?? 0}
      {poolColors}
      {hoveredPoolId}
      onhover={(id) => (hoveredPoolId = id)}
    />

    <div class="panel trend-panel">
      <div class="panel-head">
        <span class="panel-title">
          <span class="dot" aria-hidden="true"></span>
          24h Hashrate &amp; Decentralization Trend
        </span>
        <div class="chart-tabs" role="tablist" aria-label="Chart metric">
          <button
            type="button"
            role="tab"
            aria-selected={chartMode === 'hashrate'}
            class="mini-tab"
            class:active={chartMode === 'hashrate'}
            onclick={() => (chartMode = 'hashrate')}
          >
            Hashrate
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chartMode === 'workers'}
            class="mini-tab"
            class:active={chartMode === 'workers'}
            onclick={() => (chartMode = 'workers')}
          >
            Workers
          </button>
        </div>
      </div>

      <div class="panel-body trend-body">
        <TimeSeriesChart
          series={chartSeries}
          height={215}
          yUnit={chartMode === 'workers' ? 'count' : 'hps'}
        />

        <div class="health-strip">
          <div class="health-item">
            <span class="tiny muted">Top-1 Pool</span>
            <strong class="mono">{formatPct(dec.top1_share_pct, 1)}</strong>
          </div>
          <div class="health-item">
            <span class="tiny muted">Top-2 Pools</span>
            <strong class="mono">{formatPct(dec.top2_share_pct, 1)}</strong>
          </div>
          <div class="health-item">
            <span class="tiny muted">Top-3 Pools</span>
            <strong class="mono">{formatPct(dec.top3_share_pct, 1)}</strong>
          </div>
          <div class="health-item">
            <span class="tiny muted">Network HHI</span>
            <strong class="mono">{formatNumber(dec.hhi_network ?? dec.hhi)}</strong>
          </div>
          <div class="health-item">
            <span class="tiny muted">Pools-Only HHI</span>
            <strong class="mono">{formatNumber(dec.hhi_tracked_pools)}</strong>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Pool Comparison Table -->
  <PoolTable
    {pools}
    decentralization={dec}
    {poolColors}
    {hoveredPoolId}
    {selectedIds}
    onhover={(id) => (hoveredPoolId = id)}
    ontogglecompare={toggleCompare}
    onmine={(p) => (minePool = p)}
    onopensolo={() => (soloModalOpen = true)}
  />
</div>

<!-- Sticky Compare Dock & Drawer -->
<PoolCompareDrawer
  {pools}
  {selectedIds}
  onremove={removeCompare}
  onclear={() => (selectedIds = [])}
  onmine={(p) => (minePool = p)}
/>

<!-- Quick-Start Mine Modal -->
<MineCommandModal
  pool={minePool}
  open={Boolean(minePool)}
  onclose={() => (minePool = null)}
/>

<!-- Solo Mining Quick-Start Modal -->
{#if soloModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="solo-backdrop"
    onclick={(e) => {
      if (e.target === e.currentTarget) soloModalOpen = false;
    }}
  >
    <div class="solo-modal" role="dialog" aria-modal="true" aria-labelledby="solo-modal-title">
      <div class="solo-head">
        <div>
          <p class="eyebrow">0% Pool Fee · Maximum Decentralization</p>
          <h2 id="solo-modal-title">Solo Mine Scruple (XSL)</h2>
        </div>
        <button type="button" class="btn btn-sm" onclick={() => (soloModalOpen = false)}>Close</button>
      </div>

      <div class="solo-body">
        <p class="small">
          Running your own <code>scruple node</code> and solo mining contributes directly to Scruple's
          consensus decentralization, earns the full <strong class="mono">1.0000 XSL</strong> block reward
          with <strong>0% pool fee</strong>, and automatically rotates payout addresses per block.
        </p>

        <div class="solo-controls">
          <label class="solo-field">
            <span class="tiny muted">CPU Threads</span>
            <input class="input mono" type="number" min="1" max="256" bind:value={soloThreads} />
          </label>
          <label class="solo-check">
            <input type="checkbox" bind:checked={soloFullMem} />
            <span><strong>--full-mem</strong> (~2.5 GB RAM, 5–10× faster RandomX)</span>
          </label>
        </div>

        <div class="inline" style="justify-content: space-between;">
          <span class="eyebrow">Commands</span>
          <CopyButton text={soloCmdText} label="Copy Solo Commands" />
        </div>
        <pre class="code-block">{soloCmdText}</pre>

        <div class="inline" style="justify-content: space-between;">
          <span class="tiny muted">Want to estimate your expected time to a solo block?</span>
          <a class="btn btn-primary btn-sm" href="/picker" onclick={() => (soloModalOpen = false)}>
            Estimate on Pool Picker →
          </a>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .dashboard-stack {
    display: flex;
    flex-direction: column;
    gap: 1.05rem;
  }

  .dashboard-stack.has-compare-dock {
    padding-bottom: 5.5rem;
  }

  .dash-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .dash-head h1 {
    margin-top: 0.22rem;
  }

  .refresh-controls {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .updated-meta {
    margin-right: 0.25rem;
  }

  .spin {
    animation: spin-rot 0.8s linear infinite;
  }

  @keyframes spin-rot {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .dist-grid {
    align-items: stretch;
  }

  .trend-panel {
    display: flex;
    flex-direction: column;
  }

  .trend-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.85rem;
  }

  .chart-tabs {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--panel-2);
  }

  .mini-tab {
    padding: 0.22rem 0.6rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 600;
  }

  .mini-tab:hover {
    color: var(--ink);
  }

  .mini-tab.active {
    background: var(--sage-soft);
    color: var(--sage-bright);
  }

  .health-strip {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.5rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--line);
  }

  .health-item {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.42rem 0.55rem;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
  }

  .health-item strong {
    font-size: 0.84rem;
    color: var(--ink);
  }

  .solo-backdrop {
    position: fixed;
    inset: 0;
    z-index: 250;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    background: rgba(8, 10, 18, 0.72);
    backdrop-filter: blur(4px);
  }

  .solo-modal {
    width: 100%;
    max-width: 620px;
    border-radius: var(--radius);
    border: 1px solid var(--sage-border);
    background: var(--panel);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }

  .solo-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 1.2rem;
    border-bottom: 1px solid var(--line);
    background: var(--panel-2);
  }

  .solo-head h2 {
    margin-top: 0.2rem;
    font-size: 1.12rem;
  }

  .solo-body {
    padding: 1.1rem 1.2rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .solo-controls {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    flex-wrap: wrap;
  }

  .solo-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    width: 130px;
  }

  .solo-check {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.78rem;
    cursor: pointer;
    padding-top: 0.9rem;
  }

  .solo-check input {
    width: 15px;
    height: 15px;
    accent-color: var(--sage);
  }

  @media (max-width: 720px) {
    .health-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
