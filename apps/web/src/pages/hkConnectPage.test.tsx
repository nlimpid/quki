import type {
  FundDividendHistory,
  FundLine,
  FundLinesResponse,
  FundProduct,
  FundScaleReading,
  FundScalesResponse,
} from "@quki/types";
import { HK_CONNECT_AUM_RULE, HK_CONNECT_DATASET } from "@quki/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";

import { AuthProvider } from "../lib/auth.js";
import { ThemeProvider } from "../lib/theme.js";
import { HkConnectPage } from "./HkConnectPage.js";

function installDom() {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    SVGElement: window.SVGElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  return window;
}

function fund(
  partial: Pick<FundProduct, "code" | "name" | "productType" | "scaleNesting"> &
    Partial<FundProduct>,
): FundProduct {
  return {
    manager: "示例管理人",
    shareClass: null,
    tracksIndex: "931233.CSI",
    targetEtf: null,
    lineCode: "931233.CSI",
    inception: "2024-02-07",
    managementFeePct: "0.50",
    custodyFeePct: "0.10",
    salesServiceFeePct: null,
    currency: "CNY",
    buyable: partial.productType !== "index",
    status: "confirmed",
    sourceUrl: "https://example.com/prospectus.pdf",
    notes: null,
    ...partial,
  };
}

function indexLine(code: string, name: string, cap: string | null): FundLine {
  return {
    index: {
      ...fund({
        code,
        name,
        productType: "index",
        scaleNesting: "not_a_fund",
        currency: "HKD",
        tracksIndex: null,
        lineCode: code,
        buyable: false,
      }),
      rules: {
        launchDate: "2023-09-13",
        baseDate: "2016-12-30",
        basePoint: "1000",
        currency: "HKD",
        sampleCountRule: cap == null ? null : 50,
        weighting: "股息率加权",
        singleSampleCapPct: cap,
        financeRealEstateCapPct: code === "931722.CSI" ? "2" : null,
        weightFactorNote: null,
        rebalance: "每年12月第二个星期五的下一交易日",
        methodologyVersion: null,
        sampleCountObserved: 49,
        sampleCountObservedAsOf: "2026-11-30",
        sourceUrl: "https://example.com/method.pdf",
      },
      observedWeights:
        code === "931722.CSI"
          ? [
              {
                asOf: "2026-11-30",
                constituent: "0857.HK",
                name: "中国石油股份",
                weightPct: "11.83",
                kind: "observed_weight_between_rebalances",
                status: "observed",
                sourceUrl: "https://example.com/factsheet.pdf",
              },
            ]
          : [],
      weightObservationNote:
        code === "931722.CSI"
          ? "这些是事实表在 as_of 当日的观察权重，不是编制方案里的样本权重上限。"
          : null,
    },
    etfs: [],
    ordinaryIndexFunds: [],
  };
}

function snapshot(
  partial: Pick<FundScaleReading, "code" | "metric" | "status"> & Partial<FundScaleReading>,
): FundScaleReading {
  const approximate = partial.status === "approximate";
  return {
    asOf: approximate ? "2026-12-10" : "2026-09-30",
    navYuan: null,
    shares: null,
    turnoverAvgYi: null,
    unit: approximate ? "yi_cny" : "yuan",
    windowStart: approximate ? "2026-11-13" : null,
    windowEnd: approximate ? "2026-12-10" : null,
    window: approximate ? "2026-11-13..2026-12-10" : null,
    method: approximate ? "新浪日K成交量×收盘价" : "报告净资产",
    sourceUrl: "https://example.com/scale.pdf",
    officialExchangeTurnover: approximate ? false : null,
    scaleNesting: "etf_includes_feeders",
    targetEtf: null,
    ...partial,
  };
}

function payload(): {
  lines: FundLinesResponse;
  scales: FundScalesResponse;
  dividends: FundDividendHistory;
} {
  const csi = indexLine("931233.CSI", "中证港股通央企红利指数", "10");
  csi.etfs = [
    {
      product: fund({
        code: "513910",
        name: "华夏中证港股通央企红利ETF",
        productType: "etf",
        scaleNesting: "etf_includes_feeders",
      }),
      feeders: [
        fund({
          code: "021142",
          name: "华夏港股通央企红利ETF联接A",
          productType: "feeder",
          scaleNesting: "inside_target_etf",
          shareClass: "A",
          targetEtf: "513910",
        }),
        fund({
          code: "032045",
          name: "南方港股通央企红利ETF联接T",
          productType: "feeder",
          scaleNesting: "inside_target_etf",
          shareClass: "T",
          targetEtf: "513910",
          inception: "2026-11-30",
        }),
      ],
      feederAumInsideEtf: true,
    },
  ];
  csi.ordinaryIndexFunds = [
    fund({
      code: "025189",
      name: "交银中证港股通央企红利指数A",
      productType: "ordinary_index_fund",
      scaleNesting: "direct_index",
      shareClass: "A",
      manager: "交银施罗德基金管理有限公司",
    }),
  ];
  const soe = indexLine("931722.CSI", "中证国新港股通央企红利指数", "10");
  soe.etfs = [
    {
      product: fund({
        code: "520900",
        name: "广发中证国新港股通央企红利ETF",
        productType: "etf",
        scaleNesting: "etf_includes_feeders",
        lineCode: "931722.CSI",
        tracksIndex: "931722.CSI",
      }),
      feeders: [],
      feederAumInsideEtf: true,
    },
  ];
  const hang = indexLine("HSSCSOY.HI", "恒生港股通中国央企红利指数", null);
  hang.etfs = [
    {
      product: fund({
        code: "513920",
        name: "华安恒生港股通中国央企红利ETF",
        productType: "etf",
        scaleNesting: "etf_includes_feeders",
        lineCode: "HSSCSOY.HI",
        tracksIndex: "HSSCSOY.HI",
      }),
      feeders: [],
      feederAumInsideEtf: true,
    },
  ];
  return {
    lines: {
      dataset: HK_CONNECT_DATASET,
      aumRule: HK_CONNECT_AUM_RULE,
      coverage: {
        products: 3,
        relationships: 0,
        confirmedNavSnapshots: 4,
        approximateTurnoverSnapshots: 1,
        dividendEvents: 2,
        pendingDividendAmounts: 1,
        observedWeights: 1,
      },
      productsWithoutConfirmedNav: ["931233.CSI", "931722.CSI", "HSSCSOY.HI", "032045"],
      lines: [csi, soe, hang],
    },
    scales: {
      dataset: HK_CONNECT_DATASET,
      aumRule: HK_CONNECT_AUM_RULE,
      snapshots: [
        snapshot({
          code: "513910",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "100000000.00",
        }),
        snapshot({
          code: "021142",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "25000000.50",
          scaleNesting: "inside_target_etf",
          targetEtf: "513910",
        }),
        snapshot({
          code: "025189",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "3000000.00",
          scaleNesting: "direct_index",
        }),
        snapshot({
          code: "513910",
          metric: "approximate_turnover",
          status: "approximate",
          turnoverAvgYi: "1.0799",
        }),
        snapshot({
          code: "513920",
          metric: "reported_nav",
          status: "confirmed",
          navYuan: "3510460340.27",
        }),
      ],
    },
    dividends: {
      dataset: HK_CONNECT_DATASET,
      shareCountEffect: "none",
      events: [
        {
          code: "520900",
          recordDate: "2026-11-13",
          exDate: "2026-11-16",
          cashPer10: "0.101",
          cashTotalYuan: "999999.99",
          amountStatus: "pending",
          shareCountReduced: false,
          schemeSourceUrl: "https://example.com/scheme.pdf",
          sourceUrl: "https://example.com/notice.pdf",
          notes: "现金总额无一手披露，保持 null。",
        },
        {
          code: "520900",
          recordDate: "2025-12-22",
          exDate: "2025-12-23",
          cashPer10: "0.246",
          cashTotalYuan: "137992974.84",
          amountStatus: "derived",
          shareCountReduced: false,
          schemeSourceUrl: "https://example.com/scheme.pdf",
          sourceUrl: "https://example.com/notice.pdf",
          notes: "年报差额",
        },
      ],
    },
  };
}

async function renderAt(path: string) {
  installDom();
  const body = payload();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/auth/session")) {
      return Response.json({
        status: "anonymous",
        authenticated: false,
        user: null,
        login: { ready: false, method: null, reason: "auth_not_configured" },
      });
    }
    if (url.endsWith("/api/funds/hk-connect-soe/lines")) return Response.json(body.lines);
    if (url.endsWith("/api/funds/hk-connect-soe/scales")) return Response.json(body.scales);
    if (url.endsWith("/api/funds/hk-connect-soe/dividends")) return Response.json(body.dividends);
    return new Response("no", { status: 404 });
  }) as typeof fetch;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  await act(async () => {
    root.render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider getAccessToken={async () => null}>
            <HkConnectPage />
          </AuthProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
  });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
  return {
    text: () => document.body.textContent ?? "",
    unmount: () => {
      act(() => {
        root.unmount();
      });
    },
  };
}

describe("港股通央企红利 page", () => {
  it("nests feeders under the ETF and keeps ordinary funds in their own section", async () => {
    const page = await renderAt("/funds/hk-connect-soe?line=931233.CSI");
    const etf = document.querySelector('[aria-label="ETF 513910"]');
    const ordinary = document.querySelector('[aria-label="普通场外指数基金"]');
    const rules = document.querySelector('[aria-label="编制规则"]');
    expect(page.text()).toContain("不可直接买入");
    expect(page.text()).toContain("两层不得相加");
    expect(etf?.textContent).toContain("021142");
    expect(etf?.textContent).toContain("规模已含于目标 ETF");
    expect(etf?.textContent).toContain("100,000,000.00 元");
    expect(etf?.textContent).toContain("25,000,000.50 元");
    expect(etf?.textContent).not.toContain("125,000,000.50");
    expect(etf?.textContent).not.toContain("025189");
    expect(etf?.textContent).toContain("—（新设份额，无 2026-09-30 报告规模）");
    expect(etf?.textContent).toContain("近似 · 新浪日K成交量×收盘价 · 非官方");
    expect(ordinary?.textContent).toContain("025189");
    expect(ordinary?.textContent).toContain("直接跟踪指数 · 无目标 ETF");
    expect(ordinary?.textContent).not.toContain("021142");
    expect(rules?.textContent).not.toContain("11.83");
    const current = document.querySelector('a[href="/funds/hk-connect-soe"]');
    expect(current?.textContent).toBe("央企红利");
    expect(current?.getAttribute("aria-current")).toBe("page");
    page.unmount();
  });

  it("keeps observed weights away from the cap and pending totals undisclosed", async () => {
    const page = await renderAt("/funds/hk-connect-soe?line=931722.CSI");
    const rules = document.querySelector('[aria-label="编制规则"]');
    const weights = document.querySelector('[aria-label="观察权重"]');
    expect(rules?.textContent).toContain("10%");
    expect(rules?.textContent).toContain("2%");
    expect(rules?.textContent).not.toContain("11.83");
    expect(weights?.textContent).toContain("11.83%");
    expect(weights?.textContent).toContain("不是编制方案里的样本权重上限");
    expect(weights?.textContent).toContain("2026-11-30");
    expect(weights?.textContent).not.toContain("as_of");
    const pending = [...document.querySelectorAll('[data-amount="pending"]')];
    expect(pending.length).toBeGreaterThan(0);
    for (const cell of pending) {
      expect(cell.textContent).toBe("待披露");
      expect(cell.textContent).not.toMatch(/\d/);
    }
    expect(page.text()).not.toContain("999999.99");
    expect(page.text()).toContain("年报推算");
    expect(page.text()).toContain("年报差额");
    expect(page.text()).toContain("现金总额无一手披露");
    expect(page.text()).not.toContain("null");
    expect(page.text()).not.toContain("amount_status");
    expect(page.text()).toContain("0.101 元");
    expect(document.querySelector('a[href="https://example.com/scheme.pdf"]')).not.toBeNull();
    expect(document.querySelector('a[href="https://example.com/notice.pdf"]')).not.toBeNull();
    page.unmount();
  });

  it("shows a dash instead of an official turnover when the ETF has none", async () => {
    const page = await renderAt("/funds/hk-connect-soe?line=HSSCSOY.HI");
    const etf = document.querySelector('[aria-label="ETF 513920"]');
    expect(etf?.textContent).toContain("无近似成交额");
    expect(etf?.textContent).not.toContain("非官方");
    expect(page.text()).toContain("这条指数线没有现金分红记录");
    expect(page.text()).not.toContain("合计");
    page.unmount();
  });
});
