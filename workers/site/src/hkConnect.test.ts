import { createHkConnectCatalogRead } from "@quki/db";
import {
  HK_CONNECT_AUM_RULE,
  type FundDividendHistory,
  type FundLinesResponse,
  type FundRelationshipsResponse,
  type FundScalesResponse,
} from "@quki/types";
import { describe, expect, it, vi } from "vitest";

import { loadHkConnectCatalog } from "../../../packages/db/src/hkConnectCatalog.js";
import { createApp, type MarketSource } from "./app.js";

function funds() {
  return createHkConnectCatalogRead(loadHkConnectCatalog());
}

function app(): ReturnType<typeof createApp> {
  const catalog = funds();
  const source: MarketSource = {
    mode: "fixture",
    async listInstruments() {
      return [];
    },
    async getDailyBars() {
      return [];
    },
    async countInstruments() {
      return 0;
    },
    getHkConnectLines: () => catalog.lines(),
    getHkConnectRelationships: () => catalog.relationships(),
    getHkConnectScales: (code) => catalog.scales(code),
    getHkConnectDividends: (code) => catalog.dividends(code),
  };
  return createApp(source);
}

function bare(): ReturnType<typeof createApp> {
  const source: MarketSource = {
    mode: "tidb",
    async listInstruments() {
      return [];
    },
    async getDailyBars() {
      return [];
    },
    async countInstruments() {
      return 0;
    },
  };
  return createApp(source);
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function required<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(label);
  return value;
}

function addYuan(values: string[]): string {
  const cents = values.reduce((sum, value) => {
    const [whole, frac = ""] = value.split(".");
    return sum + BigInt(`${whole ?? "0"}${frac.padEnd(2, "0").slice(0, 2)}`);
  }, 0n);
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

function sharesTimesCash(shares: string, per10: string): string {
  const shareFrac = shares.split(".")[1] ?? "";
  const cashFrac = per10.split(".")[1] ?? "";
  const product = BigInt(shares.replace(".", "")) * BigInt(per10.replace(".", ""));
  const frac = shareFrac.length + cashFrac.length;
  const cents = (product * 100n) / (10n * 10n ** BigInt(frac));
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

describe("hk-connect read API", () => {
  it("groups each index line without adding feeder scale to ETF scale", async () => {
    const body = await readJson<FundLinesResponse>(
      await app().request("/api/funds/hk-connect-soe/lines"),
    );
    expect(body.lines).toHaveLength(3);
    const csi = required(
      body.lines.find((line) => line.index.code === "931233.CSI"),
      "931233",
    );
    expect(csi.index.buyable).toBe(false);
    expect(csi.etfs.map((group) => group.product.code)).toEqual([
      "513910",
      "159266",
      "159333",
      "159281",
    ]);
    expect(csi.etfs.every((group) => group.feederAumInsideEtf)).toBe(true);
    expect(csi.ordinaryIndexFunds.map((fund) => fund.code)).toEqual(["025189", "025190"]);
    const hang = required(
      body.lines.find((line) => line.index.code === "HSSCSOY.HI"),
      "HSSCSOY",
    );
    expect(hang.etfs).toHaveLength(1);
    const hangEtf = required(hang.etfs[0], "513920");
    expect(hangEtf.product.code).toBe("513920");
    expect(hangEtf.feeders.map((fund) => fund.code)).toEqual(["020866", "020867"]);
    const soe = required(
      body.lines.find((line) => line.index.code === "931722.CSI"),
      "931722",
    );
    expect(soe.index.rules.weighting).toBe("股息率调整后的自由流通市值加权");
    expect(soe.index.rules.singleSampleCapPct).toBe("10");
    expect(soe.index.rules.financeRealEstateCapPct).toBe("2");
    expect(soe.index.observedWeights.map((row) => row.weightPct)).toEqual([
      "11.83",
      "10.65",
      "10.55",
      "9.59",
      "8.08",
    ]);
    expect(body.productsWithoutConfirmedNav).toEqual([
      "931233.CSI",
      "931722.CSI",
      "HSSCSOY.HI",
      "032045",
      "032236",
    ]);
    const text = JSON.stringify(body);
    expect(text).not.toContain("3986656399.86");
    expect(text).not.toContain("2994046791.97");
  });

  it("returns relationships with feeder assets inside the ETF", async () => {
    const response = await app().request("/api/funds/hk-connect-soe/relationships");
    const body = await readJson<FundRelationshipsResponse>(response);
    expect(response.status).toBe(200);
    expect(body.edges).toHaveLength(28);
    const feeders = body.edges.filter((edge) => edge.relation === "target_etf_of_feeder");
    expect(feeders.every((edge) => edge.aumNested && edge.minNetAssetPct === "90")).toBe(true);
    const ordinary = body.edges.filter(
      (edge) => edge.relation === "tracked_by_ordinary_index_fund",
    );
    expect(ordinary.map((edge) => edge.toCode).sort()).toEqual(["025189", "025190"]);
    expect(ordinary.every((edge) => edge.aumNested === false)).toBe(true);
  });

  it("serves confirmed NAV and labeled approximate turnover", async () => {
    const cShare = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=023573"),
    );
    expect(cShare.snapshots).toEqual([
      expect.objectContaining({
        asOf: "2026-09-30",
        status: "confirmed",
        navYuan: "42714519.44",
        unit: "yuan",
        officialExchangeTurnover: null,
      }),
    ]);
    const etf = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=513910"),
    );
    expect(etf.snapshots.map((row) => row.asOf)).not.toContain("2026-12-07");
    const approx = etf.snapshots.find((row) => row.status === "approximate");
    expect(approx).toMatchObject({
      turnoverAvgYi: "1.0799",
      unit: "yi_cny",
      officialExchangeTurnover: false,
      method: "新浪日K成交量×收盘价",
      window: "2026-11-13..2026-12-10",
      navYuan: null,
    });
    const newer = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=032045"),
    );
    expect(newer.snapshots).toEqual([]);
    const hang = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=513920"),
    );
    expect(hang.snapshots.every((row) => row.status === "confirmed")).toBe(true);
    expect((await app().request("/api/funds/hk-connect-soe/scales?code=999999")).status).toBe(404);
    expect((await app().request("/api/funds/hk-connect-soe/scales?code=drop table")).status).toBe(
      400,
    );
  });

  it("exposes the nesting rule on scales", async () => {
    const lines = await readJson<FundLinesResponse>(
      await app().request("/api/funds/hk-connect-soe/lines"),
    );
    const feeder = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=021142"),
    );
    expect(feeder.aumRule).toBe(HK_CONNECT_AUM_RULE);
    expect(feeder.aumRule).toBe(lines.aumRule);
    expect(feeder.aumRule).toContain("两层不得相加");
    expect(feeder.snapshots.length).toBeGreaterThan(0);
    expect(
      feeder.snapshots.every(
        (row) => row.scaleNesting === "inside_target_etf" && row.targetEtf === "513910",
      ),
    ).toBe(true);
    const etf = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=513910"),
    );
    expect(etf.snapshots.length).toBeGreaterThan(0);
    expect(
      etf.snapshots.every(
        (row) => row.scaleNesting === "etf_includes_feeders" && row.targetEtf === null,
      ),
    ).toBe(true);
    const ordinary = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=025189"),
    );
    expect(ordinary.snapshots.length).toBeGreaterThan(0);
    expect(
      ordinary.snapshots.every(
        (row) => row.scaleNesting === "direct_index" && row.targetEtf === null,
      ),
    ).toBe(true);
  });

  it("keeps pending dividend cash totals null and does not reduce share count", async () => {
    const response = await app().request("/api/funds/hk-connect-soe/dividends?code=520900");
    const body = await readJson<FundDividendHistory>(response);
    expect(body.shareCountEffect).toBe("none");
    const pending = body.events.filter((event) => event.amountStatus === "pending");
    expect(pending.map((event) => [event.recordDate, event.cashTotalYuan])).toEqual([
      ["2026-08-14", null],
      ["2026-11-13", null],
    ]);
    expect(pending.every((event) => event.shareCountReduced === false)).toBe(true);
    const text = JSON.stringify(body);
    const scales = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales?code=520900"),
    );
    const shares = required(
      scales.snapshots.find((row) => row.status === "confirmed" && row.shares)?.shares ?? undefined,
      "520900 shares",
    );
    for (const event of pending) {
      expect(text).not.toContain(sharesTimesCash(shares, event.cashPer10));
    }
    const derived = await readJson<FundDividendHistory>(
      await app().request("/api/funds/hk-connect-soe/dividends?code=520990"),
    );
    expect(derived.events.find((event) => event.recordDate === "2025-12-22")).toMatchObject({
      amountStatus: "derived",
      cashTotalYuan: "137992974.84",
      cashPer10: "0.246",
    });
    const ordinary = await readJson<FundDividendHistory>(
      await app().request("/api/funds/hk-connect-soe/dividends?code=025189"),
    );
    expect(ordinary.events).toEqual([]);
  });

  it("does not serve the catalog when the fund methods are unwired", async () => {
    const response = await bare().request("/api/funds/hk-connect-soe/lines");
    expect(response.status).toBe(503);
    const body = await readJson<{ message: string }>(response);
    expect(body.message).toBe("港股通央企红利产品线尚未接入");
    expect(JSON.stringify(body)).not.toContain("42714519.44");
  });

  it("redacts connection strings from storage errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const source: MarketSource = {
      mode: "tidb",
      async listInstruments() {
        return [];
      },
      async getDailyBars() {
        return [];
      },
      async countInstruments() {
        return 0;
      },
      async getHkConnectLines() {
        throw new Error("connect mysql://user:secret@tidb.example/quki failed");
      },
    };
    try {
      const response = await createApp(source).request("/api/funds/hk-connect-soe/lines");
      expect(response.status).toBe(503);
      const body = await readJson<{ message: string }>(response);
      expect(body.message).toBe("存储不可用");
      expect(JSON.stringify(body)).not.toContain("secret");
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("logs fund read failures and does not return driver or SQL text", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Unknown column 'nav_yuan' in field list");
    const source: MarketSource = {
      mode: "tidb",
      async listInstruments() {
        return [];
      },
      async getDailyBars() {
        return [];
      },
      async countInstruments() {
        return 0;
      },
      async getHkConnectLines() {
        throw failure;
      },
      async getHkConnectRelationships() {
        throw failure;
      },
      async getHkConnectScales() {
        throw failure;
      },
      async getHkConnectDividends() {
        throw failure;
      },
    };
    try {
      for (const path of [
        "/api/funds/hk-connect-soe/lines",
        "/api/funds/hk-connect-soe/relationships",
        "/api/funds/hk-connect-soe/scales",
        "/api/funds/hk-connect-soe/dividends",
      ]) {
        const response = await createApp(source).request(path);
        expect(response.status).toBe(503);
        const body = await readJson<{ message: string }>(response);
        expect(body.message).toBe("存储不可用");
        const text = JSON.stringify(body);
        expect(text).not.toContain("Unknown column");
        expect(text).not.toContain("nav_yuan");
      }
      expect(spy.mock.calls.map((call) => String(call[0]))).toEqual([
        "hk-connect lines failed",
        "hk-connect relationships failed",
        "hk-connect scales failed",
        "hk-connect dividends failed",
      ]);
      expect(spy.mock.calls.every((call) => call[1] === failure)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("does not publish a sum of ETF and feeder assets", async () => {
    const lines = await readJson<FundLinesResponse>(
      await app().request("/api/funds/hk-connect-soe/lines"),
    );
    const scales = await readJson<FundScalesResponse>(
      await app().request("/api/funds/hk-connect-soe/scales"),
    );
    const navs = scales.snapshots.flatMap((row) =>
      ["513910", "021142", "021143"].includes(row.code) && row.status === "confirmed" && row.navYuan
        ? [row.navYuan]
        : [],
    );
    expect(navs).toHaveLength(3);
    const summed = addYuan(navs);
    expect(summed).toBe("3986656399.86");
    const text = `${JSON.stringify(lines)}\n${JSON.stringify(scales)}`;
    expect(text).not.toContain(summed);
  });
});
