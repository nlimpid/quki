-- Read-only checks for 港股通央企红利 fund tables.
-- Do not run this file against production from the change that added it.
-- A clean database returns zero rows from each statement.
-- These statements read fund_dividend_events, not the A-share dividend table.

-- Pending fund dividends must not carry a cash total.
SELECT code, record_date, cash_total_yuan
FROM fund_dividend_events
WHERE amount_status = 'pending' AND cash_total_yuan IS NOT NULL;

-- Cash dividends do not reduce share count.
SELECT code, record_date
FROM fund_dividend_events
WHERE share_count_reduced <> 0;

-- Confirmed scale is reported NAV, with no turnover amount.
SELECT code, as_of, metric, turnover_avg_yi
FROM fund_scale_snapshots
WHERE status = 'confirmed'
  AND (metric <> 'reported_nav' OR nav_yuan IS NULL OR turnover_avg_yi IS NOT NULL);

-- Approximate turnover stays approximate, unofficial, and method-labeled.
SELECT code, as_of, status, method, official_exchange_turnover
FROM fund_scale_snapshots
WHERE metric = 'approximate_turnover'
  AND (
    status <> 'approximate'
    OR official_exchange_turnover <> 0
    OR nav_yuan IS NOT NULL
    OR method <> '新浪日K成交量×收盘价'
  );

-- Feeder scale is nested inside the target ETF at a 90% minimum.
SELECT from_code, to_code, min_net_asset_pct, aum_nested
FROM fund_relationships
WHERE relation = 'target_etf_of_feeder'
  AND (aum_nested <> 1 OR min_net_asset_pct <> 90);

-- Indexes are not buyable.
SELECT code
FROM fund_products
WHERE product_type = 'index' AND buyable <> 0;

-- 931722's weighting rule is the methodology text, not a factsheet print.
SELECT index_code, weighting, single_sample_cap_pct, finance_real_estate_cap_pct
FROM fund_index_rules
WHERE index_code = '931722.CSI'
  AND (
    weighting <> '股息率调整后的自由流通市值加权'
    OR single_sample_cap_pct <> 10
    OR finance_real_estate_cap_pct <> 2
  );
