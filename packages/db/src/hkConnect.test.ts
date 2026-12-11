import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { rowsOf, type SqlConn } from "./client.js";
import { loadHkConnectCatalog } from "./hkConnectCatalog.js";
import {
  acceptStagingDividend,
  acceptStagingScale,
  assertScaleServable,
  assertSeedCatalog,
  cashPer10Text,
  feeText,
  moneyText,
  readHkConnectDividends,
  readHkConnectLines,
  readHkConnectRelationships,
  readHkConnectScales,
  renderHkConnectSeedSql,
  shareText,
  turnoverText,
  type HkConnectTables,
  type StagingDividendInput,
  type StagingScaleInput,
} from "./hkConnectModel.js";
import { createHkConnectStore } from "./hkConnectStore.js";
import { readMigrationFiles } from "./migrate.js";
import { splitSql } from "./sql.js";

const FORBIDDEN = [
  "26.62",
  "3.12",
  "2.37",
  "2.20",
  "1.02",
  "2026-12-07",
  "2026-03-31",
  "个股可超",
  "可超过10",
  "可超10",
  "calculated_market_value",
  "conflict_rejected",
  "unconfirmed",
  "2662000000",
  "312000000",
  "237000000",
  "220000000",
  "102000000",
  "15000000",
  "15080000",
  "23070000",
  "18480000",
];

function catalog(): HkConnectTables {
  return loadHkConnectCatalog();
}

function pad(value: string | null, places: number): string | null {
  if (value == null) return null;
  const [whole, frac = ""] = value.split(".");
  return `${whole ?? "0"}.${frac.padEnd(places, "0")}`;
}

function bit(value: boolean): number {
  return value ? 1 : 0;
}

function driverRows(tables: HkConnectTables): Record<string, Record<string, unknown>[]> {
  return {
    fund_products: tables.products.map((row) => ({
      display_order: row.displayOrder,
      code: row.code,
      name: row.name,
      manager: row.manager,
      product_type: row.productType,
      share_class: row.shareClass,
      tracks_index: row.tracksIndex,
      target_etf: row.targetEtf,
      line_code: row.lineCode,
      inception: row.inception,
      management_fee_pct: pad(row.managementFeePct, 4),
      custody_fee_pct: pad(row.custodyFeePct, 4),
      sales_service_fee_pct: pad(row.salesServiceFeePct, 4),
      currency: row.currency,
      buyable: bit(row.buyable),
      scale_nesting: row.scaleNesting,
      status: row.status,
      source_url: row.sourceUrl,
      notes: row.notes,
    })),
    fund_index_rules: tables.indexRules.map((row) => ({
      display_order: row.displayOrder,
      index_code: row.indexCode,
      launch_date: row.launchDate,
      base_date: row.baseDate,
      base_point: pad(row.basePoint, 2),
      currency: row.currency,
      sample_count_rule: row.sampleCountRule,
      weighting: row.weighting,
      single_sample_cap_pct: pad(row.singleSampleCapPct, 2),
      finance_real_estate_cap_pct: pad(row.financeRealEstateCapPct, 2),
      weight_factor_note: row.weightFactorNote,
      rebalance: row.rebalance,
      methodology_version: row.methodologyVersion,
      sample_count_observed: row.sampleCountObserved,
      sample_count_observed_as_of: row.sampleCountObservedAsOf,
      source_url: row.sourceUrl,
    })),
    fund_index_weight_observations: tables.observedWeights.map((row) => ({
      display_order: row.displayOrder,
      index_code: row.indexCode,
      as_of: row.asOf,
      constituent: row.constituent,
      name: row.name,
      weight_pct: pad(row.weightPct, 4),
      kind: row.kind,
      status: row.status,
      source_url: row.sourceUrl,
    })),
    fund_relationships: tables.relationships.map((row) => ({
      display_order: row.displayOrder,
      from_code: row.fromCode,
      to_code: row.toCode,
      relation: row.relation,
      min_net_asset_pct: pad(row.minNetAssetPct, 2),
      aum_nested: bit(row.aumNested),
      status: row.status,
    })),
    fund_scale_snapshots: tables.scaleSnapshots.map((row) => ({
      display_order: row.displayOrder,
      code: row.code,
      as_of: row.asOf,
      metric: row.metric,
      status: row.status,
      nav_yuan: row.navYuan,
      shares: pad(row.shares, 4),
      turnover_avg_yi: row.turnoverAvgYi,
      window_start: row.windowStart,
      window_end: row.windowEnd,
      method: row.method,
      source_url: row.sourceUrl,
      official_exchange_turnover: 0,
    })),
    fund_dividend_events: tables.dividendEvents.map((row) => ({
      display_order: row.displayOrder,
      code: row.code,
      record_date: row.recordDate,
      ex_date: row.exDate,
      cash_per_10: pad(row.cashPer10, 6),
      cash_total_yuan: row.cashTotalYuan,
      amount_status: row.amountStatus,
      share_count_reduced: 0,
      scheme_source_url: row.schemeSourceUrl,
      source_url: row.sourceUrl,
      notes: row.notes,
    })),
  };
}

function fakeConn(rows: Record<string, Record<string, unknown>[]>): SqlConn {
  return {
    async execute(sql) {
      const table = Object.keys(rows).find((name) => sql.includes(`FROM ${name}`));
      if (!table) throw new Error(`unexpected sql ${sql}`);
      return { rows: rows[table] ?? [] };
    },
  };
}

describe("hk-connect catalog", () => {
  it("keeps the reviewed counts and refuses the pasted figures", () => {
    const tables = catalog();
    assertSeedCatalog(tables);
    const text = JSON.stringify(tables);
    for (const token of FORBIDDEN) expect(text).not.toContain(token);
    expect(tables.products).toHaveLength(31);
    expect(tables.scaleSnapshots.filter((row) => row.status === "confirmed")).toHaveLength(26);
    expect(tables.scaleSnapshots.filter((row) => row.status === "approximate")).toHaveLength(7);
    expect(tables.dividendEvents.filter((row) => row.amountStatus === "pending")).toHaveLength(4);
    const nav = tables.scaleSnapshots.find((row) => row.code === "023573");
    expect(nav).toMatchObject({ asOf: "2026-09-30", navYuan: "42714519.44", status: "confirmed" });
  });

  it("drops unconfirmed pasted scales and refuses a confirmed copy", () => {
    const pasted: StagingScaleInput = {
      code: "513910",
      asOf: "2026-12-07",
      metric: "calculated_market_value",
      status: "unconfirmed",
      navYuan: "2662000000",
      shares: null,
      turnoverAvgYi: null,
      window: null,
      method: "pasted",
      sourceUrl: null,
      ingest: false,
    };
    expect(acceptStagingScale(pasted)).toBeNull();
    expect(() =>
      acceptStagingScale({
        ...pasted,
        status: "confirmed",
        metric: "reported_nav",
        ingest: true,
        navYuan: "2662000000.00",
      }),
    ).toThrow(/2026-12-07/);
    expect(
      acceptStagingScale({
        code: "023573",
        asOf: "2026-03-31",
        metric: "reported_nav",
        status: "conflict_rejected",
        navYuan: "102000000",
        shares: null,
        turnoverAvgYi: null,
        window: null,
        method: "pasted",
        sourceUrl: null,
      }),
    ).toBeNull();
  });

  it("keeps pending cash totals null", () => {
    const pending: StagingDividendInput = {
      code: "520900",
      recordDate: "2026-08-14",
      exDate: "2026-08-17",
      cashPer10: "0.101",
      cashTotalYuan: null,
      amountStatus: "pending",
      schemeSourceUrl: null,
      sourceUrl: null,
      notes: null,
    };
    expect(acceptStagingDividend(pending)?.cashTotalYuan).toBeNull();
    expect(() => acceptStagingDividend({ ...pending, cashTotalYuan: "14909367.97" })).toThrow(
      /尚未披露/,
    );
  });

  it("labels approximate turnover and leaves a later confirmed quarter readable", () => {
    const tables = catalog();
    const extra = structuredClone(tables);
    extra.scaleSnapshots.push({
      displayOrder: 900,
      code: "513910",
      asOf: "2026-12-31",
      metric: "reported_nav",
      status: "confirmed",
      navYuan: "3000000000.00",
      shares: "100",
      turnoverAvgYi: null,
      unit: "yuan",
      windowStart: null,
      windowEnd: null,
      window: null,
      method: "基金定期报告",
      sourceUrl: null,
      officialExchangeTurnover: null,
    });
    const scales = readHkConnectScales(extra, "513910");
    expect(scales?.snapshots.map((row) => row.asOf)).toContain("2026-12-31");
    expect(() => assertSeedCatalog(extra)).toThrow(/种子目录行数/);
    const approximate = tables.scaleSnapshots.find(
      (row) => row.code === "513910" && row.status === "approximate",
    );
    expect(approximate).toMatchObject({
      turnoverAvgYi: "1.0799",
      officialExchangeTurnover: false,
      method: "新浪日K成交量×收盘价",
    });
    if (!approximate) throw new Error("missing approximate turnover");
    expect(() => assertScaleServable(approximate)).not.toThrow();
  });
});

describe("hk-connect sql", () => {
  it("renders loadable rows only into the new fund tables", () => {
    const sql = renderHkConnectSeedSql(catalog());
    const statements = splitSql(sql).filter((statement) => statement.startsWith("INSERT"));
    expect(statements).toHaveLength(6);
    for (const statement of statements) {
      expect(statement.startsWith("INSERT INTO fund_")).toBe(true);
      expect(statement).not.toMatch(/INSERT INTO dividend_events\b/);
      expect(statement).toContain("ON DUPLICATE KEY UPDATE");
    }
    expect(sql).toContain("42714519.44");
    expect(sql).toContain("137992974.84");
    expect(sql).toContain("'pending', 0");
    expect(sql).toContain("'520900', '2026-08-14', '2026-08-17', 0.101, NULL, 'pending'");
    expect(sql).toContain("'520900', '2026-11-13', '2026-11-16', 0.101, NULL, 'pending'");
    expect(sql).toContain("'520660', '2026-07-14', '2026-07-15', 0.1, NULL, 'pending'");
    expect(sql).toContain("'520660', '2026-10-19', '2026-10-20', 0.1, NULL, 'pending'");
    for (const token of FORBIDDEN) expect(sql).not.toContain(token);
  });

  it("keeps migration 0010 empty and outside the crawler migrate list", () => {
    const files = readMigrationFiles(resolve("db/migrations"));
    expect(files.some((file) => file.filename === "0010_hk_connect_soe_dividend.sql")).toBe(true);
    const sql = readFileSync(resolve("db/migrations/0010_hk_connect_soe_dividend.sql"), "utf8");
    const statements = splitSql(sql);
    expect(statements.some((statement) => /\bINSERT\b/i.test(statement))).toBe(false);
    expect(statements.some((statement) => /ALTER\s+TABLE\s+dividend_events/i.test(statement))).toBe(
      false,
    );
    expect(statements.some((statement) => statement.includes("fund_dividend_events"))).toBe(true);
    expect(sql).toContain("股息率调整后的自由流通市值加权");
    const crawler = readFileSync(resolve("workers/crawler/src/index.ts"), "utf8");
    expect(crawler).toContain("0007_csi_300_500_1000.sql");
    expect(crawler).not.toContain("0010_hk_connect_soe_dividend.sql");
    expect(crawler).not.toContain("fund_dividend_events");
    const checks = splitSql(readFileSync(resolve("db/checks/hk_connect_soe.sql"), "utf8"));
    expect(checks.every((statement) => statement.startsWith("SELECT"))).toBe(true);
  });

  it("maps decimal driver rows back to the catalog read", async () => {
    const tables = catalog();
    const store = createHkConnectStore(fakeConn(driverRows(tables)));
    expect(await store.lines()).toEqual(readHkConnectLines(tables));
    expect(await store.relationships()).toEqual(readHkConnectRelationships(tables));
    expect(await store.scales(null)).toEqual(readHkConnectScales(tables, null));
    expect(await store.dividends(null)).toEqual(readHkConnectDividends(tables, null));
    expect(rowsOf({ rows: [{ code: "513910" }] })).toEqual([{ code: "513910" }]);
  });

  it("formats the reviewed decimal widths", () => {
    expect(moneyText("2994046791.97")).toBe("2994046791.97");
    expect(turnoverText("0.639")).toBe("0.6390");
    expect(feeText("0.0900")).toBe("0.09");
    expect(shareText("371490913.4000")).toBe("371490913.4");
    expect(cashPer10Text("0.100000")).toBe("0.1");
  });
});
