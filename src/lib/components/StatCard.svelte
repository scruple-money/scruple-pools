<script>
  let {
    label = '',
    value = '—',
    sub = '',
    tone = 'default'
  } = $props();
</script>

<div class="stat-card tone-{tone}">
  <span class="stat-label">{label}</span>
  <strong class="stat-value mono">{value}</strong>
  {#if sub}
    <span class="stat-sub">{sub}</span>
  {/if}
</div>

<style>
  .stat-card {
    display: flex;
    flex-direction: column;
    gap: 0.24rem;
    padding: 0.85rem 0.95rem;
    border-radius: var(--radius);
    border: 1px solid var(--panel-border);
    border-top: 2px solid var(--line-2);
    background: var(--panel);
    box-shadow: var(--shadow);
    min-width: 0;
  }

  .stat-card.tone-accent {
    border-top-color: var(--accent);
  }

  .stat-card.tone-good {
    border-top-color: var(--sage);
  }

  .stat-card.tone-warn {
    border-top-color: var(--orange);
  }

  .stat-card.tone-bad {
    border-top-color: var(--red);
  }

  .stat-label {
    font-size: 0.67rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stat-value {
    font-size: clamp(1.05rem, 1.6vw, 1.32rem);
    font-weight: 700;
    line-height: 1.2;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stat-card.tone-accent .stat-value {
    color: var(--accent);
  }

  .stat-card.tone-good .stat-value {
    color: var(--sage-bright);
  }

  .stat-card.tone-warn .stat-value {
    color: var(--orange);
  }

  .stat-card.tone-bad .stat-value {
    color: var(--red);
  }

  .stat-sub {
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.35;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
