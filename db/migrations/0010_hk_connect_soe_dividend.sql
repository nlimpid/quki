-- 港股通央企红利: indices, on-exchange ETFs, off-exchange feeders,
-- and ordinary index funds. This file creates the tables and does not insert rows.
--
-- Not listed in workers/crawler /admin/migrate. Do not apply this file to
-- production from the change that added it, and do not call /admin/migrate
-- or /admin/ingest to load it.
--
-- Loadable rows live in data/seed/hk-connect-soe/catalog.json. This migration
-- does not insert them. fund_dividend_events is a fund cash-dividend history.
-- It is not the A-share dividend_events table. Do not insert fund dividends
-- into dividend_events.
--
-- An index is not buyable. An ETF tracks an index. A feeder invests at least
-- 90% of net assets in its target ETF, so feeder scale is already inside ETF
-- scale and the two must not be added. 025189/025190 track 931233 directly
-- and have no target ETF. Cash dividends do not reduce share count.
--
-- 931722's rule is 股息率调整后的自由流通市值加权, single sample <= 10%,
-- finance and real estate <= 2%. Factsheet weights are observations in
-- fund_index_weight_observations, including prints above 10%.
-- Approximate turnover, when stored, uses 新浪日K成交量×收盘价 and
-- official_exchange_turnover = 0.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS fund_products (
  display_order INT UNSIGNED NOT NULL,
  code          VARCHAR(32)  NOT NULL,
  name          VARCHAR(128) NOT NULL,
  manager       VARCHAR(128) NULL,
  product_type  ENUM('index','etf','feeder','ordinary_index_fund') NOT NULL,
  share_class   ENUM('A','C','T') NULL,
  tracks_index  VARCHAR(32)  NULL,
  target_etf    VARCHAR(32)  NULL,
  line_code     VARCHAR(32)  NOT NULL,
  inception     DATE         NULL,
  management_fee_pct DECIMAL(7,4) NULL COMMENT 'Annual percent points, 0.50 = 0.50%',
  custody_fee_pct    DECIMAL(7,4) NULL,
  sales_service_fee_pct DECIMAL(7,4) NULL,
  currency      CHAR(3)      NOT NULL,
  buyable       TINYINT(1)   NOT NULL COMMENT '0 for an index',
  scale_nesting ENUM('not_a_fund','etf_includes_feeders','inside_target_etf','direct_index') NOT NULL,
  status        ENUM('confirmed') NOT NULL,
  source_url    VARCHAR(512) NULL,
  notes         VARCHAR(1024) NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (code) CLUSTERED,
  KEY idx_fund_products_line (line_code, display_order),
  CONSTRAINT chk_fund_product_role CHECK (
    (product_type = 'index' AND buyable = 0 AND scale_nesting = 'not_a_fund' AND tracks_index IS NULL AND target_etf IS NULL AND share_class IS NULL AND line_code = code)
    OR (product_type = 'etf' AND buyable = 1 AND scale_nesting = 'etf_includes_feeders' AND tracks_index IS NOT NULL AND target_etf IS NULL AND share_class IS NULL AND line_code = tracks_index)
    OR (product_type = 'feeder' AND buyable = 1 AND scale_nesting = 'inside_target_etf' AND tracks_index IS NOT NULL AND target_etf IS NOT NULL AND share_class IS NOT NULL AND line_code = tracks_index)
    OR (product_type = 'ordinary_index_fund' AND buyable = 1 AND scale_nesting = 'direct_index' AND tracks_index IS NOT NULL AND target_etf IS NULL AND share_class IS NOT NULL AND line_code = tracks_index)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='港股通央企红利 products. Indexes are not buyable.';

CREATE TABLE IF NOT EXISTS fund_index_rules (
  display_order INT UNSIGNED NOT NULL,
  index_code    VARCHAR(32)  NOT NULL,
  launch_date   DATE         NULL,
  base_date     DATE         NULL,
  base_point    DECIMAL(12,2) NULL,
  currency      CHAR(3)      NULL,
  sample_count_rule INT      NULL,
  weighting     VARCHAR(128) NOT NULL,
  single_sample_cap_pct DECIMAL(6,2) NULL,
  finance_real_estate_cap_pct DECIMAL(6,2) NULL,
  weight_factor_note VARCHAR(512) NULL,
  rebalance     VARCHAR(255) NULL,
  methodology_version VARCHAR(64) NULL,
  sample_count_observed INT  NULL,
  sample_count_observed_as_of DATE NULL,
  source_url    VARCHAR(512) NULL,
  PRIMARY KEY (index_code) CLUSTERED,
  CONSTRAINT chk_index_weighting CHECK (
    (index_code = '931722.CSI' AND weighting = '股息率调整后的自由流通市值加权' AND single_sample_cap_pct = 10 AND finance_real_estate_cap_pct = 2 AND sample_count_rule = 50)
    OR (index_code = '931233.CSI' AND weighting = '股息率加权' AND single_sample_cap_pct = 10 AND finance_real_estate_cap_pct IS NULL)
    OR (index_code = 'HSSCSOY.HI' AND weighting = '按净股息率分配权重')
    OR (index_code NOT IN ('931722.CSI', '931233.CSI', 'HSSCSOY.HI'))
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Index methodology. Factsheet weights above a cap are not stored here.';

CREATE TABLE IF NOT EXISTS fund_index_weight_observations (
  display_order INT UNSIGNED NOT NULL,
  index_code    VARCHAR(32)  NOT NULL,
  as_of         DATE         NOT NULL,
  constituent   VARCHAR(16)  NOT NULL,
  name          VARCHAR(64)  NOT NULL,
  weight_pct    DECIMAL(8,4) NOT NULL,
  kind          VARCHAR(64)  NOT NULL,
  status        ENUM('observed') NOT NULL,
  source_url    VARCHAR(512) NULL,
  PRIMARY KEY (index_code, as_of, constituent) CLUSTERED,
  CONSTRAINT chk_observed_weight CHECK (weight_pct > 0 AND status = 'observed')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Factsheet weights between rebalances. Observations, not the cap rule.';

CREATE TABLE IF NOT EXISTS fund_relationships (
  display_order INT UNSIGNED NOT NULL,
  from_code     VARCHAR(32)  NOT NULL,
  to_code       VARCHAR(32)  NOT NULL,
  relation      ENUM('tracked_by_etf','target_etf_of_feeder','tracked_by_ordinary_index_fund') NOT NULL,
  min_net_asset_pct DECIMAL(5,2) NULL COMMENT '90 = feeder invests at least 90% of net assets in the target ETF',
  aum_nested    TINYINT(1)   NOT NULL COMMENT '1 = to_code scale is already inside from_code scale',
  status        ENUM('confirmed') NOT NULL,
  PRIMARY KEY (from_code, to_code, relation) CLUSTERED,
  KEY idx_fund_rel_order (display_order),
  CONSTRAINT chk_fund_rel_nesting CHECK (
    (relation = 'target_etf_of_feeder' AND aum_nested = 1 AND min_net_asset_pct = 90)
    OR (relation <> 'target_etf_of_feeder' AND aum_nested = 0 AND min_net_asset_pct IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Index to ETF to feeder, plus ordinary funds that track an index directly.';

CREATE TABLE IF NOT EXISTS fund_scale_snapshots (
  display_order INT UNSIGNED NOT NULL,
  code          VARCHAR(32)  NOT NULL,
  as_of         DATE         NOT NULL,
  metric        ENUM('reported_nav','approximate_turnover') NOT NULL,
  status        ENUM('confirmed','approximate') NOT NULL,
  nav_yuan      DECIMAL(20,2) NULL COMMENT 'Reported net assets in yuan',
  shares        DECIMAL(24,4) NULL,
  turnover_avg_yi DECIMAL(12,4) NULL COMMENT 'Approximate average daily turnover in 亿元',
  window_start  DATE         NULL,
  window_end    DATE         NULL,
  method        VARCHAR(255) NOT NULL,
  source_url    VARCHAR(512) NULL,
  official_exchange_turnover TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Always 0. Approximate turnover is not official exchange turnover',
  PRIMARY KEY (code, as_of, metric) CLUSTERED,
  KEY idx_fund_scale_order (display_order),
  CONSTRAINT chk_fund_scale_status CHECK (
    (
      status = 'confirmed'
      AND metric = 'reported_nav'
      AND nav_yuan IS NOT NULL
      AND turnover_avg_yi IS NULL
      AND window_start IS NULL
      AND window_end IS NULL
      AND official_exchange_turnover = 0
    )
    OR (
      status = 'approximate'
      AND metric = 'approximate_turnover'
      AND nav_yuan IS NULL
      AND turnover_avg_yi IS NOT NULL
      AND window_start IS NOT NULL
      AND window_end IS NOT NULL
      AND method = '新浪日K成交量×收盘价'
      AND official_exchange_turnover = 0
    )
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Reported NAV and labeled approximate turnover. Pasted unconfirmed scales are not stored.';

CREATE TABLE IF NOT EXISTS fund_dividend_events (
  id            BIGINT UNSIGNED NOT NULL AUTO_RANDOM,
  display_order INT UNSIGNED NOT NULL,
  code          VARCHAR(32)  NOT NULL COMMENT 'ETF code. Not an A-share secucode',
  record_date   DATE         NOT NULL,
  ex_date       DATE         NOT NULL,
  cash_per_10   DECIMAL(18,6) NOT NULL COMMENT 'Yuan per 10 shares',
  cash_total_yuan DECIMAL(20,2) NULL COMMENT 'Null while amount_status is pending',
  amount_status ENUM('exact','derived','pending') NOT NULL,
  share_count_reduced TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Always 0. Cash dividends do not reduce shares',
  scheme_source_url VARCHAR(512) NULL,
  source_url    VARCHAR(512) NULL,
  notes         VARCHAR(512) NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id) CLUSTERED,
  UNIQUE KEY uk_fund_dividend_record (code, record_date),
  KEY idx_fund_dividend_order (display_order),
  CONSTRAINT chk_fund_dividend_amount CHECK (
    cash_per_10 > 0
    AND ex_date >= record_date
    AND share_count_reduced = 0
    AND (
      (amount_status = 'pending' AND cash_total_yuan IS NULL)
      OR (amount_status IN ('exact', 'derived') AND cash_total_yuan IS NOT NULL AND cash_total_yuan >= 0)
    )
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Fund cash dividends. Pending totals stay null. Not A-share dividend_events.';
