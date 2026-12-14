# Scruple Pools (`pools.scruple.money`)

Live mining pool aggregator, decentralization monitor, interactive pool picker, and public JSON API for **Scruple (`XSL` / `℈`)**.

## Features

- **Real-Time Pool Aggregation**: Server-side polling across all verified Scruple `scruple-pool-v1` mainnet pools (`wss://.../ws`) with 30s stale-while-revalidate caching and quirk normalization.
- **Decentralization-First Analytics**: Tracks pool shares relative to total network hashrate (explicitly accounting for Solo / Unknown hashrate), HHI concentration (network-wide and within tracked pools), Nakamoto coefficient, and 25% / 33% / 45% / 51% risk alerts.
- **Interactive Pool Picker & Solo Mining Guide**: Helps miners estimate daily XSL yield, time to minimum payout, and expected solo block time, with one-click copyable `scruple mine` CLI commands and `scruple-gui` `pools.json` snippets.
- **Public CORS-Enabled JSON API (`/api/v1/*`)**:
  - `GET /api/v1/pools` — Full pool directory with filtering (`recommended`, `region`, `tls`, `max_fee_pct`, `status`, `q`) and sorting (`decentralization`, `hashrate`, `fee`, `share`, `miners`, `min_payout`), including `gui_profile` matching `scruple-gui`'s `SavedPoolEntry`.
  - `GET /api/v1/pools/:id` — Single pool detail, 24h normalized hashrate history, recent blocks, aggregate payouts, and client agents.
  - `GET /api/v1/recommended` — Decentralization-filtered pool recommendations with an inverse-share-weighted `suggested_pool` for automated `scruple mine --pool auto` selection.
  - `GET /api/v1/network` — Authoritative mainnet stats from `explorer.scruple.money` (with `scruple.hashboards.com` price and fallback).
  - `GET /api/v1/decentralization` — Standalone decentralization metrics and chart slices (including `Solo / Unknown`).
  - `GET /api/v1/health` — Poller health and per-pool latency status.
- **Privacy Preserving**: Never re-exposes individual miner addresses or payout recipients — strictly aggregate counts and totals.

## Development

```bash
npm install
npm run dev
```

## Verification & Production Build

```bash
npm run verify:units
npm run check
npm run build
PORT=3000 npm start
```
