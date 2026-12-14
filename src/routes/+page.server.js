import { getSnapshot } from '$lib/server/poller.js';

export async function load() {
  const snapshot = await getSnapshot();
  return {
    snapshot
  };
}
