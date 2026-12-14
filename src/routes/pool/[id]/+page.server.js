import { error } from '@sveltejs/kit';
import { getPoolDetail } from '$lib/server/poller.js';

export async function load({ params }) {
  const detail = await getPoolDetail(params.id);
  if (!detail) {
    throw error(404, `Pool "${params.id}" not found`);
  }
  return { detail };
}
