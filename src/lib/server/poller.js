/**
 * Server-side Scruple mining pool poller, normalizer, privacy redactor, and cache.
 *
 * - Polls all registered mainnet pools in parallel with a 7s per-request timeout.
 * - Normalizes heterogeneous `scruple-pool-v1` payloads (Argonpool, scruple-eu, latest scruple-pool).
 * - Strictly strips individual miner addresses (never exposes `top_miners`, `active_worker_list`, or payout recipients).
 * - Uses stale-while-revalidate 30s TTL caching + in-memory rolling network/pool ring buffer.
 */

import { GRAINS_PER_XSL } from '../format.js';
import { POOL_REGISTRY, getPoolConfig } from './registry.js';
import { fetchNetworkStats, USER_AGENT } from './network.js';
import {
  computeDecentralization,
  scorePoolDecentralization,
  pickWeightedPool
} from './decentralization.js';

const REQUEST_TIMEOUT_MS = 7_000;
const CACHE_TTL_MS = 30_000;
const MAX_NETWORK_HISTORY = 288; // 24h at 5m or 2.4h at 30s
const MAX_POOL_RING_HISTORY = 288;
const OFFLINE_FAILURE_THRESHOLD = 2; // require 2 consecutive failures before marking previously online pool offline

const startedAt = Math.floor(Date.now() / 1000);

// In-memory state
let cachedSnapshot = null;
let lastPollCompletedAt = 0;
let inflightPoll = null;

/** @type {Map<string, { stats: any, blocks: any[], payouts: any[], history: any[], clientAgents: any[], avgEffortPct: number|null, lastOkAt: number, latencyMs: number|null, failures: number, error: string|null, ringHistory: any[] }>} */
const poolState = new Map();

/** @type {Array<{ timestamp: number, network_hashrate_hps: number, tracked_hashrate_hps: number, solo_unknown_hashrate_hps: number, top1_share_pct: number, hhi_network: number, active_miners: number, active_workers: number }>} */
const networkHistoryRing = [];

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numOrZero(v) {
  const n = numOrNull(v);
  return n !== null ? n : 0;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Fetch JSON with timeout and ScruplePools User-Agent.
 */
async function fetchPoolJson(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.latencyMs = latencyMs;
      throw err;
    }
    const data = await res.json();
    return { data, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalize a single block record across pool implementations.
 * - Maps Argonpool `canonical` status -> `confirmed`.
 * - Maps Argonpool `effort_pct: 0.0` (when `zeroEffortIsNull`) -> `null`.
 * - Strips any miner/finder address fields.
 */
export function normalizeBlock(raw, quirks = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const height = numOrNull(raw.height);
  const timestamp = numOrNull(raw.timestamp);
  if (height === null) return null;

  let status = String(raw.status ?? (raw.settled ? 'confirmed' : 'immature')).toLowerCase();
  if (quirks.canonicalStatus && status === 'canonical') {
    status = 'confirmed';
  } else if (status === 'canonical') {
    status = 'confirmed';
  }

  let effortPct = numOrNull(raw.effort_pct);
  if (effortPct !== null && (effortPct < 0 || (quirks.zeroEffortIsNull && effortPct === 0))) {
    effortPct = null;
  } else if (effortPct !== null) {
    effortPct = round2(effortPct);
  }

  return {
    height: Math.trunc(height),
    hash_hex: typeof raw.hash_hex === 'string' ? raw.hash_hex : typeof raw.hash === 'string' ? raw.hash : '',
    reward_grains: numOrZero(raw.reward_grains),
    fee_grains: numOrZero(raw.fee_grains),
    timestamp: timestamp ? Math.trunc(timestamp) : null,
    status,
    settled: Boolean(raw.settled ?? status === 'confirmed'),
    effort_pct: effortPct
  };
}

/**
 * Normalize a payout record strictly to aggregate metrics (zero addresses/recipients).
 */
export function normalizePayout(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const txid = typeof raw.txid_hex === 'string' ? raw.txid_hex : typeof raw.txid === 'string' ? raw.txid : '';
  return {
    id: raw.id ?? txid ?? null,
    txid_hex: txid,
    total_grains: numOrZero(raw.total_grains ?? raw.amount_grains),
    fee_paid_grains: numOrZero(raw.fee_paid_grains ?? raw.fee_grains),
    recipient_count: Math.max(0, Math.trunc(numOrZero(raw.recipient_count ?? raw.recipients_count))),
    timestamp: numOrNull(raw.timestamp) ? Math.trunc(Number(raw.timestamp)) : null
  };
}

/**
 * Normalize heterogeneous pool history payloads into a uniform sorted array:
 * `[{ timestamp, hashrate_hps, workers, network_hashrate_hps }]`.
 *
 * Handles:
 * 1. `scruple-pool` `/api/v1/history` object `{ history_24h: [...], avg_effort_pct }`
 * 2. `scruple-eu` `/api/v1/history` flat array `[{ timestamp, pool_hps, network_hps, workers, miners }]`
 * 3. Fallback `stats.hashrate_history` array `[{ timestamp, hashrate_hps, active_workers, network_hashrate_hps }]`
 */
export function normalizeHistory(historyPayload, statsPayload = null, quirks = {}) {
  let rawPoints = [];
  let avgEffortPct = null;

  if (historyPayload && typeof historyPayload === 'object') {
    if (Array.isArray(historyPayload)) {
      rawPoints = historyPayload;
    } else {
      avgEffortPct = numOrNull(historyPayload.avg_effort_pct);
      if (Array.isArray(historyPayload.history_24h) && historyPayload.history_24h.length > 0) {
        rawPoints = historyPayload.history_24h;
      } else if (Array.isArray(historyPayload.history_7d) && historyPayload.history_7d.length > 0) {
        rawPoints = historyPayload.history_7d;
      } else if (Array.isArray(historyPayload.history) && historyPayload.history.length > 0) {
        rawPoints = historyPayload.history;
      }
    }
  }

  if (rawPoints.length === 0 && Array.isArray(statsPayload?.hashrate_history)) {
    rawPoints = statsPayload.hashrate_history;
  }

  const byTs = new Map();
  for (const pt of rawPoints) {
    if (!pt || typeof pt !== 'object') continue;
    let ts = numOrNull(pt.timestamp ?? pt.t ?? pt.time);
    if (ts === null || ts <= 0) continue;
    // Normalize ms timestamps to unix seconds if needed
    if (ts > 1e12) ts = Math.floor(ts / 1000);
    ts = Math.trunc(ts);

    const hps = numOrNull(pt.hashrate_hps ?? pt.pool_hps ?? pt.hps);
    if (hps === null || hps < 0) continue;

    const workers = numOrNull(pt.active_workers ?? pt.workers);
    const netHps = numOrNull(pt.network_hashrate_hps ?? pt.network_hps);

    byTs.set(ts, {
      timestamp: ts,
      hashrate_hps: Math.round(hps),
      workers: workers !== null ? Math.max(0, Math.trunc(workers)) : null,
      network_hashrate_hps: netHps !== null ? Math.round(netHps) : null
    });
  }

  const points = Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);

  // Some pool implementations (e.g. Argonpool) omit historical worker counts and emit 0 on every point.
  // Normalize those bogus all-zero series to `null` so charts don't plot a misleading flat 0 line.
  const nonNullWorkers = points.filter((p) => p.workers !== null);
  const liveWorkers = numOrNull(statsPayload?.active_workers) ?? 0;
  if (
    nonNullWorkers.length > 0 &&
    nonNullWorkers.every((p) => p.workers === 0) &&
    (quirks.zeroWorkersHistoryIsNull || (points.length >= 3 && liveWorkers > 0))
  ) {
    for (const p of points) {
      p.workers = null;
    }
  }

  // If quirks.zeroEffortIsNull and avgEffortPct is 0, treat as null
  if (avgEffortPct !== null && (avgEffortPct < 0 || (quirks.zeroEffortIsNull && avgEffortPct === 0))) {
    avgEffortPct = null;
  } else if (avgEffortPct !== null) {
    avgEffortPct = round2(avgEffortPct);
  }

  return { points, avg_effort_pct: avgEffortPct };
}

/**
 * Redact and normalize client_agents list (aggregate software strings only; zero addresses).
 */
export function sanitizeClientAgents(rawAgents) {
  if (!Array.isArray(rawAgents)) return [];
  const out = [];
  for (const item of rawAgents) {
    if (!item || typeof item !== 'object') continue;
    const rawName = String(item.agent ?? item.name ?? item.user_agent ?? '').trim();
    if (!rawName) continue;
    // Never allow anything resembling a Scruple address through even if misconfigured upstream
    if (/(?:^|\b)(?:t|d)?xsl[12](?::[0-9a-f]{16,}|[0-9a-z]{20,})/i.test(rawName)) {
      continue;
    }
    out.push({
      agent: rawName.slice(0, 80),
      workers: Math.max(0, Math.trunc(numOrZero(item.workers ?? item.count))),
      hashrate_hps: numOrNull(item.hashrate_hps) !== null ? Math.round(Number(item.hashrate_hps)) : null
    });
  }
  return out.sort((a, b) => b.workers - a.workers);
}

/**
 * Strictly redact any raw stats object into an aggregate-only stats summary.
 * Explicitly omits `top_miners`, `active_worker_list`, `miners`, `payout_addresses`, `high_scores`, etc.
 */
export function normalizePoolStats(statsPayload, blocks = [], avgEffortPct = null, quirks = {}) {
  const latestBlock = blocks.length > 0 ? blocks[0] : null;

  // Derive avg effort from blocks if history endpoint didn't provide it
  let computedAvgEffort = avgEffortPct;
  if (computedAvgEffort === null && blocks.length > 0) {
    const validEfforts = blocks
      .map((b) => b.effort_pct)
      .filter((e) => typeof e === 'number' && Number.isFinite(e) && e > 0);
    if (validEfforts.length > 0) {
      computedAvgEffort = round2(
        validEfforts.reduce((sum, e) => sum + e, 0) / validEfforts.length
      );
    }
  }

  let currentEffort = numOrNull(statsPayload?.current_effort_pct);
  if (currentEffort !== null && currentEffort < 0) currentEffort = null;
  else if (currentEffort !== null) currentEffort = round2(currentEffort);

  const etaSecs = numOrNull(statsPayload?.expected_block_eta_secs);

  return {
    height: numOrNull(statsPayload?.height) !== null ? Math.trunc(Number(statsPayload.height)) : null,
    hashrate_hps: Math.max(0, Math.round(numOrZero(statsPayload?.pool_hashrate_hps))),
    hashrate_1h_hps: Math.max(
      0,
      Math.round(numOrZero(statsPayload?.pool_hashrate_1h_hps ?? statsPayload?.pool_hashrate_hps))
    ),
    network_share_pct: round2(Math.max(0, numOrZero(statsPayload?.pool_network_share_pct))),
    miners: Math.max(0, Math.trunc(numOrZero(statsPayload?.unique_miners_connected))),
    workers: Math.max(0, Math.trunc(numOrZero(statsPayload?.active_workers))),
    blocks_found: Math.max(0, Math.trunc(numOrZero(statsPayload?.blocks_found))),
    blocks_confirmed: Math.max(0, Math.trunc(numOrZero(statsPayload?.blocks_confirmed))),
    immature_blocks: numOrNull(statsPayload?.immature_blocks) !== null
      ? Math.max(0, Math.trunc(Number(statsPayload.immature_blocks)))
      : null,
    last_block_height: latestBlock?.height ?? null,
    last_block_at: latestBlock?.timestamp ?? null,
    current_effort_pct: currentEffort,
    avg_effort_pct: computedAvgEffort,
    expected_block_eta_secs: etaSecs !== null && etaSecs > 0 ? Math.round(etaSecs) : null,
    uptime_secs: Math.max(0, Math.trunc(numOrZero(statsPayload?.uptime_secs))),
    total_paid_grains: Math.max(0, Math.trunc(numOrZero(statsPayload?.total_paid_grains))),
    round_shares: numOrNull(statsPayload?.pool_round_shares ?? statsPayload?.round_shares),
    quirks_applied: quirks.canonicalStatus || quirks.zeroEffortIsNull || quirks.historyUnsupported
      ? true
      : undefined
  };
}

/**
 * Poll a single pool's REST endpoints and update its state entry.
 */
async function pollSinglePool(config) {
  const prev = poolState.get(config.id) ?? {
    stats: null,
    blocks: [],
    payouts: [],
    history: [],
    clientAgents: [],
    avgEffortPct: null,
    lastOkAt: 0,
    latencyMs: null,
    failures: 0,
    error: null,
    ringHistory: []
  };

  const base = config.api_base_url.replace(/\/+$/, '');
  const nowSecs = Math.floor(Date.now() / 1000);

  const statsPromise = fetchPoolJson(`${base}/api/v1/stats`);
  const blocksPromise = fetchPoolJson(`${base}/api/v1/blocks`);
  const payoutsPromise = fetchPoolJson(`${base}/api/v1/payouts`);
  const historyPromise = config.quirks?.historyUnsupported
    ? Promise.resolve(null)
    : fetchPoolJson(`${base}/api/v1/history`).catch(() => null);

  const [statsRes, blocksRes, payoutsRes, historyRes] = await Promise.allSettled([
    statsPromise,
    blocksPromise,
    payoutsPromise,
    historyPromise
  ]);

  if (statsRes.status === 'fulfilled') {
    const { data: statsData, latencyMs } = statsRes.value;
    const rawBlocks =
      blocksRes.status === 'fulfilled' && Array.isArray(blocksRes.value?.data)
        ? blocksRes.value.data
        : null;
    const rawPayouts =
      payoutsRes.status === 'fulfilled' && Array.isArray(payoutsRes.value?.data)
        ? payoutsRes.value.data
        : null;
    const rawHistory =
      historyRes.status === 'fulfilled' && historyRes.value ? historyRes.value.data : null;

    const blocks = rawBlocks
      ? rawBlocks.map((b) => normalizeBlock(b, config.quirks)).filter(Boolean)
      : prev.blocks;

    const payouts = rawPayouts
      ? rawPayouts.map((p) => normalizePayout(p)).filter(Boolean)
      : prev.payouts;

    const normHist = normalizeHistory(rawHistory, statsData, config.quirks);
    const clientAgents = sanitizeClientAgents(statsData?.client_agents);

    // Append current reading to rolling ring buffer
    const ringHistory = prev.ringHistory.slice();
    const curHps = Math.max(0, Math.round(numOrZero(statsData?.pool_hashrate_hps)));
    const curWorkers = Math.max(0, Math.trunc(numOrZero(statsData?.active_workers)));
    ringHistory.push({
      timestamp: nowSecs,
      hashrate_hps: curHps,
      workers: curWorkers,
      network_hashrate_hps: numOrNull(statsData?.network_hashrate_hps)
    });
    if (ringHistory.length > MAX_POOL_RING_HISTORY) {
      ringHistory.splice(0, ringHistory.length - MAX_POOL_RING_HISTORY);
    }

    const mergedHistory = normHist.points.length > 0 ? normHist.points : ringHistory;

    const next = {
      stats: statsData,
      blocks,
      payouts,
      history: mergedHistory,
      clientAgents,
      avgEffortPct: normHist.avg_effort_pct,
      lastOkAt: nowSecs,
      latencyMs,
      failures: 0,
      error: null,
      ringHistory
    };
    poolState.set(config.id, next);
    return { config, state: next, fresh: true };
  }

  // Stats fetch failed — keep last known good state for transient errors
  const failures = prev.failures + 1;
  const errMsg = statsRes.reason?.message ?? 'Request failed';
  const next = {
    ...prev,
    failures,
    error: errMsg
  };
  poolState.set(config.id, next);
  return { config, state: next, fresh: false };
}

/**
 * Pick best available pool telemetry hint for network fallback (e.g. RandomX epoch).
 */
function pickPoolNetworkHint(pollResults) {
  let best = null;
  for (const r of pollResults) {
    const s = r.state?.stats;
    if (!s || r.state.failures >= OFFLINE_FAILURE_THRESHOLD) continue;
    if (s.randomx_epoch !== undefined && s.network_target_bits) {
      if (!best || Number(s.height) > Number(best.height)) {
        best = s;
      }
    }
  }
  if (!best) {
    for (const r of pollResults) {
      const s = r.state?.stats;
      if (s && (!best || Number(s.height) > Number(best.height))) {
        best = s;
      }
    }
  }
  return best;
}

/**
 * Build the complete normalized snapshot from current pool states & network stats.
 */
async function performPoll() {
  const nowSecs = Math.floor(Date.now() / 1000);

  // Poll all registered pools in parallel
  const pollResults = await Promise.all(POOL_REGISTRY.map((cfg) => pollSinglePool(cfg)));
  const poolHint = pickPoolNetworkHint(pollResults);
  const networkStats = await fetchNetworkStats(poolHint);

  // Count pools per region for geographic diversity scoring
  const regionCounts = {};
  for (const cfg of POOL_REGISTRY) {
    for (const reg of cfg.regions) {
      regionCounts[reg] = (regionCounts[reg] ?? 0) + 1;
    }
  }

  // First pass: assemble normalized pools with raw stats
  const prelimPools = pollResults.map(({ config, state }) => {
    const hasEverSucceeded = state.lastOkAt > 0 && state.stats !== null;
    const isOnline = hasEverSucceeded && state.failures < OFFLINE_FAILURE_THRESHOLD;
    const isStale = hasEverSucceeded && state.failures > 0 && isOnline;

    const feeBps = numOrNull(state.stats?.fee_bps) ?? config.fallback_fee_bps;
    const minPayoutGrains =
      numOrNull(state.stats?.min_payout_grains) ?? config.fallback_min_payout_grains;
    const coinbaseMaturity =
      numOrNull(state.stats?.coinbase_maturity) ?? networkStats.coinbase_maturity ?? 24;

    const stats = hasEverSucceeded
      ? normalizePoolStats(state.stats, state.blocks, state.avgEffortPct, config.quirks)
      : {
          height: null,
          hashrate_hps: 0,
          hashrate_1h_hps: 0,
          network_share_pct: 0,
          miners: 0,
          workers: 0,
          blocks_found: 0,
          blocks_confirmed: 0,
          immature_blocks: null,
          last_block_height: null,
          last_block_at: null,
          current_effort_pct: null,
          avg_effort_pct: null,
          expected_block_eta_secs: null,
          uptime_secs: 0,
          total_paid_grains: 0,
          round_shares: null
        };

    // Strip internal quirks helper field from stats
    delete stats.quirks_applied;

    return {
      id: config.id,
      name: config.name,
      network: config.network,
      protocol: config.protocol,
      website: config.website,
      ws_url: config.ws_url,
      api_base_url: config.api_base_url,
      tls: config.tls,
      stratum_tcp: config.stratum_tcp,
      regions: config.regions,
      region_label: config.region_label,
      payout_scheme: config.payout_scheme,
      software: config.software,
      software_url: config.software_url ?? null,
      privacy_mode: config.privacy_mode,
      color: config.color,
      notes: config.notes,
      fee_bps: Math.trunc(feeBps),
      fee_pct: round2(feeBps / 100),
      min_payout_grains: Math.trunc(minPayoutGrains),
      min_payout_xsl: Number((minPayoutGrains / GRAINS_PER_XSL).toFixed(8)),
      coinbase_maturity: Math.trunc(coinbaseMaturity),
      status: isOnline ? 'online' : 'offline',
      stale: isStale,
      api_latency_ms: state.latencyMs,
      last_polled_at: state.lastOkAt || nowSecs,
      stats,
      // 1:1 match with `scruple-gui` `SavedPoolEntry` struct (`{ name, url, worker, custom_address }`)
      gui_profile: {
        name: config.name,
        url: config.ws_url,
        worker: 'desktop',
        custom_address: ''
      }
    };
  });

  // Compute authoritative network-wide decentralization metrics
  const decentralization = computeDecentralization(prelimPools, networkStats);
  const effectiveNetworkHps = Math.max(
    networkStats.network_hashrate_hps || 0,
    decentralization.tracked_hashrate_hps || 0
  );

  // Second pass: attach authoritative network_share_pct and decentralization score to each pool
  const pools = prelimPools.map((pool) => {
    const sharePct =
      pool.status === 'online' && effectiveNetworkHps > 0
        ? round2((pool.stats.hashrate_hps / effectiveNetworkHps) * 100)
        : 0;
    const updatedStats = {
      ...pool.stats,
      network_share_pct: sharePct
    };
    const poolWithShare = { ...pool, stats: updatedStats };
    const decScore = scorePoolDecentralization(poolWithShare, {
      networkTipHeight: networkStats.height,
      effectiveNetworkHps,
      regionCounts
    });
    return {
      ...poolWithShare,
      decentralization: {
        recommended: decScore.recommended,
        score: decScore.score,
        synced: decScore.synced,
        height_lag: decScore.height_lag,
        reasons: decScore.reasons,
        caution_reasons: decScore.caution_reasons
      }
    };
  });

  // Default order: online first, then by hashrate descending
  pools.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
    return (b.stats.hashrate_hps || 0) - (a.stats.hashrate_hps || 0);
  });

  const totalMiners = pools.reduce((sum, p) => sum + (p.status === 'online' ? p.stats.miners : 0), 0);
  const totalWorkers = pools.reduce((sum, p) => sum + (p.status === 'online' ? p.stats.workers : 0), 0);

  // Append to rolling network history ring buffer
  networkHistoryRing.push({
    timestamp: nowSecs,
    network_hashrate_hps: networkStats.network_hashrate_hps,
    tracked_hashrate_hps: decentralization.tracked_hashrate_hps,
    solo_unknown_hashrate_hps: decentralization.solo_unknown_hashrate_hps,
    top1_share_pct: decentralization.top1_share_pct,
    hhi_network: decentralization.hhi_network,
    active_miners: totalMiners,
    active_workers: totalWorkers
  });
  if (networkHistoryRing.length > MAX_NETWORK_HISTORY) {
    networkHistoryRing.splice(0, networkHistoryRing.length - MAX_NETWORK_HISTORY);
  }

  // Also synthesize a 24h combined pool history from the pools' own 24h history points
  // so charts have rich historical context immediately on cold start!
  const poolHistories = pools.map((p) => ({
    id: p.id,
    points: poolState.get(p.id)?.history ?? []
  }));
  const combinedHistory = combinePoolHistories(poolHistories, networkStats, networkHistoryRing, nowSecs);

  const snapshot = {
    schema_version: '1.0',
    network: 'mainnet',
    updated_at: nowSecs,
    network_stats: networkStats,
    decentralization,
    summary: {
      total_pools: pools.length,
      online_pools: pools.filter((p) => p.status === 'online').length,
      recommended_pools: pools.filter((p) => p.decentralization.recommended).length,
      total_miners: totalMiners,
      total_workers: totalWorkers,
      tracked_hashrate_hps: decentralization.tracked_hashrate_hps,
      solo_unknown_hashrate_hps: decentralization.solo_unknown_hashrate_hps
    },
    pools,
    network_history: combinedHistory
  };

  cachedSnapshot = snapshot;
  lastPollCompletedAt = Date.now();
  return snapshot;
}

/**
 * Bucket pool histories into 15-minute intervals so the dashboard trend chart
 * has 24h of data even right after server boot, appended with live ring samples.
 *
 * Excludes the in-progress trailing 15-minute bucket (since only a subset of pools
 * may have ticked past the boundary; the live ring sample represents `nowSecs`)
 * and carries forward each pool's latest sample for up to 2 buckets (30 min)
 * to prevent transient bucket-edge cliff drops.
 */
export function combinePoolHistories(poolHistories = [], networkStats = {}, ring = [], nowSecs = Math.floor(Date.now() / 1000)) {
  const BUCKET_SECS = 900; // 15 min
  const CARRY_FORWARD_MAX_AGE_SECS = BUCKET_SECS * 2; // 30 min
  const currentBucketTs = Math.floor(nowSecs / BUCKET_SECS) * BUCKET_SECS;
  const cutoff = currentBucketTs - 86_400;

  /** @type {Map<number, { poolSamples: Map<string, number>, netSamples: number[], workers: Map<string, number> }>} */
  const buckets = new Map();

  for (const { id, points } of poolHistories) {
    if (!Array.isArray(points)) continue;
    for (const pt of points) {
      if (!pt || pt.timestamp < cutoff) continue;
      const b = Math.floor(pt.timestamp / BUCKET_SECS) * BUCKET_SECS;
      // Drop the incomplete current bucket; live ring samples cover currentBucketTs+
      if (b >= currentBucketTs) continue;
      let entry = buckets.get(b);
      if (!entry) {
        entry = { poolSamples: new Map(), netSamples: [], workers: new Map() };
        buckets.set(b, entry);
      }
      entry.poolSamples.set(id, pt.hashrate_hps);
      if (pt.workers !== null && pt.workers !== undefined) {
        entry.workers.set(id, pt.workers);
      }
      if (pt.network_hashrate_hps && pt.network_hashrate_hps > 0) {
        entry.netSamples.push(pt.network_hashrate_hps);
      }
    }
  }

  const out = [];
  const sortedBuckets = Array.from(buckets.keys()).sort((a, b) => a - b);

  /** @type {Map<string, { ts: number, hps: number }>} */
  const lastSeenHps = new Map();
  /** @type {Map<string, { ts: number, workers: number }>} */
  const lastSeenWorkers = new Map();

  for (const ts of sortedBuckets) {
    const entry = buckets.get(ts);
    for (const [id, hps] of entry.poolSamples.entries()) {
      lastSeenHps.set(id, { ts, hps });
    }
    for (const [id, w] of entry.workers.entries()) {
      lastSeenWorkers.set(id, { ts, workers: w });
    }

    let tracked = 0;
    for (const { ts: sampleTs, hps } of lastSeenHps.values()) {
      if (ts - sampleTs <= CARRY_FORWARD_MAX_AGE_SECS) {
        tracked += hps;
      }
    }

    let workers = 0;
    for (const { ts: sampleTs, workers: w } of lastSeenWorkers.values()) {
      if (ts - sampleTs <= CARRY_FORWARD_MAX_AGE_SECS) {
        workers += w;
      }
    }

    const netHps =
      entry.netSamples.length > 0
        ? Math.round(entry.netSamples.reduce((s, n) => s + n, 0) / entry.netSamples.length)
        : Math.max(networkStats.network_hashrate_hps || 0, tracked);
    const effectiveNet = Math.max(netHps, tracked);
    out.push({
      timestamp: ts,
      network_hashrate_hps: effectiveNet,
      tracked_hashrate_hps: Math.round(tracked),
      solo_unknown_hashrate_hps: Math.max(0, Math.round(effectiveNet - tracked)),
      active_workers: workers
    });
  }

  // Always include the latest live ring samples
  const lastBucketTs = out.length > 0 ? out[out.length - 1].timestamp : 0;
  for (const sample of ring) {
    if (sample.timestamp > lastBucketTs) {
      out.push({
        timestamp: sample.timestamp,
        network_hashrate_hps: sample.network_hashrate_hps,
        tracked_hashrate_hps: sample.tracked_hashrate_hps,
        solo_unknown_hashrate_hps: sample.solo_unknown_hashrate_hps,
        active_workers: sample.active_workers
      });
    }
  }

  return out;
}

/**
 * Get the latest snapshot using stale-while-revalidate 30s TTL caching.
 */
export async function getSnapshot({ force = false } = {}) {
  const now = Date.now();
  const isFresh = cachedSnapshot && now - lastPollCompletedAt < CACHE_TTL_MS;

  if (!force && isFresh) {
    return cachedSnapshot;
  }

  if (!force && cachedSnapshot) {
    // Stale-while-revalidate: trigger background refresh if none in flight, return cached immediately
    if (!inflightPoll) {
      inflightPoll = performPoll().finally(() => {
        inflightPoll = null;
      });
    }
    return cachedSnapshot;
  }

  // Cold start or forced refresh: wait for in-flight poll
  if (!inflightPoll) {
    inflightPoll = performPoll().finally(() => {
      inflightPoll = null;
    });
  }
  return await inflightPoll;
}

/**
 * Filter and sort pools according to query parameters.
 */
export function filterAndSortPools(pools = [], opts = {}) {
  let list = Array.isArray(pools) ? pools.slice() : [];

  if (opts.network) {
    const net = String(opts.network).trim().toLowerCase();
    list = list.filter((p) => p.network.toLowerCase() === net);
  }

  if (opts.status) {
    const status = String(opts.status).trim().toLowerCase();
    list = list.filter((p) => p.status.toLowerCase() === status);
  }

  if (opts.recommended === true || opts.recommended === 'true' || opts.recommended === '1') {
    list = list.filter((p) => p.decentralization?.recommended === true);
  }

  if (opts.tls === true || opts.tls === 'true' || opts.tls === '1') {
    list = list.filter((p) => p.tls === true);
  }

  if (opts.region && String(opts.region).trim().toLowerCase() !== 'any') {
    const region = String(opts.region).trim().toUpperCase();
    list = list.filter(
      (p) =>
        Array.isArray(p.regions) &&
        p.regions.some((r) => r.toUpperCase() === region)
    );
  }

  if (opts.max_fee_pct !== undefined && opts.max_fee_pct !== null && opts.max_fee_pct !== '') {
    const maxFee = Number(opts.max_fee_pct);
    if (Number.isFinite(maxFee) && maxFee >= 0) {
      list = list.filter((p) => Number(p.fee_pct) <= maxFee + 1e-9);
    }
  }

  if (opts.q && String(opts.q).trim()) {
    const q = String(opts.q).trim().toLowerCase();
    list = list.filter((p) =>
      [p.id, p.name, p.region_label, p.software, p.ws_url, p.payout_scheme, ...(p.regions ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  const sortKey = String(opts.sort ?? '').trim().toLowerCase();
  if (sortKey) {
    list.sort((a, b) => {
      // Keep online pools ahead of offline pools
      if (a.status !== b.status) return a.status === 'online' ? -1 : 1;

      switch (sortKey) {
        case 'decentralization':
          return (
            (b.decentralization?.score ?? 0) - (a.decentralization?.score ?? 0) ||
            (a.stats?.network_share_pct ?? 0) - (b.stats?.network_share_pct ?? 0)
          );
        case 'hashrate':
        case 'share':
          return (b.stats?.hashrate_hps ?? 0) - (a.stats?.hashrate_hps ?? 0);
        case 'fee':
          return (
            (a.fee_bps ?? 9999) - (b.fee_bps ?? 9999) ||
            (b.decentralization?.score ?? 0) - (a.decentralization?.score ?? 0)
          );
        case 'miners':
          return (
            (b.stats?.miners ?? 0) - (a.stats?.miners ?? 0) ||
            (b.stats?.workers ?? 0) - (a.stats?.workers ?? 0)
          );
        case 'min_payout':
          return (
            (a.min_payout_grains ?? Number.MAX_SAFE_INTEGER) -
            (b.min_payout_grains ?? Number.MAX_SAFE_INTEGER)
          );
        default:
          return (b.stats?.hashrate_hps ?? 0) - (a.stats?.hashrate_hps ?? 0);
      }
    });
  }

  return list;
}

/**
 * Get detailed data for a single pool by ID, including 24h history, recent blocks,
 * recent aggregate payouts, and client agents. Returns `null` if unknown.
 */
export async function getPoolDetail(id) {
  const cfg = getPoolConfig(id);
  if (!cfg) return null;

  const snapshot = await getSnapshot();
  const pool = snapshot.pools.find((p) => p.id === cfg.id);
  if (!pool) return null;

  const state = poolState.get(cfg.id);

  return {
    schema_version: snapshot.schema_version,
    network: snapshot.network,
    updated_at: snapshot.updated_at,
    pool,
    hashrate_history: state?.history ?? [],
    recent_blocks: (state?.blocks ?? []).slice(0, 20),
    recent_payouts: (state?.payouts ?? []).slice(0, 10),
    client_agents: state?.clientAgents ?? [],
    network_stats: snapshot.network_stats,
    decentralization: snapshot.decentralization
  };
}

/**
 * Get recommended pools and an inverse-share-weighted `suggested_pool` for
 * automated CLI/GUI pool selection (`scruple mine --pool auto`).
 */
export async function getRecommended({
  region = '',
  limit = 3,
  strategy = 'decentralization'
} = {}) {
  const snapshot = await getSnapshot();
  const parsedLimit = Math.max(1, Math.min(20, Number.parseInt(String(limit), 10) || 3));
  const cleanRegion = String(region || '').trim().toUpperCase();
  const cleanStrategy = String(strategy || 'decentralization').trim().toLowerCase();

  let candidates = snapshot.pools.filter((p) => p.decentralization?.recommended === true);
  let regionMatched = false;

  if (cleanRegion && cleanRegion !== 'ANY') {
    const exact = candidates.filter((p) => p.regions.includes(cleanRegion));
    const withGlobal =
      exact.length > 0
        ? exact
        : candidates.filter((p) => p.regions.includes(cleanRegion) || p.regions.includes('GLOBAL'));
    if (withGlobal.length > 0) {
      candidates = withGlobal;
      regionMatched = true;
    }
  }

  const ranked = candidates.slice().sort((a, b) => {
    switch (cleanStrategy) {
      case 'lowest_fee':
        return (
          (a.fee_bps ?? 9999) - (b.fee_bps ?? 9999) ||
          (b.decentralization?.score ?? 0) - (a.decentralization?.score ?? 0)
        );
      case 'lowest_payout':
        return (
          (a.min_payout_grains ?? Number.MAX_SAFE_INTEGER) -
            (b.min_payout_grains ?? Number.MAX_SAFE_INTEGER) ||
          (b.decentralization?.score ?? 0) - (a.decentralization?.score ?? 0)
        );
      case 'balanced': {
        const balScore = (p) =>
          (p.decentralization?.score ?? 0) * 0.6 +
          Math.max(0, 100 - (p.fee_bps ?? 100)) * 0.2 +
          (p.stats?.blocks_found > 0 ? 10 : 0) +
          (p.stats?.miners >= 5 ? 10 : 0);
        return balScore(b) - balScore(a);
      }
      case 'decentralization':
      default:
        return (
          (b.decentralization?.score ?? 0) - (a.decentralization?.score ?? 0) ||
          (a.stats?.network_share_pct ?? 0) - (b.stats?.network_share_pct ?? 0)
        );
    }
  });

  const top = ranked.slice(0, parsedLimit);
  // Inverse-share weighted pick across all eligible candidates so `--pool auto` spreads load
  const suggestedPool = pickWeightedPool(candidates);

  return {
    schema_version: snapshot.schema_version,
    network: snapshot.network,
    updated_at: snapshot.updated_at,
    strategy: cleanStrategy,
    region: cleanRegion || 'ANY',
    region_matched: cleanRegion && cleanRegion !== 'ANY' ? regionMatched : true,
    selection_method: 'inverse_share_weighted',
    suggested_pool: suggestedPool,
    pools: top,
    decentralization: snapshot.decentralization
  };
}

/**
 * Health summary for `/api/v1/health`.
 */
export async function getHealthStatus() {
  const snapshot = await getSnapshot();
  const nowSecs = Math.floor(Date.now() / 1000);
  const cacheAgeSecs = lastPollCompletedAt > 0 ? Math.max(0, Math.round((Date.now() - lastPollCompletedAt) / 1000)) : null;

  const poolsHealth = snapshot.pools.map((p) => {
    const st = poolState.get(p.id);
    return {
      id: p.id,
      status: p.status,
      stale: p.stale,
      api_latency_ms: p.api_latency_ms,
      last_polled_at: p.last_polled_at,
      consecutive_failures: st?.failures ?? 0,
      last_error: st?.error ?? null
    };
  });

  const onlineCount = poolsHealth.filter((p) => p.status === 'online').length;
  const overallStatus =
    onlineCount === poolsHealth.length
      ? 'ok'
      : onlineCount > 0
        ? 'degraded'
        : 'error';

  return {
    status: overallStatus,
    schema_version: snapshot.schema_version,
    network: snapshot.network,
    uptime_secs: Math.max(0, nowSecs - startedAt),
    updated_at: snapshot.updated_at,
    cache_age_secs: cacheAgeSecs,
    network_source: snapshot.network_stats.source,
    online_pools: onlineCount,
    total_pools: poolsHealth.length,
    pools: poolsHealth
  };
}
