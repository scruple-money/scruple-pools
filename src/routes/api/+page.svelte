<script>
  import SeoHead from '$lib/components/SeoHead.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';

  let { data } = $props();

  let snapshot = $derived(data.snapshot ?? {});
  let livePools = $derived(snapshot.pools ?? []);
  let defaultPoolId = $derived(livePools[0]?.id ?? 'mycelium');

  // Filter / search state for endpoint reference (modeled on scruple-pay-web)
  let activeGroup = $state('all');
  let query = $state('');

  // Interactive "Try Live Endpoint" state
  let tryPath = $state('/api/v1/recommended?limit=3');
  let tryLoading = $state(false);
  let tryStatus = $state(null);
  let tryLatencyMs = $state(null);
  let tryCorsHeader = $state('');
  let tryCacheHeader = $state('');
  let tryBody = $state('');
  let tryError = $state('');

  let quickEndpoints = $derived([
    { label: 'All Pools', path: '/api/v1/pools' },
    { label: 'Recommended Pools', path: '/api/v1/recommended?limit=3' },
    { label: `Pool Detail (${defaultPoolId})`, path: `/api/v1/pools/${defaultPoolId}` },
    { label: 'EU Pools (Fee Sort)', path: '/api/v1/pools?region=EU&sort=fee' },
    { label: 'Network Stats', path: '/api/v1/network' },
    { label: 'Decentralization', path: '/api/v1/decentralization' },
    { label: 'Health', path: '/api/v1/health' }
  ]);

  let tryCurlCmd = $derived(`curl -sS "https://pools.scruple.money${tryPath.startsWith('/') ? tryPath : '/' + tryPath}" | jq .`);

  async function runLiveRequest(targetPath) {
    const raw = (targetPath ?? tryPath).trim();
    if (!raw) return;
    const normalized = raw.startsWith('/') ? raw : `/${raw}`;
    if (!normalized.startsWith('/api/v1/')) {
      tryError = 'Path must start with /api/v1/';
      return;
    }

    tryPath = normalized;
    tryLoading = true;
    tryError = '';
    const started = performance.now();

    try {
      const res = await fetch(normalized, { headers: { Accept: 'application/json' } });
      tryLatencyMs = Math.round(performance.now() - started);
      tryStatus = res.status;
      tryCorsHeader = res.headers.get('access-control-allow-origin') ?? '—';
      tryCacheHeader = res.headers.get('cache-control') ?? '—';
      const text = await res.text();
      try {
        tryBody = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        tryBody = text;
      }
    } catch (err) {
      tryError = err instanceof Error ? err.message : 'Request failed';
      tryStatus = null;
      tryLatencyMs = null;
      tryBody = '';
    } finally {
      tryLoading = false;
    }
  }

  const API_GROUPS = [
    {
      id: 'pools',
      label: 'Pool Directory & Details',
      description: 'Normalized live metrics across all verified mainnet scruple-pool-v1 pools, with zero miner addresses exposed.',
      cache: 'public, max-age=15 · CORS *',
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/pools',
          badge: 'Directory',
          trySample: '/api/v1/pools',
          summary:
            'Returns the full snapshot of tracked Scruple mining pools alongside authoritative network stats, decentralization summary, and 1:1 scruple-gui gui_profile objects.',
          params: [
            { name: 'network', type: 'string', desc: 'Filter by network (default: mainnet).' },
            { name: 'status', type: 'online | degraded | offline', desc: 'Filter pools by liveness status.' },
            { name: 'recommended', type: 'true | false', desc: 'Only return decentralization-recommended pools (<25% share, TLS, synced).' },
            { name: 'tls', type: 'true | false', desc: 'Filter by TLS wss:// support.' },
            { name: 'region', type: 'US | EU | GLOBAL', desc: 'Filter by pool server region.' },
            { name: 'max_fee_pct', type: 'number', desc: 'Maximum fee percentage (e.g. 1.0 or 0.95).' },
            { name: 'q', type: 'string', desc: 'Case-insensitive search across pool name, id, region, and software.' },
            { name: 'sort', type: 'decentralization | hashrate | fee | share | miners | min_payout', desc: 'Sort order for returned pools.' }
          ],
          example: `{
  "schema_version": "1.0",
  "network": "mainnet",
  "updated_at": 1797263400,
  "network_stats": { "height": 2947, "network_hashrate_hps": 10289520, "block_reward_grains": 100000000 },
  "decentralization": { "nakamoto_network": null, "tracked_pools_can_51pct": false, "hhi_network": 495, "risk_level": "healthy" },
  "pools": [
    {
      "id": "scruple-eu",
      "name": "scruple.eu",
      "ws_url": "wss://scruple.eu/ws",
      "tls": true,
      "fee_bps": 100,
      "min_payout_grains": 10000000,
      "status": "online",
      "decentralization": { "recommended": true, "score": 92, "reasons": ["<25% network share", "TLS wss://"] },
      "gui_profile": { "name": "scruple.eu", "url": "wss://scruple.eu/ws", "worker": "desktop", "custom_address": "" }
    }
  ]
}`
        },
        {
          method: 'GET',
          path: '/api/v1/pools/:id',
          badge: 'Single Pool',
          trySample: '/api/v1/pools/mycelium',
          summary:
            'Returns detailed telemetry for a single pool ID including normalized 24h hashrate_history[], recent_blocks[] (up to 20), aggregate recent_payouts[] (up to 10, zero addresses), and client_agents[]. Returns 404 JSON if the pool ID is unknown.',
          params: [
            { name: ':id', type: 'path', desc: 'Canonical pool slug (e.g. mycelium, scruple-eu, argonpool, shaving-kiwi, grainsreaper, spool-99kb).' }
          ],
          example: `{
  "schema_version": "1.0",
  "updated_at": 1797263400,
  "pool": { "id": "mycelium", "name": "Mycelium Pool", "ws_url": "wss://pool.mycelium.social/ws", "status": "online" },
  "hashrate_history": [
    { "timestamp": 1797260400, "hashrate_hps": 2184000, "workers": 356 }
  ],
  "recent_blocks": [
    { "height": 2945, "hash_hex": "000000...", "reward_grains": 100000000, "effort_pct": 84.2, "status": "confirmed", "timestamp": 1797262100 }
  ],
  "recent_payouts": [
    { "txid_hex": "8f31a2...", "total_grains": 100000000, "recipient_count": 19, "timestamp": 1797262500 }
  ],
  "client_agents": [{ "agent": "scruple-cli/0.4", "count": 48 }]
}`
        }
      ]
    },
    {
      id: 'recommendations',
      label: 'Decentralization-Weighted Recommendations',
      description: 'Built specifically for scruple CLI (--pool auto) and scruple-gui ("Pick a Pool") so automated selection distributes hashpower instead of concentrating on #1.',
      cache: 'public, max-age=5 · CORS *',
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/recommended',
          badge: 'Auto-Pick',
          trySample: '/api/v1/recommended?limit=3',
          summary:
            'Returns pre-filtered healthy TLS pools (<25% network share, online, synced within 3 blocks of tip) plus a single suggested_pool chosen with inverse-share probability weighting.',
          params: [
            { name: 'region', type: 'US | EU | GLOBAL', desc: 'Prefer pools in a given geographic region (falls back gracefully if none match).' },
            { name: 'limit', type: 'integer (1–20)', desc: 'Maximum number of recommended pools to return (default: 3).' },
            { name: 'strategy', type: 'decentralization | lowest_fee | lowest_payout | balanced', desc: 'Ranking heuristic for the returned pools[] array.' }
          ],
          example: `{
  "schema_version": "1.0",
  "network": "mainnet",
  "updated_at": 1797263400,
  "strategy": "decentralization",
  "region": "ANY",
  "region_matched": true,
  "selection_method": "inverse_share_weighted",
  "suggested_pool": {
    "id": "scruple-eu",
    "name": "scruple.eu",
    "ws_url": "wss://scruple.eu/ws",
    "gui_profile": { "name": "scruple.eu", "url": "wss://scruple.eu/ws", "worker": "desktop", "custom_address": "" }
  },
  "pools": [ /* top N recommended pools */ ]
}`
        }
      ]
    },
    {
      id: 'network',
      label: 'Network & Decentralization Telemetry',
      description: 'Authoritative chain tip, RandomX implied network hashrate, Nakamoto coefficient (network-wide & tracked-only), HHI concentration index, and Solo/Unknown share.',
      cache: 'public, max-age=15 · CORS *',
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/network',
          badge: 'Chain',
          trySample: '/api/v1/network',
          summary:
            'Returns Scruple mainnet chain parameters and live tip metrics sourced server-side from explorer.scruple.money (with hashboards fallback): height, difficulty_hashes, implied network_hashrate_hps, emission, coinbase_maturity, RandomX epoch, and XSL/sats price.',
          params: [],
          example: `{
  "schema_version": "1.0",
  "network": "mainnet",
  "updated_at": 1797263400,
  "network_stats": {
    "height": 2947,
    "difficulty_hashes": 3086856135,
    "network_hashrate_hps": 10289520,
    "block_reward_grains": 100000000,
    "target_block_time_secs": 300,
    "coinbase_maturity": 24,
    "circulating_supply_xsl": 2947,
    "price_sats": 21012
  }
}`
        },
        {
          method: 'GET',
          path: '/api/v1/decentralization',
          badge: 'Health',
          trySample: '/api/v1/decentralization',
          summary:
            'Returns standalone RandomX mining concentration analytics: tracked pool share vs. estimated Solo/Unknown share, Top-1 / Top-2 / Top-3 shares, Herfindahl-Hirschman Index (HHI), Nakamoto coefficient, risk_level (healthy | caution | warning | critical), and active alerts[].',
          params: [],
          example: `{
  "schema_version": "1.0",
  "updated_at": 1797263400,
  "decentralization": {
    "tracked_pool_share_pct": 36.8,
    "solo_unknown_share_pct": 63.2,
    "top1_share_pct": 21.2,
    "top2_share_pct": 27.3,
    "top3_share_pct": 32.2,
    "hhi_network": 495,
    "hhi_tracked_pools": 3890,
    "nakamoto_network": null,
    "tracked_pools_can_51pct": false,
    "nakamoto_tracked_pools": 1,
    "risk_level": "healthy",
    "alerts": []
  }
}`
        }
      ]
    },
    {
      id: 'health',
      label: 'Service Health',
      description: 'Poller liveness and cache freshness check for uptime monitors and CLI fallback detection.',
      cache: 'no-store · CORS *',
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/health',
          badge: 'Liveness',
          trySample: '/api/v1/health',
          summary:
            'Returns overall service status (ok | degraded | error), total vs. online tracked pool counts, cache age, poller uptime, and per-pool liveness telemetry.',
          params: [],
          example: `{
  "status": "ok",
  "schema_version": "1.0",
  "network": "mainnet",
  "uptime_secs": 3612,
  "updated_at": 1797263400,
  "cache_age_secs": 8,
  "network_source": "explorer.scruple.money",
  "online_pools": 6,
  "total_pools": 6,
  "pools": [
    { "id": "mycelium", "status": "online", "stale": false, "api_latency_ms": 135, "consecutive_failures": 0 }
  ]
}`
        }
      ]
    }
  ];

  let filteredGroups = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return API_GROUPS.filter((g) => activeGroup === 'all' || g.id === activeGroup)
      .map((g) => ({
        ...g,
        endpoints: g.endpoints.filter(
          (ep) =>
            !q ||
            ep.path.toLowerCase().includes(q) ||
            ep.summary.toLowerCase().includes(q) ||
            ep.badge.toLowerCase().includes(q) ||
            ep.params.some((p) => p.name.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q))
        )
      }))
      .filter((g) => g.endpoints.length > 0);
  });

  const RUST_GUI_SNIPPET = `use serde::{Deserialize, Serialize};

/// Matches scruple/gui/src/miner.rs SavedPoolEntry 1:1 for pools.json
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedPoolEntry {
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub worker: String,
    #[serde(default)]
    pub custom_address: String,
}

#[derive(Debug, Deserialize)]
pub struct PoolDirectoryResponse {
    pub schema_version: String,
    pub pools: Vec<DirectoryPool>,
}

#[derive(Debug, Deserialize)]
pub struct DirectoryPool {
    pub id: String,
    pub status: String,
    pub tls: bool,
    pub gui_profile: SavedPoolEntry,
}

// Fetch from https://pools.scruple.money/api/v1/pools?recommended=true
// Validate each entry.url with scruple::pool::validate_pool_url() and save to pools.json!`;

  const CLI_AUTO_SNIPPET = `# Query inverse-share weighted recommendation & start mining (bash + jq)
POOL_WS=$(curl -fsS "https://pools.scruple.money/api/v1/recommended?region=EU" \\
  | jq -r '.suggested_pool.ws_url')

scruple mine --network mainnet \\
  --pool "$POOL_WS" \\
  --to xsl1your_payout_address_here \\
  --worker desktop \\
  --threads 4 \\
  --full-mem`;

  const REGISTRY_SNIPPET = `{
  id: 'my-pool',
  name: 'My Scruple Pool',
  website: 'https://pool.example.org/',
  ws_url: 'wss://pool.example.org/ws',
  api_base_url: 'https://pool.example.org',
  regions: ['EU'],
  region_label: 'Europe (Frankfurt, DE)',
  payout_scheme: 'PPLNS',
  software: 'TekkadanPlays/scruple-pool',
  privacy_mode: 'Private by default (no miner addresses exposed)'
}`;
</script>

<SeoHead
  title="Developer API & CLI/GUI Integration — Scruple Pools"
  description="Public CORS-enabled JSON API (/api/v1/*) for Scruple CLI, Scruple Desktop GUI pools.json integration, live pool telemetry, and decentralization metrics."
  path="/api"
  jsonLd={[
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Scruple Pools Developer JSON API Documentation',
      url: 'https://pools.scruple.money/api',
      description:
        'Public CORS-enabled JSON API (/api/v1/*) for Scruple CLI, Desktop GUI pools.json integration, and live pool telemetry.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Scruple Pools', item: 'https://pools.scruple.money/' },
        { '@type': 'ListItem', position: 2, name: 'Developer API', item: 'https://pools.scruple.money/api' }
      ]
    }
  ]}
/>

<article class="container api-page">
  <!-- Header modeled cleanly on scruple-pay-web -->
  <header class="api-head">
    <p class="eyebrow">Scruple Pools · For CLI, GUI &amp; Ecosystem Developers</p>
    <h1>Developer API &amp; <span class="accent-em">Integrations</span></h1>
    <p class="lede">
      Public, unauthenticated, CORS-enabled JSON endpoints aggregating every verified
      <code>scruple-pool-v1</code> mainnet pool alongside authoritative RandomX network and
      decentralization analytics. Built for direct consumption by the official <code>scruple</code> CLI
      and <code>scruple-gui</code>.
    </p>

    <div class="conventions">
      <div>
        <span class="mono c-k">Base URL &amp; CORS</span>
        <code>https://pools.scruple.money/api/v1 · Access-Control-Allow-Origin: *</code>
      </div>
      <div>
        <span class="mono c-k">Caching &amp; Auth</span>
        <code>No API key required · Cache-Control: public, max-age=15</code>
      </div>
      <div>
        <span class="mono c-k">Atomic Unit &amp; Privacy</span>
        <code>1 XSL = 100,000,000 grains · Zero miner addresses ever exposed</code>
      </div>
    </div>
  </header>

  <!-- Interactive "Try Live Endpoint" Panel -->
  <section class="card sandbox-card" id="try-live" aria-label="Interactive Live API Explorer">
    <div class="section-head">
      <div>
        <h2>Try Live Endpoint</h2>
        <p class="sub-copy">
          Execute a real <code>GET</code> request against this running server and inspect live JSON, HTTP status, CORS, and cache headers.
        </p>
      </div>
      <span class="mono pill pill-sage">Live Server · {livePools.length} Pools Tracked</span>
    </div>

    <div class="quick-chips" role="group" aria-label="Quick endpoint presets">
      {#each quickEndpoints as item}
        <button
          type="button"
          class="chip-btn mono"
          class:active={tryPath === item.path}
          onclick={() => runLiveRequest(item.path)}
        >
          {item.label}
        </button>
      {/each}
    </div>

    <form
      class="try-bar"
      onsubmit={(e) => {
        e.preventDefault();
        runLiveRequest(tryPath);
      }}
    >
      <span class="method-badge mono">GET</span>
      <input
        type="text"
        bind:value={tryPath}
        placeholder="/api/v1/pools"
        spellcheck="false"
        aria-label="API endpoint path"
      />
      <button type="submit" class="btn-primary" disabled={tryLoading}>
        {tryLoading ? 'Fetching…' : 'Send Request'}
      </button>
    </form>

    {#if tryError}
      <div class="try-error mono">{tryError}</div>
    {/if}

    <div class="sandbox-meta">
      <div class="meta-pills">
        <span class="meta-item mono">
          Status:
          <strong class:good={tryStatus >= 200 && tryStatus < 300} class:bad={tryStatus >= 400}>
            {tryStatus ?? 'Ready'}
          </strong>
        </span>
        <span class="meta-item mono">Latency: <strong>{tryLatencyMs != null ? `${tryLatencyMs} ms` : '—'}</strong></span>
        <span class="meta-item mono">CORS: <strong>{tryCorsHeader || '—'}</strong></span>
        <span class="meta-item mono">Cache: <strong>{tryCacheHeader || '—'}</strong></span>
      </div>
      <div class="sandbox-copy-actions">
        <CopyButton text={tryCurlCmd} label="Copy curl" compact={true} />
        {#if tryBody}
          <CopyButton text={tryBody} label="Copy JSON" compact={true} />
        {/if}
      </div>
    </div>

    <div class="response-box">
      {#if tryBody}
        <pre><code>{tryBody}</code></pre>
      {:else}
        <div class="response-placeholder">
          Click any preset chip above or press <strong>Send Request</strong> to fetch live JSON from
          <code>{tryPath}</code>.
        </div>
      {/if}
    </div>
  </section>

  <!-- Filterable Endpoint Reference (modeled on scruple-pay-web) -->
  <section class="reference-section" id="endpoints">
    <div class="toolbar">
      <div class="filter-pills" role="tablist" aria-label="Filter endpoint categories">
        <button
          type="button"
          class:active={activeGroup === 'all'}
          onclick={() => (activeGroup = 'all')}
        >
          All Endpoints
        </button>
        {#each API_GROUPS as g}
          <button
            type="button"
            class:active={activeGroup === g.id}
            onclick={() => (activeGroup = g.id)}
          >
            {g.label}
          </button>
        {/each}
      </div>

      <label class="search-box">
        <span class="mono s-lbl">Filter</span>
        <input
          type="search"
          bind:value={query}
          placeholder="Search path, param, or keyword…"
          aria-label="Filter API endpoints"
        />
      </label>
    </div>

    {#if filteredGroups.length === 0}
      <div class="card empty-state">
        <p class="mono">No matching endpoints</p>
        <p class="sub-copy">Try clearing the search box or searching for "pools", "recommended", "region", "hhi", or "health".</p>
      </div>
    {:else}
      {#each filteredGroups as group (group.id)}
        <section class="group" id={group.id}>
          <div class="group-head">
            <div>
              <h2>{group.label}</h2>
              <p class="sub-copy">{group.description}</p>
            </div>
            <span class="mono auth-pill">{group.cache}</span>
          </div>

          <div class="ep-list">
            {#each group.endpoints as ep (ep.path)}
              <article class="card ep-card">
                <div class="ep-top">
                  <div class="ep-sig">
                    <span class="method-badge mono">{ep.method}</span>
                    <code class="ep-path">{ep.path}</code>
                  </div>
                  <div class="ep-top-right">
                    <span class="ep-scope mono">{ep.badge}</span>
                    <button
                      type="button"
                      class="try-inline-btn"
                      onclick={() => {
                        runLiveRequest(ep.trySample);
                        document.getElementById('try-live')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    >
                      Try live ↑
                    </button>
                  </div>
                </div>

                <p class="ep-summary">{ep.summary}</p>

                {#if ep.params.length > 0}
                  <div class="params-wrap">
                    <p class="mono payload-lbl">Parameters</p>
                    <div class="table-wrap">
                      <table class="params-table">
                        <thead>
                          <tr>
                            <th>Parameter</th>
                            <th>Type</th>
                            <th>Description</th>
                          </tr>
                        </thead>
                        <tbody>
                          {#each ep.params as param}
                            <tr>
                              <td><code class="param-name">{param.name}</code></td>
                              <td class="mono muted">{param.type}</td>
                              <td>{param.desc}</td>
                            </tr>
                          {/each}
                        </tbody>
                      </table>
                    </div>
                  </div>
                {/if}

                <div class="ep-payload">
                  <div class="code-box">
                    <div class="code-head">
                      <span class="mono">Example 200 OK JSON</span>
                      <CopyButton text={ep.example} label="Copy" compact={true} />
                    </div>
                    <pre><code>{ep.example}</code></pre>
                  </div>
                </div>
              </article>
            {/each}
          </div>
        </section>
      {/each}
    {/if}
  </section>

  <!-- Scruple CLI & GUI Integration Guide -->
  <section class="integration-section" id="integrations">
    <div class="group-head">
      <div>
        <h2>Scruple CLI &amp; Desktop GUI Integration Guide</h2>
        <p class="sub-copy">
          Designed for zero-translation adoption in the official Rust repositories (<code>scruple</code> CLI and <code>scruple-gui</code>).
        </p>
      </div>
      <span class="mono auth-pill">scruple-pool-v1 · Rust / serde</span>
    </div>

    <div class="integration-grid">
      <!-- GUI Guide -->
      <article class="card int-card">
        <span class="pill pill-sage">scruple-gui · pools.json</span>
        <h3>Direct <code>SavedPoolEntry</code> Ingestion</h3>
        <p class="sub-copy">
          Every pool returned by <code>/api/v1/pools</code>, <code>/api/v1/pools/:id</code>, and
          <code>/api/v1/recommended</code> includes a <code>gui_profile</code> object matching
          <code>SavedPoolEntry</code> in <code>scruple/gui/src/miner.rs</code> 1:1. Validate
          <code>url</code> via <code>scruple::pool::validate_pool_url()</code> and save directly to
          <code>&lt;data-dir&gt;/pools.json</code>.
        </p>
        <div class="code-box">
          <div class="code-head">
            <span class="mono">Rust · serde struct snippet</span>
            <CopyButton text={RUST_GUI_SNIPPET} label="Copy Rust" compact={true} />
          </div>
          <pre><code>{RUST_GUI_SNIPPET}</code></pre>
        </div>
      </article>

      <!-- CLI Guide -->
      <article class="card int-card">
        <span class="pill pill-accent">scruple CLI · --pool auto</span>
        <h3>Decentralized Auto-Pool Selection</h3>
        <p class="sub-copy">
          Instead of hardcoding a single default pool (which risks centralizing hashpower),
          <code>scruple mine --pool auto</code> can call <code>GET /api/v1/recommended</code> and use
          <code>suggested_pool.ws_url</code>, which is picked via inverse-share probability weighting
          across healthy TLS pools under 25% share.
        </p>
        <div class="code-box">
          <div class="code-head">
            <span class="mono">Shell · --pool auto workflow</span>
            <CopyButton text={CLI_AUTO_SNIPPET} label="Copy Script" compact={true} />
          </div>
          <pre><code>{CLI_AUTO_SNIPPET}</code></pre>
        </div>
      </article>
    </div>
  </section>

  <!-- List Your Pool Operator Section -->
  <section class="card operator-card" id="list-your-pool">
    <div class="section-head">
      <div>
        <h2>List Your Pool on pools.scruple.money</h2>
        <p class="sub-copy">
          Running an independent mainnet <code>scruple-pool-v1</code> server? Adding more independent pools strengthens Scruple's RandomX decentralization.
        </p>
      </div>
      <span class="mono pill pill-neutral">Open Registry</span>
    </div>

    <div class="operator-grid">
      <div class="checklist-col">
        <h3>Operator Requirements</h3>
        <ol class="req-list">
          <li>
            <strong>TLS WebSocket Mining:</strong> Expose <code>wss://&lt;your-domain&gt;/ws</code>
            speaking <code>scruple-pool-v1</code> (so both <code>scruple</code> CLI and
            <code>scruple-gui</code> validate and connect cleanly without plaintext warnings).
          </li>
          <li>
            <strong>Standard Public REST Telemetry:</strong> Serve <code>GET /api/v1/stats</code>,
            <code>GET /api/v1/blocks</code>, and <code>GET /api/v1/payouts</code> (plus optional
            <code>GET /api/v1/history</code> &amp; <code>GET /healthz</code>) over HTTPS.
          </li>
          <li>
            <strong>Privacy-First Recommended:</strong> We strongly encourage running
            <code>scruple-pool</code> in its default private mode (omitting individual miner addresses).
            Regardless of upstream settings, <code>pools.scruple.money</code> strips all miner addresses
            before caching or serving API responses.
          </li>
          <li>
            <strong>Submit a Pull Request:</strong> Add your pool entry to
            <a href="https://github.com/scruple-money/awesome-scruple" target="_blank" rel="noopener noreferrer" class="accent-link">awesome-scruple ↗</a>
            and <code>src/lib/server/registry.js</code> in <code>scruple-pools</code>.
          </li>
        </ol>
      </div>

      <div class="snippet-col">
        <div class="code-box">
          <div class="code-head">
            <span class="mono">src/lib/server/registry.js entry</span>
            <CopyButton text={REGISTRY_SNIPPET} label="Copy Template" compact={true} />
          </div>
          <pre><code>{REGISTRY_SNIPPET}</code></pre>
        </div>
      </div>
    </div>
  </section>
</article>

<style>
  .api-page {
    padding-block: 1.6rem 3.5rem;
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }

  /* Header */
  .api-head {
    padding-bottom: 1.5rem;
    border-bottom: 1px solid var(--line);
  }

  .eyebrow {
    margin: 0 0 0.45rem;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--sage);
    font-weight: 600;
  }

  .api-head h1 {
    margin: 0;
    font-size: clamp(1.85rem, 3.6vw, 2.75rem);
    line-height: 1.08;
    color: var(--ink);
  }

  .accent-em {
    color: var(--accent);
  }

  .lede {
    margin: 0.75rem 0 0;
    max-width: 72ch;
    color: var(--muted);
    font-size: 0.94rem;
    line-height: 1.6;
  }

  .lede code,
  .sub-copy code,
  .req-list code,
  .response-placeholder code {
    font-family: var(--mono);
    font-size: 0.85em;
    color: var(--ink-2);
    background: var(--panel-2);
    padding: 0.08rem 0.32rem;
    border-radius: 3px;
  }

  .conventions {
    margin-top: 1.35rem;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--line);
    border-radius: var(--radius, 6px);
    background: var(--panel);
    overflow: hidden;
  }

  .conventions > div {
    padding: 0.85rem 1rem;
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .conventions > div:last-child {
    border-right: 0;
  }

  .c-k {
    font-size: 0.66rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--sage);
    font-weight: 600;
  }

  .conventions code {
    font-family: var(--mono);
    font-size: 0.76rem;
    color: var(--ink-2);
    overflow-wrap: anywhere;
  }

  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius, 6px);
    padding: 1.15rem 1.25rem;
  }

  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    flex-wrap: wrap;
    padding-bottom: 0.8rem;
    margin-bottom: 0.95rem;
    border-bottom: 1px solid var(--line);
  }

  .section-head h2,
  .group-head h2 {
    margin: 0;
    font-size: 1.2rem;
    color: var(--ink);
  }

  .sub-copy {
    margin: 0.25rem 0 0;
    font-size: 0.84rem;
    color: var(--muted);
    line-height: 1.5;
  }

  /* Live Sandbox */
  .sandbox-card {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .quick-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .chip-btn {
    padding: 0.36rem 0.68rem;
    border-radius: var(--radius, 5px);
    border: 1px solid var(--line);
    background: var(--panel-2);
    color: var(--ink-2);
    font-size: 0.74rem;
    cursor: pointer;
    transition: border-color 120ms ease, color 120ms ease;
  }

  .chip-btn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .chip-btn.active {
    border-color: var(--sage);
    color: var(--sage);
    background: color-mix(in srgb, var(--sage) 12%, var(--panel-2));
  }

  .try-bar {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .try-bar input {
    flex: 1 1 280px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    padding: 0.54rem 0.75rem;
    font-family: var(--mono);
    font-size: 0.84rem;
    color: var(--ink);
  }

  .try-bar input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .method-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.22rem 0.52rem;
    border-radius: 4px;
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: var(--sage);
    background: color-mix(in srgb, var(--sage) 16%, transparent);
    border: 1px solid color-mix(in srgb, var(--sage) 36%, transparent);
  }

  .btn-primary {
    padding: 0.54rem 1.05rem;
    border-radius: var(--radius, 5px);
    background: var(--sage);
    color: #0e1610;
    border: 1px solid transparent;
    font-size: 0.84rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-primary:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .try-error {
    padding: 0.6rem 0.8rem;
    border-radius: 4px;
    font-size: 0.8rem;
    color: var(--red);
    background: color-mix(in srgb, var(--red) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--red) 35%, transparent);
  }

  .sandbox-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.1rem;
    font-size: 0.74rem;
    color: var(--muted);
  }

  .meta-item strong {
    color: var(--ink);
  }

  .meta-item strong.good {
    color: var(--green);
  }

  .meta-item strong.bad {
    color: var(--red);
  }

  .sandbox-copy-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .response-box {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    max-height: 420px;
    overflow: auto;
  }

  .response-box pre {
    margin: 0;
    padding: 0.85rem 1rem;
    font-family: var(--mono);
    font-size: 0.76rem;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .response-placeholder {
    padding: 1.6rem 1rem;
    text-align: center;
    font-size: 0.84rem;
    color: var(--muted);
  }

  /* Toolbar + Endpoint Reference */
  .reference-section {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
  }

  .toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--line);
  }

  .filter-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .filter-pills button {
    padding: 0.4rem 0.78rem;
    border-radius: var(--radius, 5px);
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink-2);
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
  }

  .filter-pills button:hover {
    border-color: var(--accent);
  }

  .filter-pills button.active {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    color: var(--ink);
  }

  .search-box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .s-lbl {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .search-box input {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: var(--radius, 5px);
    padding: 0.42rem 0.7rem;
    font-size: 0.82rem;
    color: var(--ink);
    min-width: 240px;
  }

  .search-box input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .group-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .auth-pill {
    font-size: 0.72rem;
    padding: 0.22rem 0.58rem;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    color: var(--muted);
  }

  .ep-list {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .ep-card {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .ep-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .ep-sig {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .ep-path {
    font-family: var(--mono);
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--ink);
  }

  .ep-top-right {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .ep-scope {
    font-size: 0.7rem;
    color: var(--muted);
    padding: 0.16rem 0.48rem;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
  }

  .try-inline-btn {
    padding: 0.24rem 0.6rem;
    border-radius: 4px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
    background: transparent;
    color: var(--accent);
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }

  .try-inline-btn:hover {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }

  .ep-summary {
    margin: 0;
    font-size: 0.86rem;
    color: var(--ink-2);
    line-height: 1.55;
  }

  .payload-lbl {
    margin: 0 0 0.4rem;
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .table-wrap {
    width: 100%;
    overflow-x: auto;
  }

  .params-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8rem;
  }

  .params-table th {
    text-align: left;
    padding: 0.45rem 0.6rem;
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    border-bottom: 1px solid var(--line);
  }

  .params-table td {
    padding: 0.5rem 0.6rem;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    color: var(--ink-2);
    vertical-align: top;
  }

  .params-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .param-name {
    font-family: var(--mono);
    color: var(--accent);
    font-size: 0.82rem;
  }

  /* Integrations */
  .integration-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .integration-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    align-items: start;
  }

  .int-card {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .int-card h3 {
    margin: 0;
    font-size: 1.05rem;
    color: var(--ink);
  }

  .int-card h3 code {
    font-family: var(--mono);
    color: var(--accent);
  }

  /* Operator section */
  .operator-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  .checklist-col h3 {
    margin: 0 0 0.65rem;
    font-size: 0.96rem;
    color: var(--ink);
  }

  .req-list {
    margin: 0;
    padding-left: 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    font-size: 0.84rem;
    color: var(--ink-2);
    line-height: 1.55;
  }

  .accent-link {
    color: var(--accent);
    text-decoration: none;
  }

  .accent-link:hover {
    text-decoration: underline;
  }

  /* Code box */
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
    padding: 0.42rem 0.75rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.72rem;
    color: var(--muted);
  }

  .code-box pre {
    margin: 0;
    padding: 0.75rem 0.9rem;
    overflow-x: auto;
    font-family: var(--mono);
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.16rem 0.52rem;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    border: 1px solid transparent;
    width: fit-content;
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

  .pill-neutral {
    color: var(--ink-2);
    background: var(--panel-2);
    border-color: var(--line);
  }

  .empty-state {
    text-align: center;
    padding: 2rem 1rem;
  }

  .mono {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }

  .muted {
    color: var(--muted);
  }

  @media (max-width: 960px) {
    .conventions,
    .integration-grid,
    .operator-grid {
      grid-template-columns: 1fr;
    }

    .conventions > div {
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }

    .conventions > div:last-child {
      border-bottom: 0;
    }
  }

  @media (max-width: 600px) {
    .search-box {
      width: 100%;
    }

    .search-box input {
      flex: 1;
      min-width: 0;
    }
  }
</style>
