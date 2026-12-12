# Finance Dashboard

A local profit-and-loss dashboard per YouTube channel, for creators who run several channels and sell digital products through Hotmart.

Revenue is scattered across YouTube AdSense, Hotmart sales and a pile of tool subscriptions. This app pulls the first two through their APIs, lets you enter costs by hand or by CSV, and shows revenue, cost and margin per channel, per month and for the whole network.

## Features

- AdSense revenue per channel from the YouTube Analytics API (monetary scope), with the last few days flagged as provisional.
- Hotmart sales attributed to channels through the `src` / `sck` tracking codes in the links of your video descriptions, with a product-to-channel fallback and a manual override that survives re-syncs.
- Costs entered in the UI or imported from CSV, either assigned to one channel or shared and split across channels.
- P&L by channel, month and period, with a display currency toggle (BRL, USD, EUR).
- Refunds and chargebacks booked as negative revenue.
- Daily sync from a Windows scheduled task, a "Sync now" button, and a daily database backup.

## How it works

```
YouTube Analytics --(OAuth, per account)--> sync/youtube --> revenue_daily --+
Hotmart Payments  --(client credentials)--> sync/hotmart --> sales ----------+--> P&L engine --> /api --> React UI
Frankfurter (ECB) -------------------------> sync/fx -------> fx_rates -------+
UI / CSV ----------------------------------> costs ----------> costs ---------+
```

- Every row is stored in its native currency. Conversion happens when reading, using the rate of the transaction's day.
- Syncs are idempotent (upsert by natural key), so running one twice never duplicates data.
- YouTube reports days in the America/Los_Angeles time zone, so the sync cutoff and the day boundaries follow that zone, not the local one.
- A sale whose `src` / `sck` matches no channel prefix and no known product lands in an "unattributed" bucket that stays visible.
- The P&L engine is a pure function, covered by golden-value and property-based tests.

## Requirements

- Node.js 22.5 or newer. The database uses the built-in `node:sqlite` module, so there is no native dependency.
- Windows for the scheduled task, the desktop notification and `iniciar.bat`. The rest runs anywhere Node runs.
- A Google Cloud project with an OAuth desktop client, and a Hotmart developer credential (see `docs/`).

## Getting started

```bash
git clone https://github.com/KaubyOficial/finance-dashboard.git
cd finance-dashboard
npm install
cp .env.example .env                              # then fill in the credentials
cp config/channels.json config/channels.local.json   # then edit with your channels
npm run validate-config
npm run dev                                       # API on 5275, UI on 5273
```

Open <http://localhost:5273>. `npm install` also creates the SQLite database under `server/data/`. To try the UI with synthetic data first, run `npm run seed` (it overwrites revenue, sales, costs and FX in the local database). On Windows, `iniciar.bat` does the install and start steps in one double-click.

Then connect the data sources:

1. Google: follow `docs/setup-google.md`, then run `npm run auth -- --account <channel id>` for each channel.
2. Hotmart: follow `docs/setup-hotmart.md`.
3. `npm run channels-check` prints, per channel, whether a token exists and whether it can see the configured channel.
4. `npm run sync-all -- --backfill` loads the history.

## Configuration

Environment variables (`.env`, see `.env.example`):

| Variable | Purpose |
|---|---|
| `PORT` | API port, default `5275`. The API binds to `127.0.0.1` only. |
| `FINANCE_ENCRYPTION_KEY` | 32 bytes in base64, encrypts OAuth refresh tokens at rest. Without it a local key file is generated. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth desktop client. |
| `GOOGLE_CLIENT_ID__<ACCOUNT>`, `GOOGLE_CLIENT_SECRET__<ACCOUNT>` | Optional client for one account, set both or neither. |
| `HOTMART_CLIENT_ID`, `HOTMART_CLIENT_SECRET`, `HOTMART_ENV`, `HOTMART_ROLE` | Hotmart API access, environment and your commission role. |

Channels are defined in `config/channels.json`, which holds two generic example channels. To use your own, copy it to `config/channels.local.json`. That file is git-ignored and, when it exists, is read instead of `channels.json` by the server, the scripts and the validator. Each channel has:

```json
{
  "id": "channel_a",
  "name": "Example Channel A",
  "youtube_channel_id": "",
  "google_account": "owner@example.com",
  "src_prefixes": ["yt_channel_a"],
  "hotmart_product_ids": ["100001"],
  "launch_date": "2024-01-01",
  "reference_currency": "USD"
}
```

`youtube_channel_id` (the `UC...` id) and `google_account` may stay empty while pending. `launch_date` is where the revenue backfill starts, so use the real date. After editing, run `npm run validate-config`, and `npm run reattribute` to re-run attribution on sales already stored.

## Usage

- The UI has an overview, a page per channel, a daily revenue table, a costs page (manual entry and CSV import, template in `docs/costs-template.csv`) and a settings page with sync status and manual attribution.
- Put `?src=yt_<channel prefix>` on the Hotmart links in your video descriptions. See `docs/tracking-convention.md`.
- `npm run sync-all` runs an incremental sync (YouTube last 35 days, Hotmart last 90 days, FX). Options: `-- --backfill`, `-- --only fx,hotmart`.
- `npm run register-task` schedules the daily sync and backup (05:00); `npm run unregister-task` removes it.
- `npm run backup` and `npm run restore -- --latest` handle database backups (14 are kept).
- To add another revenue or cost source, see `docs/adding-a-source.md`. A monthly checklist for comparing the dashboard against YouTube Studio and Hotmart is in `docs/reconciliation-TEMPLATE.md`.

## Project structure

```
config/        channels.json (example), channels.local.json (yours, git-ignored)
docs/          setup guides, tracking convention, templates (Portuguese)
server/
  src/         Fastify API, sync modules, P&L engine, SQLite migrations
  scripts/     CLI entry points (auth, sync-all, backup, ...)
  test/        Vitest suites
web/
  src/         React 19, Vite, Tailwind 4, Zustand, Recharts
  e2e/         Playwright tests
```

## Development

```bash
npm run lint
npm run typecheck
npm test            # server and web unit tests
npm run e2e         # Playwright against a seeded database
```

`docs/release-checklist.md` lists the checks to run before a release.

## Limitations

- The UI and the docs are in Portuguese.
- Revenue sources are limited to YouTube AdSense and Hotmart, plus manual costs.
- Google shows an "unverified app" warning for the OAuth client, which is acceptable for personal use. The setup guide explains how to publish the consent screen so refresh tokens do not expire after 7 days.
- This is an unofficial tool and is not affiliated with Google, YouTube or Hotmart.
