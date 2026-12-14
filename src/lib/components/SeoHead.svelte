<script>
  let {
    title = 'Scruple Pools — Live XSL Mining Pool Telemetry',
    description = 'Real-time Scruple (XSL) RandomX mining pool telemetry, hashrate decentralization tracker, pool picker, and public JSON API for Scruple CLI & GUI.',
    path = '/'
  } = $props();

  const ORIGIN = 'https://pools.scruple.money';

  let canonical = $derived.by(() => {
    const clean = path?.startsWith('/') ? path : `/${path ?? ''}`;
    return `${ORIGIN}${clean}`;
  });
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={canonical} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Scruple Pools" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={canonical} />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
</svelte:head>
