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
  parseHkConnectCatalog,
  readHkConnectDividends,
  readHkConnectLines,
  readHkConnectRelationships,
  readHkConnectScales,
  renderHkConnectSeedSql,
  weightText,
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
    expect(() =>
      acceptStagingDividend({
        ...pending,
        amountStatus: "exact",
        cashTotalYuan: "14909367.97",
      }),
    ).toThrow(/尚未披露/);
    expect(() =>
      acceptStagingDividend({
        ...pending,
        code: "513910",
        recordDate: "2026-01-15",
        exDate: "2026-01-16",
        cashTotalYuan: "1.00",
      }),
    ).toThrow(/待披露分红不能写入现金总额/);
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
    expect(feeText("0.0750")).toBe("0.075");
    expect(feeText("0.125")).toBe("0.125");
    expect(weightText("11.8300")).toBe("11.83");
    expect(weightText("11.8250")).toBe("11.825");
    expect(() => feeText("0.07501")).toThrow(/exceeds 4 places/);
    expect(() => weightText("11.82501")).toThrow(/exceeds 4 places/);
    expect(shareText("371490913.4000")).toBe("371490913.4");
    expect(cashPer10Text("0.100000")).toBe("0.1");
  });
});

describe("hk-connect read path", () => {
  it("loads a later quarter and a disclosed total without the snapshot gate", () => {
    const raw = JSON.parse(
      readFileSync(resolve("data/seed/hk-connect-soe/catalog.json"), "utf8"),
    ) as {
      dividendEvents: Array<{
        code: string;
        recordDate: string;
        amountStatus: string;
        cashTotalYuan: string | null;
      }>;
      scaleSnapshots: unknown[];
    };
    const pending = raw.dividendEvents.find(
      (row) => row.code === "520900" && row.recordDate === "2026-08-14",
    );
    if (!pending) throw new Error("missing 520900 dividend");
    pending.amountStatus = "exact";
    pending.cashTotalYuan = "14909367.97";
    raw.scaleSnapshots.push({
      displayOrder: 9000,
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
    const tables = parseHkConnectCatalog(raw);
    expect(readHkConnectDividends(tables, "520900")?.events).toContainEqual(
      expect.objectContaining({
        recordDate: "2026-08-14",
        amountStatus: "exact",
        cashTotalYuan: "14909367.97",
      }),
    );
    expect(readHkConnectScales(tables, "513910")?.snapshots.map((row) => row.asOf)).toContain(
      "2026-12-31",
    );
    expect(readHkConnectLines(tables).lines).toHaveLength(3);
    expect(() => assertSeedCatalog(tables)).toThrow(/种子目录行数/);
    const loaded = loadHkConnectCatalog();
    expect(
      loaded.dividendEvents.find((row) => row.code === "520900" && row.recordDate === "2026-08-14")
        ?.amountStatus,
    ).toBe("pending");
    expect(loaded.scaleSnapshots.some((row) => row.asOf === "2026-12-31")).toBe(false);
  });

  it("reads a disclosed total and a previously rejected scale", () => {
    const tables = catalog();
    const event = tables.dividendEvents.find(
      (row) => row.code === "520900" && row.recordDate === "2026-08-14",
    );
    if (!event) throw new Error("missing 520900 dividend");
    event.amountStatus = "exact";
    event.cashTotalYuan = "14909367.97";
    tables.scaleSnapshots.push({
      displayOrder: 901,
      code: "513910",
      asOf: "2026-12-07",
      metric: "reported_nav",
      status: "confirmed",
      navYuan: "2662000000.00",
      shares: null,
      turnoverAvgYi: null,
      unit: "yuan",
      windowStart: null,
      windowEnd: null,
      window: null,
      method: "基金定期报告",
      sourceUrl: null,
      officialExchangeTurnover: null,
    });
    expect(readHkConnectDividends(tables, "520900")?.events).toContainEqual(
      expect.objectContaining({
        recordDate: "2026-08-14",
        amountStatus: "exact",
        cashTotalYuan: "14909367.97",
        shareCountReduced: false,
      }),
    );
    expect(readHkConnectScales(tables, "513910")?.snapshots.map((row) => row.asOf)).toContain(
      "2026-12-07",
    );
    expect(readHkConnectLines(tables).lines).toHaveLength(3);
    expect(readHkConnectRelationships(tables).edges).toHaveLength(28);
  });

  it("keeps a pasted yuan figure out of staging and readable once stored", () => {
    expect(() =>
      acceptStagingScale({
        code: "513920",
        asOf: "2026-12-31",
        metric: "reported_nav",
        status: "confirmed",
        navYuan: "26.62",
        shares: null,
        turnoverAvgYi: null,
        window: null,
        method: "基金定期报告",
        sourceUrl: null,
        ingest: true,
      }),
    ).toThrow(/未经一手报告确认/);
    const tables = catalog();
    const row = tables.scaleSnapshots.find((item) => item.code === "513920");
    if (!row) throw new Error("missing 513920 scale");
    row.navYuan = "26.62";
    expect(readHkConnectScales(tables, "513920")?.snapshots).toContainEqual(
      expect.objectContaining({ navYuan: "26.62", scaleNesting: "etf_includes_feeders" }),
    );
  });

  it("does not let one table's bad row fail the other reads", () => {
    const pendingTotal = catalog();
    const pending = pendingTotal.dividendEvents.find((row) => row.amountStatus === "pending");
    if (!pending) throw new Error("missing pending dividend");
    pending.cashTotalYuan = "1.00";
    expect(() => readHkConnectDividends(pendingTotal, null)).toThrow(/待披露/);
    expect(() => readHkConnectLines(pendingTotal)).toThrow(/待披露/);
    expect(readHkConnectScales(pendingTotal, "513910")?.snapshots.length).toBeGreaterThan(0);
    expect(readHkConnectRelationships(pendingTotal).edges).toHaveLength(28);

    const badWeight = catalog();
    const weight = badWeight.observedWeights[0];
    if (!weight) throw new Error("missing weight");
    weight.weightPct = "11.82501";
    expect(() => readHkConnectLines(badWeight)).toThrow(/观察权重/);
    expect(readHkConnectScales(badWeight, null)?.aumRule).toContain("不得相加");
    expect(readHkConnectDividends(badWeight, null)?.shareCountEffect).toBe("none");
    expect(readHkConnectRelationships(badWeight).edges).toHaveLength(28);

    const badScale = catalog();
    const scale = badScale.scaleSnapshots.find((row) => row.status === "confirmed");
    if (!scale) throw new Error("missing scale");
    scale.navYuan = null;
    expect(() => readHkConnectScales(badScale, null)).toThrow(/已确认规模/);
    expect(() => readHkConnectLines(badScale)).toThrow(/已确认规模/);
    expect(readHkConnectDividends(badScale, "520900")?.events.length).toBeGreaterThan(0);
    expect(readHkConnectRelationships(badScale).edges).toHaveLength(28);

    const badRule = catalog();
    const rule = badRule.indexRules[0];
    if (!rule) throw new Error("missing rule");
    rule.weighting = "个股可超 10";
    expect(() => readHkConnectRelationships(badRule)).toThrow(/编制方案/);
    expect(readHkConnectScales(badRule, "025189")?.snapshots[0]).toMatchObject({
      scaleNesting: "direct_index",
      targetEtf: null,
    });
    expect(readHkConnectDividends(badRule, "025189")?.events).toEqual([]);

    const reduced = catalog();
    const event = reduced.dividendEvents[0];
    if (!event) throw new Error("missing dividend");
    (event as { shareCountReduced: boolean }).shareCountReduced = true;
    expect(() => readHkConnectDividends(reduced, null)).toThrow(/不减少持有人份额/);
    expect(readHkConnectScales(reduced, "513910")?.snapshots.length).toBeGreaterThan(0);
  });

  it("refuses a scale row whose product is unknown", () => {
    const tables = catalog();
    tables.scaleSnapshots.push({
      displayOrder: 902,
      code: "999999",
      asOf: "2026-09-30",
      metric: "reported_nav",
      status: "confirmed",
      navYuan: "1.00",
      shares: null,
      turnoverAvgYi: null,
      unit: "yuan",
      windowStart: null,
      windowEnd: null,
      window: null,
      method: "基金定期报告",
      sourceUrl: null,
      officialExchangeTurnover: null,
    });
    expect(() => readHkConnectScales(tables, null)).toThrow(/未知产品/);
    expect(() => readHkConnectScales(tables, "513910")).toThrow(/未知产品/);
    expect(() => readHkConnectLines(tables)).toThrow(/未知产品/);
    expect(readHkConnectDividends(tables, "520900")?.events.length).toBeGreaterThan(0);
  });

  it("rejects an index scale row on every scales read", () => {
    const tables = catalog();
    tables.scaleSnapshots.push({
      displayOrder: 903,
      code: "931233.CSI",
      asOf: "2026-09-30",
      metric: "reported_nav",
      status: "confirmed",
      navYuan: "1.00",
      shares: null,
      turnoverAvgYi: null,
      unit: "yuan",
      windowStart: null,
      windowEnd: null,
      window: null,
      method: "基金定期报告",
      sourceUrl: null,
      officialExchangeTurnover: null,
    });
    expect(() => readHkConnectScales(tables, null)).toThrow(/指数没有规模/);
    expect(() => readHkConnectScales(tables, "513910")).toThrow(/指数没有规模/);
    expect(() => readHkConnectLines(tables)).toThrow(/指数没有规模/);
    expect(readHkConnectDividends(tables, "520900")?.events.length).toBeGreaterThan(0);
  });

  it("checks feeder targets from the product rows the scale and dividend routes already load", () => {
    const missing = catalog();
    const feeder = missing.products.find((row) => row.code === "021142");
    if (!feeder) throw new Error("missing 021142");
    feeder.targetEtf = "999999";
    expect(() => readHkConnectScales(missing, "021142")).toThrow(/目标 ETF/);
    expect(() => readHkConnectDividends(missing, "021142")).toThrow(/目标 ETF/);

    const ordinary = catalog();
    const ordinaryFeeder = ordinary.products.find((row) => row.code === "021142");
    if (!ordinaryFeeder) throw new Error("missing 021142");
    ordinaryFeeder.targetEtf = "025189";
    expect(() => readHkConnectScales(ordinary, null)).toThrow(/目标 ETF/);

    const otherLine = catalog();
    const otherFeeder = otherLine.products.find((row) => row.code === "021142");
    if (!otherFeeder) throw new Error("missing 021142");
    otherFeeder.targetEtf = "513920";
    expect(() => readHkConnectScales(otherLine, "513910")).toThrow(/目标 ETF/);
    expect(() => readHkConnectDividends(otherLine, "520900")).toThrow(/目标 ETF/);

    const tracked = catalog();
    const trackedFeeder = tracked.products.find((row) => row.code === "021142");
    if (!trackedFeeder) throw new Error("missing 021142");
    trackedFeeder.tracksIndex = "513910";
    trackedFeeder.lineCode = "513910";
    expect(() => readHkConnectScales(tracked, "021142")).toThrow(/指数不存在/);

    const droppedIndex = catalog();
    droppedIndex.products = droppedIndex.products.filter((row) => row.code !== "931722.CSI");
    expect(() => readHkConnectDividends(droppedIndex, null)).toThrow(/缺少指数 931722.CSI/);

    const unknownDividend = catalog();
    const dividend = unknownDividend.dividendEvents[0];
    if (!dividend) throw new Error("missing dividend");
    dividend.code = "999999";
    expect(() => readHkConnectDividends(unknownDividend, null)).toThrow(/分红指向未知产品/);
    expect(readHkConnectScales(unknownDividend, "513910")?.snapshots.length).toBeGreaterThan(0);

    const unknownWeight = catalog();
    const weight = unknownWeight.observedWeights[0];
    if (!weight) throw new Error("missing weight");
    weight.indexCode = "999999";
    expect(() => readHkConnectLines(unknownWeight)).toThrow(/观察权重指向未知指数/);
    expect(readHkConnectScales(unknownWeight, "513910")?.snapshots.length).toBeGreaterThan(0);
    expect(readHkConnectDividends(unknownWeight, "520900")?.events.length).toBeGreaterThan(0);
  });

  it("reads four-decimal fees and weights and queries only the tables each route needs", async () => {
    const tables = catalog();
    const rows = driverRows(tables);
    const products = rows.fund_products;
    const weights = rows.fund_index_weight_observations;
    if (!products || !weights) throw new Error("missing driver tables");
    const product = products.find((row) => row.code === "032236");
    const observed = weights.find((row) => row.constituent === "0857.HK");
    if (!product || !observed) throw new Error("missing driver row");
    product.management_fee_pct = "0.0750";
    observed.weight_pct = "11.8250";
    const lines = await createHkConnectStore(fakeConn(rows)).lines();
    const feeder = lines.lines
      .flatMap((line) => line.etfs.flatMap((group) => group.feeders))
      .find((fund) => fund.code === "032236");
    expect(feeder?.managementFeePct).toBe("0.075");
    expect(
      lines.lines
        .find((line) => line.index.code === "931722.CSI")
        ?.index.observedWeights.find((row) => row.constituent === "0857.HK")?.weightPct,
    ).toBe("11.825");
    const scales = await createHkConnectStore(fakeConn(rows)).scales("032236");
    expect(scales?.snapshots).toEqual([]);
    expect((await createHkConnectStore(fakeConn(rows)).relationships()).edges).toHaveLength(28);

    const broken = driverRows(tables);
    const brokenWeights = broken.fund_index_weight_observations;
    const bad = brokenWeights?.[0];
    if (!bad) throw new Error("missing weight row");
    bad.weight_pct = "11.82501";
    const brokenStore = createHkConnectStore(fakeConn(broken));
    await expect(brokenStore.lines()).rejects.toThrow(/exceeds 4 places/);
    expect((await brokenStore.scales(null))?.snapshots.length).toBeGreaterThan(0);
    expect((await brokenStore.dividends(null))?.events.length).toBeGreaterThan(0);
    expect((await brokenStore.relationships()).edges).toHaveLength(28);

    await expectQueries(tables, (store) => store.lines(), [
      "fund_products",
      "fund_index_rules",
      "fund_index_weight_observations",
      "fund_relationships",
      "fund_scale_snapshots",
      "fund_dividend_events",
    ]);
    await expectQueries(tables, (store) => store.relationships(), [
      "fund_products",
      "fund_index_rules",
      "fund_relationships",
    ]);
    await expectQueries(tables, (store) => store.scales("513910"), [
      "fund_products",
      "fund_scale_snapshots",
    ]);
    await expectQueries(tables, (store) => store.dividends("520900"), [
      "fund_products",
      "fund_dividend_events",
    ]);

    const failing = driverRows(tables);
    const store = createHkConnectStore({
      async execute(sql) {
        if (sql.includes("FROM fund_dividend_events")) {
          throw new Error("SELECT failed on fund_dividend_events");
        }
        const table = Object.keys(failing).find((name) => sql.includes(`FROM ${name}`));
        if (!table) throw new Error(`unexpected sql ${sql}`);
        return { rows: failing[table] ?? [] };
      },
    });
    expect((await store.scales("513910"))?.aumRule).toContain("不得相加");
    expect((await store.relationships()).edges).toHaveLength(28);
    await expect(store.dividends(null)).rejects.toThrow(/fund_dividend_events/);
    await expect(store.lines()).rejects.toThrow(/fund_dividend_events/);
  });
});

function expectQueries(
  tables: HkConnectTables,
  run: (store: ReturnType<typeof createHkConnectStore>) => Promise<unknown>,
  expected: string[],
): Promise<void> {
  const queried: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const rows = driverRows(tables);
  const store = createHkConnectStore({
    async execute(sql) {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      const table = Object.keys(rows).find((name) => sql.includes(`FROM ${name}`));
      if (!table) throw new Error(`unexpected sql ${sql}`);
      queried.push(table);
      return { rows: rows[table] ?? [] };
    },
  });
  return run(store).then(() => {
    expect(queried.slice().sort()).toEqual([...expected].sort());
    expect(maxInFlight).toBe(expected.length);
    expect(new Set(queried).size).toBe(queried.length);
  });
}
