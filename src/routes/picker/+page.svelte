<script>
  import SeoHead from '$lib/components/SeoHead.svelte';
  import StatCard from '$lib/components/StatCard.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import MineCommandModal from '$lib/components/MineCommandModal.svelte';
  import {
    formatHashrate,
    formatXsl,
    formatXslPlain,
    formatBps,
    formatPct,
    formatEta,
    formatNumber,
    buildCliCommand,
    buildSoloCommands
  } from '$lib/format.js';

  let { data } = $props();

  let snapshot = $derived(data.snapshot ?? {});
  let pools = $derived(snapshot.pools ?? []);
  let networkStats = $derived(snapshot.network_stats ?? {});
  let decentSummary = $derived(snapshot.decentralization ?? {});

  // Wizard state (Svelte 5 runes)
  let priority = $state('decentralization');
  let region = $state('ANY');
  let hashrateValue = $state(5);
  let hashrateUnit = $state('kH/s');
  let address = $state('');
  let worker = $state('desktop');
  let threads = $state(4);
  let fullMem = $state(true);

  let rolledPoolId = $state(null);
  let rollCount = $state(0);
  let activeModalPool = $state(null);

  const PRIORITIES = [
    {
      id: 'decentralization',
      label: 'Decentralization First',
      tag: 'Recommended',
      desc: 'Prioritize smaller healthy TLS pools (<25% share) to keep RandomX consensus resilient.'
    },
    {
      id: 'lowest_fee',
      label: 'Lowest Fee',
      tag: 'Yield',
      desc: 'Minimize pool fees while keeping TLS encryption and online reliability.'
    },
    {
      id: 'lowest_payout',
      label: 'Lowest Min Payout',
      tag: 'Fast Cashout',
      desc: 'Reach your first XSL payout as quickly as possible on lower-hashrate CPUs.'
    },
    {
      id: 'balanced',
      label: 'Balanced',
      tag: 'All-Round',
      desc: 'Balance decentralization health, low fee, payout threshold, and steady block cadence.'
    },
    {
      id: 'solo',
      label: 'Solo Mining',
      tag: '0% Fee · Max Decentralization',
      desc: 'Run your own Scruple node with zero pool fees and automatic payout address rotation.'
    }
  ];

  const REGIONS = [
    { id: 'ANY', label: 'Any Region' },
    { id: 'US', label: 'North America (US)' },
    { id: 'EU', label: 'Europe (EU)' },
    { id: 'GLOBAL', label: 'Global / Anycast' }
  ];

  const UNIT_MULT = {
    'H/s': 1,
    'kH/s': 1e3,
    'MH/s': 1e6
  };

  const HASHRATE_PRESETS = [
    { label: 'Laptop (2 kH/s)', val: 2, unit: 'kH/s' },
    { label: 'Desktop (5 kH/s)', val: 5, unit: 'kH/s' },
    { label: 'Ryzen 9 (15 kH/s)', val: 15, unit: 'kH/s' },
    { label: 'EPYC / Rig (50 kH/s)', val: 50, unit: 'kH/s' }
  ];

  let yourHps = $derived(Math.max(0, Number(hashrateValue) || 0) * (UNIT_MULT[hashrateUnit] ?? 1e3));
  let networkHps = $derived(Number(networkStats.network_hashrate_hps ?? 0));
  let targetBlockSecs = $derived(Number(networkStats.target_block_time_secs ?? 300) || 300);
  let blocksPerDay = $derived(86400 / targetBlockSecs); // 288 for 5 min target

  let yourNetworkSharePct = $derived(networkHps > 0 && yourHps > 0 ? (yourHps / networkHps) * 100 : 0);
  let grossDailyXsl = $derived(networkHps > 0 && yourHps > 0 ? (yourHps / networkHps) * blocksPerDay : 0);
  let soloExpectedSecs = $derived(
    networkHps > 0 && yourHps > 0 ? (networkHps / yourHps) * targetBlockSecs : null
  );

  function matchesRegion(pool, selectedRegion) {
    if (selectedRegion === 'ANY') return true;
    const regs = (pool?.regions ?? []).map((r) => String(r).toUpperCase());
    if (selectedRegion === 'GLOBAL') {
      return regs.includes('GLOBAL') || regs.includes('ANYCAST') || regs.length > 1;
    }
    return regs.includes(selectedRegion);
  }

  function scorePoolForPriority(pool, mode) {
    const onlineBonus = pool?.status === 'online' ? 1000 : pool?.status === 'degraded' ? 300 : -1000;
    const tlsBonus = pool?.tls ? 120 : 0;
    const share = Number(pool?.stats?.network_share_pct ?? 0);
    const fee = Number(pool?.fee_pct ?? (pool?.fee_bps ?? 100) / 100);
    const minPayout = Number(pool?.min_payout_xsl ?? (pool?.min_payout_grains ?? 1e7) / 1e8);
    const decentScore = Number(pool?.decentralization?.score ?? 50);
    const recommendedBonus = pool?.decentralization?.recommended ? 150 : 0;
    const sharePenalty = share >= 45 ? -400 : share >= 33 ? -250 : share >= 25 ? -100 : 0;

    if (mode === 'lowest_fee') {
      return onlineBonus + tlsBonus + sharePenalty + (5 - fee) * 80 + decentScore * 0.5;
    }
    if (mode === 'lowest_payout') {
      const payoutScore = minPayout > 0 ? Math.max(0, 120 - Math.log10(minPayout * 1000 + 1) * 45) : 0;
      return onlineBonus + tlsBonus + sharePenalty + payoutScore * 2 + decentScore * 0.6;
    }
    if (mode === 'balanced') {
      const payoutScore = minPayout > 0 ? Math.max(0, 60 - Math.log10(minPayout * 1000 + 1) * 20) : 0;
      const feeScore = (3 - fee) * 35;
      const cadenceScore = Math.min(40, Math.log10((pool?.stats?.hashrate_hps ?? 0) + 1) * 6);
      return onlineBonus + tlsBonus + recommendedBonus + decentScore * 1.4 + feeScore + payoutScore + cadenceScore;
    }
    // decentralization (default) or solo fallback list
    const smallShareBoost = Math.max(0, 25 - share) * 4;
    return onlineBonus + tlsBonus + recommendedBonus + decentScore * 2 + smallShareBoost + sharePenalty;
  }

  let rankedPools = $derived.by(() => {
    const filtered = pools.filter((p) => matchesRegion(p, region));
    const list = filtered.length > 0 ? filtered : pools;

    return list
      .map((pool) => {
        const feePct = Number(pool?.fee_pct ?? (pool?.fee_bps ?? 100) / 100);
        const minPayoutXsl = Number(pool?.min_payout_xsl ?? (pool?.min_payout_grains ?? 0) / 1e8);
        const netDailyXsl = grossDailyXsl * Math.max(0, 1 - feePct / 100);
        const daysToPayout = netDailyXsl > 0 && minPayoutXsl > 0 ? minPayoutXsl / netDailyXsl : null;
        const rankScore = scorePoolForPriority(pool, priority);
        const cli = buildCliCommand({
          wsUrl: pool?.ws_url ?? '',
          address: address.trim() || '<YOUR_XSL_ADDRESS>',
          worker: worker.trim() || 'desktop',
          threads: Math.max(1, Number(threads) || 1),
          fullMem
        });
        return {
          pool,
          feePct,
          minPayoutXsl,
          netDailyXsl,
          daysToPayout,
          rankScore,
          regionMatched: matchesRegion(pool, region),
          cli
        };
      })
      .sort((a, b) => b.rankScore - a.rankScore);
  });

  let regionFallbackUsed = $derived(
    region !== 'ANY' && pools.length > 0 && !pools.some((p) => matchesRegion(p, region))
  );

  let recommendedCandidates = $derived.by(() => {
    const regional = pools.filter(
      (p) => p?.status === 'online' && p?.tls && p?.decentralization?.recommended && matchesRegion(p, region)
    );
    if (regional.length > 0) return regional;
    const allRec = pools.filter((p) => p?.status === 'online' && p?.tls && p?.decentralization?.recommended);
    if (allRec.length > 0) return allRec;
    return pools.filter((p) => p?.status === 'online');
  });

  let rolledEntry = $derived(
    rolledPoolId ? rankedPools.find((r) => r.pool.id === rolledPoolId) ?? null : null
  );

  function rollDecentralizedPool() {
    const candidates = recommendedCandidates;
    if (candidates.length === 0) return;

    // Inverse-share weighting (matches /api/v1/recommended philosophy)
    const weighted = candidates.map((p) => {
      const share = Math.max(Number(p?.stats?.network_share_pct ?? 1), 0.5);
      return { pool: p, weight: 1 / share };
    });
    const totalWeight = weighted.reduce((acc, item) => acc + item.weight, 0);

    // Avoid repeating the exact same pool twice in a row when >1 candidate exists
    let picked = weighted[0].pool;
    for (let attempt = 0; attempt < 4; attempt++) {
      let r = Math.random() * totalWeight;
      for (const item of weighted) {
        r -= item.weight;
        if (r <= 0) {
          picked = item.pool;
          break;
        }
      }
      if (candidates.length === 1 || picked.id !== rolledPoolId) break;
    }

    rolledPoolId = picked.id;
    rollCount += 1;
  }

  let soloCmds = $derived.by(() => {
    const res = buildSoloCommands({
      threads: Math.max(1, Number(threads) || 1),
      fullMem
    });
    if (typeof res === 'string') {
      const lines = res.split('\n').filter(Boolean);
      return {
        node: lines[0] ?? 'scruple node --network mainnet',
        mine: lines.slice(1).join('\n') || res,
        combined: res
      };
    }
    const node = res?.nodeCommand ?? res?.node ?? 'scruple node --network mainnet';
    const mine =
      res?.mineCommand ??
      res?.mine ??
      `scruple mine --continuous --network mainnet --wallet ./wallet.json --threads ${Math.max(1, Number(threads) || 1)}${fullMem ? ' --full-mem' : ''}`;
    return { node, mine, combined: res?.combined ?? `${node}\n${mine}` };
  });

  let guiPoolsJson = $derived.by(() => {
    const topProfiles = rankedPools.slice(0, 4).map(({ pool }) => {
      const base = pool.gui_profile ?? {
        name: pool.name,
        url: pool.ws_url,
        worker: 'desktop',
        custom_address: ''
      };
      return {
        name: base.name,
        url: base.url,
        worker: worker.trim() || base.worker || 'desktop',
        custom_address: address.trim() || base.custom_address || ''
      };
    });
    return JSON.stringify(topProfiles, null, 2);
  });

  function formatDays(days) {
    if (days == null || !Number.isFinite(days)) return '—';
    if (days < 1 / 24) return '< 1 hour';
    if (days < 1) return `${(days * 24).toFixed(1)} hrs`;
    if (days < 60) return `${days.toFixed(1)} days`;
    if (days < 730) return `${(days / 30.4).toFixed(1)} mos`;
    return `${(days / 365).toFixed(1)} yrs`;
  }
</script>

<SeoHead
  title="Pool Picker & Decentralization Wizard — Scruple Pools"
  description="Find the best Scruple (XSL) RandomX mining pool or solo mining setup based on decentralization, region, fees, minimum payout, and your CPU hashrate."
  path="/picker"
  jsonLd={[
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Scruple Pool Picker & Decentralization Wizard',
      url: 'https://pools.scruple.money/picker',
      description:
        'Interactive Scruple (XSL) mining pool recommendation wizard and solo mining estimator.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Scruple Pools', item: 'https://pools.scruple.money/' },
        { '@type': 'ListItem', position: 2, name: 'Pool Picker', item: 'https://pools.scruple.money/picker' }
      ]
    }
  ]}
/>

<div class="container picker-page">
  <!-- Header -->
  <header class="page-head">
    <div class="head-copy">
      <p class="eyebrow">Decentralization-First Mining Wizard</p>
      <h1>Scruple Pool Picker</h1>
      <p class="lede">
        Compare live pools by decentralization impact, fee, region, and payout speed—or check your
        expected time to find a solo RandomX block with 0% fees.
      </p>
    </div>
    <div class="roll-cta">
      <button
        type="button"
        class="btn-roll"
        onclick={rollDecentralizedPool}
        disabled={recommendedCandidates.length === 0}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.5" />
          <circle cx="5.5" cy="5.5" r="1" fill="currentColor" />
          <circle cx="10.5" cy="10.5" r="1" fill="currentColor" />
          <circle cx="8" cy="8" r="1" fill="currentColor" />
        </svg>
        Roll a Decentralized Pool
      </button>
      <span class="roll-note">Inverse-share weighted among healthy &lt;25% TLS pools</span>
    </div>
  </header>

  <!-- Rolled Pool Spotlight -->
  {#if rolledEntry}
    <section class="card spotlight-card" aria-live="polite">
      <div class="spotlight-top">
        <div>
          <span class="pill pill-sage">Decentralized Roll #{rollCount}</span>
          <h2>
            <a href="/pool/{rolledEntry.pool.id}" class="pool-link">{rolledEntry.pool.name}</a>
          </h2>
          <p class="sub-copy">
            Selected via inverse-share weighting ({formatPct(rolledEntry.pool.stats?.network_share_pct, 2)} network share ·
            Decentralization score {rolledEntry.pool.decentralization?.score ?? '—'}/100 ·
            {formatBps(rolledEntry.pool.fee_bps)} fee).
          </p>
        </div>
        <div class="spotlight-actions">
          <button
            type="button"
            class="btn-primary"
            onclick={() => (activeModalPool = rolledEntry.pool)}
          >
            Mine Here
          </button>
          <button type="button" class="btn-secondary" onclick={rollDecentralizedPool}>
            Roll Again
          </button>
        </div>
      </div>
      <div class="code-box">
        <div class="code-head">
          <span class="mono">Ready-to-run scruple CLI command</span>
          <CopyButton text={rolledEntry.cli} label="Copy Command" compact={true} />
        </div>
        <pre><code>{rolledEntry.cli}</code></pre>
      </div>
    </section>
  {/if}

  <!-- Wizard Controls -->
  <section class="card wizard-card" aria-label="Mining Preferences">
    <div class="wizard-section">
      <h2 class="step-title"><span class="step-num mono">01</span> Choose Your Priority</h2>
      <div class="priority-grid" role="radiogroup" aria-label="Mining priority">
        {#each PRIORITIES as item}
          <button
            type="button"
            role="radio"
            aria-checked={priority === item.id}
            class="priority-btn"
            class:active={priority === item.id}
            onclick={() => (priority = item.id)}
          >
            <div class="priority-head">
              <span class="priority-name">{item.label}</span>
              <span class="priority-tag">{item.tag}</span>
            </div>
            <p class="priority-desc">{item.desc}</p>
          </button>
        {/each}
      </div>
    </div>

    <div class="wizard-split">
      <!-- Region + Hashrate -->
      <div class="wizard-section">
        <h2 class="step-title"><span class="step-num mono">02</span> Region &amp; Estimated Hashrate</h2>

        <div class="region-pills" role="group" aria-label="Preferred region">
          {#each REGIONS as r}
            <button
              type="button"
              class="region-btn"
              class:active={region === r.id}
              onclick={() => (region = r.id)}
            >
              {r.label}
            </button>
          {/each}
        </div>

        <div class="hashrate-row">
          <label class="field hashrate-input">
            <span class="field-label">Your RandomX Hashrate</span>
            <div class="input-group">
              <input
                type="number"
                min="0"
                step="any"
                bind:value={hashrateValue}
                aria-label="Estimated hashrate"
              />
              <select bind:value={hashrateUnit} aria-label="Hashrate unit">
                <option value="H/s">H/s</option>
                <option value="kH/s">kH/s</option>
                <option value="MH/s">MH/s</option>
              </select>
            </div>
          </label>
          <div class="preset-chips">
            {#each HASHRATE_PRESETS as preset}
              <button
                type="button"
                class="preset-chip"
                onclick={() => {
                  hashrateValue = preset.val;
                  hashrateUnit = preset.unit;
                }}
              >
                {preset.label}
              </button>
            {/each}
          </div>
        </div>
      </div>

      <!-- Optional personalization -->
      <div class="wizard-section">
        <h2 class="step-title"><span class="step-num mono">03</span> Personalize Commands <span class="opt-lbl">(optional)</span></h2>
        <div class="personalize-grid">
          <label class="field">
            <span class="field-label">XSL Payout Address</span>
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
            <input type="text" bind:value={worker} placeholder="desktop" spellcheck="false" />
          </label>
          <label class="field">
            <span class="field-label">CPU Threads</span>
            <input type="number" min="1" max="256" bind:value={threads} />
          </label>
          <label class="checkbox-field">
            <input type="checkbox" bind:checked={fullMem} />
            <span><code>--full-mem</code> (2.5 GB RAM)</span>
          </label>
        </div>
      </div>
    </div>
  </section>

  <!-- Live Estimator KPI Row -->
  <section class="estimator-grid" aria-label="Live Yield and Solo Estimate">
    <StatCard
      label="Your Hashrate"
      value={formatHashrate(yourHps)}
      sub={networkHps > 0 ? `${formatPct(yourNetworkSharePct, 4)} of ${formatHashrate(networkHps)} net` : 'Enter hashrate above'}
      tone="accent"
    />
    <StatCard
      label="Est. Gross Daily Yield"
      value={grossDailyXsl > 0 ? formatXslPlain(grossDailyXsl, 4) : '—'}
      sub="Before pool fee · 288 blocks/day × 1 XSL"
      tone="good"
    />
    <StatCard
      label="Expected Time to Solo Block"
      value={soloExpectedSecs ? formatEta(soloExpectedSecs) : '—'}
      sub={soloExpectedSecs && soloExpectedSecs <= 86400 * 7
        ? 'Great candidate for 0%-fee solo mining!'
        : 'Pools smooth variance into regular payouts'}
      tone={soloExpectedSecs && soloExpectedSecs <= 86400 * 7 ? 'good' : 'default'}
    />
    <StatCard
      label="Network Decentralization"
      value={decentSummary.solo_unknown_share_pct != null ? `${formatPct(decentSummary.solo_unknown_share_pct, 1)} Solo` : 'Live'}
      sub="Top pool: {formatPct(decentSummary.top1_share_pct, 1)} · Keep pools <25%"
      tone={decentSummary.risk_level === 'critical' ? 'bad' : decentSummary.risk_level === 'warning' ? 'warn' : 'good'}
    />
  </section>

  <!-- Solo Mining Card (promoted to top when priority === 'solo') -->
  {#if priority === 'solo'}
    <section class="card solo-card featured" aria-label="Solo Mining Setup">
      <div class="solo-head">
        <div>
          <span class="pill pill-sage">0% Pool Fee · Maximum Decentralization</span>
          <h2>Solo Mining with Your Own Scruple Node</h2>
          <p class="sub-copy">
            Running <code>scruple node</code> + <code>scruple mine --continuous</code> gives you 100% of every
            1 XSL block reward with zero pool counterparty risk and automatic payout address rotation per block.
            At <strong>{formatHashrate(yourHps)}</strong>, your expected average time between solo blocks is
            <strong class="mono">{soloExpectedSecs ? formatEta(soloExpectedSecs) : '—'}</strong>.
          </p>
        </div>
      </div>

      <div class="solo-commands">
        <div class="code-box">
          <div class="code-head">
            <span class="mono">Step 1 · Start Mainnet Node</span>
            <CopyButton text={soloCmds.node} label="Copy" compact={true} />
          </div>
          <pre><code>{soloCmds.node}</code></pre>
        </div>
        <div class="code-box">
          <div class="code-head">
            <span class="mono">Step 2 · Continuous Solo RandomX Miner</span>
            <CopyButton text={soloCmds.mine} label="Copy" compact={true} />
          </div>
          <pre><code>{soloCmds.mine}</code></pre>
        </div>
      </div>
    </section>
  {/if}

  <!-- Why <25% Matters Callout -->
  <aside class="decent-callout">
    <div class="callout-icon" aria-hidden="true">℈</div>
    <div>
      <strong>Why staying under 25% network share protects Scruple:</strong>
      RandomX keeps mining accessible on consumer CPUs, but hashpower still concentrates when everyone
      picks the #1 pool. Keeping every pool below 25% provides a safety margin well below the 33% selfish-mining
      and 51% double-spend thresholds—without sacrificing your expected XSL yield.
    </div>
  </aside>

  <!-- Ranked Pool Recommendations -->
  <section class="results-section" aria-label="Ranked Pool Recommendations">
    <div class="results-head">
      <div>
        <h2>
          {priority === 'solo' ? 'Or Compare Tracked Pools (Lower Variance)' : 'Ranked Pool Recommendations'}
        </h2>
        <p class="sub-copy">
          {#if regionFallbackUsed}
            No pools matched region <strong>{region}</strong>; showing all {rankedPools.length} tracked mainnet pools instead.
          {:else}
            Showing {rankedPools.length} mainnet {rankedPools.length === 1 ? 'pool' : 'pools'} ranked for
            <strong>{PRIORITIES.find((p) => p.id === priority)?.label}</strong>.
          {/if}
        </p>
      </div>
      <a href="/" class="back-dash">Full Pool Table →</a>
    </div>

    <div class="recs-list">
      {#each rankedPools as item, idx (item.pool.id)}
        {@const pool = item.pool}
        {@const stats = pool.stats ?? {}}
        {@const dec = pool.decentralization ?? {}}
        <article class="card rec-card" class:top-pick={idx === 0 && priority !== 'solo'}>
          <div class="rec-header">
            <div class="rec-title-block">
              <span class="rank-badge mono">#{idx + 1}</span>
              <div>
                <div class="rec-name-row">
                  <a href="/pool/{pool.id}" class="pool-link">{pool.name}</a>
                  {#if idx === 0 && priority !== 'solo'}
                    <span class="pill pill-accent">Best Match</span>
                  {/if}
                  {#if dec.recommended}
                    <span class="pill pill-sage">Recommended</span>
                  {/if}
                  {#if pool.tls}
                    <span class="pill pill-neutral mono">TLS</span>
                  {/if}
                  {#if (stats.network_share_pct ?? 0) >= 33}
                    <span class="pill pill-warn">&gt;33% Share Caution</span>
                  {:else if (stats.network_share_pct ?? 0) >= 25}
                    <span class="pill pill-warn">&gt;25% Share</span>
                  {/if}
                </div>
                <p class="rec-meta">
                  {pool.region_label ?? pool.regions?.join(', ')} · {pool.payout_scheme ?? 'PPLNS'} ·
                  {formatNumber(stats.miners)} miners / {formatNumber(stats.workers)} workers ·
                  Pool hashrate <span class="mono">{formatHashrate(stats.hashrate_hps)}</span>
                </p>
              </div>
            </div>

            <div class="rec-score-box">
              <span class="field-label">Decentralization</span>
              <span class="score-num mono" class:good={(dec.score ?? 0) >= 75} class:warn={(dec.score ?? 0) >= 50 && (dec.score ?? 0) < 75} class:bad={(dec.score ?? 0) < 50}>
                {dec.score ?? '—'}<small>/100</small>
              </span>
            </div>
          </div>

          <div class="rec-metrics">
            <div class="metric-cell">
              <span class="field-label">Est. Daily XSL (Net)</span>
              <span class="mono metric-val good">
                {item.netDailyXsl > 0 ? formatXslPlain(item.netDailyXsl, 4) : '—'}
              </span>
            </div>
            <div class="metric-cell">
              <span class="field-label">Est. Time to Min Payout</span>
              <span class="mono metric-val">{formatDays(item.daysToPayout)}</span>
            </div>
            <div class="metric-cell">
              <span class="field-label">Fee / Min Payout</span>
              <span class="mono metric-val">{formatBps(pool.fee_bps)} · {formatXsl(pool.min_payout_grains, 4)}</span>
            </div>
            <div class="metric-cell">
              <span class="field-label">Network Share</span>
              <span class="mono metric-val">{formatPct(stats.network_share_pct, 2)}</span>
            </div>
          </div>

          {#if (dec.reasons?.length ?? 0) > 0 || (dec.caution_reasons?.length ?? 0) > 0}
            <div class="reasons-row">
              {#each dec.reasons ?? [] as r}
                <span class="reason-chip good">✓ {r}</span>
              {/each}
              {#each dec.caution_reasons ?? [] as c}
                <span class="reason-chip warn">! {c}</span>
              {/each}
            </div>
          {/if}

          <div class="rec-footer">
            <div class="inline-cmd">
              <code class="mono">{item.cli}</code>
            </div>
            <div class="rec-actions">
              <CopyButton text={item.cli} label="Copy CLI" compact={true} />
              <button
                type="button"
                class="btn-primary btn-sm"
                onclick={() => (activeModalPool = pool)}
              >
                Mine
              </button>
              <a href="/pool/{pool.id}" class="btn-secondary btn-sm">Details</a>
            </div>
          </div>
        </article>
      {/each}
    </div>
  </section>

  <!-- Solo Mining + GUI pools.json Bottom Row -->
  <section class="bottom-grid">
    {#if priority !== 'solo'}
      <div class="card solo-card">
        <div class="solo-head">
          <span class="pill pill-sage">0% Fee · Maximum Decentralization</span>
          <h2>Prefer Solo Mining?</h2>
          <p class="sub-copy">
            Run a full Scruple node and mine directly to your own wallet with automatic payout address rotation.
            Expected time per block at {formatHashrate(yourHps)}:
            <strong class="mono">{soloExpectedSecs ? formatEta(soloExpectedSecs) : '—'}</strong>.
          </p>
        </div>

        <div class="solo-commands compact">
          <div class="code-box">
            <div class="code-head">
              <span class="mono">1 · Node</span>
              <CopyButton text={soloCmds.node} label="Copy" compact={true} />
            </div>
            <pre><code>{soloCmds.node}</code></pre>
          </div>
          <div class="code-box">
            <div class="code-head">
              <span class="mono">2 · Solo Mine</span>
              <CopyButton text={soloCmds.mine} label="Copy" compact={true} />
            </div>
            <pre><code>{soloCmds.mine}</code></pre>
          </div>
        </div>
      </div>
    {/if}

    <div class="card gui-card" class:full-span={priority === 'solo'}>
      <div class="solo-head">
        <span class="pill pill-accent">scruple-gui · pools.json</span>
        <h2>Desktop GUI Multi-Pool Import Snippet</h2>
        <p class="sub-copy">
          Paste directly into <code>&lt;data-dir&gt;/pools.json</code> for Scruple Desktop GUI (1:1
          <code>SavedPoolEntry</code> schema using your top ranked pools above).
        </p>
      </div>
      <div class="code-box">
        <div class="code-head">
          <span class="mono">pools.json ({Math.min(4, rankedPools.length)} entries)</span>
          <CopyButton text={guiPoolsJson} label="Copy pools.json" compact={true} />
        </div>
        <pre><code>{guiPoolsJson}</code></pre>
      </div>
    </div>
  </section>
</div>

<MineCommandModal
  pool={activeModalPool}
  open={activeModalPool !== null}
  onclose={() => (activeModalPool = null)}
/>

<style>
  .picker-page {
    padding-block: 1.5rem 3.2rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .page-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1.25rem;
    flex-wrap: wrap;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--line);
  }

  .eyebrow {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--sage);
    margin: 0 0 0.35rem;
    font-weight: 600;
  }

  .page-head h1 {
    margin: 0;
    font-size: clamp(1.6rem, 3vw, 2.25rem);
    color: var(--ink);
  }

  .lede {
    margin: 0.4rem 0 0;
    color: var(--muted);
    max-width: 62ch;
    font-size: 0.92rem;
  }

  .roll-cta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.35rem;
  }

  .btn-roll {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.7rem 1.15rem;
    border-radius: var(--radius, 6px);
    background: var(--sage);
    color: #0e1610;
    border: 1px solid transparent;
    font-weight: 700;
    font-size: 0.88rem;
    cursor: pointer;
    transition: opacity 120ms ease, transform 120ms ease;
  }

  .btn-roll:hover:not(:disabled) {
    opacity: 0.92;
  }

  .btn-roll:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .roll-note {
    font-size: 0.72rem;
    color: var(--muted);
  }

  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius, 6px);
    padding: 1.15rem 1.25rem;
  }

  /* Spotlight */
  .spotlight-card {
    border-color: color-mix(in srgb, var(--sage) 55%, var(--line));
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .spotlight-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .spotlight-top h2 {
    margin: 0.4rem 0 0.2rem;
    font-size: 1.35rem;
  }

  .spotlight-actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  /* Wizard */
  .wizard-card {
    display: flex;
    flex-direction: column;
    gap: 1.3rem;
  }

  .wizard-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .step-title {
    margin: 0;
    font-size: 0.96rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--ink);
  }

  .step-num {
    font-size: 0.72rem;
    padding: 0.14rem 0.42rem;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    color: var(--accent);
  }

  .opt-lbl {
    font-size: 0.76rem;
    font-weight: 400;
    color: var(--muted);
  }

  .priority-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .priority-btn {
    text-align: left;
    padding: 0.8rem 0.85rem;
    border-radius: var(--radius, 5px);
    background: var(--panel-2);
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    cursor: pointer;
    transition: border-color 120ms ease, background 120ms ease;
  }

  .priority-btn:hover {
    border-color: var(--accent);
  }

  .priority-btn.active {
    border-color: var(--sage);
    background: color-mix(in srgb, var(--sage) 11%, var(--panel-2));
  }

  .priority-head {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .priority-name {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--ink);
  }

  .priority-tag {
    font-size: 0.66rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sage);
    font-weight: 600;
  }

  .priority-desc {
    margin: 0;
    font-size: 0.75rem;
    line-height: 1.4;
    color: var(--muted);
  }

  .wizard-split {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 1.35rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
  }

  .region-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .region-btn {
    padding: 0.42rem 0.8rem;
    border-radius: var(--radius, 5px);
    border: 1px solid var(--line);
    background: var(--panel-2);
    color: var(--ink-2);
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .region-btn:hover {
    border-color: var(--accent);
  }

  .region-btn.active {
    background: color-mix(in srgb, var(--accent) 16%, var(--panel-2));
    border-color: var(--accent);
    color: var(--ink);
  }

  .hashrate-row {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .input-group {
    display: flex;
    gap: 0.4rem;
  }

  .input-group input {
    flex: 1;
  }

  .input-group select {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    padding: 0.48rem 0.65rem;
    font-family: var(--mono);
    font-size: 0.82rem;
    color: var(--ink);
  }

  .preset-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .preset-chip {
    font-size: 0.72rem;
    font-family: var(--mono);
    padding: 0.24rem 0.55rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }

  .preset-chip:hover {
    border-color: var(--accent);
    color: var(--ink);
  }

  .personalize-grid {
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
    font-size: 0.68rem;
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

  .checkbox-field code {
    font-family: var(--mono);
    color: var(--accent);
  }

  /* Estimator KPI Grid */
  .estimator-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.85rem;
  }

  /* Callout */
  .decent-callout {
    display: flex;
    align-items: flex-start;
    gap: 0.85rem;
    padding: 0.9rem 1.1rem;
    background: color-mix(in srgb, var(--sage) 10%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--sage) 35%, var(--line));
    border-radius: var(--radius, 6px);
    font-size: 0.84rem;
    color: var(--ink-2);
    line-height: 1.5;
  }

  .callout-icon {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--sage);
    color: #0e1610;
    display: grid;
    place-items: center;
    font-weight: 700;
    font-size: 1rem;
    flex-shrink: 0;
  }

  /* Results */
  .results-section {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .results-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .results-head h2 {
    margin: 0;
    font-size: 1.2rem;
    color: var(--ink);
  }

  .back-dash {
    font-size: 0.82rem;
    color: var(--accent);
    text-decoration: none;
    font-weight: 500;
  }

  .back-dash:hover {
    text-decoration: underline;
  }

  .recs-list {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .rec-card {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .rec-card.top-pick {
    border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  }

  .rec-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .rec-title-block {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .rank-badge {
    display: inline-grid;
    place-items: center;
    min-width: 32px;
    height: 32px;
    border-radius: 5px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    color: var(--accent);
    font-weight: 700;
    font-size: 0.82rem;
    flex-shrink: 0;
  }

  .rec-name-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .pool-link {
    font-size: 1.08rem;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
  }

  .pool-link:hover {
    color: var(--accent);
    text-decoration: underline;
  }

  .rec-meta {
    margin: 0.25rem 0 0;
    font-size: 0.8rem;
    color: var(--muted);
  }

  .rec-score-box {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.1rem;
  }

  .score-num {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--ink);
  }

  .score-num small {
    font-size: 0.72rem;
    color: var(--muted);
    font-weight: 400;
  }

  .score-num.good {
    color: var(--sage);
  }

  .score-num.warn {
    color: var(--orange);
  }

  .score-num.bad {
    color: var(--red);
  }

  .rec-metrics {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.65rem;
    padding: 0.75rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
  }

  .metric-cell {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .metric-val {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--ink);
  }

  .metric-val.good {
    color: var(--sage);
  }

  .reasons-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .reason-chip {
    font-size: 0.74rem;
    padding: 0.16rem 0.5rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--panel-2);
  }

  .reason-chip.good {
    color: var(--sage);
    border-color: color-mix(in srgb, var(--sage) 32%, transparent);
  }

  .reason-chip.warn {
    color: var(--orange);
    border-color: color-mix(in srgb, var(--orange) 36%, transparent);
  }

  .rec-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding-top: 0.65rem;
    border-top: 1px solid var(--line);
  }

  .inline-cmd {
    flex: 1 1 320px;
    min-width: 0;
    padding: 0.45rem 0.65rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow-x: auto;
    font-size: 0.75rem;
    color: var(--ink-2);
    white-space: nowrap;
  }

  .rec-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
  }

  /* Solo + GUI bottom grid */
  .bottom-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    align-items: start;
  }

  .solo-card,
  .gui-card {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .solo-card.featured {
    border-color: color-mix(in srgb, var(--sage) 55%, var(--line));
  }

  .gui-card.full-span {
    grid-column: 1 / -1;
  }

  .solo-head h2 {
    margin: 0.45rem 0 0.25rem;
    font-size: 1.15rem;
    color: var(--ink);
  }

  .solo-commands {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .solo-commands.compact {
    grid-template-columns: 1fr;
  }

  /* Shared UI pieces */
  .sub-copy {
    margin: 0.2rem 0 0;
    font-size: 0.82rem;
    color: var(--muted);
    line-height: 1.5;
  }

  .sub-copy code {
    font-family: var(--mono);
    font-size: 0.84em;
    color: var(--ink-2);
    background: var(--panel-2);
    padding: 0.08rem 0.3rem;
    border-radius: 3px;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.16rem 0.5rem;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    border: 1px solid transparent;
    white-space: nowrap;
  }

  .pill-sage {
    color: var(--sage);
    background: color-mix(in srgb, var(--sage) 16%, transparent);
    border-color: color-mix(in srgb, var(--sage) 36%, transparent);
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

  .pill-neutral {
    color: var(--ink-2);
    background: var(--panel-2);
    border-color: var(--line);
  }

  .btn-primary,
  .btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.52rem 0.9rem;
    border-radius: var(--radius, 5px);
    font-size: 0.82rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .btn-sm {
    padding: 0.4rem 0.72rem;
    font-size: 0.78rem;
  }

  .btn-primary {
    background: var(--sage);
    color: #0e1610;
    border: 1px solid transparent;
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
    padding: 0.42rem 0.72rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.72rem;
    color: var(--muted);
  }

  .code-box pre {
    margin: 0;
    padding: 0.72rem 0.85rem;
    overflow-x: auto;
    font-family: var(--mono);
    font-size: 0.76rem;
    line-height: 1.5;
    color: var(--ink-2);
    white-space: pre-wrap;
    word-break: break-all;
  }

  .mono {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }

  @media (max-width: 1120px) {
    .priority-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .estimator-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 860px) {
    .wizard-split,
    .bottom-grid,
    .solo-commands {
      grid-template-columns: 1fr;
    }

    .priority-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .rec-metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .roll-cta {
      align-items: flex-start;
    }
  }

  @media (max-width: 560px) {
    .priority-grid,
    .estimator-grid,
    .personalize-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
