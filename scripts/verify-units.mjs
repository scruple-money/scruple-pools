import assert from 'node:assert/strict';

import {
  GRAINS_PER_XSL,
  formatHashrate,
  formatXsl,
  formatXslPlain,
  formatBps,
  formatPct,
  formatDuration,
  formatEta,
  formatAge,
  formatNumber,
  formatSats,
  shortHash,
  buildCliCommand,
  buildSoloCommands,
  bitsToDifficultyHashes
} from '../src/lib/format.js';

import { POOL_REGISTRY, getPoolConfig } from '../src/lib/server/registry.js';
import {
  computeDecentralization,
  scorePoolDecentralization,
  pickWeightedPool,
  classifyHhi
} from '../src/lib/server/decentralization.js';
import {
  normalizeBlock,
  normalizePayout,
  normalizeHistory,
  normalizePoolStats,
  sanitizeClientAgents,
  filterAndSortPools,
  combinePoolHistories
} from '../src/lib/server/poller.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('Running scruple-pools unit tests...\n');

// ---------------------------------------------------------------------------
// 1. format.js tests
// ---------------------------------------------------------------------------
test('format.js: constants & basic number/hashrate/XSL formatters', () => {
  assert.equal(GRAINS_PER_XSL, 100_000_000);
  assert.equal(formatHashrate(0), '0 H/s');
  assert.equal(formatHashrate(8.5), '8.50 H/s');
  assert.equal(formatHashrate(420), '420 H/s');
  assert.equal(formatHashrate(16_600), '16.60 kH/s');
  assert.equal(formatHashrate(632_885), '632.9 kH/s');
  assert.equal(formatHashrate(2_180_000), '2.18 MH/s');
  assert.equal(formatHashrate(10_289_520), '10.29 MH/s');
  assert.equal(formatHashrate(null), '—');
  assert.equal(formatHashrate(-5), '—');

  assert.equal(formatXsl(100_000_000), '1 XSL');
  assert.equal(formatXsl(10_000_000), '0.1 XSL');
  assert.equal(formatXsl(1_000_000), '0.01 XSL');
  assert.equal(formatXsl(100_000), '0.001 XSL');
  assert.equal(formatXsl(100_000, 2), '0.001 XSL'); // preserves tiny non-zero amount
  assert.equal(formatXsl(5_785_610_898, 4), '57.8561 XSL');
  assert.equal(formatXsl(null), '—');

  assert.equal(formatXslPlain(2947, 2), '2,947 XSL');
  assert.equal(formatXslPlain(0.015, 4), '0.015 XSL');
  assert.equal(formatXslPlain(null), '—');

  assert.equal(formatBps(100), '1.00%');
  assert.equal(formatBps(99), '0.99%');
  assert.equal(formatBps(80), '0.80%');
  assert.equal(formatBps(null), '—');

  assert.equal(formatPct(21.24, 1), '21.2%');
  assert.equal(formatPct(6.15, 2), '6.15%');
  assert.equal(formatPct(null), '—');

  assert.equal(formatNumber(2947), '2,947');
  assert.equal(formatNumber(null), '—');
  assert.equal(formatSats(21012), '21,012 sats');
  assert.equal(shortHash('0123456789abcdef0123456789abcdef', 8, 6), '01234567…abcdef');
});

test('format.js: duration, ETA, age, CLI commands, and bitsToDifficultyHashes', () => {
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(4877), '1h 21m');
  assert.equal(formatDuration(90061), '1d 1h');
  assert.equal(formatEta(4877), '~1h 21m');
  assert.equal(formatEta(0), '—');
  assert.equal(formatAge(1000, 1_002_000), 'just now');
  assert.equal(formatAge(1000, 1_300_000), '5m ago');

  const cmd = buildCliCommand({
    wsUrl: 'wss://scruple.eu/ws',
    address: 'xsl1qtestaddress',
    worker: 'rig01',
    threads: 8,
    fullMem: true
  });
  assert.match(cmd, /scruple mine --network mainnet/);
  assert.match(cmd, /--pool wss:\/\/scruple\.eu\/ws/);
  assert.match(cmd, /--to xsl1qtestaddress/);
  assert.match(cmd, /--worker rig01/);
  assert.match(cmd, /--threads 8/);
  assert.match(cmd, /--full-mem/);

  const solo = buildSoloCommands({ threads: 4, fullMem: true });
  assert.equal(solo.nodeCommand, 'scruple node --network mainnet');
  assert.match(solo.mineCommand, /scruple mine --continuous --network mainnet/);
  assert.match(solo.mineCommand, /--threads 4/);
  assert.match(solo.mineCommand, /--full-mem/);

  // Exact Scruple mainnet nBits check (0x1d016431 -> ~3,086,856,135 hashes -> ~10.29 MH/s)
  const diff = bitsToDifficultyHashes('0x1d016431');
  assert.ok(diff > 3_086_000_000 && diff < 3_088_000_000, `Unexpected difficulty: ${diff}`);
  const impliedHps = diff / 300;
  assert.ok(impliedHps > 10_280_000 && impliedHps < 10_300_000, `Unexpected hps: ${impliedHps}`);
});

// ---------------------------------------------------------------------------
// 2. registry.js tests
// ---------------------------------------------------------------------------
test('registry.js: 11 verified mainnet pools with valid wss:// URLs and Argonpool quirks', () => {
  assert.equal(POOL_REGISTRY.length, 11);
  const expectedIds = ['mycelium', 'scruple-eu', 'argonpool', 'shaving-kiwi', 'grainsreaper', 'spool-99kb', 'scruplepool', 'grains-reaper', 'scruple-party', 'fiatjaf', 'nostr-scruple-pool'];
  for (const id of expectedIds) {
    const cfg = getPoolConfig(id);
    assert.ok(cfg, `Missing pool ${id}`);
    assert.equal(cfg.network, 'mainnet');
    assert.ok(cfg.ws_url.startsWith('wss://'), `${id} ws_url must use wss://`);
    assert.ok(cfg.api_base_url.startsWith('https://'), `${id} api_base_url must use https://`);
  }
  const argon = getPoolConfig('argonpool');
  assert.equal(argon.website, 'https://argonpool.com/xsl/');
  assert.equal(argon.api_base_url, 'https://pool.argonpool.com');
  assert.equal(argon.quirks.historyUnsupported, true);
  assert.equal(argon.quirks.canonicalStatus, true);
  assert.equal(argon.quirks.zeroEffortIsNull, true);
});

// ---------------------------------------------------------------------------
// 3. decentralization.js tests
// ---------------------------------------------------------------------------
function makePool(id, hps, overrides = {}) {
  return {
    id,
    name: overrides.name ?? id,
    status: overrides.status ?? 'online',
    tls: overrides.tls ?? true,
    fee_bps: overrides.fee_bps ?? 100,
    min_payout_grains: overrides.min_payout_grains ?? 1_000_000,
    regions: overrides.regions ?? ['US'],
    privacy_mode: overrides.privacy_mode ?? 'private',
    stats: {
      height: overrides.height ?? 3000,
      hashrate_hps: hps,
      network_share_pct: overrides.network_share_pct ?? 0,
      uptime_secs: overrides.uptime_secs ?? 100_000,
      miners: overrides.miners ?? 10,
      workers: overrides.workers ?? 20,
      blocks_found: overrides.blocks_found ?? 5
    }
  };
}

test('decentralization.js: <51% tracked pools (healthy Scruple mainnet scenario)', () => {
  const pools = [
    makePool('mycelium', 2_180_000),
    makePool('scruple-eu', 633_000, { regions: ['EU'] }),
    makePool('argonpool', 506_000),
    makePool('shaving-kiwi', 442_000, { regions: ['GLOBAL'] }),
    makePool('grainsreaper', 16_600),
    makePool('spool-99kb', 8_600)
  ];
  const dec = computeDecentralization(pools, { network_hashrate_hps: 10_289_520 });

  assert.equal(dec.tracked_pools_can_51pct, false);
  assert.equal(dec.nakamoto_network, null);
  assert.equal(dec.nakamoto_tracked_pools, 1); // mycelium alone is >51% of tracked pools
  assert.equal(dec.risk_level, 'healthy');
  assert.equal(dec.alerts.length, 0);
  assert.ok(dec.tracked_pool_share_pct > 35 && dec.tracked_pool_share_pct < 39);
  assert.ok(dec.solo_unknown_share_pct > 61 && dec.solo_unknown_share_pct < 65);
  assert.ok(dec.hhi_network < 1500, `Expected healthy hhi_network < 1500, got ${dec.hhi_network}`);
  assert.ok(dec.hhi_tracked_pools > dec.hhi_network);
  assert.equal(classifyHhi(dec.hhi_network), 'Healthy');
});

test('decentralization.js: >25% caution, >33% warning, top2 >=51% warning, >=45% critical', () => {
  // Caution: top1 = 27%
  const caution = computeDecentralization(
    [makePool('p1', 2_700_000), makePool('p2', 1_000_000)],
    { network_hashrate_hps: 10_000_000 }
  );
  assert.equal(caution.risk_level, 'caution');
  assert.ok(caution.alerts.some((a) => a.code === 'TOP1_CAUTION'));

  // Warning: top1 = 35%
  const warnTop1 = computeDecentralization(
    [makePool('p1', 3_500_000), makePool('p2', 2_000_000)],
    { network_hashrate_hps: 10_000_000 }
  );
  assert.equal(warnTop1.risk_level, 'warning');
  assert.equal(warnTop1.tracked_pools_can_51pct, true);
  assert.equal(warnTop1.nakamoto_network, 2);
  assert.ok(warnTop1.alerts.some((a) => a.code === 'TOP1_WARNING'));

  // Warning: top1 = 28%, top2 = 53%
  const warnTop2 = computeDecentralization(
    [makePool('p1', 2_800_000), makePool('p2', 2_500_000)],
    { network_hashrate_hps: 10_000_000 }
  );
  assert.equal(warnTop2.risk_level, 'warning');
  assert.equal(warnTop2.nakamoto_network, 2);
  assert.ok(warnTop2.alerts.some((a) => a.code === 'TOP2_MAJORITY'));

  // Critical: top1 = 48%
  const crit = computeDecentralization(
    [makePool('p1', 4_800_000), makePool('p2', 1_000_000)],
    { network_hashrate_hps: 10_000_000 }
  );
  assert.equal(crit.risk_level, 'critical');
  assert.ok(crit.alerts.some((a) => a.code === 'TOP1_CRITICAL'));
});

test('decentralization.js: per-pool recommendation scoring & inverse-share weighting', () => {
  const ctx = { networkTipHeight: 3000, effectiveNetworkHps: 10_000_000, regionCounts: { US: 4, EU: 1 } };

  const smallEu = scorePoolDecentralization(
    makePool('scruple-eu', 600_000, { regions: ['EU'], fee_bps: 80, privacy_mode: 'private' }),
    ctx
  );
  assert.equal(smallEu.recommended, true);
  assert.ok(smallEu.score >= 85, `Expected high score, got ${smallEu.score}`);

  const hugePool = scorePoolDecentralization(
    makePool('giant', 3_500_000, { regions: ['US'], fee_bps: 100 }),
    ctx
  );
  assert.equal(hugePool.recommended, false);
  assert.ok(hugePool.caution_reasons.length > 0);
  assert.ok(smallEu.score > hugePool.score);

  const laggingPool = scorePoolDecentralization(
    makePool('lagging', 200_000, { height: 2990 }),
    ctx
  );
  assert.equal(laggingPool.recommended, false);
  assert.equal(laggingPool.synced, false);

  const noTlsPool = scorePoolDecentralization(
    makePool('plain', 200_000, { tls: false }),
    ctx
  );
  assert.equal(noTlsPool.recommended, false);

  // Inverse-share weighting favors small pool over big pool
  const candidates = [
    { id: 'big', stats: { network_share_pct: 22 }, decentralization: { score: 75 } },
    { id: 'small', stats: { network_share_pct: 1 }, decentralization: { score: 92 } }
  ];
  let smallPicks = 0;
  for (let i = 0; i < 100; i += 1) {
    const picked = pickWeightedPool(candidates, () => i / 100);
    if (picked.id === 'small') smallPicks += 1;
  }
  assert.ok(smallPicks > 80, `Expected inverse-share weighting to favor small pool (>80%), got ${smallPicks}%`);
});

// ---------------------------------------------------------------------------
// 4. poller.js normalizers & privacy redaction tests
// ---------------------------------------------------------------------------
test('poller.js: Argonpool block normalization (canonical -> confirmed, 0.0 effort -> null)', () => {
  const argonQuirks = getPoolConfig('argonpool').quirks;
  const block = normalizeBlock(
    {
      height: 2945,
      hash_hex: 'a'.repeat(64),
      reward_grains: 100_000_000,
      fee_grains: 5000,
      timestamp: 1797260000,
      status: 'canonical',
      settled: true,
      effort_pct: 0.0,
      finder_address: 'xsl1p000000000000000000000000000000000000000000000000000000secret'
    },
    argonQuirks
  );

  assert.equal(block.status, 'confirmed');
  assert.equal(block.effort_pct, null);
  assert.equal(block.height, 2945);
  assert.equal('finder_address' in block, false);
  assert.equal(JSON.stringify(block).includes('xsl1'), false);

  // Non-Argonpool block preserves real effort_pct
  const normalBlock = normalizeBlock(
    {
      height: 2946,
      hash_hex: 'b'.repeat(64),
      reward_grains: 100_000_000,
      fee_grains: 0,
      timestamp: 1797260300,
      status: 'confirmed',
      settled: true,
      effort_pct: 64.274
    },
    {}
  );
  assert.equal(normalBlock.effort_pct, 64.27);
});

test('poller.js: heterogeneous history normalization (scruple-pool, scruple-eu flat array, fallback)', () => {
  // 1. scruple-pool nested history object
  const spHist = normalizeHistory({
    avg_effort_pct: 91.234,
    history_24h: [
      { timestamp: 1700000600, hashrate_hps: 2_100_000, active_workers: 300, network_hashrate_hps: 10_000_000 },
      { timestamp: 1700000000, hashrate_hps: 2_000_000, active_workers: 290, network_hashrate_hps: 9_900_000 }
    ]
  });
  assert.equal(spHist.avg_effort_pct, 91.23);
  assert.equal(spHist.points.length, 2);
  assert.equal(spHist.points[0].timestamp, 1700000000); // sorted ascending
  assert.equal(spHist.points[0].hashrate_hps, 2_000_000);

  // 2. scruple-eu flat array shape
  const euHist = normalizeHistory([
    { timestamp: 1700000000, pool_hps: 633_000, network_hps: 10_200_000, workers: 119, miners: 30 },
    { timestamp: 1700000300, pool_hps: 640_000, network_hps: 10_300_000, workers: 121, miners: 31 }
  ]);
  assert.equal(euHist.points.length, 2);
  assert.equal(euHist.points[0].hashrate_hps, 633_000);
  assert.equal(euHist.points[0].network_hashrate_hps, 10_200_000);
  assert.equal(euHist.points[0].workers, 119);

  // 3. Argonpool / GrainsReaper 404 fallback to stats.hashrate_history
  const fallbackHist = normalizeHistory(null, {
    active_workers: 39,
    hashrate_history: [
      { timestamp: 1700000000, hashrate_hps: 506_000, active_workers: 39 }
    ]
  });
  assert.equal(fallbackHist.points.length, 1);
  assert.equal(fallbackHist.points[0].hashrate_hps, 506_000);
  assert.equal(fallbackHist.points[0].workers, 39);

  // 4. Argonpool bogus all-zero worker history is normalized to null
  const argonQuirks = getPoolConfig('argonpool').quirks;
  const argonHist = normalizeHistory(
    null,
    {
      active_workers: 39,
      hashrate_history: [
        { timestamp: 1700000000, hashrate_hps: 500_000, active_workers: 0 },
        { timestamp: 1700000300, hashrate_hps: 510_000, active_workers: 0 },
        { timestamp: 1700000600, hashrate_hps: 505_000, active_workers: 0 }
      ]
    },
    argonQuirks
  );
  assert.equal(argonHist.points.length, 3);
  assert.ok(argonHist.points.every((p) => p.workers === null));
});

test('poller.js: combinePoolHistories excludes partial trailing bucket and prevents cliff drops', () => {
  const nowSecs = 1_700_001_000; // current 15m bucket starts at 1_700_000_100 (1700001000 - 1700001000%900)
  const currentBucket = Math.floor(nowSecs / 900) * 900;
  const prevBucket = currentBucket - 900;
  const prev2Bucket = currentBucket - 1800;

  const combined = combinePoolHistories(
    [
      {
        id: 'big-pool',
        points: [
          { timestamp: prev2Bucket + 60, hashrate_hps: 2_500_000, workers: 300, network_hashrate_hps: 10_000_000 },
          { timestamp: prevBucket + 60, hashrate_hps: 2_600_000, workers: 310, network_hashrate_hps: 10_000_000 }
        ]
      },
      {
        id: 'tiny-pool',
        points: [
          { timestamp: prev2Bucket + 60, hashrate_hps: 10_000, workers: 3, network_hashrate_hps: 10_000_000 },
          { timestamp: prevBucket + 60, hashrate_hps: 10_000, workers: 3, network_hashrate_hps: 10_000_000 },
          // Only tiny-pool ticked into the partial current bucket!
          { timestamp: currentBucket + 30, hashrate_hps: 8_000, workers: 2, network_hashrate_hps: 10_000_000 }
        ]
      }
    ],
    { network_hashrate_hps: 10_000_000 },
    [
      {
        timestamp: nowSecs,
        network_hashrate_hps: 10_000_000,
        tracked_hashrate_hps: 2_608_000,
        solo_unknown_hashrate_hps: 7_392_000,
        active_workers: 312
      }
    ],
    nowSecs
  );

  // Must NOT contain a cliff-drop point with tracked_hashrate_hps === 8_000
  assert.equal(combined.length, 3);
  assert.ok(combined.every((pt) => pt.tracked_hashrate_hps >= 2_500_000), `Cliff drop detected: ${JSON.stringify(combined)}`);
  assert.equal(combined[combined.length - 1].timestamp, nowSecs);
});

test('poller.js: strict privacy redaction (zero miner addresses pass through)', () => {
  const leakedAddrBech32 = 'xsl1pq8z9j2k3l4m5n6p7q8r9s0t1u2v3w4x5y6z7a8b9c0d1e2f3g4h5j6k7l8';
  const leakedAddrLegacy = 'xsl1:' + 'f'.repeat(64);

  const stats = normalizePoolStats({
    height: 2947,
    pool_hashrate_hps: 442_000,
    pool_hashrate_1h_hps: 440_000,
    unique_miners_connected: 16,
    active_workers: 147,
    blocks_found: 25,
    blocks_confirmed: 24,
    total_paid_grains: 2_400_000_000,
    top_miners: [{ address: leakedAddrBech32, hashrate_hps: 100_000 }],
    active_worker_list: [{ address: leakedAddrLegacy, worker: 'rig1' }],
    high_scores: [{ address: leakedAddrBech32, difficulty: 12345 }]
  });
  const statsJson = JSON.stringify(stats);
  assert.equal(statsJson.includes('xsl1'), false);
  assert.equal(statsJson.includes('top_miners'), false);
  assert.equal(statsJson.includes('active_worker_list'), false);

  const payout = normalizePayout({
    id: 42,
    txid_hex: 'c'.repeat(64),
    total_grains: 50_000_000,
    fee_paid_grains: 10_000,
    recipient_count: 5,
    timestamp: 1797260000,
    recipients: [{ address: leakedAddrBech32, grains: 10_000_000 }]
  });
  const payoutJson = JSON.stringify(payout);
  assert.equal(payoutJson.includes('xsl1'), false);
  assert.equal(payoutJson.includes('recipients'), false);
  assert.equal(payout.recipient_count, 5);

  const agents = sanitizeClientAgents([
    { agent: 'scruple-cli/0.9.1', workers: 12, hashrate_hps: 120_000 },
    { agent: leakedAddrBech32, workers: 1, hashrate_hps: 5_000 },
    { agent: leakedAddrLegacy, workers: 1, hashrate_hps: 5_000 }
  ]);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].agent, 'scruple-cli/0.9.1');
});

test('poller.js: filterAndSortPools supports region, recommended, fee, search, and sort', () => {
  const sample = [
    {
      id: 'a',
      name: 'Alpha Pool',
      network: 'mainnet',
      status: 'online',
      tls: true,
      regions: ['US'],
      region_label: 'US',
      software: 'scruple-pool',
      ws_url: 'wss://a/ws',
      payout_scheme: 'PPLNS',
      fee_bps: 100,
      fee_pct: 1.0,
      min_payout_grains: 10_000_000,
      stats: { hashrate_hps: 2_000_000, network_share_pct: 20, miners: 30, workers: 100 },
      decentralization: { recommended: true, score: 75 }
    },
    {
      id: 'b',
      name: 'Beta EU',
      network: 'mainnet',
      status: 'online',
      tls: true,
      regions: ['EU'],
      region_label: 'Europe',
      software: 'scruple-pool',
      ws_url: 'wss://b/ws',
      payout_scheme: 'PPLNS',
      fee_bps: 80,
      fee_pct: 0.8,
      min_payout_grains: 100_000,
      stats: { hashrate_hps: 500_000, network_share_pct: 5, miners: 15, workers: 40 },
      decentralization: { recommended: true, score: 95 }
    },
    {
      id: 'c',
      name: 'Giant Pool',
      network: 'mainnet',
      status: 'online',
      tls: true,
      regions: ['US'],
      region_label: 'US',
      software: 'scruple-pool',
      ws_url: 'wss://c/ws',
      payout_scheme: 'PPLNS',
      fee_bps: 120,
      fee_pct: 1.2,
      min_payout_grains: 1_000_000,
      stats: { hashrate_hps: 4_000_000, network_share_pct: 40, miners: 80, workers: 250 },
      decentralization: { recommended: false, score: 40 }
    }
  ];

  assert.deepEqual(
    filterAndSortPools(sample, { recommended: 'true', sort: 'decentralization' }).map((p) => p.id),
    ['b', 'a']
  );
  assert.deepEqual(
    filterAndSortPools(sample, { region: 'EU' }).map((p) => p.id),
    ['b']
  );
  assert.deepEqual(
    filterAndSortPools(sample, { max_fee_pct: '1.0', sort: 'fee' }).map((p) => p.id),
    ['b', 'a']
  );
  assert.deepEqual(
    filterAndSortPools(sample, { sort: 'min_payout' }).map((p) => p.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    filterAndSortPools(sample, { q: 'giant' }).map((p) => p.id),
    ['c']
  );
});

console.log(`\n${passed} unit test suites passed.`);
