<script>
  import SeoHead from '$lib/components/SeoHead.svelte';
  import StatCard from '$lib/components/StatCard.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import Age from '$lib/components/Age.svelte';
  import TimeSeriesChart from '$lib/components/TimeSeriesChart.svelte';
  import MineCommandModal from '$lib/components/MineCommandModal.svelte';
  import {
    formatHashrate,
    formatXsl,
    formatBps,
    formatPct,
    formatDuration,
    formatEta,
    formatNumber,
    shortHash,
    buildCliCommand
  } from '$lib/format.js';

  let { data } = $props();

  let pool = $derived(data.detail?.pool ?? data.detail);
  let stats = $derived(pool?.stats ?? {});
  let decent = $derived(pool?.decentralization ?? { recommended: false, score: 0, reasons: [], caution_reasons: [] });
  let recentBlocks = $derived(data.detail?.recent_blocks ?? pool?.recent_blocks ?? []);
  let recentPayouts = $derived(data.detail?.recent_payouts ?? pool?.recent_payouts ?? []);
  let clientAgents = $derived(data.detail?.client_agents ?? pool?.client_agents ?? []);
  let historyRaw = $derived(data.detail?.hashrate_history ?? pool?.hashrate_history ?? []);

  // Interactive quick-connect state
  let address = $state('');
  let worker = $state('desktop');
  let threads = $state(4);
  let fullMem = $state(true);
  let mineModalOpen = $state(false);

  let cliCommand = $derived(
    buildCliCommand({
      wsUrl: pool?.ws_url ?? '',
      address: address.trim() || '<YOUR_XSL_ADDRESS>',
      worker: worker.trim() || 'desktop',
      threads: Math.max(1, Number(threads) || 1),
      fullMem
    })
  );

  let guiProfileJson = $derived.by(() => {
    const base = pool?.gui_profile ?? {
      name: pool?.name ?? '',
      url: pool?.ws_url ?? '',
      worker: 'desktop',
      custom_address: ''
    };
    return JSON.stringify(
      {
        name: base.name,
        url: base.url,
        worker: worker.trim() || base.worker || 'desktop',
        custom_address: address.trim() || base.custom_address || ''
      },
      null,
      2
    );
  });

  let shareTone = $derived.by(() => {
    const share = stats?.network_share_pct ?? 0;
    if (share >= 45) return 'bad';
    if (share >= 33) return 'warn';
    if (decent?.recommended) return 'good';
    return 'default';
  });

  let latencyTone = $derived.by(() => {
    if (pool?.status !== 'online') return 'bad';
    const ms = pool?.api_latency_ms;
    if (ms == null) return 'default';
    if (ms <= 250) return 'good';
    if (ms <= 800) return 'warn';
    return 'bad';
  });

  let hashrateSeries = $derived.by(() => {
    const pts = (historyRaw ?? [])
      .map((pt) => ({
        t: Number(pt.t ?? pt.timestamp ?? 0),
        v: Number(pt.hashrate_hps ?? pt.pool_hps ?? pt.v ?? 0)
      }))
      .filter((pt) => Number.isFinite(pt.t) && pt.t > 0 && Number.isFinite(pt.v));
    if (pts.length === 0) return [];
    return [{ name: `${pool?.name ?? 'Pool'} Hashrate`, color: 'var(--accent)', points: pts }];
  });

  let workersSeries = $derived.by(() => {
    const pts = (historyRaw ?? [])
      .map((pt) => ({
        t: Number(pt.t ?? pt.timestamp ?? 0),
        v: Number(pt.workers ?? pt.active_workers ?? NaN)
      }))
      .filter((pt) => Number.isFinite(pt.t) && pt.t > 0 && Number.isFinite(pt.v));
    if (pts.length === 0) return [];
    const allZeroWhileLive = (stats?.workers ?? 0) > 0 && pts.every((pt) => pt.v === 0);
    if (allZeroWhileLive) return [];
    return [{ name: 'Active Workers', color: 'var(--sage)', points: pts }];
  });

  let totalAgentCount = $derived(
    clientAgents.reduce((acc, item) => acc + Number(item?.count ?? item?.workers ?? 0), 0)
  );

  function blockStatusClass(status) {
    const s = String(status ?? '').toLowerCase();
    if (s === 'confirmed' || s === 'canonical' || s === 'paid') return 'good';
    if (s === 'immature' || s === 'pending' || s === 'candidate') return 'warn';
    if (s === 'orphaned' || s === 'orphan' || s === 'stale' || s === 'rejected') return 'bad';
    return 'neutral';
  }

  function statusDotClass(status) {
    if (status === 'online') return 'online';
    if (status === 'degraded') return 'degraded';
    return 'offline';
  }

  function displayHost(url) {
    try {
      return new URL(url).host;
    } catch {
      return url ?? '';
    }
  }
</script>

<SeoHead
  title="{pool?.name ?? 'Pool Detail'} — Scruple Pools"
  description="Live hashrate, decentralization score, blocks, aggregate payouts, and scruple-pool-v1 quick-connect config for {pool?.name ?? 'this Scruple mining pool'}."
  path="/pool/{pool?.id ?? ''}"
  jsonLd={[
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: `${pool?.name ?? 'Pool Detail'} — Scruple Mining Pool`,
      url: `https://pools.scruple.money/pool/${pool?.id ?? ''}`,
      description: `Live RandomX hashrate, blocks, aggregate payouts, and TLS wss:// setup for ${pool?.name ?? 'this Scruple mining pool'}.`
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Scruple Pools', item: 'https://pools.scruple.money/' },
        {
          '@type': 'ListItem',
          position: 2,
          name: pool?.name ?? 'Pool Detail',
          item: `https://pools.scruple.money/pool/${pool?.id ?? ''}`
        }
      ]
    }
  ]}
/>

<div class="container page-wrap">
  <nav class="breadcrumb" aria-label="Breadcrumb">
    <a href="/" class="back-link">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M10.5 3.5L6 8l4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      All Scruple Pools
    </a>
    <span class="crumb-sep" aria-hidden="true">/</span>
    <span class="crumb-current mono">{pool?.id}</span>
  </nav>

  <!-- Pool Header -->
  <section class="pool-hero card">
    <div class="hero-main">
      <div class="title-row">
        <span class="status-dot {statusDotClass(pool?.status)}" title="Status: {pool?.status}"></span>
        <h1>{pool?.name}</h1>
        <span class="pill status-pill {statusDotClass(pool?.status)}">{pool?.status ?? 'unknown'}</span>
      </div>

      <div class="badge-row">
        {#if decent?.recommended}
          <span class="pill pill-sage">Recommended</span>
        {/if}
        {#if pool?.tls}
          <span class="pill pill-accent">TLS wss://</span>
        {:else}
          <span class="pill pill-warn">Unencrypted ws://</span>
        {/if}
        {#if (stats?.network_share_pct ?? 0) >= 45}
          <span class="pill pill-bad">&gt;45% Network Share Caution</span>
        {:else if (stats?.network_share_pct ?? 0) >= 33}
          <span class="pill pill-warn">&gt;33% Network Share Caution</span>
        {:else if (stats?.network_share_pct ?? 0) >= 25}
          <span class="pill pill-warn">&gt;25% Share</span>
        {/if}
        {#if pool?.payout_scheme}
          <span class="pill pill-neutral mono">{pool.payout_scheme}</span>
        {/if}
        {#if pool?.protocol}
          <span class="pill pill-neutral mono">{pool.protocol}</span>
        {/if}
      </div>

      <dl class="meta-strip">
        {#if pool?.website}
          <div>
            <dt>Website</dt>
            <dd>
              <a href={pool.website} target="_blank" rel="noopener noreferrer" class="ext-link">
                {displayHost(pool.website)} ↗
              </a>
            </dd>
          </div>
        {/if}
        <div>
          <dt>Region</dt>
          <dd>{pool?.region_label ?? (pool?.regions?.join(', ') || 'Global')}</dd>
        </div>
        <div>
          <dt>Software</dt>
          <dd>
            {#if pool?.software_url}
              <a
                href={pool.software_url}
                target="_blank"
                rel="noopener noreferrer"
                class="accent-link"
              >
                {pool.software} ↗
              </a>
            {:else}
              {pool?.software ?? 'scruple-pool-v1'}
            {/if}
          </dd>
        </div>
        <div>
          <dt>Privacy Mode</dt>
          <dd>{pool?.privacy_mode ?? 'Aggregate stats only'}</dd>
        </div>
      </dl>

      {#if pool?.notes}
        <p class="pool-notes">{pool.notes}</p>
      {/if}
    </div>

    <div class="hero-actions">
      <button type="button" class="btn-primary" onclick={() => (mineModalOpen = true)}>
        Mine on this pool
      </button>
      {#if pool?.website}
        <a href={pool.website} target="_blank" rel="noopener noreferrer" class="btn-secondary">
          Pool Website ↗
        </a>
      {/if}
      <a href="/picker" class="btn-ghost">Compare in Picker</a>
    </div>
  </section>

  <!-- Decentralization Signals Strip -->
  {#if (decent?.reasons?.length ?? 0) > 0 || (decent?.caution_reasons?.length ?? 0) > 0}
    <section class="decent-strip card">
      <div class="decent-score">
        <span class="score-label">Decentralization Score</span>
        <span class="score-value mono" class:good={decent.score >= 75} class:warn={decent.score >= 50 && decent.score < 75} class:bad={decent.score < 50}>
          {decent.score ?? '—'}<span class="score-max">/100</span>
        </span>
      </div>
      <div class="reason-list">
        {#each decent.reasons ?? [] as reason}
          <span class="reason-chip good">✓ {reason}</span>
        {/each}
        {#each decent.caution_reasons ?? [] as caution}
          <span class="reason-chip warn">! {caution}</span>
        {/each}
      </div>
    </section>
  {/if}

  <!-- KPI Row -->
  <section class="kpi-grid" aria-label="Pool Key Metrics">
    <StatCard
      label="Pool Hashrate"
      value={formatHashrate(stats?.hashrate_hps)}
      sub={stats?.hashrate_1h_hps != null ? `1h avg: ${formatHashrate(stats.hashrate_1h_hps)}` : 'Live reported'}
      tone="accent"
    />
    <StatCard
      label="Network Share"
      value={formatPct(stats?.network_share_pct, 2)}
      sub="Decentralization score: {decent?.score ?? '—'}/100"
      tone={shareTone}
    />
    <StatCard
      label="Miners / Workers"
      value="{formatNumber(stats?.miners)} / {formatNumber(stats?.workers)}"
      sub="Aggregate connected counts"
      tone="default"
    />
    <StatCard
      label="Fee & Min Payout"
      value="{formatBps(pool?.fee_bps)} · {formatXsl(pool?.min_payout_grains, 4)}"
      sub="{pool?.payout_scheme ?? 'PPLNS'} · {pool?.coinbase_maturity ?? 24} blk maturity"
      tone="default"
    />
    <StatCard
      label="Blocks & Effort"
      value="{formatNumber(stats?.blocks_found)} blks"
      sub="Effort: {stats?.current_effort_pct != null ? formatPct(stats.current_effort_pct, 1) : '—'}{stats?.expected_block_eta_secs ? ` · ETA ${formatEta(stats.expected_block_eta_secs)}` : ''}"
      tone="default"
    />
    <StatCard
      label="API Latency & Uptime"
      value={pool?.api_latency_ms != null ? `${Math.round(pool.api_latency_ms)} ms` : '—'}
      sub="Uptime: {stats?.uptime_secs ? formatDuration(stats.uptime_secs) : '—'}"
      tone={latencyTone}
    />
  </section>

  <!-- 24h Charts -->
  <section class="charts-grid" aria-label="24-Hour Historical Metrics">
    <div class="card chart-card">
      <TimeSeriesChart
        series={hashrateSeries}
        height={220}
        yUnit="hps"
        title="24h Pool Hashrate"
        subtitle={hashrateSeries.length > 0 ? `${hashrateSeries[0].points.length} samples` : 'Collecting samples'}
      />
    </div>
    <div class="card chart-card">
      <TimeSeriesChart
        series={workersSeries}
        height={220}
        yUnit="count"
        title="24h Active Workers"
        subtitle={workersSeries.length > 0
          ? `${workersSeries[0].points.length} samples`
          : (stats?.workers ?? 0) > 0
            ? 'Worker history not reported upstream'
            : 'Collecting samples'}
      />
    </div>
  </section>

  <!-- Quick-Connect Panel -->
  <section class="card connect-panel" id="connect">
    <div class="section-head">
      <div>
        <h2>Quick-Connect &amp; Mining Config</h2>
        <p class="sub-copy">
          Native <code>scruple-pool-v1</code> WebSocket mining. Use the official <code>scruple</code> CLI or paste the <code>pools.json</code> entry into Scruple GUI.
        </p>
      </div>
      <span class="pill pill-neutral mono">No raw TCP Stratum · WSS native</span>
    </div>

    <!-- Endpoint Bar -->
    <div class="endpoint-box">
      <div class="endpoint-meta">
        <span class="field-label">WebSocket Endpoint</span>
        <code class="endpoint-url">{pool?.ws_url}</code>
      </div>
      <CopyButton text={pool?.ws_url ?? ''} label="Copy wss://" copiedLabel="Copied" />
    </div>

    <div class="connect-grid">
      <!-- Interactive CLI Builder -->
      <div class="connect-col">
        <h3>Official Scruple CLI Builder</h3>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Payout Address (optional)</span>
            <input
              type="text"
              bind:value={address}
              placeholder="xsl1..."
              spellcheck="false"
              autocomplete="off"
            />
          </label>
          <label class="field">
            <span class="field-label">Worker Name</span>
            <input
              type="text"
              bind:value={worker}
              placeholder="desktop"
              spellcheck="false"
            />
          </label>
          <label class="field field-sm">
            <span class="field-label">CPU Threads</span>
            <input type="number" min="1" max="256" bind:value={threads} />
          </label>
          <label class="checkbox-field">
            <input type="checkbox" bind:checked={fullMem} />
            <span><code>--full-mem</code> <small>(~2.5 GB RAM, 5–10× faster RandomX)</small></span>
          </label>
        </div>

        <div class="code-box">
          <div class="code-head">
            <span class="mono">scruple CLI Command</span>
            <CopyButton text={cliCommand} label="Copy Command" compact={true} />
          </div>
          <pre><code>{cliCommand}</code></pre>
        </div>
        <p class="hint-text">
          Using <code>xmrig-scruple</code>? Connect via <code>scruple-stratum-bridge</code> pointed at <code>{pool?.ws_url}</code>.
        </p>
      </div>

      <!-- scruple-gui pools.json -->
      <div class="connect-col">
        <h3>Scruple Desktop GUI (<code>pools.json</code>)</h3>
        <p class="sub-copy">
          Add this <code>SavedPoolEntry</code> object to your Scruple GUI <code>pools.json</code> array (or import via <code>GET /api/v1/pools/{pool?.id}</code>).
        </p>
        <div class="code-box">
          <div class="code-head">
            <span class="mono">gui_profile · pools.json</span>
            <CopyButton text={guiProfileJson} label="Copy JSON" compact={true} />
          </div>
          <pre><code>{guiProfileJson}</code></pre>
        </div>
        <div class="extra-stats">
          <div>
            <span class="field-label">Total Paid Out</span>
            <span class="mono strong">{stats?.total_paid_grains != null ? formatXsl(stats.total_paid_grains, 4) : '—'}</span>
          </div>
          <div>
            <span class="field-label">Confirmed Blocks</span>
            <span class="mono strong">{formatNumber(stats?.blocks_confirmed)} / {formatNumber(stats?.blocks_found)}</span>
          </div>
          <div>
            <span class="field-label">Last Block</span>
            <span class="mono strong">
              {#if stats?.last_block_at}
                <Age timestamp={stats.last_block_at} />
              {:else}
                —
              {/if}
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Recent Blocks & Payouts -->
  <section class="tables-grid">
    <!-- Recent Blocks -->
    <div class="card table-card">
      <div class="section-head">
        <div>
          <h2>Recent Blocks</h2>
          <p class="sub-copy">Latest blocks mined by {pool?.name} (linked to Scruple Explorer).</p>
        </div>
        <span class="mono count-pill">{recentBlocks.length} shown</span>
      </div>

      {#if recentBlocks.length === 0}
        <div class="empty-state">No blocks reported by this pool yet.</div>
      {:else}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Height</th>
                <th>Hash</th>
                <th class="num">Reward</th>
                <th class="num">Effort</th>
                <th>Status</th>
                <th class="num">Age</th>
              </tr>
            </thead>
            <tbody>
              {#each recentBlocks as b (b.hash_hex ?? `${b.height}-${b.timestamp}`)}
                <tr>
                  <td class="mono">
                    <a
                      href="https://explorer.scruple.money/block/{b.height}"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="accent-link"
                    >
                      #{formatNumber(b.height)}
                    </a>
                  </td>
                  <td class="mono muted" title={b.hash_hex ?? ''}>
                    {b.hash_hex ? shortHash(b.hash_hex, 8, 6) : '—'}
                  </td>
                  <td class="num mono">{b.reward_grains != null ? formatXsl(b.reward_grains, 4) : '—'}</td>
                  <td class="num mono">
                    {#if b.effort_pct != null && Number.isFinite(Number(b.effort_pct))}
                      {formatPct(b.effort_pct, 1)}
                    {:else}
                      <span class="muted">—</span>
                    {/if}
                  </td>
                  <td>
                    <span class="status-tag {blockStatusClass(b.status)}">
                      {b.status ?? 'unknown'}
                    </span>
                  </td>
                  <td class="num mono muted">
                    {#if b.timestamp}
                      <Age timestamp={b.timestamp} />
                    {:else}
                      —
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <!-- Recent Payouts -->
    <div class="card table-card">
      <div class="section-head">
        <div>
          <h2>Recent Payouts</h2>
          <p class="sub-copy">Aggregate batch transactions only — zero miner addresses exposed.</p>
        </div>
        <span class="mono count-pill">{recentPayouts.length} shown</span>
      </div>

      {#if recentPayouts.length === 0}
        <div class="empty-state">No payout batches reported by this pool yet.</div>
      {:else}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Transaction ID</th>
                <th class="num">Total Paid</th>
                <th class="num">Recipients</th>
                <th class="num">Age</th>
              </tr>
            </thead>
            <tbody>
              {#each recentPayouts as p (p.txid_hex ?? `${p.id}-${p.timestamp}`)}
                <tr>
                  <td class="mono">
                    {#if p.txid_hex}
                      <a
                        href="https://explorer.scruple.money/tx/{p.txid_hex}"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="accent-link"
                        title={p.txid_hex}
                      >
                        {shortHash(p.txid_hex, 10, 6)}
                      </a>
                    {:else}
                      <span class="muted">—</span>
                    {/if}
                  </td>
                  <td class="num mono">{p.total_grains != null ? formatXsl(p.total_grains, 4) : '—'}</td>
                  <td class="num mono">{p.recipient_count != null ? formatNumber(p.recipient_count) : '—'}</td>
                  <td class="num mono muted">
                    {#if p.timestamp}
                      <Age timestamp={p.timestamp} />
                    {:else}
                      —
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  </section>

  <!-- Client Agents Breakdown -->
  {#if clientAgents.length > 0}
    <section class="card agents-card">
      <div class="section-head">
        <div>
          <h2>Connected Client Agents</h2>
          <p class="sub-copy">Miner software versions reported by {pool?.name}.</p>
        </div>
        <span class="mono count-pill">{clientAgents.length} versions</span>
      </div>
      <div class="agents-list">
        {#each clientAgents as item}
          {@const agentName = item.agent ?? item.name ?? item.client ?? 'unknown'}
          {@const count = Number(item.count ?? item.workers ?? 0)}
          {@const pct = totalAgentCount > 0 ? (count / totalAgentCount) * 100 : 0}
          <div class="agent-row">
            <div class="agent-info">
              <span class="mono agent-name">{agentName}</span>
              <span class="mono muted">
                {formatNumber(count)} ({formatPct(pct, 1)}){item.hashrate_hps != null ? ` · ${formatHashrate(item.hashrate_hps)}` : ''}
              </span>
            </div>
            <div class="agent-bar-track">
              <div class="agent-bar-fill" style="width: {Math.min(100, Math.max(2, pct))}%"></div>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

<MineCommandModal {pool} open={mineModalOpen} onclose={() => (mineModalOpen = false)} />

<style>
  .page-wrap {
    padding-block: 1.4rem 3rem;
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .breadcrumb {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    font-size: 0.82rem;
    color: var(--muted);
  }

  .back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--accent);
    text-decoration: none;
    font-weight: 500;
  }

  .back-link:hover {
    text-decoration: underline;
  }

  .crumb-sep {
    opacity: 0.5;
  }

  .crumb-current {
    color: var(--ink-2);
  }

  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius, 6px);
    padding: 1.15rem 1.25rem;
  }

  /* Hero */
  .pool-hero {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1.25rem;
    flex-wrap: wrap;
  }

  .hero-main {
    flex: 1 1 520px;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .title-row h1 {
    font-size: clamp(1.45rem, 2.8vw, 2rem);
    margin: 0;
    color: var(--ink);
  }

  .status-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .status-dot.online {
    background: var(--green);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--green) 22%, transparent);
  }

  .status-dot.degraded {
    background: var(--yellow);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--yellow) 22%, transparent);
  }

  .status-dot.offline {
    background: var(--red);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--red) 22%, transparent);
  }

  .badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    border: 1px solid transparent;
    white-space: nowrap;
  }

  .status-pill {
    text-transform: uppercase;
    font-size: 0.66rem;
    letter-spacing: 0.06em;
  }

  .status-pill.online {
    color: var(--green);
    background: color-mix(in srgb, var(--green) 14%, transparent);
    border-color: color-mix(in srgb, var(--green) 32%, transparent);
  }

  .status-pill.degraded {
    color: var(--yellow);
    background: color-mix(in srgb, var(--yellow) 14%, transparent);
    border-color: color-mix(in srgb, var(--yellow) 32%, transparent);
  }

  .status-pill.offline {
    color: var(--red);
    background: color-mix(in srgb, var(--red) 14%, transparent);
    border-color: color-mix(in srgb, var(--red) 32%, transparent);
  }

  .pill-sage {
    color: var(--sage);
    background: color-mix(in srgb, var(--sage) 18%, transparent);
    border-color: color-mix(in srgb, var(--sage) 40%, transparent);
  }

  .pill-accent {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    border-color: color-mix(in srgb, var(--accent) 32%, transparent);
  }

  .pill-warn {
    color: var(--orange);
    background: color-mix(in srgb, var(--orange) 14%, transparent);
    border-color: color-mix(in srgb, var(--orange) 36%, transparent);
  }

  .pill-bad {
    color: var(--red);
    background: color-mix(in srgb, var(--red) 14%, transparent);
    border-color: color-mix(in srgb, var(--red) 36%, transparent);
  }

  .pill-neutral {
    color: var(--ink-2);
    background: var(--panel-2);
    border-color: var(--line);
  }

  .meta-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.75rem;
    margin: 0.25rem 0 0;
  }

  .meta-strip > div {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .meta-strip dt {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .meta-strip dd {
    margin: 0;
    font-size: 0.85rem;
    color: var(--ink-2);
  }

  .ext-link,
  .accent-link {
    color: var(--accent);
    text-decoration: none;
  }

  .ext-link:hover,
  .accent-link:hover {
    text-decoration: underline;
  }

  .pool-notes {
    margin: 0.15rem 0 0;
    font-size: 0.83rem;
    color: var(--muted);
    max-width: 72ch;
  }

  .hero-actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 185px;
  }

  .btn-primary,
  .btn-secondary,
  .btn-ghost {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.6rem 1rem;
    border-radius: var(--radius, 5px);
    font-size: 0.85rem;
    font-weight: 600;
    text-decoration: none;
    transition: opacity 120ms ease, border-color 120ms ease, background 120ms ease;
    cursor: pointer;
  }

  .btn-primary {
    background: var(--sage);
    color: #0e1610;
    border: 1px solid transparent;
  }

  .btn-primary:hover {
    opacity: 0.92;
  }

  .btn-secondary {
    background: var(--panel-2);
    color: var(--ink);
    border: 1px solid var(--line);
  }

  .btn-secondary:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .btn-ghost {
    background: transparent;
    color: var(--muted);
    border: 1px solid transparent;
    font-size: 0.8rem;
  }

  .btn-ghost:hover {
    color: var(--ink);
  }

  /* Decentralization strip */
  .decent-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.85rem 1.2rem;
  }

  .decent-score {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }

  .score-label {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .score-value {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--ink);
  }

  .score-value.good {
    color: var(--sage);
  }

  .score-value.warn {
    color: var(--orange);
  }

  .score-value.bad {
    color: var(--red);
  }

  .score-max {
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 400;
  }

  .reason-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .reason-chip {
    font-size: 0.76rem;
    padding: 0.2rem 0.55rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--panel-2);
  }

  .reason-chip.good {
    color: var(--sage);
    border-color: color-mix(in srgb, var(--sage) 35%, transparent);
  }

  .reason-chip.warn {
    color: var(--orange);
    border-color: color-mix(in srgb, var(--orange) 38%, transparent);
  }

  /* KPI Grid */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.85rem;
  }

  /* Charts */
  .charts-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }

  .chart-card {
    padding: 1rem 1.1rem;
  }

  /* Connect panel */
  .section-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding-bottom: 0.75rem;
    margin-bottom: 0.9rem;
    border-bottom: 1px solid var(--line);
  }

  .section-head h2 {
    font-size: 1.1rem;
    margin: 0;
    color: var(--ink);
  }

  .sub-copy {
    margin: 0.25rem 0 0;
    font-size: 0.82rem;
    color: var(--muted);
  }

  .sub-copy code,
  .hint-text code {
    font-family: var(--mono);
    font-size: 0.82em;
    color: var(--ink-2);
    background: var(--panel-2);
    padding: 0.08rem 0.32rem;
    border-radius: 3px;
  }

  .endpoint-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.75rem 0.95rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    margin-bottom: 1rem;
  }

  .endpoint-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .endpoint-url {
    font-family: var(--mono);
    font-size: 0.95rem;
    color: var(--accent);
    word-break: break-all;
  }

  .connect-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 1.2rem;
    align-items: start;
  }

  .connect-col {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .connect-col h3 {
    margin: 0;
    font-size: 0.95rem;
    color: var(--ink);
  }

  .connect-col h3 code {
    font-family: var(--mono);
    font-size: 0.88em;
    color: var(--accent);
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .field-label {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .field input {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    padding: 0.48rem 0.65rem;
    font-family: var(--mono);
    font-size: 0.82rem;
    color: var(--ink);
    width: 100%;
  }

  .field input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .checkbox-field {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8rem;
    color: var(--ink-2);
    align-self: end;
    padding-bottom: 0.45rem;
    cursor: pointer;
  }

  .checkbox-field small {
    color: var(--muted);
  }

  .code-box {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    overflow: hidden;
  }

  .code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.45rem 0.75rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.72rem;
    color: var(--muted);
  }

  .code-box pre {
    margin: 0;
    padding: 0.75rem 0.85rem;
    overflow-x: auto;
    font-family: var(--mono);
    font-size: 0.78rem;
    line-height: 1.5;
    color: var(--ink-2);
    white-space: pre-wrap;
    word-break: break-all;
  }

  .hint-text {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }

  .extra-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.65rem;
    padding: 0.75rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
  }

  .extra-stats > div {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .strong {
    color: var(--ink);
    font-weight: 600;
    font-size: 0.85rem;
  }

  /* Tables */
  .tables-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }

  .table-wrap {
    width: 100%;
    overflow-x: auto;
  }

  .data-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .data-table th {
    text-align: left;
    padding: 0.5rem 0.6rem;
    font-size: 0.69rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    border-bottom: 1px solid var(--line);
  }

  .data-table td {
    padding: 0.55rem 0.6rem;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    color: var(--ink-2);
  }

  .data-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .data-table th.num,
  .data-table td.num {
    text-align: right;
  }

  .count-pill {
    font-size: 0.72rem;
    color: var(--muted);
    background: var(--panel-2);
    border: 1px solid var(--line);
    padding: 0.18rem 0.5rem;
    border-radius: 4px;
  }

  .status-tag {
    display: inline-block;
    padding: 0.14rem 0.45rem;
    border-radius: 3px;
    font-size: 0.69rem;
    font-weight: 600;
    text-transform: capitalize;
  }

  .status-tag.good {
    color: var(--sage);
    background: color-mix(in srgb, var(--sage) 16%, transparent);
  }

  .status-tag.warn {
    color: var(--yellow);
    background: color-mix(in srgb, var(--yellow) 16%, transparent);
  }

  .status-tag.bad {
    color: var(--red);
    background: color-mix(in srgb, var(--red) 16%, transparent);
  }

  .status-tag.neutral {
    color: var(--muted);
    background: var(--panel-2);
  }

  .empty-state {
    padding: 1.5rem 0.75rem;
    text-align: center;
    font-size: 0.84rem;
    color: var(--muted);
  }

  /* Agents */
  .agents-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 0.85rem;
  }

  .agent-row {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.65rem 0.8rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
  }

  .agent-info {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.78rem;
  }

  .agent-name {
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .agent-bar-track {
    height: 6px;
    background: var(--line);
    border-radius: 999px;
    overflow: hidden;
  }

  .agent-bar-fill {
    height: 100%;
    background: var(--sage);
    border-radius: 999px;
  }

  .mono {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }

  .muted {
    color: var(--muted);
  }

  @media (max-width: 1040px) {
    .kpi-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .charts-grid,
    .connect-grid,
    .tables-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .kpi-grid,
    .form-grid,
    .extra-stats {
      grid-template-columns: 1fr;
    }

    .hero-actions {
      width: 100%;
      flex-direction: row;
      flex-wrap: wrap;
    }
  }
</style>
