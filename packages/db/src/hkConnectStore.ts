import type {
  FundDividendAmountStatus,
  FundProductType,
  FundRelationKind,
  FundScaleMetric,
  FundScaleNesting,
  FundScaleStatus,
  FundShareClass,
} from "@quki/types";

import { dateText, rowsOf, type SqlConn } from "./client.js";
import {
  cashPer10Text,
  feeText,
  moneyText,
  weightText,
  readHkConnectDividends,
  readHkConnectLines,
  readHkConnectRelationships,
  readHkConnectScales,
  shareText,
  trimAmount,
  turnoverText,
  type HkConnectRead,
  type StoredDividend,
  type StoredEdge,
  type StoredProduct,
  type StoredRule,
  type StoredScale,
  type StoredWeight,
} from "./hkConnectModel.js";

const PRODUCT_SQL = `
  SELECT display_order, code, name, manager, product_type, share_class, tracks_index,
         target_etf, line_code, inception,
         CAST(management_fee_pct AS CHAR) AS management_fee_pct,
         CAST(custody_fee_pct AS CHAR) AS custody_fee_pct,
         CAST(sales_service_fee_pct AS CHAR) AS sales_service_fee_pct,
         currency, buyable, scale_nesting, status, source_url, notes
  FROM fund_products
  ORDER BY display_order
`;

const RULE_SQL = `
  SELECT display_order, index_code, launch_date, base_date,
         CAST(base_point AS CHAR) AS base_point, currency, sample_count_rule, weighting,
         CAST(single_sample_cap_pct AS CHAR) AS single_sample_cap_pct,
         CAST(finance_real_estate_cap_pct AS CHAR) AS finance_real_estate_cap_pct,
         weight_factor_note, rebalance, methodology_version, sample_count_observed,
         sample_count_observed_as_of, source_url
  FROM fund_index_rules
  ORDER BY display_order
`;

const WEIGHT_SQL = `
  SELECT display_order, index_code, as_of, constituent, name,
         CAST(weight_pct AS CHAR) AS weight_pct, kind, status, source_url
  FROM fund_index_weight_observations
  ORDER BY display_order
`;

const EDGE_SQL = `
  SELECT display_order, from_code, to_code, relation,
         CAST(min_net_asset_pct AS CHAR) AS min_net_asset_pct, aum_nested, status
  FROM fund_relationships
  ORDER BY display_order
`;

const SCALE_SQL = `
  SELECT display_order, code, as_of, metric, status,
         CAST(nav_yuan AS CHAR) AS nav_yuan,
         CAST(shares AS CHAR) AS shares,
         CAST(turnover_avg_yi AS CHAR) AS turnover_avg_yi,
         window_start, window_end, method, source_url, official_exchange_turnover
  FROM fund_scale_snapshots
  ORDER BY display_order
`;

const DIVIDEND_SQL = `
  SELECT display_order, code, record_date, ex_date,
         CAST(cash_per_10 AS CHAR) AS cash_per_10,
         CAST(cash_total_yuan AS CHAR) AS cash_total_yuan,
         amount_status, share_count_reduced, scheme_source_url, source_url, notes
  FROM fund_dividend_events
  ORDER BY display_order
`;

function text(value: unknown): string | null {
  if (value == null) return null;
  const parsed = String(value);
  return parsed.length > 0 ? parsed : null;
}

function requiredText(value: unknown, label: string): string {
  const parsed = text(value);
  if (!parsed) throw new Error(`缺少 ${label}`);
  return parsed;
}

function asDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  const parsed = dateText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed)) throw new Error(`日期不正确 ${parsed}`);
  return parsed;
}

function requiredDate(value: unknown, label: string): string {
  const parsed = asDate(value);
  if (!parsed) throw new Error(`缺少 ${label}`);
  return parsed;
}

function asInt(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  throw new Error("整数不正确");
}

function requiredInt(value: unknown, label: string): number {
  const parsed = asInt(value);
  if (parsed == null || parsed <= 0) throw new Error(`缺少 ${label}`);
  return parsed;
}

function bit(value: unknown): boolean {
  if (value === true || value === 1 || value === "1") return true;
  if (value === false || value === 0 || value === "0") return false;
  throw new Error("标志位不正确");
}

function productType(value: unknown): FundProductType {
  if (
    value === "index" ||
    value === "etf" ||
    value === "feeder" ||
    value === "ordinary_index_fund"
  ) {
    return value;
  }
  throw new Error("产品类型不正确");
}

function shareClass(value: unknown): FundShareClass | null {
  // Matches fund_products.share_class ENUM('A','C','T'). Widen the column and this check together.
  if (value == null) return null;
  if (value === "A" || value === "C" || value === "T") return value;
  throw new Error("份额类别不正确");
}

function nesting(value: unknown): FundScaleNesting {
  if (
    value === "not_a_fund" ||
    value === "etf_includes_feeders" ||
    value === "inside_target_etf" ||
    value === "direct_index"
  ) {
    return value;
  }
  throw new Error("规模嵌套关系不正确");
}

function relation(value: unknown): FundRelationKind {
  if (
    value === "tracked_by_etf" ||
    value === "target_etf_of_feeder" ||
    value === "tracked_by_ordinary_index_fund"
  ) {
    return value;
  }
  throw new Error("产品关系不正确");
}

function currency(value: unknown): "CNY" | "HKD" {
  if (value === "CNY" || value === "HKD") return value;
  throw new Error("币种不正确");
}

function confirmed(value: unknown, message: string): "confirmed" {
  if (value !== "confirmed") throw new Error(message);
  return "confirmed";
}

export function mapFundProductRow(row: Record<string, unknown>): StoredProduct {
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    code: requiredText(row.code, "code"),
    name: requiredText(row.name, "name"),
    manager: text(row.manager),
    productType: productType(row.product_type),
    shareClass: shareClass(row.share_class),
    tracksIndex: text(row.tracks_index),
    targetEtf: text(row.target_etf),
    lineCode: requiredText(row.line_code, "line_code"),
    inception: asDate(row.inception),
    managementFeePct: feeText(row.management_fee_pct),
    custodyFeePct: feeText(row.custody_fee_pct),
    salesServiceFeePct: feeText(row.sales_service_fee_pct),
    currency: currency(row.currency),
    buyable: bit(row.buyable),
    scaleNesting: nesting(row.scale_nesting),
    status: confirmed(row.status, "产品状态未确认"),
    sourceUrl: text(row.source_url),
    notes: text(row.notes),
  };
}

export function mapFundRuleRow(row: Record<string, unknown>): StoredRule {
  const code = requiredText(row.index_code, "index_code");
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    indexCode: code,
    launchDate: asDate(row.launch_date),
    baseDate: asDate(row.base_date),
    basePoint: trimAmount(row.base_point),
    currency: row.currency == null ? null : currency(row.currency),
    sampleCountRule: asInt(row.sample_count_rule),
    weighting: requiredText(row.weighting, "weighting"),
    singleSampleCapPct: trimAmount(row.single_sample_cap_pct),
    financeRealEstateCapPct: trimAmount(row.finance_real_estate_cap_pct),
    weightFactorNote: text(row.weight_factor_note),
    rebalance: text(row.rebalance),
    methodologyVersion: text(row.methodology_version),
    sampleCountObserved: asInt(row.sample_count_observed),
    sampleCountObservedAsOf: asDate(row.sample_count_observed_as_of),
    sourceUrl: text(row.source_url),
  };
}

export function mapFundWeightRow(row: Record<string, unknown>): StoredWeight {
  const weightPct = weightText(row.weight_pct);
  if (!weightPct) throw new Error("缺少观察权重");
  if (row.kind !== "observed_weight_between_rebalances" || row.status !== "observed") {
    throw new Error("事实表权重只能作为观察值");
  }
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    indexCode: requiredText(row.index_code, "index_code"),
    asOf: requiredDate(row.as_of, "as_of"),
    constituent: requiredText(row.constituent, "constituent"),
    name: requiredText(row.name, "name"),
    weightPct,
    kind: "observed_weight_between_rebalances",
    status: "observed",
    sourceUrl: text(row.source_url),
  };
}

export function mapFundEdgeRow(row: Record<string, unknown>): StoredEdge {
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    fromCode: requiredText(row.from_code, "from_code"),
    toCode: requiredText(row.to_code, "to_code"),
    relation: relation(row.relation),
    minNetAssetPct: trimAmount(row.min_net_asset_pct),
    aumNested: bit(row.aum_nested),
    status: confirmed(row.status, "关系未确认"),
  };
}

function scaleStatus(value: unknown): FundScaleStatus {
  if (value === "confirmed" || value === "approximate") return value;
  throw new Error("规模状态无法确认");
}

function scaleMetric(value: unknown): FundScaleMetric {
  if (value === "reported_nav" || value === "approximate_turnover") return value;
  throw new Error("规模口径无法确认");
}

export function mapFundScaleRow(row: Record<string, unknown>): StoredScale {
  if (bit(row.official_exchange_turnover)) {
    throw new Error("近似成交额不是交易所官方成交额");
  }
  const status = scaleStatus(row.status);
  const windowStart = asDate(row.window_start);
  const windowEnd = asDate(row.window_end);
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    code: requiredText(row.code, "code"),
    asOf: requiredDate(row.as_of, "as_of"),
    metric: scaleMetric(row.metric),
    status,
    navYuan: moneyText(row.nav_yuan),
    shares: shareText(row.shares),
    turnoverAvgYi: turnoverText(row.turnover_avg_yi),
    unit: status === "confirmed" ? "yuan" : "yi_cny",
    windowStart,
    windowEnd,
    window: windowStart && windowEnd ? `${windowStart}..${windowEnd}` : null,
    method: requiredText(row.method, "method"),
    sourceUrl: text(row.source_url),
    officialExchangeTurnover: status === "approximate" ? false : null,
  };
}

function amountStatus(value: unknown): FundDividendAmountStatus {
  if (value === "exact" || value === "derived" || value === "pending") return value;
  throw new Error("分红金额状态无法确认");
}

export function mapFundDividendRow(row: Record<string, unknown>): StoredDividend {
  if (bit(row.share_count_reduced)) throw new Error("现金分红不减少持有人份额");
  const cashPer10 = cashPer10Text(row.cash_per_10);
  if (!cashPer10) throw new Error("缺少每 10 份派现");
  return {
    displayOrder: requiredInt(row.display_order, "display_order"),
    code: requiredText(row.code, "code"),
    recordDate: requiredDate(row.record_date, "record_date"),
    exDate: requiredDate(row.ex_date, "ex_date"),
    cashPer10,
    cashTotalYuan: moneyText(row.cash_total_yuan),
    amountStatus: amountStatus(row.amount_status),
    shareCountReduced: false,
    schemeSourceUrl: text(row.scheme_source_url),
    sourceUrl: text(row.source_url),
    notes: text(row.notes),
  };
}

async function loadMapped<T>(
  conn: SqlConn,
  sql: string,
  map: (row: Record<string, unknown>) => T,
): Promise<T[]> {
  return rowsOf(await conn.execute(sql)).map(map);
}

/**
 * Reads 港股通央企红利 rows from TiDB. Does not insert, migrate, or ingest.
 * Each method loads only the tables that method returns. Lines also loads
 * scales and dividends because coverage and productsWithoutConfirmedNav come
 * from those tables. One-time paste filters stay in the staging importers.
 */
export function createHkConnectStore(conn: SqlConn): HkConnectRead {
  return {
    async lines() {
      const [products, indexRules, observedWeights, relationships, scaleSnapshots, dividendEvents] =
        await Promise.all([
          loadMapped(conn, PRODUCT_SQL, mapFundProductRow),
          loadMapped(conn, RULE_SQL, mapFundRuleRow),
          loadMapped(conn, WEIGHT_SQL, mapFundWeightRow),
          loadMapped(conn, EDGE_SQL, mapFundEdgeRow),
          loadMapped(conn, SCALE_SQL, mapFundScaleRow),
          loadMapped(conn, DIVIDEND_SQL, mapFundDividendRow),
        ]);
      return readHkConnectLines({
        products,
        indexRules,
        observedWeights,
        relationships,
        scaleSnapshots,
        dividendEvents,
      });
    },
    async relationships() {
      const [products, indexRules, relationships] = await Promise.all([
        loadMapped(conn, PRODUCT_SQL, mapFundProductRow),
        loadMapped(conn, RULE_SQL, mapFundRuleRow),
        loadMapped(conn, EDGE_SQL, mapFundEdgeRow),
      ]);
      return readHkConnectRelationships({
        products,
        indexRules,
        observedWeights: [],
        relationships,
        scaleSnapshots: [],
        dividendEvents: [],
      });
    },
    async scales(code) {
      const [products, scaleSnapshots] = await Promise.all([
        loadMapped(conn, PRODUCT_SQL, mapFundProductRow),
        loadMapped(conn, SCALE_SQL, mapFundScaleRow),
      ]);
      return readHkConnectScales(
        {
          products,
          indexRules: [],
          observedWeights: [],
          relationships: [],
          scaleSnapshots,
          dividendEvents: [],
        },
        code,
      );
    },
    async dividends(code) {
      const [products, dividendEvents] = await Promise.all([
        loadMapped(conn, PRODUCT_SQL, mapFundProductRow),
        loadMapped(conn, DIVIDEND_SQL, mapFundDividendRow),
      ]);
      return readHkConnectDividends(
        {
          products,
          indexRules: [],
          observedWeights: [],
          relationships: [],
          scaleSnapshots: [],
          dividendEvents,
        },
        code,
      );
    },
  };
}
