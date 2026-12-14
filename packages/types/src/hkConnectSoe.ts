/** 港股通央企红利 indices, ETFs, feeders, and ordinary index funds. */

export const HK_CONNECT_DATASET = "hk-connect-soe-dividend" as const;

export const HK_CONNECT_AUM_RULE =
  "指数不能直接买入。ETF 跟踪指数。联接基金将不低于基金资产净值的 90% 投资于目标 ETF，联接规模已包含在目标 ETF 规模中，两层不得相加。交银 025189 与 025190 是直接跟踪 931233 的普通场外指数基金，没有目标 ETF。现金分红不减少持有人份额。";

export const HK_CONNECT_WEIGHT_OBSERVATION_NOTE =
  "这些是事实表在 as_of 当日的观察权重，不是编制方案里的样本权重上限。";

/** Sina daily volume × close. Not an exchange official turnover figure. */
export const HK_CONNECT_SINA_TURNOVER_METHOD = "新浪日K成交量×收盘价";

export type FundProductType = "index" | "etf" | "feeder" | "ordinary_index_fund";
/** Live column is ENUM('A','C','T'). Widen the column and this union together. */
export type FundShareClass = "A" | "C" | "T";
export type FundScaleNesting =
  | "not_a_fund"
  | "etf_includes_feeders"
  | "inside_target_etf"
  | "direct_index";
export type FundRelationKind =
  | "tracked_by_etf"
  | "target_etf_of_feeder"
  | "tracked_by_ordinary_index_fund";
export type FundScaleMetric = "reported_nav" | "approximate_turnover";
export type FundScaleStatus = "confirmed" | "approximate";
export type FundDividendAmountStatus = "exact" | "derived" | "pending";

export type FundProduct = {
  code: string;
  name: string;
  manager: string | null;
  productType: FundProductType;
  shareClass: FundShareClass | null;
  tracksIndex: string | null;
  targetEtf: string | null;
  lineCode: string;
  inception: string | null;
  /** Annual percent points, up to four decimal places. "0.50" means 0.50%. */
  managementFeePct: string | null;
  custodyFeePct: string | null;
  salesServiceFeePct: string | null;
  currency: "CNY" | "HKD";
  /** Indexes are not directly buyable. */
  buyable: boolean;
  /**
   * Feeder scale is already inside the target ETF and must not be added to it.
   * Ordinary index funds are a separate sleeve with no ETF.
   */
  scaleNesting: FundScaleNesting;
  status: "confirmed";
  sourceUrl: string | null;
  notes: string | null;
};

export type FundIndexRules = {
  launchDate: string | null;
  baseDate: string | null;
  basePoint: string | null;
  currency: "HKD" | "CNY" | null;
  sampleCountRule: number | null;
  weighting: string;
  /** Percent points. "10" means a single constituent cap of 10%. */
  singleSampleCapPct: string | null;
  financeRealEstateCapPct: string | null;
  weightFactorNote: string | null;
  rebalance: string | null;
  methodologyVersion: string | null;
  sampleCountObserved: number | null;
  sampleCountObservedAsOf: string | null;
  sourceUrl: string | null;
};

export type FundObservedWeight = {
  asOf: string;
  constituent: string;
  name: string;
  /** Percent points, two to four decimal places. "11.83" means 11.83%. */
  weightPct: string;
  kind: "observed_weight_between_rebalances";
  status: "observed";
  sourceUrl: string | null;
};

export type FundLineIndex = FundProduct & {
  rules: FundIndexRules;
  observedWeights: FundObservedWeight[];
  weightObservationNote: string | null;
};

export type FundLine = {
  index: FundLineIndex;
  etfs: Array<{
    product: FundProduct;
    feeders: FundProduct[];
    /** Feeder AUM is already inside this ETF's reported NAV. */
    feederAumInsideEtf: true;
  }>;
  ordinaryIndexFunds: FundProduct[];
};

export type HkConnectCoverage = {
  products: number;
  relationships: number;
  confirmedNavSnapshots: number;
  approximateTurnoverSnapshots: number;
  dividendEvents: number;
  pendingDividendAmounts: number;
  observedWeights: number;
};

export type FundLinesResponse = {
  dataset: typeof HK_CONNECT_DATASET;
  aumRule: string;
  coverage: HkConnectCoverage;
  /** Codes with no confirmed reported NAV. Approximate turnover does not fill this gap. */
  productsWithoutConfirmedNav: string[];
  lines: FundLine[];
};

export type FundRelationship = {
  fromCode: string;
  toCode: string;
  relation: FundRelationKind;
  /** "90" means the feeder invests at least 90% of net assets in the target ETF. */
  minNetAssetPct: string | null;
  /** True when toCode's scale is already inside fromCode's scale. */
  aumNested: boolean;
  status: "confirmed";
};

export type FundRelationshipsResponse = {
  dataset: typeof HK_CONNECT_DATASET;
  aumRule: string;
  edges: FundRelationship[];
};

export type FundScaleSnapshot = {
  code: string;
  asOf: string;
  metric: FundScaleMetric;
  status: FundScaleStatus;
  /** Reported net assets in yuan. Null for approximate turnover. */
  navYuan: string | null;
  shares: string | null;
  /** Average daily turnover in 亿元. Null for reported NAV. */
  turnoverAvgYi: string | null;
  unit: "yuan" | "yi_cny";
  windowStart: string | null;
  windowEnd: string | null;
  window: string | null;
  method: string;
  sourceUrl: string | null;
  /** False on approximate turnover. Null on reported NAV, which is not a turnover figure. */
  officialExchangeTurnover: false | null;
};

/** A scale row plus the product nesting, so feeder NAV is not added to its target ETF. */
export type FundScaleReading = FundScaleSnapshot & {
  scaleNesting: FundScaleNesting;
  /** Feeder only. This snapshot's navYuan is already inside that ETF. */
  targetEtf: string | null;
};

export type FundScalesResponse = {
  dataset: typeof HK_CONNECT_DATASET;
  /** Feeder AUM is already inside the target ETF and must not be added to it. */
  aumRule: string;
  snapshots: FundScaleReading[];
};

export type FundDividendEvent = {
  code: string;
  recordDate: string;
  exDate: string;
  cashPer10: string;
  /** Null while amountStatus is pending. Not filled from shares × cash per share. */
  cashTotalYuan: string | null;
  amountStatus: FundDividendAmountStatus;
  /** Cash dividends do not reduce the holder's share count. */
  shareCountReduced: false;
  schemeSourceUrl: string | null;
  sourceUrl: string | null;
  notes: string | null;
};

export type FundDividendHistory = {
  dataset: typeof HK_CONNECT_DATASET;
  /** Cash dividends do not reduce share count. */
  shareCountEffect: "none";
  events: FundDividendEvent[];
};
