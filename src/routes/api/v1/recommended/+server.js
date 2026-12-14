import { json } from '@sveltejs/kit';
import { getRecommended } from '$lib/server/poller.js';

export async function GET({ url }) {
  const params = url.searchParams;
  const result = await getRecommended({
    region: params.get('region') ?? '',
    limit: params.get('limit') ?? 3,
    strategy: params.get('strategy') ?? 'decentralization'
  });

  return json(result, {
    headers: {
      'Cache-Control': 'public, max-age=5'
    }
  });
}
