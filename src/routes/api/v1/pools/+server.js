import { json } from '@sveltejs/kit';
import { getSnapshot, filterAndSortPools } from '$lib/server/poller.js';

export async function GET({ url }) {
  const snapshot = await getSnapshot();
  const params = url.searchParams;

  const filteredPools = filterAndSortPools(snapshot.pools, {
    network: params.get('network'),
    status: params.get('status'),
    recommended: params.get('recommended'),
    tls: params.get('tls'),
    region: params.get('region'),
    max_fee_pct: params.get('max_fee_pct'),
    q: params.get('q'),
    sort: params.get('sort')
  });

  return json(
    {
      schema_version: snapshot.schema_version,
      network: snapshot.network,
      updated_at: snapshot.updated_at,
      network_stats: snapshot.network_stats,
      decentralization: snapshot.decentralization,
      summary: snapshot.summary,
      pools: filteredPools,
      network_history: snapshot.network_history
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30'
      }
    }
  );
}
