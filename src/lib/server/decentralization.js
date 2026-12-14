/**
 * Pure decentralization analytics and pool recommendation scoring for Scruple.
 *
 * Key principle: never assume tracked pools equal 100% of network hashrate.
 * Solo / unknown hashrate is accounted for explicitly in network-wide shares,
 * Nakamoto coefficient, and HHI calculations.
 */

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Determine HHI concentration band (standard antitrust / decentralization bands).
 */
export function classifyHhi(hhi) {
  const n = Number(hhi);
  if (!Number.isFinite(n)) return 'Unknown';
  if (n < 1500) return 'Healthy';
  if (n < 2500) return 'Moderate';
  return 'Concentrated';
}

/**
 * Compute network-wide and tracked-pool decentralization metrics.
 *
 * @param {Array<object>} pools Normalized pool records with `id`, `name`, `status`, `stats.hashrate_hps`
 * @param {object} networkStats Authoritative network stats with `network_hashrate_hps`
 */
export function computeDecentralization(pools = [], networkStats = {}) {
  const activePools = (pools ?? [])
    .filter((p) => p && p.status === 'online' && Number(p.stats?.hashrate_hps) > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      hashrate_hps: Math.max(0, Number(p.stats.hashrate_hps) || 0)
    }))
    .sort((a, b) => b.hashrate_hps - a.hashrate_hps);

  const trackedHps = activePools.reduce((sum, p) => sum + p.hashrate_hps, 0);
  const reportedNetworkHps = Math.max(0, Number(networkStats?.network_hashrate_hps) || 0);
  // If instantaneous pool variance briefly exceeds difficulty-implied network hashrate,
  // use trackedHps as the floor so shares stay <= 100%.
  const effectiveNetworkHps = Math.max(reportedNetworkHps, trackedHps);

  const trackedSharePct =
    effectiveNetworkHps > 0 ? round1((trackedHps / effectiveNetworkHps) * 100) : 0;
  const soloUnknownHps = Math.max(0, effectiveNetworkHps - trackedHps);
  const soloUnknownSharePct =
    effectiveNetworkHps > 0 ? round1(Math.max(0, 100 - trackedSharePct)) : 0;

  const poolNetworkShares = activePools.map((p) => ({
    ...p,
    network_share_pct:
      effectiveNetworkHps > 0 ? (p.hashrate_hps / effectiveNetworkHps) * 100 : 0,
    tracked_share_pct: trackedHps > 0 ? (p.hashrate_hps / trackedHps) * 100 : 0
  }));

  const top1Share = round1(poolNetworkShares[0]?.network_share_pct ?? 0);
  const top2Share = round1(
    (poolNetworkShares[0]?.network_share_pct ?? 0) +
      (poolNetworkShares[1]?.network_share_pct ?? 0)
  );
  const top3Share = round1(
    (poolNetworkShares[0]?.network_share_pct ?? 0) +
      (poolNetworkShares[1]?.network_share_pct ?? 0) +
      (poolNetworkShares[2]?.network_share_pct ?? 0)
  );

  // HHI across the whole network, treating solo/unknown miners as distributed atomic entities (~0 share each)
  const hhiNetwork = Math.round(
    poolNetworkShares.reduce((sum, p) => sum + p.network_share_pct * p.network_share_pct, 0)
  );

  // HHI within tracked pools only (0 - 10,000)
  const hhiTrackedPools = Math.round(
    poolNetworkShares.reduce((sum, p) => sum + p.tracked_share_pct * p.tracked_share_pct, 0)
  );

  // Network-wide Nakamoto coefficient: min number of tracked pools required to exceed 51% of total network hashrate.
  // If all tracked pools combined are < 51% of the network, tracked_pools_can_51pct is false and nakamoto_network is null.
  let nakamotoNetwork = null;
  let trackedPoolsCan51Pct = false;
  if (effectiveNetworkHps > 0) {
    let cum = 0;
    for (let i = 0; i < poolNetworkShares.length; i += 1) {
      cum += poolNetworkShares[i].network_share_pct;
      if (cum >= 51) {
        nakamotoNetwork = i + 1;
        trackedPoolsCan51Pct = true;
        break;
      }
    }
  }

  // Tracked-pools Nakamoto coefficient: min number of tracked pools required to exceed 51% of tracked pool hashrate.
  let nakamotoTrackedPools = null;
  if (trackedHps > 0) {
    let cumTracked = 0;
    for (let i = 0; i < poolNetworkShares.length; i += 1) {
      cumTracked += poolNetworkShares[i].tracked_share_pct;
      if (cumTracked >= 51) {
        nakamotoTrackedPools = i + 1;
        break;
      }
    }
  }

  // Risk level thresholds
  let riskLevel = 'healthy';
  if (top1Share >= 45) {
    riskLevel = 'critical';
  } else if (top1Share >= 33 || top2Share >= 51) {
    riskLevel = 'warning';
  } else if (top1Share >= 25 || top2Share >= 45) {
    riskLevel = 'caution';
  }

  const largest = poolNetworkShares[0] ?? null;
  const alerts = [];

  if (top1Share >= 45 && largest) {
    alerts.push({
      level: 'critical',
      code: 'TOP1_CRITICAL',
      title: `${largest.name} controls ${top1Share}% of network hashrate`,
      message: `A single pool is dangerously close to 51% majority control. Switch miners to smaller recommended pools or solo mine immediately.`
    });
  } else if (top1Share >= 33 && largest) {
    alerts.push({
      level: 'warning',
      code: 'TOP1_WARNING',
      title: `${largest.name} exceeds 33% network share (${top1Share}%)`,
      message: `Concentrating over one-third of network hashrate in one pool increases selfish-mining and censorship risk. Consider migrating to a smaller pool.`
    });
  } else if (top1Share >= 25 && largest) {
    alerts.push({
      level: 'caution',
      code: 'TOP1_CAUTION',
      title: `${largest.name} is approaching warning territory (${top1Share}%)`,
      message: `To keep Scruple resilient, avoid adding new miners to pools above 25% of network hashrate.`
    });
  }

  if (top2Share >= 51 && top1Share < 45) {
    alerts.push({
      level: 'warning',
      code: 'TOP2_MAJORITY',
      title: `Top 2 pools combined control ${top2Share}% of network hashrate`,
      message: `Two pool operators together exceed 51% of total hashrate. Spread hashrate across smaller pools or solo nodes.`
    });
  } else if (top2Share >= 45 && top2Share < 51 && riskLevel !== 'critical') {
    alerts.push({
      level: 'caution',
      code: 'TOP2_CAUTION',
      title: `Top 2 pools combined control ${top2Share}% of network hashrate`,
      message: `Top two pools are approaching a combined majority. Smaller pools help widen Scruple's Nakamoto coefficient.`
    });
  }

  return {
    tracked_hashrate_hps: Math.round(trackedHps),
    tracked_pool_share_pct: trackedSharePct,
    solo_unknown_hashrate_hps: Math.round(soloUnknownHps),
    solo_unknown_share_pct: soloUnknownSharePct,
    top1_share_pct: top1Share,
    top2_share_pct: top2Share,
    top3_share_pct: top3Share,
    largest_pool_id: largest?.id ?? null,
    largest_pool_name: largest?.name ?? null,
    hhi: hhiNetwork,
    hhi_network: hhiNetwork,
    hhi_network_label: classifyHhi(hhiNetwork),
    hhi_tracked_pools: hhiTrackedPools,
    hhi_tracked_label: classifyHhi(hhiTrackedPools),
    hhi_methodology:
      'hhi_network sums squared pool shares of total network hashrate, treating solo/unknown hashrate as distributed atomic miners; hhi_tracked_pools measures concentration among tracked pools only (0-10,000).',
    nakamoto_coefficient: nakamotoNetwork,
    nakamoto_network: nakamotoNetwork,
    tracked_pools_can_51pct: trackedPoolsCan51Pct,
    nakamoto_tracked_pools: nakamotoTrackedPools,
    risk_level: riskLevel,
    alerts,
    online_pool_count: activePools.length,
    total_pool_count: (pools ?? []).length
  };
}

/**
 * Score an individual pool for decentralization health and miner recommendation.
 *
 * @param {object} pool Normalized pool object
 * @param {object} context `{ networkTipHeight, effectiveNetworkHps, regionCounts }`
 */
export function scorePoolDecentralization(pool, context = {}) {
  const { networkTipHeight = null, effectiveNetworkHps = 0, regionCounts = {} } = context;

  const isOnline = pool.status === 'online';
  const hasTls = pool.tls === true;
  const poolHeight = Number(pool.stats?.height);
  const tipHeight = Number(networkTipHeight);
  const heightLag =
    Number.isFinite(poolHeight) && poolHeight > 0 && Number.isFinite(tipHeight) && tipHeight > 0
      ? Math.abs(tipHeight - poolHeight)
      : 0;
  const isSynced = isOnline && heightLag <= 3;

  const rawHps = isOnline ? Math.max(0, Number(pool.stats?.hashrate_hps) || 0) : 0;
  const sharePct =
    effectiveNetworkHps > 0
      ? round2((rawHps / effectiveNetworkHps) * 100)
      : round2(Number(pool.stats?.network_share_pct) || 0);

  const recommended = isOnline && hasTls && isSynced && sharePct < 25;

  const reasons = [];
  const cautionReasons = [];

  if (!isOnline) {
    cautionReasons.push('Pool is currently offline or unreachable');
  } else if (!isSynced) {
    cautionReasons.push(`Pool tip lags network by ${heightLag} blocks`);
  } else {
    reasons.push('Online & synced');
  }

  if (hasTls) {
    reasons.push('TLS wss://');
  } else {
    cautionReasons.push('No TLS encryption (plaintext ws://)');
  }

  let score = isOnline ? 52 : 10;

  if (isOnline) {
    // Share impact (core decentralization factor)
    if (sharePct >= 45) {
      score -= 42;
      cautionReasons.push(`Controls ${round1(sharePct)}% of network hashrate (critical ≥45%)`);
    } else if (sharePct >= 33) {
      score -= 30;
      cautionReasons.push(`Controls ${round1(sharePct)}% of network hashrate (warning ≥33%)`);
    } else if (sharePct >= 25) {
      score -= 16;
      cautionReasons.push(`Controls ${round1(sharePct)}% of network hashrate (≥25% cap)`);
    } else if (sharePct < 5) {
      score += 26;
      reasons.push('Small pool (<5% network share)');
    } else if (sharePct < 15) {
      score += 22;
      reasons.push('<15% network share');
    } else {
      score += 12;
      reasons.push('<25% network share');
    }

    // TLS
    score += hasTls ? 8 : -20;

    // Synced
    if (!isSynced) {
      score -= 25;
    }

    // Fee bonus / penalty
    const feeBps = Number(pool.fee_bps);
    if (Number.isFinite(feeBps)) {
      if (feeBps <= 85) {
        score += 7;
        reasons.push(`Low fee (${(feeBps / 100).toFixed(2)}%)`);
      } else if (feeBps <= 95) {
        score += 5;
        reasons.push(`Low fee (${(feeBps / 100).toFixed(2)}%)`);
      } else if (feeBps <= 100) {
        score += 2;
      } else if (feeBps > 150) {
        score -= 6;
        cautionReasons.push(`High fee (${(feeBps / 100).toFixed(2)}%)`);
      }
    }

    // Privacy-by-default bonus
    if (pool.privacy_mode === 'private') {
      score += 4;
      reasons.push('Private-by-default stats');
    }

    // Geographic diversity bonus (regions with <= 2 pools)
    const primaryRegion = Array.isArray(pool.regions) && pool.regions[0] ? pool.regions[0] : null;
    if (primaryRegion && (regionCounts[primaryRegion] ?? 0) <= 2) {
      score += 5;
      reasons.push(`Geographic diversity (${primaryRegion})`);
    }

    // Uptime stability bonus
    const uptimeSecs = Number(pool.stats?.uptime_secs) || 0;
    if (uptimeSecs >= 86_400) {
      score += 3;
      reasons.push('24h+ uptime');
    } else if (uptimeSecs >= 3_600) {
      score += 1;
    }
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  return {
    recommended,
    score: clampedScore,
    synced: isSynced,
    height_lag: heightLag,
    network_share_pct: sharePct,
    reasons,
    caution_reasons: cautionReasons
  };
}

/**
 * Select one recommended pool using inverse-share weighting so automated
 * clients (e.g. `scruple mine --pool auto`) spread hashrate across healthy
 * smaller pools instead of centralizing on a single top-ranked pool.
 *
 * @param {Array<object>} pools Candidate pools (ideally pre-filtered to recommended)
 * @param {() => number} rng Random number generator in [0, 1)
 */
export function pickWeightedPool(pools = [], rng = Math.random) {
  if (!Array.isArray(pools) || pools.length === 0) return null;
  if (pools.length === 1) return pools[0];

  const weights = pools.map((pool) => {
    const share = Math.max(0, Number(pool.stats?.network_share_pct) || 0);
    const score = Math.max(10, Number(pool.decentralization?.score) || 50);
    // Inverse-share weight: smaller pools get higher weight, modulated by quality score
    return (1 / (share + 2)) * (score / 50);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) return pools[0];

  const target = Math.min(0.999999999, Math.max(0, rng())) * totalWeight;
  let acc = 0;
  for (let i = 0; i < pools.length; i += 1) {
    acc += weights[i];
    if (target <= acc) {
      return pools[i];
    }
  }
  return pools[pools.length - 1];
}
