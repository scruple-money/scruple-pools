import { json } from '@sveltejs/kit';
import { getPoolDetail } from '$lib/server/poller.js';

export async function GET({ params }) {
  const detail = await getPoolDetail(params.id);
  if (!detail) {
    return json(
      {
        error: 'Pool not found',
        id: params.id
      },
      {
        status: 404,
        headers: {
          'Cache-Control': 'public, max-age=15'
        }
      }
    );
  }

  return json(detail, {
    headers: {
      'Cache-Control': 'public, max-age=15, stale-while-revalidate=30'
    }
  });
}
