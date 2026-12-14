import { json } from '@sveltejs/kit';
import { getSnapshot } from '$lib/server/poller.js';
import { SOLO_SLICE_COLOR } from '$lib/server/registry.js';

export async function GET() {
  const snapshot = await getSnapshot();
  const { decentralization, pools, network_history } = snapshot;

  const slices = pools
    .filter((p) => p.status === 'online' && p.stats.hashrate_hps > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      hashrate_hps: p.stats.hashrate_hps,
      network_share_pct: p.stats.network_share_pct,
      color: p.color,
      is_solo: false
    }));

  if (decentralization.solo_unknown_hashrate_hps > 0) {
    slices.push({
      id: 'solo-unknown',
      name: 'Solo / Unknown',
      hashrate_hps: decentralization.solo_unknown_hashrate_hps,
      network_share_pct: decentralization.solo_unknown_share_pct,
      color: SOLO_SLICE_COLOR,
      is_solo: true
    });
  }

  return json(
    {
      schema_version: snapshot.schema_version,
      network: snapshot.network,
      updated_at: snapshot.updated_at,
      decentralization,
      slices,
      network_history
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30'
      }
    }
  );
}
