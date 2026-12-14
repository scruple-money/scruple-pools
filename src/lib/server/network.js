/**
 * Authoritative Scruple mainnet network statistics fetcher.
 *
 * Primary source: https://explorer.scruple.money/api/info (+ /api/analytics?range=24h on slower cadence)
 * Price & fallback: https://scruple.hashboards.com/api/price & /api/snapshot
 */

import { bitsToDifficultyHashes } from '../format.js';

export const USER_AGENT = 'ScruplePools/1.0 (+https://pools.scruple.money)';
const EXPLORER_INFO_URL = 'https://explorer.scruple.money/api/info';
const EXPLORER_ANALYTICS_URL = 'https://explorer.scruple.money/api/analytics?range=24h';
const HASHBOARDS_PRICE_URL = 'https://scruple.hashboards.com/api/price';
const HASHBOARDS_SNAPSHOT_URL = 'https://scruple.hashboards.com/api/snapshot';

const BLOCK_REWARD_GRAINS = 100_000_000;
const TARGET_BLOCK_TIME_SECS = 300;
const COINBASE_MATURITY = 24;
const RANDOMX_EPOCH_LENGTH = 2048;
const RANDOMX_EPOCH_LAG = 64;

const ANALYTICS_TTL_MS = 180_000;
const PRICE_TTL_MS = 60_000;

let analyticsCache = { data: null, fetchedAt: 0 };
let priceCache = { data: null, fetchedAt: 0 };
let lastGoodNetwork = null;

async function fetchJson(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function computeRandomXEpoch(height) {
  const h = Number(height);
  if (!Number.isFinite(h) || h < 0) {
    return { randomx_epoch: null, randomx_blocks_until_rotation: null };
  }
  const intH = Math.trunc(h);
  const shifted = Math.max(0, intH - RANDOMX_EPOCH_LAG);
  const epoch = Math.floor(shifted / RANDOMX_EPOCH_LENGTH);
  const nextRotationHeight = (epoch + 1) * RANDOMX_EPOCH_LENGTH + RANDOMX_EPOCH_LAG;
  const blocksUntil = Math.max(0, nextRotationHeight - intH);
  return {
    randomx_epoch: epoch,
    randomx_blocks_until_rotation: blocksUntil
  };
}

async function fetchCachedAnalytics() {
  const now = Date.now();
  if (analyticsCache.data && now - analyticsCache.fetchedAt < ANALYTICS_TTL_MS) {
    return analyticsCache.data;
  }
  try {
    const data = await fetchJson(EXPLORER_ANALYTICS_URL, 7000);
    analyticsCache = { data, fetchedAt: now };
    return data;
  } catch {
    return analyticsCache.data;
  }
}

async function fetchCachedPrice() {
  const now = Date.now();
  if (priceCache.data && now - priceCache.fetchedAt < PRICE_TTL_MS) {
    return priceCache.data;
  }
  try {
    const data = await fetchJson(HASHBOARDS_PRICE_URL, 5000);
    priceCache = { data, fetchedAt: now };
    return data;
  } catch {
    return priceCache.data;
  }
}

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Fetch authoritative mainnet statistics, optionally supplemented by pool-reported telemetry
 * when explorer fields (like RandomX rotation) are unavailable.
 */
export async function fetchNetworkStats(poolHint = null) {
  const nowSecs = Math.floor(Date.now() / 1000);

  const [infoResult, analyticsResult, priceResult] = await Promise.allSettled([
    fetchJson(EXPLORER_INFO_URL, 7000),
    fetchCachedAnalytics(),
    fetchCachedPrice()
  ]);

  let source = 'explorer.scruple.money';
  let info = infoResult.status === 'fulfilled' ? infoResult.value : null;
  const analytics = analyticsResult.status === 'fulfilled' ? analyticsResult.value : analyticsCache.data;
  const price = priceResult.status === 'fulfilled' ? priceResult.value : priceCache.data;

  // Fallback to Hashboards snapshot if explorer /api/info is unreachable
  if (!info) {
    try {
      const snap = await fetchJson(HASHBOARDS_SNAPSHOT_URL, 6000);
      source = 'scruple.hashboards.com';
      info = {
        height: snap?.height ?? snap?.chain?.height,
        header_height: snap?.header_height ?? snap?.height,
        tip_hash: snap?.tip_hash ?? snap?.chain?.tip_hash ?? null,
        next_target_bits: snap?.next_target_bits ?? snap?.chain?.next_target_bits ?? null,
        block_reward: BLOCK_REWARD_GRAINS,
        coinbase_maturity: COINBASE_MATURITY,
        connected_peers: snap?.node?.connected_peers ?? snap?.connected_peers ?? null,
        peers: snap?.node?.peers ?? snap?.peers ?? [],
        mempool_len: snap?.mempool?.count ?? snap?.mempool_len ?? null,
        mempool_bytes: snap?.mempool?.bytes ?? snap?.mempool_bytes ?? null
      };
    } catch {
      info = null;
    }
  }

  // Final fallback to pool-reported telemetry or last good network snapshot
  if (!info && poolHint) {
    source = 'pool-telemetry';
    info = {
      height: poolHint.height,
      header_height: poolHint.height,
      tip_hash: null,
      next_target_bits: poolHint.network_target_bits ?? null,
      block_reward: poolHint.block_reward_grains ?? BLOCK_REWARD_GRAINS,
      coinbase_maturity: poolHint.coinbase_maturity ?? COINBASE_MATURITY,
      connected_peers: poolHint.connected_peers ?? null,
      peers: [],
      mempool_len: poolHint.mempool_txs ?? null,
      mempool_bytes: null
    };
  }

  if (!info && lastGoodNetwork) {
    return {
      ...lastGoodNetwork,
      stale: true
    };
  }

  const height = numOrNull(info?.height ?? poolHint?.height);
  const headerHeight = numOrNull(info?.header_height ?? height);
  const nextTargetBits = info?.next_target_bits ?? poolHint?.network_target_bits ?? null;

  const difficultyFromBits = nextTargetBits !== null ? bitsToDifficultyHashes(nextTargetBits) : null;
  const difficultyHashes =
    difficultyFromBits ??
    numOrNull(poolHint?.network_difficulty_hashes) ??
    numOrNull(analytics?.chain?.summary?.latestDifficulty);

  const networkHashrateHps =
    difficultyHashes !== null
      ? Math.round(difficultyHashes / TARGET_BLOCK_TIME_SECS)
      : numOrNull(poolHint?.network_hashrate_hps) ??
        numOrNull(analytics?.chain?.summary?.latestHashrate) ??
        0;

  const rxDerived = computeRandomXEpoch(height);
  const randomxEpoch = numOrNull(poolHint?.randomx_epoch) ?? rxDerived.randomx_epoch;
  const randomxBlocksUntil =
    numOrNull(poolHint?.randomx_blocks_until_rotation) ?? rxDerived.randomx_blocks_until_rotation;

  const priceSats = numOrNull(price?.last ?? price?.price_sats ?? price?.mid);
  const priceChange24h = numOrNull(price?.change_24h ?? price?.change_24h_pct);
  const volume24hXsl = numOrNull(price?.volume_24h_xsl ?? price?.volume_24h);

  const onchainMiningSummary = analytics?.mining?.summary
    ? {
        pool_share_pct: numOrNull(analytics.mining.summary.poolSharePct ?? analytics.mining.summary.pool_share_pct),
        solo_share_pct: numOrNull(analytics.mining.summary.soloSharePct ?? analytics.mining.summary.solo_share_pct),
        nakamoto_coefficient: numOrNull(
          analytics.mining.summary.nakamotoCoefficient ?? analytics.mining.summary.nakamoto_coefficient
        )
      }
    : null;

  const result = {
    network: 'mainnet',
    source,
    stale: false,
    height: height ?? 0,
    header_height: headerHeight ?? height ?? 0,
    tip_hash: info?.tip_hash ?? null,
    next_target_bits: nextTargetBits,
    difficulty_hashes: difficultyHashes ?? 0,
    network_hashrate_hps: networkHashrateHps,
    hashrate_basis: 'difficulty_hashes / 300s',
    explorer_avg_hashrate_hps: numOrNull(analytics?.chain?.summary?.avgHashrate),
    explorer_avg_block_time_secs: numOrNull(analytics?.chain?.summary?.avgBlockTime),
    block_reward_grains: numOrNull(info?.block_reward) ?? BLOCK_REWARD_GRAINS,
    target_block_time_secs: TARGET_BLOCK_TIME_SECS,
    coinbase_maturity: numOrNull(info?.coinbase_maturity) ?? COINBASE_MATURITY,
    circulating_supply_xsl: height ?? 0,
    connected_peers: numOrNull(info?.connected_peers ?? poolHint?.connected_peers),
    known_peers: Array.isArray(info?.peers) ? info.peers.length : null,
    mempool_len: numOrNull(info?.mempool_len ?? poolHint?.mempool_txs),
    mempool_bytes: numOrNull(info?.mempool_bytes),
    randomx_epoch: randomxEpoch,
    randomx_blocks_until_rotation: randomxBlocksUntil,
    price_sats: priceSats,
    price_change_24h_pct: priceChange24h,
    volume_24h_xsl: volume24hXsl,
    onchain_mining_summary: onchainMiningSummary,
    updated_at: nowSecs
  };

  if (result.height > 0 && result.network_hashrate_hps > 0) {
    lastGoodNetwork = result;
  }

  return result;
}
