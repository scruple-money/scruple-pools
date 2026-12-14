<script>
  let {
    title = 'Scruple Pools — Live XSL Mining Pool Telemetry',
    description = 'Real-time Scruple (XSL) RandomX mining pool telemetry, hashrate decentralization tracker, pool picker, and public JSON API for Scruple CLI & GUI.',
    path = '/',
    ogType = 'website',
    image = '/og-image.png',
    imageAlt = 'Scruple Pools — Live XSL Mining Pool Telemetry & Decentralization Dashboard',
    robots = 'index, follow',
    jsonLd = null
  } = $props();

  const ORIGIN = 'https://pools.scruple.money';

  let canonical = $derived.by(() => {
    const clean = path?.startsWith('/') ? path : `/${path ?? ''}`;
    return `${ORIGIN}${clean}`;
  });

  let imageUrl = $derived.by(() => {
    if (!image) return `${ORIGIN}/og-image.png`;
    if (/^https?:\/\//i.test(image)) return image;
    return `${ORIGIN}${image.startsWith('/') ? image : `/${image}`}`;
  });

  let jsonLdScripts = $derived.by(() => {
    if (!jsonLd) return [];
    const list = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
    return list
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const serialized = JSON.stringify(item).replace(/</g, '\\u003c');
        return `<script type="application/ld+json">${serialized}</` + `script>`;
      });
  });
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta name="robots" content={robots} />
  <link rel="canonical" href={canonical} />

  <meta property="og:type" content={ogType} />
  <meta property="og:site_name" content="Scruple Pools" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={canonical} />
  <meta property="og:image" content={imageUrl} />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={imageAlt} />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={imageUrl} />
  <meta name="twitter:image:alt" content={imageAlt} />

  {#each jsonLdScripts as scriptTag}
    {@html scriptTag}
  {/each}
</svelte:head>
