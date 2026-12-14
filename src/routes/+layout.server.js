import { getSnapshot } from '$lib/server/poller.js';

export async function load() {
  try {
    const snapshot = await getSnapshot();
    const onlinePools = (snapshot?.pools ?? []).filter((p) => p.status === 'online').length;
    const totalPools = (snapshot?.pools ?? []).length;

    return {
      headerSummary: {
        network: snapshot?.network ?? 'mainnet',
        height: snapshot?.network_stats?.height ?? null,
        networkHashrateHps: snapshot?.network_stats?.network_hashrate_hps ?? null,
        priceSats: snapshot?.network_stats?.price_sats ?? null,
        onlinePools,
        totalPools,
        riskLevel: snapshot?.decentralization?.risk_level ?? 'healthy',
        updatedAt: snapshot?.updated_at ?? null
      }
    };
  } catch {
    return {
      headerSummary: {
        network: 'mainnet',
        height: null,
        networkHashrateHps: null,
        priceSats: null,
        onlinePools: 0,
        totalPools: 0,
        riskLevel: 'healthy',
        updatedAt: null
      }
    };
  }
}
