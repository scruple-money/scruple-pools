<script>
  import { formatPct } from '$lib/format.js';

  let {
    decentralization = null,
    onopensolo = () => {}
  } = $props();

  let risk = $derived(decentralization?.risk_level ?? 'healthy');
  let top1 = $derived(decentralization?.top1_share_pct ?? 0);
  let top2 = $derived(decentralization?.top2_share_pct ?? 0);
  let largestName = $derived(decentralization?.largest_pool_name ?? 'Largest pool');
  let trackedShare = $derived(decentralization?.tracked_pool_share_pct ?? 0);
  let soloShare = $derived(decentralization?.solo_unknown_share_pct ?? 0);
  let alerts = $derived(decentralization?.alerts ?? []);

  let statusMeta = $derived.by(() => {
    if (risk === 'critical' || top1 >= 45) {
      return {
        tone: 'critical',
        badge: 'Critical Concentration',
        headline: `${largestName} controls ${formatPct(top1)} of network hashrate — redistribute immediately`,
        detail:
          'When a single pool approaches 51%, consensus security is at risk. Move workers to a smaller pool (<25% share) or solo mine.'
      };
    }
    if (risk === 'warning' || top1 >= 33 || top2 >= 51) {
      return {
        tone: 'warning',
        badge: 'Concentration Warning',
        headline:
          top1 >= 33
            ? `${largestName} exceeds 33% (${formatPct(top1)}) — spread hashrate to smaller pools`
            : `Top 2 pools hold ${formatPct(top2)} of network hashrate — diversify mining`,
        detail:
          'No single pool should exceed 33% of RandomX hashrate. Choose a smaller recommended pool or solo mine to keep Scruple resilient.'
      };
    }
    if (risk === 'caution' || top1 >= 25 || top2 >= 45) {
      return {
        tone: 'caution',
        badge: 'Moderate Concentration',
        headline: `${largestName} leads at ${formatPct(top1)} — smaller pools help balance the network`,
        detail: `Tracked pools represent ${formatPct(trackedShare)} of mainnet; ${formatPct(soloShare)} is solo or private mining.`
      };
    }
    return {
      tone: 'healthy',
      badge: 'Healthy Decentralization',
      headline: `No pool dominates Scruple — largest pool is ${formatPct(top1)}, Solo / Unknown is ${formatPct(soloShare)}`,
      detail: `Tracked pools account for ${formatPct(trackedShare)} of total RandomX hashrate (${formatPct(soloShare)} solo/private). Keep it balanced by picking smaller pools or mining solo.`
    };
  });
</script>

<section class="decent-banner tone-{statusMeta.tone}" aria-label="Network decentralization status">
  <div class="banner-main">
    <div class="banner-top">
      <span class="status-pill">
        <span class="status-dot" aria-hidden="true"></span>
        {statusMeta.badge}
      </span>
      <span class="threshold-chips mono">
        <span>Top-1: <strong>{formatPct(top1)}</strong></span>
        <span class="sep" aria-hidden="true">·</span>
        <span>Tracked Pools: <strong>{formatPct(trackedShare)}</strong></span>
        <span class="sep" aria-hidden="true">·</span>
        <span>Solo / Unknown: <strong>{formatPct(soloShare)}</strong></span>
      </span>
    </div>

    <p class="banner-headline">{statusMeta.headline}</p>
    <p class="banner-detail">{statusMeta.detail}</p>

    {#if alerts.length > 0 && risk !== 'healthy'}
      <ul class="alert-list">
        {#each alerts as alert}
          <li>{typeof alert === 'string' ? alert : alert?.message ?? ''}</li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="banner-actions">
    <a class="btn btn-primary" href="/picker">
      Pick a Decentralized Pool →
    </a>
    <button type="button" class="btn" onclick={onopensolo}>
      Mine Solo (0% Fee)
    </button>
  </div>
</section>

<style>
  .decent-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.15rem;
    flex-wrap: wrap;
    padding: 0.95rem 1.15rem;
    border-radius: var(--radius);
    border: 1px solid var(--sage-border);
    border-left: 4px solid var(--sage);
    background: linear-gradient(95deg, var(--sage-soft), var(--panel) 55%);
    box-shadow: var(--shadow);
  }

  .decent-banner.tone-caution {
    border-color: rgba(255, 212, 59, 0.38);
    border-left-color: var(--yellow);
    background: linear-gradient(95deg, rgba(255, 212, 59, 0.12), var(--panel) 55%);
  }

  .decent-banner.tone-warning {
    border-color: rgba(255, 159, 0, 0.45);
    border-left-color: var(--orange);
    background: linear-gradient(95deg, var(--warn-soft), var(--panel) 55%);
  }

  .decent-banner.tone-critical {
    border-color: rgba(214, 51, 74, 0.5);
    border-left-color: var(--red);
    background: linear-gradient(95deg, var(--red-soft), var(--panel) 55%);
  }

  .banner-main {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    min-width: 0;
    flex: 1 1 420px;
  }

  .banner-top {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    flex-wrap: wrap;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.38rem;
    padding: 0.16rem 0.52rem;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    background: var(--sage-soft);
    border: 1px solid var(--sage-border);
    color: var(--sage-bright);
  }

  .tone-caution .status-pill {
    background: rgba(255, 212, 59, 0.15);
    border-color: rgba(255, 212, 59, 0.42);
    color: var(--yellow);
  }

  .tone-warning .status-pill {
    background: var(--warn-soft);
    border-color: rgba(255, 159, 0, 0.45);
    color: var(--orange);
  }

  .tone-critical .status-pill {
    background: var(--red-soft);
    border-color: rgba(214, 51, 74, 0.48);
    color: var(--red);
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  .threshold-chips {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: var(--muted);
  }

  .threshold-chips strong {
    color: var(--ink);
  }

  .sep {
    color: var(--dim);
  }

  .banner-headline {
    font-size: 0.94rem;
    font-weight: 600;
    color: var(--ink);
    line-height: 1.35;
  }

  .banner-detail {
    font-size: 0.79rem;
    color: var(--muted);
    max-width: 78ch;
  }

  .alert-list {
    margin: 0.25rem 0 0;
    padding-left: 1.15rem;
    font-size: 0.76rem;
    color: var(--ink-2);
  }

  .banner-actions {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    flex-shrink: 0;
  }
</style>
