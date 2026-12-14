<script>
  import { onMount } from 'svelte';
  import { formatAge } from '$lib/format.js';

  let { timestamp = null } = $props();

  let nowMs = $state(Date.now());

  onMount(() => {
    const id = setInterval(() => {
      nowMs = Date.now();
    }, 10_000);
    return () => clearInterval(id);
  });

  let label = $derived(timestamp ? formatAge(timestamp, nowMs) : '—');
  let isoTitle = $derived.by(() => {
    if (!timestamp) return '';
    const ms = timestamp > 1e12 ? timestamp : timestamp * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '';
  });
</script>

{#if timestamp}
  <time class="age mono" datetime={isoTitle} title={isoTitle}>{label}</time>
{:else}
  <span class="age mono dim">—</span>
{/if}

<style>
  .age {
    white-space: nowrap;
  }
</style>
