<script>
  import { buildCliCommand, buildSoloCommands, formatBps, formatXsl } from '$lib/format.js';
  import CopyButton from './CopyButton.svelte';

  let {
    pool = null,
    open = false,
    onclose = () => {}
  } = $props();

  let activeTab = $state('cli');
  let address = $state('');
  let worker = $state('desktop');
  let threads = $state(4);
  let fullMem = $state(true);

  let effectiveAddress = $derived(address.trim() || '<YOUR_XSL_ADDRESS>');
  let effectiveWorker = $derived(worker.trim() || 'desktop');

  let cliCommand = $derived.by(() => {
    if (!pool?.ws_url) return '';
    return buildCliCommand({
      wsUrl: pool.ws_url,
      address: effectiveAddress,
      worker: effectiveWorker,
      threads: Number(threads) || 4,
      fullMem
    });
  });

  let guiJson = $derived.by(() => {
    if (!pool) return '';
    const entry = {
      name: pool.gui_profile?.name ?? pool.name,
      url: pool.gui_profile?.url ?? pool.ws_url,
      worker: effectiveWorker,
      custom_address: address.trim()
    };
    return JSON.stringify([entry], null, 2);
  });

  let soloCommands = $derived.by(() => {
    const res = buildSoloCommands({
      threads: Number(threads) || 4,
      fullMem
    });
    if (typeof res === 'string') return res;
    if (res && typeof res === 'object') {
      return res.combined ?? [res.nodeCommand, res.mineCommand].filter(Boolean).join('\n\n');
    }
    return 'scruple node --network mainnet\nscruple mine --continuous --network mainnet --wallet ./wallet.json --full-mem';
  });

  function handleKeydown(event) {
    if (open && event.key === 'Escape') {
      onclose();
    }
  }

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget) {
      onclose();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open && pool}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" onclick={handleBackdropClick}>
    <div
      class="modal-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mine-modal-title"
    >
      <div class="modal-head">
        <div>
          <p class="eyebrow">Quick-Start Mining Configuration</p>
          <h2 id="mine-modal-title">Mine on {pool.name}</h2>
        </div>
        <button type="button" class="close-btn" onclick={onclose} aria-label="Close modal">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <div class="modal-body">
        <div class="endpoint-bar">
          <div class="endpoint-info">
            <span class="endpoint-label">WebSocket Endpoint ({pool.protocol ?? 'scruple-pool-v1'})</span>
            <code class="mono endpoint-url">{pool.ws_url}</code>
          </div>
          <div class="endpoint-meta">
            {#if pool.tls}
              <span class="badge sage">TLS wss://</span>
            {/if}
            <span class="badge">{formatBps(pool.fee_bps ?? Math.round((pool.fee_pct ?? 1) * 100))} fee</span>
            <span class="badge">Min {formatXsl(pool.min_payout_grains ?? 0, 3)}</span>
            <CopyButton text={pool.ws_url} label="Copy URL" />
          </div>
        </div>

        {#if (pool.stats?.network_share_pct ?? 0) >= 33}
          <div class="caution-note">
            <strong>Concentration notice:</strong> {pool.name} currently holds
            <span class="mono">{(pool.stats.network_share_pct).toFixed(1)}%</span> of network hashrate.
            Consider picking a smaller pool on <a href="/picker" onclick={onclose}>Pool Picker</a> or solo mining to protect consensus.
          </div>
        {/if}

        <div class="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cli'}
            class="tab-btn"
            class:active={activeTab === 'cli'}
            onclick={() => (activeTab = 'cli')}
          >
            Scruple CLI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gui'}
            class="tab-btn"
            class:active={activeTab === 'gui'}
            onclick={() => (activeTab = 'gui')}
          >
            Scruple GUI (pools.json)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'solo'}
            class="tab-btn"
            class:active={activeTab === 'solo'}
            onclick={() => (activeTab = 'solo')}
          >
            Prefer Solo Mining?
          </button>
        </div>

        {#if activeTab !== 'solo'}
          <div class="form-grid">
            <label class="field field-wide">
              <span>Payout Address (optional — leave blank for placeholder)</span>
              <input
                class="input mono"
                type="text"
                bind:value={address}
                placeholder="xsl1..."
                spellcheck="false"
                autocomplete="off"
              />
            </label>

            <label class="field">
              <span>Worker Name</span>
              <input
                class="input mono"
                type="text"
                bind:value={worker}
                placeholder="desktop"
                spellcheck="false"
              />
            </label>

            {#if activeTab === 'cli'}
              <label class="field">
                <span>CPU Threads</span>
                <input
                  class="input mono"
                  type="number"
                  min="1"
                  max="256"
                  bind:value={threads}
                />
              </label>

              <label class="toggle-field">
                <input type="checkbox" bind:checked={fullMem} />
                <span>
                  <strong>--full-mem</strong>
                  <small>Uses ~2.5 GB RAM for 5–10× faster RandomX hashing</small>
                </span>
              </label>
            {/if}
          </div>
        {/if}

        {#if activeTab === 'cli'}
          <div class="code-section">
            <div class="code-head">
              <span class="eyebrow">Terminal Command</span>
              <CopyButton text={cliCommand} label="Copy Command" />
            </div>
            <pre class="code-block">{cliCommand}</pre>
            <p class="tiny muted">
              Runs natively with the official <code>scruple</code> binary over encrypted WebSocket (<code>scruple-pool-v1</code>).
              No raw TCP Stratum port required.
            </p>
          </div>
        {:else if activeTab === 'gui'}
          <div class="code-section">
            <div class="code-head">
              <span class="eyebrow">SavedPoolEntry for &lt;data-dir&gt;/pools.json</span>
              <CopyButton text={guiJson} label="Copy JSON" />
            </div>
            <pre class="code-block">{guiJson}</pre>
            <p class="tiny muted">
              Matches <code>scruple-gui</code>'s exact <code>SavedPoolEntry</code> schema (<code>name</code>, <code>url</code>, <code>worker</code>, <code>custom_address</code>).
            </p>
          </div>
        {:else}
          <div class="solo-section">
            <p class="small">
              <strong>Solo mining maximizes decentralization</strong> and charges <strong>0% pool fee</strong>.
              With a local synced node, your miner earns the full <span class="mono">1.0000 XSL</span> block reward and rotates payout addresses automatically.
            </p>
            <div class="code-head">
              <span class="eyebrow">Run Node + Continuous Solo Miner</span>
              <CopyButton text={soloCommands} label="Copy Solo Commands" />
            </div>
            <pre class="code-block">{soloCommands}</pre>
          </div>
        {/if}

        <div class="solo-callout">
          <span>Want zero fees and maximum decentralization?</span>
          <button
            type="button"
            class="link-btn"
            onclick={() => (activeTab = activeTab === 'solo' ? 'cli' : 'solo')}
          >
            {activeTab === 'solo' ? '← Back to Pool CLI' : 'See Solo Mining Commands →'}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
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

  .modal-panel {
    width: 100%;
    max-width: 680px;
    max-height: 92vh;
    overflow-y: auto;
    border-radius: var(--radius);
    border: 1px solid var(--line-2);
    background: var(--panel);
    box-shadow: var(--shadow-lg);
  }

  .modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 1.2rem;
    border-bottom: 1px solid var(--line);
    background: var(--panel-2);
  }

  .modal-head h2 {
    margin-top: 0.2rem;
    font-size: 1.15rem;
  }

  .close-btn {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: transparent;
    color: var(--muted);
  }

  .close-btn:hover {
    border-color: var(--line-2);
    color: var(--ink);
    background: var(--panel-3);
  }

  .modal-body {
    padding: 1.1rem 1.2rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
  }

  .endpoint-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.75rem 0.9rem;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    background: var(--panel-2);
  }

  .endpoint-info {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    min-width: 0;
  }

  .endpoint-label {
    font-size: 0.66rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .endpoint-url {
    font-size: 0.82rem;
    color: var(--accent);
    word-break: break-all;
  }

  .endpoint-meta {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .caution-note {
    padding: 0.65rem 0.85rem;
    border-radius: var(--radius);
    border: 1px solid rgba(255, 159, 0, 0.42);
    background: var(--warn-soft);
    color: var(--ink);
    font-size: 0.78rem;
  }

  .tab-bar {
    display: flex;
    gap: 0.35rem;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.5rem;
    flex-wrap: wrap;
  }

  .tab-btn {
    padding: 0.36rem 0.72rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: transparent;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .tab-btn:hover {
    color: var(--ink);
    background: var(--surface-hover);
  }

  .tab-btn.active {
    background: var(--sage-soft);
    border-color: var(--sage-border);
    color: var(--sage-bright);
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .field-wide {
    grid-column: 1 / -1;
  }

  .field > span {
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--muted);
  }

  .toggle-field {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.55rem 0.7rem;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    background: var(--panel-2);
    cursor: pointer;
    font-size: 0.78rem;
  }

  .toggle-field input {
    width: 15px;
    height: 15px;
    accent-color: var(--sage);
  }

  .toggle-field small {
    display: block;
    color: var(--muted);
    font-size: 0.7rem;
  }

  .code-section,
  .solo-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .solo-callout {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.65rem 0.85rem;
    border-radius: var(--radius);
    border: 1px solid var(--sage-border);
    background: var(--sage-soft);
    font-size: 0.78rem;
    color: var(--ink-2);
  }

  .link-btn {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--sage-bright);
    font-weight: 600;
    font-size: 0.78rem;
  }

  .link-btn:hover {
    text-decoration: underline;
  }

  @media (max-width: 560px) {
    .form-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
