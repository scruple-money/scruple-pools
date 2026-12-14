import { json } from '@sveltejs/kit';
import { getHealthStatus } from '$lib/server/poller.js';

export async function GET() {
  const health = await getHealthStatus();
  return json(health, {
    status: health.status === 'error' ? 503 : 200,
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}
