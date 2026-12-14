# Database

TiDB Serverless (MySQL protocol) via `@tidbcloud/serverless`.

- `migrations/0001_init.sql` — nine product tables and the four CSI seeds (000922/H00922, H30269/H20269).
- `migrations/0002_bars_nullable_ohlc.sql` — `open` / `high` / `low` nullable so close-only sessions can be stored. `close` stays required. Noted in the PR.
- `migrations/0006_auth.sql` — `auth_users`, `auth_sessions`, and `auth_oauth_transactions`. Not applied. It does not change dividend tables and is not a follow-up to `0005_dividend_audit.sql`.
- `migrations/0007_csi_300_500_1000.sql` — CSI 300 / 500 / 1000 price and total-return twins (`000300`/`H00300`, `000905`/`H00905`, `000852`/`H00852`). Forward-only. Do not apply to production until this change is reviewed.
- `migrations/0010_hk_connect_soe_dividend.sql` — creates the 港股通央企红利 tables for indices, ETFs, feeders, ordinary index funds, scale snapshots, and fund dividends. `fund_dividend_events` is not A-share `dividend_events`. The file does not insert rows. It is not in the crawler `/admin/migrate` list. Do not apply it to production from the change that added it. Loadable rows are in `data/seed/hk-connect-soe/catalog.json`. Later quarters stay readable without a code change; the 2026-09-30 snapshot counts are test checks, not a runtime gate.

`amount` is the CSIndex figure in **亿元**. `volume` is **shares**. See `data/SOURCES.md`.

Bookkeeping table `schema_migrations` is created by the runner, not by the product schema.

Apply with `TIDB_QUKI_DATABASE_URL` set:

```bash
pnpm migrate
pnpm backfill
```
