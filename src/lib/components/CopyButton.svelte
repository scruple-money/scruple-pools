<script>
  let {
    text = '',
    label = 'Copy',
    copiedLabel = 'Copied',
    compact = false
  } = $props();

  let copied = $state(false);
  let timer = null;

  async function handleCopy(event) {
    event.stopPropagation();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    copied = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      copied = false;
    }, 1800);
  }
</script>

<button
  type="button"
  class="copy-trigger"
  class:compact
  class:copied
  onclick={handleCopy}
  aria-label={copied ? copiedLabel : label}
  title={copied ? copiedLabel : label}
>
  {#if copied}
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  {:else}
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.4" />
      <path d="M10.5 5.5V3.9A1.4 1.4 0 0 0 9.1 2.5H3.9A1.4 1.4 0 0 0 2.5 3.9v5.2a1.4 1.4 0 0 0 1.4 1.4h1.6" />
    </svg>
  {/if}
  {#if !compact}
    <span>{copied ? copiedLabel : label}</span>
  {/if}
</button>

<style>
  .copy-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.34rem;
    min-height: 28px;
    padding: 0.24rem 0.58rem;
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    background: var(--panel-2);
    color: var(--ink-2);
    font-size: 0.72rem;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
  }

  .copy-trigger.compact {
    width: 26px;
    height: 26px;
    min-height: 26px;
    padding: 0;
  }

  .copy-trigger:hover {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--panel-3);
  }

  .copy-trigger.copied {
    border-color: var(--sage-border);
    background: var(--sage-soft);
    color: var(--sage-bright);
  }
</style>
