<script>
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import '../app.css';
  import { formatHashrate, formatNumber } from '$lib/format.js';

  let { data, children } = $props();

  let theme = $state('dark');
  let mobileMenuOpen = $state(false);

  const navLinks = [
    { href: '/', label: 'Dashboard' },
    { href: '/picker', label: 'Picker' },
    { href: '/api', label: 'API' }
  ];

  const externalLinks = [
    { href: 'https://explorer.scruple.money', label: 'Explorer' },
    { href: 'https://docs.scruple.money', label: 'Docs' },
    { href: 'https://scruple.money', label: 'Website' }
  ];

  let summary = $derived(data?.headerSummary ?? {});
  let pathname = $derived(page.url.pathname);

  function isActive(href) {
    if (href === '/') return pathname === '/' || pathname.startsWith('/pool/');
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function applyTheme(next) {
    theme = next;
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', next);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'light' ? '#f3efe4' : '#11131f');
    }
    try {
      localStorage.setItem('scruple-pools-theme', next);
    } catch {
      // ignore storage errors
    }
  }

  function toggleTheme() {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }

  onMount(() => {
    const current = document.documentElement.getAttribute('data-theme');
    theme = current === 'light' ? 'light' : 'dark';
  });
</script>

<a class="skip" href="#main">Skip to content</a>

<header class="site-header">
  <div class="bar">
    <a class="brand" href="/" aria-label="Scruple Pools home" onclick={() => (mobileMenuOpen = false)}>
      <img class="brand-icon" src="/scruple-icon.svg" alt="" width="28" height="28" />
      <span class="brand-text">
        <span class="brand-name">scruple</span>
        <span class="brand-sub">POOLS</span>
      </span>
    </a>

    <nav class="nav" aria-label="Primary">
      {#each navLinks as link}
        <a
          href={link.href}
          class:active={isActive(link.href)}
          aria-current={isActive(link.href) ? 'page' : undefined}
        >
          {link.label}
        </a>
      {/each}

      <span class="nav-sep" aria-hidden="true"></span>

      {#each externalLinks as link}
        <a
          href={link.href}
          class="external"
          target="_blank"
          rel="noopener noreferrer"
        >
          {link.label}<span class="ext-arrow" aria-hidden="true">↗</span>
        </a>
      {/each}
    </nav>

    <div class="header-right">
      <div class="live-pill mono" title="Live Scruple mainnet status">
        <span
          class="live-dot"
          class:offline={summary.totalPools > 0 && summary.onlinePools === 0}
          class:warn={summary.riskLevel === 'warning' || summary.riskLevel === 'critical'}
        ></span>
        <span class="pill-net">{summary.network ?? 'mainnet'}</span>
        {#if summary.networkHashrateHps}
          <span class="pill-sep" aria-hidden="true">·</span>
          <span class="pill-metric">{formatHashrate(summary.networkHashrateHps)}</span>
        {/if}
        {#if summary.height != null}
          <span class="pill-sep hide-md" aria-hidden="true">·</span>
          <span class="pill-height hide-md">#{formatNumber(summary.height)}</span>
        {/if}
      </div>

      <button
        type="button"
        class="theme-btn"
        onclick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light parchment theme' : 'Switch to operational dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      >
        {#if theme === 'dark'}
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" stroke-linecap="round" />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        {/if}
      </button>

      <button
        type="button"
        class="menu-btn"
        aria-expanded={mobileMenuOpen}
        aria-controls="mobile-nav"
        aria-label="Toggle navigation menu"
        onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          {#if mobileMenuOpen}
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          {:else}
            <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" />
          {/if}
        </svg>
      </button>
    </div>
  </div>

  {#if mobileMenuOpen}
    <nav id="mobile-nav" class="mobile-nav" aria-label="Mobile">
      {#each navLinks as link}
        <a
          href={link.href}
          class:active={isActive(link.href)}
          onclick={() => (mobileMenuOpen = false)}
        >
          {link.label}
        </a>
      {/each}
      <div class="mobile-ext-row">
        {#each externalLinks as link}
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            onclick={() => (mobileMenuOpen = false)}
          >
            {link.label} ↗
          </a>
        {/each}
      </div>
    </nav>
  {/if}
</header>

<main id="main">
  {@render children()}
</main>

<footer class="site-footer">
  <div class="container">
    <div class="footer-top">
      <div class="footer-brand">
        <img src="/scruple-icon.svg" alt="" width="30" height="30" />
        <div>
          <p class="footer-title">Scruple Pools</p>
          <p class="footer-tag">Live RandomX mining pool telemetry &amp; hashrate decentralization tracker</p>
          <p class="footer-status mono">
            {summary.network ?? 'mainnet'} · {summary.onlinePools ?? 0}/{summary.totalPools ?? 0} pools online
            {#if summary.height != null}
              · height #{formatNumber(summary.height)}
            {/if}
          </p>
        </div>
      </div>

      <div class="footer-cols">
        <div>
          <p class="col-head">Pools</p>
          <a href="/">Dashboard</a>
          <a href="/picker">Pool Picker</a>
          <a href="/api">Developer API</a>
          <a href="/api/v1/pools" target="_blank" rel="noopener noreferrer">JSON Feed ↗</a>
        </div>
        <div>
          <p class="col-head">Scruple</p>
          <a href="https://scruple.money" target="_blank" rel="noopener noreferrer">Website ↗</a>
          <a href="https://explorer.scruple.money" target="_blank" rel="noopener noreferrer">Explorer ↗</a>
          <a href="https://docs.scruple.money" target="_blank" rel="noopener noreferrer">Documentation ↗</a>
          <a href="https://pay.scruple.money" target="_blank" rel="noopener noreferrer">Scruple Pay ↗</a>
          <a href="https://github.com/scruple-money" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        </div>
        <div>
          <p class="col-head">Network</p>
          <p class="col-spec">1 XSL / block · no halving</p>
          <p class="col-spec">5 min target · RandomX CPU</p>
          <p class="col-spec">1 XSL = 100,000,000 grains</p>
          <p class="col-spec">24-block coinbase maturity</p>
          <p class="col-spec">scruple-pool-v1 · wss://</p>
        </div>
      </div>
    </div>

    <div class="footer-bottom">
      <p>
        Independent live telemetry for Scruple (<span class="serif-glyph">℈</span> XSL) mining pools.
        Aggregate counts only — individual miner addresses are never re-exposed. Spread hashrate or mine solo to protect consensus.
      </p>
      <p class="mono">pools.scruple.money · CORS JSON API v1</p>
    </div>
  </div>
</footer>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 100;
    background: var(--bg-2);
    border-bottom: 1px solid var(--line);
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.25);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 1rem;
    max-width: var(--max);
    margin: 0 auto;
    min-height: var(--header-h);
    padding: 0 var(--gutter);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    flex-shrink: 0;
    color: var(--ink);
  }

  .brand:hover {
    color: var(--ink);
  }

  .brand-icon {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .brand-text {
    display: flex;
    align-items: baseline;
    gap: 0.42rem;
    line-height: 1;
  }

  .brand-name {
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: var(--ink);
  }

  .brand-sub {
    padding: 0.14rem 0.36rem;
    border-radius: 3px;
    background: var(--sage-soft);
    border: 1px solid var(--sage-border);
    font-family: var(--mono);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--sage-bright);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    margin-left: 0.5rem;
  }

  .nav a {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.38rem 0.68rem;
    border-radius: var(--radius);
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--ink-2);
    transition: background 120ms ease, color 120ms ease;
  }

  .nav a:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .nav a.active {
    background: var(--sage-soft);
    color: var(--sage-bright);
    font-weight: 600;
  }

  .nav a.external {
    color: var(--muted);
    font-size: 0.78rem;
  }

  .nav a.external:hover {
    color: var(--accent);
  }

  .ext-arrow {
    font-size: 0.68rem;
    opacity: 0.75;
  }

  .nav-sep {
    width: 1px;
    height: 18px;
    margin: 0 0.35rem;
    background: var(--line);
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin-left: auto;
  }

  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    padding: 0.3rem 0.62rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--panel);
    font-size: 0.72rem;
    color: var(--ink-2);
    white-space: nowrap;
  }

  .pill-net {
    color: var(--sage-bright);
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.64rem;
    letter-spacing: 0.05em;
  }

  .pill-sep {
    color: var(--dim);
  }

  .pill-metric {
    color: var(--ink);
    font-weight: 600;
  }

  .pill-height {
    color: var(--muted);
  }

  .theme-btn,
  .menu-btn {
    display: inline-grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--ink-2);
    transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
  }

  .theme-btn:hover,
  .menu-btn:hover {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--panel-3);
  }

  .menu-btn {
    display: none;
  }

  .mobile-nav {
    display: flex;
    flex-direction: column;
    padding: 0.5rem var(--gutter) 1rem;
    border-top: 1px solid var(--line);
    background: var(--bg-2);
  }

  .mobile-nav > a {
    padding: 0.65rem 0.25rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.92rem;
    font-weight: 500;
    color: var(--ink-2);
  }

  .mobile-nav > a.active {
    color: var(--sage-bright);
    font-weight: 600;
  }

  .mobile-ext-row {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    padding-top: 0.75rem;
    font-size: 0.8rem;
  }

  .site-footer {
    margin-top: 2.5rem;
    border-top: 1px solid var(--line);
    background: var(--bg-2);
  }

  .footer-top {
    display: grid;
    grid-template-columns: 1.15fr 1.45fr;
    gap: clamp(1.5rem, 4vw, 3.5rem);
    padding-block: 1.8rem;
    border-bottom: 1px solid var(--line);
  }

  .footer-brand {
    display: flex;
    align-items: flex-start;
    gap: 0.85rem;
  }

  .footer-title {
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--ink);
  }

  .footer-tag {
    margin-top: 0.2rem;
    font-size: 0.78rem;
    color: var(--muted);
    max-width: 34ch;
  }

  .footer-status {
    margin-top: 0.5rem;
    font-size: 0.68rem;
    color: var(--dim);
    text-transform: uppercase;
  }

  .footer-cols {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem;
  }

  .col-head {
    margin-bottom: 0.5rem;
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .footer-cols a,
  .col-spec {
    display: block;
    padding-block: 0.16rem;
    font-size: 0.78rem;
    color: var(--ink-2);
  }

  .footer-cols a:hover {
    color: var(--accent);
  }

  .col-spec {
    font-family: var(--mono);
    font-size: 0.69rem;
    color: var(--muted);
  }

  .footer-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding-block: 1rem;
    font-size: 0.72rem;
    color: var(--dim);
  }

  .footer-bottom p:first-child {
    max-width: 68ch;
  }

  @media (max-width: 1120px) {
    .hide-md {
      display: none;
    }
  }

  @media (max-width: 960px) {
    .nav {
      display: none;
    }
    .menu-btn {
      display: inline-grid;
    }
  }

  @media (max-width: 820px) {
    .footer-top {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 560px) {
    .live-pill {
      display: none;
    }
    .footer-cols {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
