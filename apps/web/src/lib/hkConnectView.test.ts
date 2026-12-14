import { readFileSync } from "node:fs";

import type { FundDividendEvent, FundLine, FundProduct, FundScaleReading } from "@quki/types";
import { describe, expect, it } from "vitest";

import {
  absentNavLabel,
  approximateCaption,
  cashTotalLabel,
  formatYi,
  formatYuan,
  lineOptionLabel,
  lineSearchValue,
  loadErrorText,
  presentLine,
  publicDividendNote,
  sourceHref,
} from "./hkConnectView.js";

function product(
  partial: Pick<FundProduct, "code" | "productType" | "scaleNesting"> & Partial<FundProduct>,
): FundProduct {
  return {
    name: partial.code,
    manager: null,
    shareClass: null,
    tracksIndex: "931233.CSI",
    targetEtf: null,
    lineCode: "931233.CSI",
    inception: "2024-01-01",
    managementFeePct: "0.50",
    custodyFeePct: "0.10",
    salesServiceFeePct: null,
    currency: "CNY",
    buyable: partial.productType !== "index",
    status: "confirmed",
    sourceUrl: null,
    notes: null,
    ...partial,
  };
}

function indexLine(partial: Partial<FundLine["index"]> = {}): FundLine {
  const index = product({
    code: "931233.CSI",
    name: "中证港股通央企红利指数",
    productType: "index",
    scaleNesting: "not_a_fund",
    buyable: false,
    currency: "HKD",
    tracksIndex: null,
    lineCode: "931233.CSI",
  });
  return {
    index: {
      ...index,
      rules: {
        launchDate: "2017-06-28",
        baseDate: "2014-11-14",
        basePoint: "1000",
        currency: "HKD",
        sampleCountRule: 50,
        weighting: "股息率加权",
        singleSampleCapPct: "10",
        financeRealEstateCapPct: null,
        weightFactorNote: null,
        rebalance: "每年12月第二个星期五的下一交易日",
        methodologyVersion: "2023年9月更新 V2.0",
        sampleCountObserved: 50,
        sampleCountObservedAsOf: "2026-11-30",
        sourceUrl: "https://example.com/method.pdf",
      },
      observedWeights: [],
      weightObservationNote: null,
      ...partial,
    },
    etfs: [],
    ordinaryIndexFunds: [],
  };
}

function scale(
  partial: Pick<FundScaleReading, "code" | "asOf" | "metric" | "status"> &
    Partial<FundScaleReading>,
): FundScaleReading {
  const approximate = partial.status === "approximate";
  return {
    navYuan: null,
    shares: null,
    turnoverAvgYi: null,
    unit: approximate ? "yi_cny" : "yuan",
    windowStart: null,
    windowEnd: null,
    window: null,
    method: approximate ? "新浪日K成交量×收盘价" : "报告净资产",
    sourceUrl: "https://example.com/scale.pdf",
    officialExchangeTurnover: approximate ? false : null,
    scaleNesting: "etf_includes_feeders",
    targetEtf: null,
    ...partial,
  };
}

function dividend(
  partial: Pick<FundDividendEvent, "code" | "recordDate" | "amountStatus"> &
    Partial<FundDividendEvent>,
): FundDividendEvent {
  return {
    exDate: partial.recordDate,
    cashPer10: "0.10",
    cashTotalYuan: partial.amountStatus === "pending" ? null : "100.00",
    shareCountReduced: false,
    schemeSourceUrl: "https://example.com/scheme.pdf",
    sourceUrl: "https://example.com/scheme.pdf",
    notes: null,
    ...partial,
  };
}

describe("港股通央企红利 presentation", () => {
  it("keeps feeder assets out of the ETF total", () => {
    const line = indexLine();
    const etfNav = "100000000.00";
    const feederNav = "25000000.50";
    line.etfs = [
      {
        product: product({
          code: "513910",
          name: "华夏中证港股通央企红利ETF",
          productType: "etf",
          scaleNesting: "etf_includes_feeders",
        }),
        feeders: [
          product({
            code: "021142",
            name: "华夏港股通央企红利ETF联接A",
            productType: "feeder",
            scaleNesting: "inside_target_etf",
            shareClass: "A",
            targetEtf: "513910",
          }),
        ],
        feederAumInsideEtf: true,
      },
    ];
    line.ordinaryIndexFunds = [
      product({
        code: "025189",
        name: "交银中证港股通央企红利指数A",
        productType: "ordinary_index_fund",
        scaleNesting: "direct_index",
        shareClass: "A",
        targetEtf: null,
      }),
    ];
    const view = presentLine(
      line,
      [
        scale({
          code: "513910",
          asOf: "2026-09-30",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: etfNav,
        }),
        scale({
          code: "021142",
          asOf: "2026-09-30",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: feederNav,
          scaleNesting: "inside_target_etf",
          targetEtf: "513910",
        }),
        scale({
          code: "025189",
          asOf: "2026-09-30",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "3000000.00",
          scaleNesting: "direct_index",
        }),
      ],
      [],
    );
    const text = JSON.stringify(view);
    expect(text).toContain(formatYuan(etfNav));
    expect(text).toContain(formatYuan(feederNav));
    expect(text).not.toContain(formatYuan("125000000.50"));
    expect(text).not.toContain("125000000.50");
    expect(text).not.toContain("合计");
    expect(view.etfs[0]?.feeders.map((row) => row.code)).toEqual(["021142"]);
    expect(view.etfs[0]?.feeders[0]?.nestingLabel).toBe("联接 · 规模已含于目标 ETF");
    expect(view.ordinary.map((row) => row.code)).toEqual(["025189"]);
    expect(view.ordinary[0]?.nestingLabel).toBe("直接跟踪指数 · 无目标 ETF");
    expect(view.etfs.some((block) => block.feeders.some((row) => row.code === "025189"))).toBe(
      false,
    );
  });

  it("lists each reported NAV and does not add quarters together", () => {
    const line = indexLine();
    line.etfs = [
      {
        product: product({
          code: "513910",
          productType: "etf",
          scaleNesting: "etf_includes_feeders",
        }),
        feeders: [],
        feederAumInsideEtf: true,
      },
    ];
    const view = presentLine(
      line,
      [
        scale({
          code: "513910",
          asOf: "2026-09-30",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "100000000.00",
        }),
        scale({
          code: "513910",
          asOf: "2026-12-31",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "40000000.00",
        }),
      ],
      [],
    );
    const nav = view.etfs[0]?.product.nav;
    expect(nav?.kind).toBe("amounts");
    if (nav?.kind !== "amounts") return;
    expect(nav.rows.map((row) => row.asOf)).toEqual(["2026-12-31", "2026-09-30"]);
    expect(JSON.stringify(nav)).not.toContain(formatYuan("140000000.00"));
  });

  it("labels a new share without a report, and an ETF without approximate turnover", () => {
    const fresh = product({
      code: "032045",
      productType: "feeder",
      scaleNesting: "inside_target_etf",
      inception: "2026-11-30",
      targetEtf: "520660",
    });
    expect(absentNavLabel(fresh, "2026-09-30")).toBe("—（新设份额，无 2026-09-30 报告规模）");
    expect(absentNavLabel(fresh, null)).toBe("—（无报告期净资产）");
    const line = indexLine();
    line.etfs = [
      {
        product: product({
          code: "513920",
          productType: "etf",
          scaleNesting: "etf_includes_feeders",
        }),
        feeders: [fresh],
        feederAumInsideEtf: true,
      },
    ];
    const view = presentLine(
      line,
      [
        scale({
          code: "513920",
          asOf: "2026-09-30",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "3510460340.27",
        }),
      ],
      [],
    );
    expect(view.etfs[0]?.product.turnover).toEqual({
      kind: "none",
      label: "—",
      caption: "无近似成交额",
    });
    expect(view.etfs[0]?.feeders[0]?.nav).toEqual({
      kind: "absent",
      label: "—（新设份额，无 2026-09-30 报告规模）",
    });
    expect(formatYuan("3510460340.27")).toBe("3,510,460,340.27 元");
    expect(formatYi("3510460340.27")).toBe("35.10 亿元");
    expect(formatYi("2994046791.97")).toBe("29.94 亿元");
    expect(formatYi("100000.00")).toBeNull();
  });

  it("marks approximate turnover as approximate and not an official figure", () => {
    const line = indexLine();
    line.etfs = [
      {
        product: product({
          code: "513910",
          productType: "etf",
          scaleNesting: "etf_includes_feeders",
        }),
        feeders: [],
        feederAumInsideEtf: true,
      },
    ];
    const view = presentLine(
      line,
      [
        scale({
          code: "513910",
          asOf: "2026-12-10",
          metric: "approximate_turnover",
          status: "approximate",
          turnoverAvgYi: "1.0799",
          windowStart: "2026-11-13",
          windowEnd: "2026-12-10",
          window: "2026-11-13..2026-12-10",
        }),
      ],
      [],
    );
    const turnover = view.etfs[0]?.product.turnover;
    expect(turnover?.kind).toBe("amounts");
    if (turnover?.kind !== "amounts") return;
    expect(turnover.rows[0]).toMatchObject({
      amountLabel: "1.0799 亿元",
      caption: "近似 · 新浪日K成交量×收盘价 · 非官方",
      windowLabel: "2026-11-13 至 2026-12-10",
    });
    expect(turnover.rows[0]?.caption.startsWith("近似")).toBe(true);
    expect(turnover.rows[0]?.caption.endsWith("非官方")).toBe(true);
    expect(approximateCaption("")).toBe("近似 · 非官方");
  });

  it("shows pending cash totals as 待披露 and keeps derived notes", () => {
    expect(cashTotalLabel({ amountStatus: "pending", cashTotalYuan: null })).toEqual({
      label: "待披露",
      pending: true,
    });
    expect(cashTotalLabel({ amountStatus: "pending", cashTotalYuan: "0" })).toEqual({
      label: "待披露",
      pending: true,
    });
    expect(cashTotalLabel({ amountStatus: "pending", cashTotalYuan: "999999.99" })).toEqual({
      label: "待披露",
      pending: true,
    });
    const line = indexLine();
    line.etfs = [
      {
        product: product({
          code: "520900",
          productType: "etf",
          scaleNesting: "etf_includes_feeders",
        }),
        feeders: [],
        feederAumInsideEtf: true,
      },
    ];
    const view = presentLine(
      line,
      [],
      [
        dividend({
          code: "520900",
          recordDate: "2026-11-13",
          amountStatus: "pending",
          cashPer10: "0.101",
          cashTotalYuan: "999999.99",
          notes: "现金总额无一手披露，保持 null。",
          schemeSourceUrl: "https://example.com/scheme.pdf",
          sourceUrl: "https://example.com/notice.pdf",
        }),
        dividend({
          code: "520900",
          recordDate: "2025-12-22",
          amountStatus: "derived",
          cashTotalYuan: "137992974.84",
          notes: "年报差额",
          schemeSourceUrl: "https://example.com/scheme.pdf",
          sourceUrl: "https://example.com/notice.pdf",
        }),
        dividend({
          code: "520900",
          recordDate: "2024-12-13",
          amountStatus: "exact",
          cashTotalYuan: "19734205.40",
        }),
      ],
    );
    const text = JSON.stringify(view.dividends);
    expect(view.dividends.map((row) => row.recordDate)).toEqual([
      "2026-11-13",
      "2025-12-22",
      "2024-12-13",
    ]);
    expect(view.dividends[0]).toMatchObject({
      totalLabel: "待披露",
      totalPending: true,
      statusLabel: "待披露",
      cashPer10Label: "0.101 元",
      schemeHref: "https://example.com/scheme.pdf",
      noticeHref: "https://example.com/notice.pdf",
    });
    expect(text).not.toContain("999999.99");
    expect(view.dividends[0]?.notes).toBe("现金总额无一手披露");
    expect(view.dividends[0]?.notes).not.toContain("null");
    expect(view.dividends[1]).toMatchObject({
      totalLabel: formatYuan("137992974.84"),
      statusLabel: "年报推算",
      notes: "年报差额",
    });
    expect(
      publicDividendNote(
        "137992974.84 = 2025年报利润分配全年合计 297079955.00 − 首次 159086980.16。年报该行与差额一致，amount_status 保持 derived。",
      ),
    ).toBe(
      "137992974.84 = 2025年报利润分配全年合计 297079955.00 − 首次 159086980.16。年报该行与差额一致",
    );
    expect(view.dividends[2]?.statusLabel).toBe("已披露");
    expect(view.dividends[2]?.singleHref).toBe("https://example.com/scheme.pdf");
  });

  it("keeps observed weights outside the index rule fields", () => {
    const line = indexLine({
      code: "931722.CSI",
      rules: {
        launchDate: "2023-09-13",
        baseDate: "2016-12-30",
        basePoint: "1000",
        currency: "HKD",
        sampleCountRule: 50,
        weighting: "股息率调整后的自由流通市值加权",
        singleSampleCapPct: "10",
        financeRealEstateCapPct: "2",
        weightFactorNote: "权重因子随样本股定期调整而调整。",
        rebalance: "每年12月第二个星期五的下一交易日",
        methodologyVersion: "2023年9月更新 V1.0",
        sampleCountObserved: 49,
        sampleCountObservedAsOf: "2026-11-30",
        sourceUrl: "https://example.com/931722.pdf",
      },
      observedWeights: [
        {
          asOf: "2026-11-30",
          constituent: "0857.HK",
          name: "中国石油股份",
          weightPct: "11.83",
          kind: "observed_weight_between_rebalances",
          status: "observed",
          sourceUrl: "https://example.com/factsheet.pdf",
        },
      ],
      weightObservationNote: "这些是事实表在 as_of 当日的观察权重，不是编制方案里的样本权重上限。",
    });
    const view = presentLine(line, [], []);
    expect(JSON.stringify(view.rules)).not.toContain("11.83");
    expect(view.rules.singleSampleCap).toBe("10%");
    expect(view.observedNote).toContain("不是编制方案");
    expect(view.observedNote).toContain("2026-11-30");
    expect(view.observedNote).not.toContain("as_of");
    expect(view.observed[0]?.weightLabel).toBe("11.83%");
    expect(view.notBuyableLabel).toBe("不可直接买入");
  });

  it("chooses a known line and hides driver text from load errors", () => {
    expect(lineSearchValue(["931233.CSI", "931722.CSI", "HSSCSOY.HI"], "931722.CSI")).toBe(
      "931722.CSI",
    );
    expect(lineSearchValue(["931233.CSI", "931722.CSI"], "nope")).toBe("931233.CSI");
    expect(lineOptionLabel("HSSCSOY.HI")).toBe("恒生 HSSCSOY");
    expect(lineOptionLabel("999999.CSI")).toBe("999999");
    expect(loadErrorText(new Error("存储不可用"))).toBe("存储不可用");
    expect(loadErrorText(new Error("select * from fund_products"))).toBe("港股通央企红利加载失败");
    expect(sourceHref("javascript:alert(1)")).toBeNull();
    expect(sourceHref("https://example.com/a.pdf")).toBe("https://example.com/a.pdf");
    const main = readFileSync(new URL("../main.tsx", import.meta.url), "utf8");
    const header = readFileSync(new URL("../components/AppHeader.tsx", import.meta.url), "utf8");
    expect(main).toContain('path: "/funds/hk-connect-soe"');
    expect(main).not.toContain('path: "/stocks/hk-connect-soe"');
    expect(header).toContain('"/funds/hk-connect-soe"');
    expect(header).toContain("央企红利");
  });
});
