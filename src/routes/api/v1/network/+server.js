import { json } from '@sveltejs/kit';
import { getSnapshot } from '$lib/server/poller.js';

export async function GET() {
  const snapshot = await getSnapshot();
  return json(
    {
      schema_version: snapshot.schema_version,
      network: snapshot.network,
      updated_at: snapshot.updated_at,
      network_stats: snapshot.network_stats,
      summary: snapshot.summary
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30'
      }
    }
  );
}
