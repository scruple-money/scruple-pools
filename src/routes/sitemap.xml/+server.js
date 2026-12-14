import { POOL_REGISTRY } from '$lib/server/registry.js';

const ORIGIN = 'https://pools.scruple.money';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function GET() {
  const lastmod = new Date().toISOString().slice(0, 10);

  const staticRoutes = [
    { path: '/', changefreq: 'hourly', priority: '1.0' },
    { path: '/picker', changefreq: 'daily', priority: '0.9' },
    { path: '/api', changefreq: 'weekly', priority: '0.8' }
  ];

  const poolRoutes = POOL_REGISTRY.map((pool) => ({
    path: `/pool/${encodeURIComponent(pool.id)}`,
    changefreq: 'hourly',
    priority: '0.8'
  }));

  const urls = [...staticRoutes, ...poolRoutes]
    .map(
      (u) => `  <url>
    <loc>${escapeXml(`${ORIGIN}${u.path}`)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}
