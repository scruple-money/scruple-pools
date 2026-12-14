<script>
  import {
    formatBps,
    formatHashrate,
    formatNumber,
    formatPct,
    formatXsl
  } from '$lib/format.js';
  import Age from './Age.svelte';
  import CopyButton from './CopyButton.svelte';

  let {
    pools = [],
    decentralization = null,
    poolColors = {},
    hoveredPoolId = null,
    selectedIds = [],
    onhover = () => {},
    ontogglecompare = () => {},
    onmine = () => {},
    onopensolo = () => {}
  } = $props();

  let activeFilter = $state('all');
  let query = $state('');
  let sortKey = $state('hashrate');
  let sortDir = $state('desc');
  let searchInput = $state(null);

  const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'recommended', label: 'Recommended' },
    { id: 'low_fee', label: 'Low Fee ≤0.95%' },
    { id: 'eu', label: 'EU' },
    { id: 'us', label: 'US' },
    { id: 'online', label: 'Online' }
  ];

  function toggleSort(key) {
    if (sortKey === key) {
      sortDir = sortDir === 'desc' ? 'asc' : 'desc';
    } else {
      sortKey = key;
      sortDir = key === 'fee' || key === 'min_payout' || key === 'name' || key === 'effort' ? 'asc' : 'desc';
    }
  }

  function sortIndicator(key) {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ↑' : ' ↓';
  }

  let filteredPools = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const list = (pools ?? []).filter((p) => {
      if (activeFilter === 'recommended' && !p.decentralization?.recommended) return false;
      if (activeFilter === 'low_fee' && (p.fee_pct ?? 99) > 0.95) return false;
      if (activeFilter === 'eu' && !(p.regions ?? []).includes('EU')) return false;
      if (activeFilter === 'us' && !(p.regions ?? []).includes('US')) return false;
      if (activeFilter === 'online' && p.status !== 'online') return false;
      if (q) {
        const hay = [
          p.name,
          p.id,
          p.region_label,
          ...(p.regions ?? []),
          p.payout_scheme,
          p.ws_url
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      let va = 0;
      let vb = 0;
      switch (sortKey) {
        case 'name':
          return a.name.localeCompare(b.name) * mult;
        case 'hashrate':
          va = a.stats?.hashrate_hps ?? -1;
          vb = b.stats?.hashrate_hps ?? -1;
          break;
        case 'miners':
          va = a.stats?.miners ?? -1;
          vb = b.stats?.miners ?? -1;
          break;
        case 'fee':
          va = a.fee_bps ?? 9999;
          vb = b.fee_bps ?? 9999;
          break;
        case 'min_payout':
          va = a.min_payout_grains ?? Number.MAX_SAFE_INTEGER;
          vb = b.min_payout_grains ?? Number.MAX_SAFE_INTEGER;
          break;
        case 'blocks':
          va = a.stats?.blocks_found ?? -1;
          vb = b.stats?.blocks_found ?? -1;
          break;
        case 'effort':
          va = a.stats?.current_effort_pct ?? 9999;
          vb = b.stats?.current_effort_pct ?? 9999;
          break;
        case 'score':
          va = a.decentralization?.score ?? -1;
          vb = b.decentralization?.score ?? -1;
          break;
        default:
          va = a.stats?.hashrate_hps ?? -1;
          vb = b.stats?.hashrate_hps ?? -1;
      }
      if (va === vb) return (b.stats?.hashrate_hps ?? 0) - (a.stats?.hashrate_hps ?? 0);
      return (va - vb) * mult;
    });
  });

  function effortClass(effort) {
    if (effort === null || effort === undefined || !Number.isFinite(Number(effort))) return 'muted';
    const v = Number(effort);
    if (v <= 85) return 'effort-good';
    if (v >= 140) return 'effort-warn';
    return '';
  }

  function handleKeydown(event) {
    if (event.key !== '/') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    event.preventDefault();
    searchInput?.focus();
  }

  let soloHps = $derived(decentralization?.solo_unknown_hashrate_hps ?? 0);
  let soloShare = $derived(decentralization?.solo_unknown_share_pct ?? 0);
</script>

<svelte:window onkeydown={handleKeydown} />

<section class="panel table-panel" aria-label="Scruple mining pools">
  <div class="table-toolbar">
    <div class="filter-pills" role="group" aria-label="Filter mining pools">
      {#each FILTERS as f}
        <button
          type="button"
          class="filter-pill"
          class:active={activeFilter === f.id}
          onclick={() => (activeFilter = f.id)}
        >
          {f.label}
        </button>
      {/each}
    </div>

    <div class="search-wrap">
      <svg class="search-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <circle cx="6.8" cy="6.8" r="4.6" />
        <path d="M10.4 10.4L14 14" stroke-linecap="round" />
      </svg>
      <input
        bind:this={searchInput}
        class="search-input"
        type="search"
        bind:value={query}
        placeholder="Filter pools, region, URL…"
        aria-label="Filter mining pools"
      />
      <kbd class="kbd-hint" aria-hidden="true">/</kbd>
    </div>
  </div>

  <div class="table-wrap">
    <table class="data-table pools-table">
      <thead>
        <tr>
          <th class="col-cmp" title="Select 2–4 pools to compare">Cmp</th>
          <th class="col-rank">#</th>
          <th>
            <button type="button" class="sort-btn" onclick={() => toggleSort('name')}>
              Pool{sortIndicator('name')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('hashrate')}>
              Hashrate / Share{sortIndicator('hashrate')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('miners')}>
              Miners / Workers{sortIndicator('miners')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('fee')}>
              Fee / Scheme{sortIndicator('fee')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('min_payout')}>
              Min Payout{sortIndicator('min_payout')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('blocks')}>
              Blocks / Last{sortIndicator('blocks')}
            </button>
          </th>
          <th class="num">
            <button type="button" class="sort-btn num" onclick={() => toggleSort('effort')}>
              Effort{sortIndicator('effort')}
            </button>
          </th>
          <th>Region</th>
          <th class="num">Actions</th>
        </tr>
      </thead>

      <tbody>
        {#if filteredPools.length === 0}
          <tr>
            <td colspan="11" class="empty-row">
              No pools match the current filter.
              <button
                type="button"
                class="reset-link"
                onclick={() => {
                  activeFilter = 'all';
                  query = '';
                }}
              >
                Reset filters
              </button>
            </td>
          </tr>
        {:else}
          {#each filteredPools as pool, idx (pool.id)}
            {@const share = Number(pool.stats?.network_share_pct ?? 0)}
            {@const isSelected = selectedIds.includes(pool.id)}
            {@const cmpDisabled = !isSelected && selectedIds.length >= 4}
            {@const isHovered = hoveredPoolId === pool.id}
            {@const swatch = poolColors[pool.id] ?? 'var(--accent)'}
            <tr
              class:row-hovered={isHovered}
              class:row-selected={isSelected}
              class:row-offline={pool.status !== 'online'}
              onpointerenter={() => onhover(pool.id)}
              onpointerleave={() => onhover(null)}
            >
              <td class="col-cmp">
                <input
                  type="checkbox"
                  class="cmp-check"
                  checked={isSelected}
                  disabled={cmpDisabled}
                  onchange={() => ontogglecompare(pool.id)}
                  aria-label={`Select ${pool.name} for comparison`}
                />
              </td>
              <td class="col-rank mono muted">{idx + 1}</td>
              <td class="col-pool">
                <div class="pool-identity">
                  <span class="pool-swatch" style={`background: ${swatch}`} aria-hidden="true"></span>
                  <span
                    class="status-dot"
                    class:online={pool.status === 'online'}
                    class:degraded={pool.status === 'degraded'}
                    title={`Status: ${pool.status}`}
                  ></span>
                  <div class="pool-meta">
                    <div class="pool-name-row">
                      <a class="pool-link" href={`/pool/${pool.id}`}>{pool.name}</a>
                      {#if pool.decentralization?.recommended}
                        <span class="badge sage" title="Online, TLS wss://, synced, <25% share">Recommended</span>
                      {/if}
                      {#if pool.tls}
                        <span class="badge accent">TLS</span>
                      {/if}
                      {#if share >= 45}
                        <span class="badge red">&gt;45% High Share</span>
                      {:else if share >= 33}
                        <span class="badge warn">&gt;33% Caution</span>
                      {/if}
                    </div>
                    <div class="pool-sub tiny muted mono">
                      {pool.ws_url}
                    </div>
                  </div>
                </div>
              </td>
              <td class="num col-hash">
                <div class="hash-cell">
                  <div class="hash-top mono">
                    <strong>{formatHashrate(pool.stats?.hashrate_hps)}</strong>
                    <span class="share-pct">{formatPct(share, 1)}</span>
                  </div>
                  <div class="share-track" aria-hidden="true">
                    <div
                      class="share-fill"
                      style={`width: ${Math.min(100, Math.max(share > 0 ? 2 : 0, share))}%; background: ${swatch}`}
                    ></div>
                  </div>
                </div>
              </td>
              <td class="num mono">
                <strong>{formatNumber(pool.stats?.miners)}</strong>
                <span class="muted"> / {formatNumber(pool.stats?.workers)}</span>
              </td>
              <td class="num">
                <span class="mono strong-cell">{formatBps(pool.fee_bps ?? Math.round((pool.fee_pct ?? 0) * 100))}</span>
                <span class="sub-line tiny muted">{pool.payout_scheme ?? 'PPLNS'}</span>
              </td>
              <td class="num mono">
                {formatXsl(pool.min_payout_grains, 3)}
              </td>
              <td class="num">
                <span class="mono strong-cell">{formatNumber(pool.stats?.blocks_found)}</span>
                <span class="sub-line tiny muted">
                  {#if pool.stats?.last_block_at}
                    <Age timestamp={pool.stats.last_block_at} />
                  {:else}
                    —
                  {/if}
                </span>
              </td>
              <td class="num mono {effortClass(pool.stats?.current_effort_pct)}">
                {pool.stats?.current_effort_pct != null ? formatPct(pool.stats.current_effort_pct, 0) : '—'}
              </td>
              <td>
                <span class="region-badge">{(pool.regions ?? ['—']).join(', ')}</span>
                {#if pool.region_label}
                  <span class="sub-line tiny muted">{pool.region_label}</span>
                {/if}
              </td>
              <td class="num col-actions">
                <div class="action-group">
                  <CopyButton text={pool.ws_url} label="Copy wss://" compact={true} />
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    onclick={() => onmine(pool)}
                  >
                    Mine
                  </button>
                </div>
              </td>
            </tr>
          {/each}
        {/if}

        <!-- Decentralized Solo Mining Option Row -->
        <tr
          class="solo-row"
          class:row-hovered={hoveredPoolId === '__solo__'}
          onpointerenter={() => onhover('__solo__')}
          onpointerleave={() => onhover(null)}
        >
          <td class="col-cmp">
            <span class="solo-icon serif-glyph" aria-hidden="true">℈</span>
          </td>
          <td class="col-rank mono sage">—</td>
          <td class="col-pool">
            <div class="pool-identity">
              <span class="pool-swatch" style="background: var(--sage)" aria-hidden="true"></span>
              <div class="pool-meta">
                <div class="pool-name-row">
                  <strong class="solo-title">Solo Mining (Self-Hosted Node)</strong>
                  <span class="badge sage">0% Fee</span>
                  <span class="badge sage">Max Decentralization</span>
                </div>
                <div class="pool-sub tiny muted">
                  0% fee · Full 1 XSL block reward · Auto-rotating addresses
                </div>
              </div>
            </div>
          </td>
          <td class="num col-hash">
            <div class="hash-cell">
              <div class="hash-top mono">
                <strong>{formatHashrate(soloHps)}</strong>
                <span class="share-pct sage">{formatPct(soloShare, 1)}</span>
              </div>
              <div class="share-track" aria-hidden="true">
                <div
                  class="share-fill"
                  style={`width: ${Math.min(100, Math.max(0, soloShare))}%; background: var(--sage)`}
                ></div>
              </div>
            </div>
          </td>
          <td class="num mono muted">Independent</td>
          <td class="num">
            <span class="mono sage">0.00%</span>
            <span class="sub-line tiny muted">SOLO</span>
          </td>
          <td class="num mono muted">1 XSL / blk</td>
          <td class="num mono muted">—</td>
          <td class="num mono muted">Variance</td>
          <td>
            <span class="region-badge">Local</span>
            <span class="sub-line tiny muted">Your own node</span>
          </td>
          <td class="num col-actions">
            <div class="action-group">
              <button type="button" class="btn btn-sm" onclick={onopensolo}>
                Solo Setup
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</section>

<style>
  .table-panel {
    overflow: hidden;
  }

  .table-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.78rem 1rem;
    border-bottom: 1px solid var(--line);
    background: var(--panel-2);
  }

  .filter-pills {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .filter-pill {
    padding: 0.3rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 500;
    transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
  }

  .filter-pill:hover {
    border-color: var(--line-2);
    color: var(--ink);
  }

  .filter-pill.active {
    background: var(--sage-soft);
    border-color: var(--sage-border);
    color: var(--sage-bright);
    font-weight: 600;
  }

  .search-wrap {
    position: relative;
    display: flex;
    align-items: center;
    width: 245px;
    max-width: 100%;
  }

  .search-icon {
    position: absolute;
    left: 0.62rem;
    color: var(--dim);
    pointer-events: none;
  }

  .search-input {
    width: 100%;
    height: 32px;
    padding: 0.32rem 1.85rem 0.32rem 2rem;
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    background: var(--input-bg);
    color: var(--ink);
    font-size: 0.78rem;
    outline: none;
  }

  .search-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  .kbd-hint {
    position: absolute;
    right: 0.45rem;
    display: inline-grid;
    place-items: center;
    width: 17px;
    height: 18px;
    border: 1px solid var(--line-2);
    border-radius: 3px;
    font-family: var(--mono);
    font-size: 0.62rem;
    color: var(--dim);
    pointer-events: none;
  }

  .sort-btn {
    border: 0;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-transform: inherit;
    letter-spacing: inherit;
    cursor: pointer;
  }

  .sort-btn:hover {
    color: var(--ink);
  }

  .pools-table th,
  .pools-table td {
    padding: 0.56rem 0.52rem;
  }

  .col-cmp {
    width: 34px;
    text-align: center;
  }

  .col-rank {
    width: 28px;
  }

  .col-pool {
    white-space: normal;
    max-width: 290px;
  }

  .cmp-check {
    width: 15px;
    height: 15px;
    accent-color: var(--sage);
    cursor: pointer;
  }

  .cmp-check:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .pool-identity {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .pool-swatch {
    width: 4px;
    height: 28px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--red-badge);
    flex-shrink: 0;
  }

  .status-dot.online {
    background: var(--green-badge);
  }

  .status-dot.degraded {
    background: var(--orange);
  }

  .pool-meta {
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    min-width: 0;
  }

  .pool-name-row {
    display: flex;
    align-items: center;
    gap: 0.38rem;
    flex-wrap: wrap;
  }

  .pool-link {
    font-weight: 600;
    font-size: 0.85rem;
    color: var(--ink);
  }

  .pool-link:hover {
    color: var(--accent);
    text-decoration: underline;
  }

  .pool-sub {
    opacity: 0.85;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 245px;
  }

  .col-hash {
    min-width: 132px;
  }

  .hash-cell {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .hash-top {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    gap: 0.5rem;
    font-size: 0.8rem;
  }

  .hash-top strong {
    color: var(--ink);
  }

  .share-pct {
    font-size: 0.72rem;
    color: var(--muted);
  }

  .share-track {
    width: 100%;
    height: 5px;
    border-radius: 999px;
    background: var(--panel-2);
    overflow: hidden;
  }

  .share-fill {
    height: 100%;
    border-radius: 999px;
  }

  .strong-cell {
    color: var(--ink);
    font-weight: 600;
  }

  .sub-line {
    display: block;
    margin-top: 0.1rem;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .effort-good {
    color: var(--sage-bright);
    font-weight: 600;
  }

  .effort-warn {
    color: var(--orange);
    font-weight: 600;
  }

  .region-badge {
    display: inline-block;
    padding: 0.1rem 0.38rem;
    border-radius: 3px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--ink-2);
  }

  .action-group {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.35rem;
  }

  tr.row-hovered {
    background: var(--surface-hover);
  }

  tr.row-selected {
    background: var(--sage-soft);
  }

  tr.row-offline {
    opacity: 0.7;
  }

  tr.solo-row {
    background: linear-gradient(90deg, var(--sage-soft), transparent 45%);
    border-top: 1px solid var(--sage-border);
  }

  .solo-icon {
    font-size: 0.95rem;
    color: var(--sage-bright);
    font-weight: 700;
  }

  .solo-title {
    color: var(--ink);
    font-size: 0.85rem;
  }

  .empty-row {
    text-align: center;
    padding: 2rem 1rem !important;
    color: var(--muted);
  }

  .reset-link {
    margin-left: 0.5rem;
    border: 0;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
    text-decoration: underline;
  }
</style>
