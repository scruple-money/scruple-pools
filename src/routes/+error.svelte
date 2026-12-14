<script>
  import { page } from '$app/state';
  import SeoHead from '$lib/components/SeoHead.svelte';

  let status = $derived(page.status);
  let message = $derived(page.error?.message ?? 'Something went wrong');
</script>

<SeoHead
  title={`${status} — Scruple Pools`}
  description="The requested Scruple mining pool page could not be loaded."
  robots="noindex, nofollow"
/>

<div class="container section">
  <div class="error-card box">
    <p class="eyebrow mono">HTTP {status}</p>
    <h1>{status === 404 ? 'Page or pool not found' : 'Unable to load page'}</h1>
    <p class="muted error-msg">{message}</p>
    <div class="inline">
      <a class="btn btn-primary" href="/">Back to Pool Dashboard</a>
      <a class="btn" href="/picker">Open Pool Picker</a>
      <a class="btn" href="/api">API Documentation</a>
    </div>
  </div>
</div>

<style>
  .error-card {
    max-width: 560px;
    margin: 3rem auto;
    padding: 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .error-msg {
    font-size: 0.9rem;
  }
</style>
