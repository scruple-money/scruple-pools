/**
 * Authoritative registry of verified Scruple mainnet mining pools.
 * All listed pools speak `scruple-pool-v1` over TLS WebSocket (`wss://.../ws`).
 */

export const SOLO_SLICE_COLOR = '#646c85';

export const POOL_REGISTRY = [
  {
    id: 'mycelium',
    name: 'Mycelium Pool',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://pool.mycelium.social/',
    ws_url: 'wss://pool.mycelium.social/ws',
    api_base_url: 'https://pool.mycelium.social',
    tls: true,
    stratum_tcp: null,
    regions: ['US'],
    region_label: 'North America (St. Louis, US)',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool',
    privacy_mode: 'private',
    color: '#00ddff',
    notes: 'Community-operated scruple-pool instance with private-by-default stats.',
    fallback_fee_bps: 100,
    fallback_min_payout_grains: 1_000_000,
    quirks: {
      historyUnsupported: false,
      flatHistoryArray: false,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: false
    }
  },
  {
    id: 'scruple-eu',
    name: 'scruple.eu',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://scruple.eu/',
    ws_url: 'wss://scruple.eu/ws',
    api_base_url: 'https://scruple.eu',
    tls: true,
    stratum_tcp: null,
    regions: ['EU'],
    region_label: 'Europe (Dublin, IE)',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool (custom fork)',
    privacy_mode: 'private',
    color: '#78a47b',
    notes: 'European scruple-pool hosted in Dublin, Ireland with redacted miner stats.',
    fallback_fee_bps: 100,
    fallback_min_payout_grains: 10_000_000,
    quirks: {
      historyUnsupported: false,
      flatHistoryArray: true,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: false
    }
  },
  {
    id: 'argonpool',
    name: 'Argonpool',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://argonpool.com/xsl/',
    ws_url: 'wss://pool.argonpool.com/ws',
    api_base_url: 'https://pool.argonpool.com',
    tls: true,
    stratum_tcp: null,
    regions: ['US'],
    region_label: 'North America (Los Angeles, US)',
    payout_scheme: 'PPLNS',
    software: 'Argonpool (scruple-pool-v1)',
    privacy_mode: 'public',
    color: '#ff9f00',
    notes: 'Custom scruple-pool-v1 server with hourly PPLNS payouts.',
    fallback_fee_bps: 100,
    fallback_min_payout_grains: 1_000_000,
    quirks: {
      historyUnsupported: true,
      flatHistoryArray: false,
      canonicalStatus: true,
      zeroEffortIsNull: true,
      zeroWorkersHistoryIsNull: true,
      healthzUnsupported: true,
      cloudflare: false
    }
  },
  {
    id: 'shaving-kiwi',
    name: 'Shaving Kiwi Pool',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://pool.shaving.kiwi/',
    ws_url: 'wss://pool.shaving.kiwi/ws',
    api_base_url: 'https://pool.shaving.kiwi',
    tls: true,
    stratum_tcp: null,
    regions: ['GLOBAL'],
    region_label: 'Global (Cloudflare Edge)',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool',
    privacy_mode: 'public',
    color: '#9339f4',
    notes: 'Global Cloudflare-fronted scruple-pool with 0.99% fee.',
    fallback_fee_bps: 99,
    fallback_min_payout_grains: 10_000_000,
    quirks: {
      historyUnsupported: false,
      flatHistoryArray: false,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: true
    }
  },
  {
    id: 'grainsreaper',
    name: 'GrainsReaper',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://pool.grainsreaper.com/',
    ws_url: 'wss://pool.grainsreaper.com/ws',
    api_base_url: 'https://pool.grainsreaper.com',
    tls: true,
    stratum_tcp: null,
    regions: ['US'],
    region_label: 'North America (Kansas City, US)',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool',
    privacy_mode: 'public',
    color: '#4c8dff',
    notes: 'Small US pool with 0.90% fee and 0.001 XSL minimum payout.',
    fallback_fee_bps: 90,
    fallback_min_payout_grains: 100_000,
    quirks: {
      historyUnsupported: true,
      flatHistoryArray: false,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: false
    }
  },
  {
    id: 'spool-99kb',
    name: "Whoever's Scruple Pool",
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://spool.99kb.zip/',
    ws_url: 'wss://spool.99kb.zip/ws',
    api_base_url: 'https://spool.99kb.zip',
    tls: true,
    stratum_tcp: null,
    regions: ['US'],
    region_label: 'North America (New York, US)',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool',
    privacy_mode: 'private',
    color: '#83fd00',
    notes: 'Lowest-fee (0.80%) private-by-default community pool in New York.',
    fallback_fee_bps: 80,
    fallback_min_payout_grains: 2_000_000,
    quirks: {
      historyUnsupported: false,
      flatHistoryArray: false,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: false
    }
  },
  {
    id: 'nostr-scruple-pool',
    name: 'Nostr Scruple Pool',
    network: 'mainnet',
    protocol: 'scruple-pool-v1',
    website: 'https://xsl.nostrwat.ch',
    ws_url: 'wss://xsl.nostrwat.ch/ws',
    api_base_url: 'https://xsl.nostrwat.ch',
    tls: true,
    stratum_tcp: null,
    regions: ['EU'],
    region_label: 'Europe',
    payout_scheme: 'PPLNS',
    software: 'scruple-pool',
    privacy_mode: 'private',
    color: '#dd00ff',
    notes: 'Community-operated scruple-pool instance with private-by-default stats and TLS 1.3.',
    fallback_fee_bps: 100,
    fallback_min_payout_grains: 10_000_000,
    quirks: {
      historyUnsupported: false,
      flatHistoryArray: false,
      canonicalStatus: false,
      zeroEffortIsNull: false,
      healthzUnsupported: false,
      cloudflare: false
    }
  }
];

export function getPoolConfig(id) {
  const needle = String(id ?? '').trim().toLowerCase();
  return POOL_REGISTRY.find((p) => p.id === needle) ?? null;
}
