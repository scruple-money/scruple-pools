<script>
  import {
    formatBps,
    formatEta,
    formatHashrate,
    formatNumber,
    formatPct,
    formatXsl
  } from '$lib/format.js';
  import Age from './Age.svelte';
  import CopyButton from './CopyButton.svelte';

  let {
    pools = [],
    selectedIds = [],
    onremove = () => {},
    onclear = () => {},
    onmine = () => {}
  } = $props();

  let drawerOpen = $state(false);

  let selectedPools = $derived.by(() => {
    const byId = new Map((pools ?? []).map((p) => [p.id, p]));
    return (selectedIds ?? []).map((id) => byId.get(id)).filter(Boolean);
  });

  $effect(() => {
    if (selectedPools.length < 2 && drawerOpen) {
      drawerOpen = false;
    }
  });

  function handleKeydown(event) {
    if (drawerOpen && event.key === 'Escape') {
      drawerOpen = false;
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if selectedPools.length > 0}
  <div class="compare-dock" role="region" aria-label="Selected pools for comparison">
    <div class="dock-inner container">
      <div class="dock-left">
        <span class="dock-label">Compare ({selectedPools.length}/4):</span>
        <div class="chip-list">
          {#each selectedPools as pool (pool.id)}
            <span class="pool-chip">
              <span>{pool.name}</span>
              <button
                type="button"
                class="chip-remove"
                onclick={() => onremove(pool.id)}
                aria-label={`Remove ${pool.name} from comparison`}
              >
                ×
              </button>
            </span>
          {/each}
        </div>
      </div>

      <div class="dock-actions">
        <button type="button" class="btn btn-ghost btn-sm" onclick={onclear}>
          Clear
        </button>
        <button
          type="button"
          class="btn btn-primary"
          disabled={selectedPools.length < 2}
          onclick={() => (drawerOpen = true)}
        >
          {selectedPools.length < 2 ? 'Select 1 more pool' : `Compare ${selectedPools.length} Pools`}
        </button>
      </div>
    </div>
  </div>
{/if}

{#if drawerOpen && selectedPools.length >= 2}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="drawer-backdrop"
    onclick={(e) => {
      if (e.target === e.currentTarget) drawerOpen = false;
    }}
  >
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="compare-drawer-title">
      <div class="drawer-head">
        <div>
          <p class="eyebrow">Side-by-Side Pool Comparison</p>
          <h2 id="compare-drawer-title">Comparing {selectedPools.length} Scruple Pools</h2>
        </div>
        <button type="button" class="btn btn-sm" onclick={() => (drawerOpen = false)}>
          Close
        </button>
      </div>

      <div class="table-wrap drawer-table-wrap">
        <table class="data-table compare-table">
          <thead>
            <tr>
              <th class="metric-col">Metric</th>
              {#each selectedPools as pool (pool.id)}
                <th>
                  <div class="col-pool-head">
                    <a href={`/pool/${pool.id}`} onclick={() => (drawerOpen = false)}>{pool.name}</a>
                    <button
                      type="button"
                      class="col-remove"
                      onclick={() => onremove(pool.id)}
                      aria-label={`Remove ${pool.name}`}
                    >
                      ×
                    </button>
                  </div>
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="metric-col">Decentralization Score</td>
              {#each selectedPools as pool (pool.id)}
                <td>
                  <strong class="mono">{pool.decentralization?.score ?? '—'}/100</strong>
                  {#if pool.decentralization?.recommended}
                    <span class="badge sage">Recommended</span>
                  {/if}
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Hashrate (1h avg)</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">
                  <strong>{formatHashrate(pool.stats?.hashrate_hps)}</strong>
                  <span class="muted"> ({formatHashrate(pool.stats?.hashrate_1h_hps)})</span>
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Network Share</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">{formatPct(pool.stats?.network_share_pct, 2)}</td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Fee &amp; Scheme</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">
                  {formatBps(pool.fee_bps ?? Math.round((pool.fee_pct ?? 0) * 100))} · {pool.payout_scheme ?? 'PPLNS'}
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Min Payout</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">{formatXsl(pool.min_payout_grains, 4)}</td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Miners / Workers</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">{formatNumber(pool.stats?.miners)} / {formatNumber(pool.stats?.workers)}</td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Blocks Found / Last</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">
                  {formatNumber(pool.stats?.blocks_found)} ·
                  {#if pool.stats?.last_block_at}
                    <Age timestamp={pool.stats.last_block_at} />
                  {:else}
                    —
                  {/if}
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Current Effort / Block ETA</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">
                  {pool.stats?.current_effort_pct != null ? formatPct(pool.stats.current_effort_pct, 0) : '—'}
                  · {formatEta(pool.stats?.expected_block_eta_secs)}
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Region</td>
              {#each selectedPools as pool (pool.id)}
                <td>{pool.region_label ?? (pool.regions ?? []).join(', ')}</td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Privacy Mode</td>
              {#each selectedPools as pool (pool.id)}
                <td>{pool.privacy_mode ?? 'Aggregate'}</td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">API Latency</td>
              {#each selectedPools as pool (pool.id)}
                <td class="mono">
                  {pool.api_latency_ms != null ? `${Math.round(pool.api_latency_ms)} ms` : '—'}
                </td>
              {/each}
            </tr>
            <tr>
              <td class="metric-col">Quick Actions</td>
              {#each selectedPools as pool (pool.id)}
                <td>
                  <div class="inline">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      onclick={() => {
                        drawerOpen = false;
                        onmine(pool);
                      }}
                    >
                      Mine
                    </button>
                    <CopyButton text={pool.ws_url} label="Copy wss://" />
                  </div>
                </td>
              {/each}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
{/if}

<style>
  .compare-dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 140;
    background: var(--bg-2);
    border-top: 1px solid var(--sage-border);
    box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.42);
    padding-block: 0.7rem;
  }

  .dock-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
  }

  .dock-left {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .dock-label {
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--muted);
  }

  .chip-list {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .pool-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.22rem 0.52rem;
    border-radius: 999px;
    border: 1px solid var(--sage-border);
    background: var(--sage-soft);
    color: var(--ink);
    font-size: 0.75rem;
    font-weight: 500;
  }

  .chip-remove {
    border: 0;
    padding: 0;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: transparent;
    color: var(--muted);
    font-size: 0.9rem;
    line-height: 1;
  }

  .chip-remove:hover {
    color: var(--ink);
    background: var(--surface-hover);
  }

  .dock-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .dock-actions button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 240;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 1rem;
    background: rgba(8, 10, 18, 0.72);
    backdrop-filter: blur(4px);
  }

  .drawer-panel {
    width: 100%;
    max-width: 1120px;
    max-height: 88vh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius);
    border: 1px solid var(--line-2);
    background: var(--panel);
    box-shadow: var(--shadow-lg);
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.95rem 1.15rem;
    border-bottom: 1px solid var(--line);
    background: var(--panel-2);
  }

  .drawer-table-wrap {
    overflow: auto;
  }

  .metric-col {
    font-weight: 600;
    color: var(--muted);
    background: var(--panel-2);
    min-width: 185px;
  }

  .col-pool-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    text-transform: none;
    letter-spacing: 0;
    font-size: 0.85rem;
  }

  .col-pool-head a {
    color: var(--ink);
    font-weight: 600;
  }

  .col-pool-head a:hover {
    color: var(--accent);
  }

  .col-remove {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 1rem;
    line-height: 1;
    padding: 0 0.25rem;
  }

  .col-remove:hover {
    color: var(--red);
  }
</style>
