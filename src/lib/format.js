/**
 * Shared formatting, consensus math, and CLI command builders for pools.scruple.money.
 * Dependency-free and safe to import in both server and browser contexts.
 */

export const GRAINS_PER_XSL = 100_000_000;
const GRAINS_PER_XSL_BIGINT = 100_000_000n;
const U256_MAX = (1n << 256n) - 1n;

function groupDigits(value) {
  const s = String(value);
  const negative = s.startsWith('-');
  const digits = negative ? s.slice(1) : s;
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return (negative ? '-' : '') + out;
}

function asBigInt(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return BigInt(Math.trunc(value));
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    try {
      return BigInt(s);
    } catch {
      return null;
    }
  }
  return null;
}

/** Format a hash rate in H/s with SI prefixes. */
export function formatHashrate(hps) {
  if (hps === null || hps === undefined || hps === '') return '—';
  const n = Number(hps);
  if (!Number.isFinite(n) || n < 0) return '—';
  const units = ['', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];
  if (n < 1_000) {
    return `${n === 0 ? '0' : n < 10 ? n.toFixed(2) : n.toFixed(0)} H/s`;
  }
  let value = n;
  let index = 0;
  while (value >= 1_000 && index < units.length - 1) {
    value /= 1_000;
    index += 1;
  }
  const places = value >= 100 ? 1 : 2;
  return `${value.toFixed(places)} ${units[index]}H/s`;
}

/**
 * Format grains as XSL (1 XSL = 100,000,000 grains).
 * Keeps up to `decimals` fractional digits (trimming trailing zeros unless decimals === 0).
 */
export function formatXsl(grains, decimals = 4) {
  const value = asBigInt(grains);
  if (value === null) return '—';
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / GRAINS_PER_XSL_BIGINT;
  const frac = abs % GRAINS_PER_XSL_BIGINT;

  let out = groupDigits(whole);
  const clampedDecimals = Math.max(0, Math.min(8, Number.isInteger(decimals) ? decimals : 4));

  if (frac !== 0n && clampedDecimals > 0) {
    const raw = frac.toString().padStart(8, '0');
    let sliced = raw.slice(0, clampedDecimals).replace(/0+$/, '');
    // Preserve visibility of very small non-zero amounts (e.g. 0.001 XSL when decimals=2 would otherwise show 0)
    if (!sliced && whole === 0n) {
      sliced = raw.replace(/0+$/, '');
    }
    if (sliced) {
      out += `.${sliced}`;
    }
  }
  if (negative) out = `-${out}`;
  return `${out} XSL`;
}

/** Format a floating-point XSL value (already in XSL, not grains). */
export function formatXslPlain(xsl, decimals = 4) {
  if (xsl === null || xsl === undefined || xsl === '') return '—';
  const n = Number(xsl);
  if (!Number.isFinite(n)) return '—';
  const clampedDecimals = Math.max(0, Math.min(8, Number.isInteger(decimals) ? decimals : 4));
  const negative = n < 0;
  const abs = Math.abs(n);
  const fixed = abs.toFixed(clampedDecimals);
  const [whole, frac] = fixed.split('.');
  let out = groupDigits(whole);
  if (frac) {
    const trimmed = frac.replace(/0+$/, '');
    if (trimmed) out += `.${trimmed}`;
  }
  if (negative && out !== '0') out = `-${out}`;
  return `${out} XSL`;
}

/** Format basis points as percentage (e.g. 100 -> "1.00%", 90 -> "0.90%"). */
export function formatBps(bps) {
  if (bps === null || bps === undefined || bps === '') return '—';
  const n = Number(bps);
  if (!Number.isFinite(n) || n < 0) return '—';
  return `${(n / 100).toFixed(2)}%`;
}

/** Format a percentage number (e.g. 21.2 -> "21.2%"). */
export function formatPct(pct, decimals = 1) {
  if (pct === null || pct === undefined || pct === '') return '—';
  const n = Number(pct);
  if (!Number.isFinite(n)) return '—';
  const d = Math.max(0, Math.min(4, Number.isInteger(decimals) ? decimals : 1));
  return `${n.toFixed(d)}%`;
}

/** Format a duration in seconds as a compact span (e.g. "2d 4h", "1h 21m", "45s"). */
export function formatDuration(secs) {
  if (secs === null || secs === undefined || secs === '') return '—';
  const n = Number(secs);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1) return '<1s';
  const total = Math.round(n);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const remSecs = total % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours && parts.length < 2) parts.push(`${hours}h`);
  if (minutes && parts.length < 2) parts.push(`${minutes}m`);
  if (remSecs && parts.length < 2) parts.push(`${remSecs}s`);
  return parts.join(' ') || '0s';
}

/** Format an expected time-to-block / ETA in seconds. */
export function formatEta(secs) {
  if (secs === null || secs === undefined || secs === '') return '—';
  const n = Number(secs);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n > 365 * 86_400 * 10) return '>10y';
  if (n > 365 * 86_400) {
    const years = n / (365 * 86_400);
    return `~${years.toFixed(1)}y`;
  }
  return `~${formatDuration(n)}`;
}

/** Format a Unix timestamp (seconds) as a relative age string. */
export function formatAge(unixSecs, nowMs = Date.now()) {
  if (unixSecs === null || unixSecs === undefined || unixSecs === '') return '—';
  const ts = Number(unixSecs);
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const diff = nowMs / 1000 - ts;
  if (diff < 0) return `in ${formatDuration(-diff)}`;
  if (diff < 5) return 'just now';
  return `${formatDuration(diff)} ago`;
}

/** Format an integer with comma grouping. */
export function formatNumber(n) {
  if (n === null || n === undefined || n === '') return '—';
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  return groupDigits(Math.trunc(num));
}

/** Format satoshis (e.g. 21012 -> "21,012 sats"). */
export function formatSats(sats) {
  if (sats === null || sats === undefined || sats === '') return '—';
  const num = Number(sats);
  if (!Number.isFinite(num) || num < 0) return '—';
  return `${groupDigits(Math.round(num))} sats`;
}

/** Shorten a hex hash while keeping both ends readable. */
export function shortHash(hex, head = 8, tail = 6) {
  const s = String(hex ?? '').trim();
  if (!s) return '—';
  if (s.length <= head + tail + 1) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

function shellToken(value) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_./:@+-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, "'\\''")}'`;
}

/**
 * Build the official Scruple CLI pool mining command (`scruple mine --pool ...`).
 */
export function buildCliCommand({
  wsUrl = 'wss://scruple.eu/ws',
  address = '',
  worker = 'desktop',
  threads = 0,
  fullMem = true
} = {}) {
  const cleanUrl = String(wsUrl || 'wss://scruple.eu/ws').trim();
  const cleanAddr = String(address || '').trim() || '<YOUR_XSL_ADDRESS>';
  const cleanWorker = String(worker || '').trim() || 'desktop';
  const threadCount = Number(threads);

  const parts = [
    'scruple mine --network mainnet',
    `--pool ${shellToken(cleanUrl)}`,
    `--to ${cleanAddr === '<YOUR_XSL_ADDRESS>' ? cleanAddr : shellToken(cleanAddr)}`,
    `--worker ${shellToken(cleanWorker)}`
  ];

  if (Number.isFinite(threadCount) && threadCount > 0) {
    parts.push(`--threads ${Math.trunc(threadCount)}`);
  }
  if (fullMem) {
    parts.push('--full-mem');
  }

  return parts.join(' \\\n  ');
}

/**
 * Build official Scruple CLI solo mining commands (node + continuous solo miner).
 * Returns `{ nodeCommand, mineCommand, combined }`.
 */
export function buildSoloCommands({ threads = 0, fullMem = true } = {}) {
  const threadCount = Number(threads);
  const nodeCommand = 'scruple node --network mainnet';
  const mineParts = [
    'scruple mine --continuous --network mainnet',
    '--wallet ./wallet.json'
  ];
  if (Number.isFinite(threadCount) && threadCount > 0) {
    mineParts.push(`--threads ${Math.trunc(threadCount)}`);
  }
  if (fullMem) {
    mineParts.push('--full-mem');
  }
  const mineCommand = mineParts.join(' \\\n  ');
  return {
    nodeCommand,
    mineCommand,
    combined: `# Terminal 1 — run your own Scruple node\n${nodeCommand}\n\n# Terminal 2 — solo mine (0% fee, auto-rotates addresses)\n${mineCommand}`
  };
}

/**
 * Compute expected hashes per block from compact nBits (e.g. "0x1d016431" or uint32).
 * Matches Scruple SPEC.md §5.1 and explorer.scruple.money.
 */
export function bitsToDifficultyHashes(bitsHex) {
  let numeric;
  if (typeof bitsHex === 'string') {
    const s = bitsHex.trim();
    if (!s) return null;
    numeric = /^0x/i.test(s) ? Number.parseInt(s.slice(2), 16) : Number(s);
  } else {
    numeric = Number(bitsHex);
  }
  if (!Number.isFinite(numeric)) return null;
  const value = numeric >>> 0;
  const exp = (value >>> 24) & 0xff;
  const mant = value & 0x00ff_ffff;
  if (exp < 1 || exp > 32 || mant === 0) return null;

  const m = BigInt(mant);
  const target = exp >= 3 ? m << BigInt(8 * (exp - 3)) : m >> BigInt(8 * (3 - exp));
  if (target <= 0n) return null;
  if (target >= U256_MAX) return 1;
  const work = (U256_MAX - target) / (target + 1n) + 1n;
  return Number(work);
}
