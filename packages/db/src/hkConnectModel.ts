import {
  HK_CONNECT_AUM_RULE,
  HK_CONNECT_DATASET,
  HK_CONNECT_SINA_TURNOVER_METHOD,
  HK_CONNECT_WEIGHT_OBSERVATION_NOTE,
  type FundDividendEvent,
  type FundDividendHistory,
  type FundIndexRules,
  type FundLine,
  type FundLinesResponse,
  type FundObservedWeight,
  type FundProduct,
  type FundProductType,
  type FundRelationship,
  type FundRelationshipsResponse,
  type FundScaleMetric,
  type FundScaleReading,
  type FundScaleSnapshot,
  type FundScaleStatus,
  type FundScalesResponse,
  type HkConnectCoverage,
} from "@quki/types";

const REQUIRED_LINES = ["931233.CSI", "931722.CSI", "HSSCSOY.HI"] as const;
const REQUIRED_LINE_SET = new Set<string>(REQUIRED_LINES);

const FALSE_WEIGHTING = /个股可超|可超\s*10|可超过\s*10|权重可超过|市值加权、/;

export type Ordered<T> = T & { displayOrder: number };
export type StoredProduct = Ordered<FundProduct>;
export type StoredRule = Ordered<FundIndexRules & { indexCode: string }>;
export type StoredWeight = Ordered<FundObservedWeight & { indexCode: string }>;
export type StoredEdge = Ordered<FundRelationship>;
export type StoredScale = Ordered<FundScaleSnapshot>;
export type StoredDividend = Ordered<FundDividendEvent>;

export type HkConnectTables = {
  products: StoredProduct[];
  indexRules: StoredRule[];
  observedWeights: StoredWeight[];
  relationships: StoredEdge[];
  scaleSnapshots: StoredScale[];
  dividendEvents: StoredDividend[];
};

export type HkConnectRead = {
  lines(): Promise<FundLinesResponse>;
  relationships(): Promise<FundRelationshipsResponse>;
  scales(code: string | null): Promise<FundScalesResponse | null>;
  dividends(code: string | null): Promise<FundDividendHistory | null>;
};

export type StagingScaleInput = {
  code: string;
  asOf: string;
  metric: string;
  status: string;
  navYuan: string | null;
  shares: string | null;
  turnoverAvgYi: string | null;
  window: string | null;
  method: string;
  sourceUrl: string | null;
  ingest?: boolean;
};

export type StagingDividendInput = {
  code: string;
  recordDate: string;
  exDate: string;
  cashPer10: string;
  cashTotalYuan: string | null;
  amountStatus: string;
  schemeSourceUrl: string | null;
  sourceUrl: string | null;
  notes: string | null;
};

function asDecimalString(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`bad decimal ${text}`);
    return text;
  }
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    const units = Math.round(value * 10000);
    if (Math.abs(units / 10000 - value) > 1e-8) throw new Error("inexact decimal");
    const whole = Math.trunc(units / 10000);
    const frac = String(units % 10000).padStart(4, "0");
    return `${whole}.${frac}`;
  }
  throw new Error("bad decimal");
}

function withScale(text: string, places: number): string {
  const whole = text.split(".")[0] ?? "0";
  const frac = text.split(".")[1] ?? "";
  if (frac.length > places && /[1-9]/.test(frac.slice(places))) {
    throw new Error(`decimal ${text} exceeds ${places} places`);
  }
  if (places === 0) return whole;
  return `${whole}.${frac.slice(0, places).padEnd(places, "0")}`;
}

function trimDecimal(text: string): string {
  if (!text.includes(".")) return text;
  return text.replace(/0+$/, "").replace(/\.$/, "");
}

function scaled(value: unknown, places: number, trim: boolean): string | null {
  const text = asDecimalString(value);
  if (text == null) return null;
  const fixed = withScale(text, places);
  return trim ? trimDecimal(fixed) : fixed;
}

export function moneyText(value: unknown): string | null {
  return scaled(value, 2, false);
}

/**
 * DECIMAL(7,4) fees and DECIMAL(8,4) weights. Keep two places, and keep a
 * third or fourth place when it is not zero. A value the column accepts must
 * stay readable.
 */
function percentPoints(value: unknown): string | null {
  const fixed = scaled(value, 4, false);
  if (fixed == null) return null;
  const [whole, frac = ""] = fixed.split(".");
  return `${whole}.${frac.replace(/0+$/, "").padEnd(2, "0")}`;
}

export function feeText(value: unknown): string | null {
  return percentPoints(value);
}

export function weightText(value: unknown): string | null {
  return percentPoints(value);
}

export function turnoverText(value: unknown): string | null {
  return scaled(value, 4, false);
}

export function shareText(value: unknown): string | null {
  return scaled(value, 4, true);
}

export function cashPer10Text(value: unknown): string | null {
  return scaled(value, 6, true);
}

export function trimAmount(value: unknown): string | null {
  return scaled(value, 4, true);
}

function objectOf(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

function arrayOf(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} is not a list`);
  return value;
}

function textOrNull(value: unknown, label: string): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || value.length === 0) throw new Error(`bad ${label}`);
  return value;
}

function requiredText(value: unknown, label: string): string {
  const text = textOrNull(value, label);
  if (!text) throw new Error(`missing ${label}`);
  return text;
}

function dateOrNull(value: unknown, label: string): string | null {
  const text = textOrNull(value, label);
  if (text == null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`bad ${label}`);
  return text;
}

function intOrNull(value: unknown, label: string): number | null {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Error(`bad ${label}`);
  return value;
}

function positiveInt(value: unknown, label: string): number {
  const parsed = intOrNull(value, label);
  if (parsed == null || parsed <= 0) throw new Error(`bad ${label}`);
  return parsed;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value === "string" && allowed.includes(value as T)) return value as T;
  throw new Error(`bad ${label}`);
}

function flag(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") throw new Error(`bad ${label}`);
  return value;
}

function uniqueOrders(rows: { displayOrder: number }[], label: string): void {
  const seen = new Set<number>();
  for (const row of rows) {
    if (seen.has(row.displayOrder)) throw new Error(`${label} displayOrder repeats`);
    seen.add(row.displayOrder);
  }
}

export function assertProductServable(product: FundProduct): void {
  if (product.status !== "confirmed") throw new Error("产品状态未确认");
  if (product.productType === "index") {
    if (
      product.buyable ||
      product.scaleNesting !== "not_a_fund" ||
      product.tracksIndex ||
      product.targetEtf ||
      product.shareClass ||
      product.lineCode !== product.code ||
      product.managementFeePct ||
      product.custodyFeePct
    ) {
      throw new Error("指数不能直接买入");
    }
    return;
  }
  if (!product.buyable || product.lineCode !== product.tracksIndex) {
    throw new Error("基金产品线与跟踪指数不一致");
  }
  if (product.productType === "etf") {
    if (
      product.scaleNesting !== "etf_includes_feeders" ||
      !product.tracksIndex ||
      product.targetEtf ||
      product.shareClass
    ) {
      throw new Error("ETF 跟踪指数且没有目标 ETF");
    }
    return;
  }
  if (product.productType === "feeder") {
    if (
      product.scaleNesting !== "inside_target_etf" ||
      !product.tracksIndex ||
      !product.targetEtf ||
      !product.shareClass
    ) {
      throw new Error("联接基金必须指向目标 ETF");
    }
    return;
  }
  if (
    product.scaleNesting !== "direct_index" ||
    !product.tracksIndex ||
    product.targetEtf ||
    !product.shareClass
  ) {
    throw new Error("普通指数基金直接跟踪指数，没有目标 ETF");
  }
}

export function assertRuleServable(rule: FundIndexRules & { indexCode: string }): void {
  const text = `${rule.weighting}\n${rule.weightFactorNote ?? ""}`;
  if (FALSE_WEIGHTING.test(text)) throw new Error("指数加权规则与编制方案不符");
  if (rule.indexCode === "931722.CSI") {
    if (rule.weighting !== "股息率调整后的自由流通市值加权") {
      throw new Error("931722 加权规则与编制方案不符");
    }
    if (rule.singleSampleCapPct !== "10" || rule.financeRealEstateCapPct !== "2") {
      throw new Error("931722 样本上限与编制方案不符");
    }
    if (rule.sampleCountRule !== 50) throw new Error("931722 样本数规则与编制方案不符");
  }
  if (rule.indexCode === "931233.CSI") {
    if (rule.weighting !== "股息率加权" || rule.singleSampleCapPct !== "10") {
      throw new Error("931233 加权规则与编制方案不符");
    }
    if (rule.financeRealEstateCapPct != null) throw new Error("931233 没有金融房地产单独上限");
  }
  if (rule.indexCode === "HSSCSOY.HI" && rule.weighting !== "按净股息率分配权重") {
    throw new Error("HSSCSOY 加权规则与事实表不符");
  }
}

export function assertWeightServable(weight: FundObservedWeight): void {
  if (weight.status !== "observed" || weight.kind !== "observed_weight_between_rebalances") {
    throw new Error("事实表权重只能作为观察值");
  }
  if (!/^\d+\.\d{2,4}$/.test(weight.weightPct)) throw new Error("观察权重格式不正确");
}

export function assertEdgeServable(edge: FundRelationship): void {
  if (edge.status !== "confirmed") throw new Error("关系未确认");
  if (edge.relation === "target_etf_of_feeder") {
    if (!edge.aumNested || edge.minNetAssetPct !== "90") {
      throw new Error("联接规模已包含在目标 ETF 中，且投资比例不低于 90%");
    }
    return;
  }
  if (edge.aumNested || edge.minNetAssetPct != null) {
    throw new Error("只有联接基金的规模嵌在目标 ETF 里");
  }
}

export function assertScaleServable(row: FundScaleSnapshot): void {
  if ((row.officialExchangeTurnover as boolean | null) === true) {
    throw new Error("近似成交额不是交易所官方成交额");
  }
  if (row.status === "confirmed") {
    if (
      row.metric !== "reported_nav" ||
      row.unit !== "yuan" ||
      !row.navYuan ||
      !/^\d+\.\d{2}$/.test(row.navYuan) ||
      row.turnoverAvgYi ||
      row.window ||
      row.windowStart ||
      row.windowEnd ||
      row.officialExchangeTurnover !== null
    ) {
      throw new Error("已确认规模必须是报告净资产");
    }
    return;
  }
  if (row.status !== "approximate" || row.metric !== "approximate_turnover") {
    throw new Error("规模状态无法确认");
  }
  if (
    row.method !== HK_CONNECT_SINA_TURNOVER_METHOD ||
    row.unit !== "yi_cny" ||
    row.navYuan ||
    !row.turnoverAvgYi ||
    !/^\d+\.\d{4}$/.test(row.turnoverAvgYi) ||
    !row.windowStart ||
    !row.windowEnd ||
    row.window !== `${row.windowStart}..${row.windowEnd}` ||
    row.officialExchangeTurnover !== false
  ) {
    throw new Error("近似成交额必须标明新浪日K成交量×收盘价，且不是交易所官方成交额");
  }
}

/** Pending totals stay null. Exact and derived totals are valid amounts. Cash dividends do not reduce share count. */
export function assertDividendServable(event: FundDividendEvent): void {
  if (event.shareCountReduced !== false) throw new Error("现金分红不减少持有人份额");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.recordDate) || !/^\d{4}-\d{2}-\d{2}$/.test(event.exDate)) {
    throw new Error("分红日期不正确");
  }
  if (event.recordDate > event.exDate) throw new Error("除息日早于登记日");
  if (!event.cashPer10) throw new Error("缺少每 10 份派现");
  if (event.amountStatus === "pending") {
    if (event.cashTotalYuan != null) throw new Error("待披露分红不能写入现金总额");
    return;
  }
  if (
    (event.amountStatus !== "exact" && event.amountStatus !== "derived") ||
    event.cashTotalYuan == null ||
    !/^\d+\.\d{2}$/.test(event.cashTotalYuan)
  ) {
    throw new Error("已确认分红缺少现金总额");
  }
}

function publicProduct(product: StoredProduct): FundProduct {
  const { displayOrder: _displayOrder, ...rest } = product;
  return rest;
}

function publicRule(rule: StoredRule): FundIndexRules {
  const { displayOrder: _displayOrder, indexCode: _indexCode, ...rest } = rule;
  return rest;
}

function publicWeight(weight: StoredWeight): FundObservedWeight {
  const { displayOrder: _displayOrder, indexCode: _indexCode, ...rest } = weight;
  return rest;
}

function publicEdge(edge: StoredEdge): FundRelationship {
  const { displayOrder: _displayOrder, ...rest } = edge;
  return rest;
}

function publicScale(row: StoredScale): FundScaleSnapshot {
  const { displayOrder: _displayOrder, ...rest } = row;
  return rest;
}

function publicDividend(event: StoredDividend): FundDividendEvent {
  const { displayOrder: _displayOrder, ...rest } = event;
  return rest;
}

function byOrder<T extends { displayOrder: number }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => left.displayOrder - right.displayOrder);
}

function assertProducts(products: StoredProduct[]): Map<string, StoredProduct> {
  if (products.length === 0) throw new Error("港股通央企红利产品尚未加载");
  const byCode = new Map(products.map((product) => [product.code, product]));
  if (byCode.size !== products.length) throw new Error("产品代码重复");
  for (const product of products) assertProductServable(product);
  return byCode;
}

/**
 * Cross-row checks inside fund_products. A feeder's target ETF has to exist
 * and track the same index. This does not read relationships or other tables.
 */
function assertProductReferences(products: Map<string, StoredProduct>): void {
  for (const code of REQUIRED_LINES) {
    const index = products.get(code);
    if (!index || index.productType !== "index") throw new Error(`缺少指数 ${code}`);
  }
  for (const product of products.values()) {
    if (product.productType === "index") continue;
    const tracked = product.tracksIndex ? products.get(product.tracksIndex) : undefined;
    if (!tracked || tracked.productType !== "index") {
      throw new Error(`基金跟踪的指数不存在 ${product.code}`);
    }
    if (product.productType !== "feeder") continue;
    const target = product.targetEtf ? products.get(product.targetEtf) : undefined;
    if (!target || target.productType !== "etf" || target.tracksIndex !== product.tracksIndex) {
      throw new Error(`联接基金的目标 ETF 不在同一指数线 ${product.code}`);
    }
  }
}

function assertScaleFund(row: StoredScale, products: Map<string, StoredProduct>): StoredProduct {
  const product = products.get(row.code);
  if (!product) throw new Error(`规模指向未知产品 ${row.code}`);
  if (product.productType === "index") throw new Error(`指数没有规模 ${row.code}`);
  return product;
}

function assertDividendProduct(
  event: FundDividendEvent,
  products: Map<string, StoredProduct>,
): void {
  if (!products.has(event.code)) throw new Error(`分红指向未知产品 ${event.code}`);
}

function assertWeightIndex(weight: StoredWeight, products: Map<string, StoredProduct>): void {
  const index = products.get(weight.indexCode);
  if (!index || index.productType !== "index") {
    throw new Error(`观察权重指向未知指数 ${weight.indexCode}`);
  }
}

/**
 * Lines publishes coverage and productsWithoutConfirmedNav, so an invalid
 * scale or dividend row fails this response. The other routes do not.
 */
function assertLinePayload(tables: HkConnectTables): void {
  const products = assertProducts(tables.products);
  assertProductReferences(products);
  for (const rule of tables.indexRules) assertRuleServable(rule);
  for (const weight of tables.observedWeights) {
    assertWeightServable(weight);
    assertWeightIndex(weight, products);
  }
  for (const edge of tables.relationships) assertEdgeServable(edge);
  for (const snapshot of tables.scaleSnapshots) {
    assertScaleServable(snapshot);
    assertScaleFund(snapshot, products);
  }
  for (const event of tables.dividendEvents) {
    assertDividendServable(event);
    assertDividendProduct(event, products);
  }
}

/** Close the product graph. Weight, scale, and dividend rows are not inputs. */
function assertClosedProductGraph(
  tables: Pick<HkConnectTables, "products" | "indexRules" | "relationships">,
): void {
  assembleLines({
    products: tables.products,
    indexRules: tables.indexRules,
    relationships: tables.relationships,
    observedWeights: [],
    scaleSnapshots: [],
    dividendEvents: [],
  });
}

function assembleLines(tables: HkConnectTables): FundLine[] {
  const products = byOrder(tables.products);
  const byCode = new Map(products.map((product) => [product.code, product]));
  if (byCode.size !== products.length) throw new Error("产品代码重复");
  const rules = new Map(tables.indexRules.map((rule) => [rule.indexCode, rule]));
  const weights = new Map<string, FundObservedWeight[]>();
  for (const weight of byOrder(tables.observedWeights)) {
    const list = weights.get(weight.indexCode) ?? [];
    list.push(publicWeight(weight));
    weights.set(weight.indexCode, list);
  }
  const edges = byOrder(tables.relationships);
  for (const edge of edges) {
    if (!byCode.has(edge.fromCode) || !byCode.has(edge.toCode)) {
      throw new Error("关系指向未知产品");
    }
  }
  const indexes = [
    ...REQUIRED_LINES.map((code) => {
      const product = byCode.get(code);
      if (!product) throw new Error(`缺少指数 ${code}`);
      if (product.productType !== "index" || product.buyable) throw new Error("指数不能直接买入");
      return product;
    }),
    ...products.filter(
      (product) => product.productType === "index" && !REQUIRED_LINE_SET.has(product.code),
    ),
  ];
  const placed = new Set<string>();
  const lines: FundLine[] = [];
  for (const index of indexes) {
    const rule = rules.get(index.code);
    if (!rule) throw new Error(`缺少 ${index.code} 的编制规则`);
    const etfs = edges
      .filter((edge) => edge.relation === "tracked_by_etf" && edge.fromCode === index.code)
      .map((edge) => {
        const etf = byCode.get(edge.toCode);
        if (!etf || etf.productType !== "etf" || etf.tracksIndex !== index.code) {
          throw new Error(`ETF 关系与产品不一致 ${edge.toCode}`);
        }
        const feeders = edges
          .filter((item) => item.relation === "target_etf_of_feeder" && item.fromCode === etf.code)
          .map((item) => {
            const feeder = byCode.get(item.toCode);
            if (
              !feeder ||
              feeder.productType !== "feeder" ||
              feeder.targetEtf !== etf.code ||
              feeder.tracksIndex !== index.code
            ) {
              throw new Error(`联接关系与产品不一致 ${item.toCode}`);
            }
            return publicProduct(feeder);
          });
        return { product: publicProduct(etf), feeders, feederAumInsideEtf: true as const };
      });
    const ordinaryIndexFunds = edges
      .filter(
        (edge) =>
          edge.relation === "tracked_by_ordinary_index_fund" && edge.fromCode === index.code,
      )
      .map((edge) => {
        const fund = byCode.get(edge.toCode);
        if (
          !fund ||
          fund.productType !== "ordinary_index_fund" ||
          fund.targetEtf ||
          fund.tracksIndex !== index.code
        ) {
          throw new Error(`普通指数基金关系与产品不一致 ${edge.toCode}`);
        }
        return publicProduct(fund);
      });
    placed.add(index.code);
    for (const etf of etfs) {
      placed.add(etf.product.code);
      for (const feeder of etf.feeders) placed.add(feeder.code);
    }
    for (const fund of ordinaryIndexFunds) placed.add(fund.code);
    const observed = weights.get(index.code) ?? [];
    lines.push({
      index: {
        ...publicProduct(index),
        rules: publicRule(rule),
        observedWeights: observed,
        weightObservationNote: observed.length > 0 ? HK_CONNECT_WEIGHT_OBSERVATION_NOTE : null,
      },
      etfs,
      ordinaryIndexFunds,
    });
  }
  if (placed.size !== products.length) throw new Error("有产品没有进入指数线");
  const etfCount = lines.reduce((sum, line) => sum + line.etfs.length, 0);
  const feederCount = lines.reduce(
    (sum, line) => sum + line.etfs.reduce((inner, etf) => inner + etf.feeders.length, 0),
    0,
  );
  const ordinaryCount = lines.reduce((sum, line) => sum + line.ordinaryIndexFunds.length, 0);
  if (edges.filter((edge) => edge.relation === "tracked_by_etf").length !== etfCount) {
    throw new Error("ETF 关系数量不一致");
  }
  if (edges.filter((edge) => edge.relation === "target_etf_of_feeder").length !== feederCount) {
    throw new Error("联接关系数量不一致");
  }
  if (
    edges.filter((edge) => edge.relation === "tracked_by_ordinary_index_fund").length !==
    ordinaryCount
  ) {
    throw new Error("普通指数基金关系数量不一致");
  }
  return lines;
}

function coverageOf(tables: HkConnectTables): HkConnectCoverage {
  return {
    products: tables.products.length,
    relationships: tables.relationships.length,
    confirmedNavSnapshots: tables.scaleSnapshots.filter((row) => row.status === "confirmed").length,
    approximateTurnoverSnapshots: tables.scaleSnapshots.filter(
      (row) => row.status === "approximate",
    ).length,
    dividendEvents: tables.dividendEvents.length,
    pendingDividendAmounts: tables.dividendEvents.filter((row) => row.amountStatus === "pending")
      .length,
    observedWeights: tables.observedWeights.length,
  };
}

function productsWithoutConfirmedNav(tables: HkConnectTables): string[] {
  const confirmed = new Set(
    tables.scaleSnapshots
      .filter((row) => row.status === "confirmed" && row.metric === "reported_nav")
      .map((row) => row.code),
  );
  return byOrder(tables.products)
    .filter((product) => !confirmed.has(product.code))
    .map((product) => product.code);
}

export function readHkConnectLines(tables: HkConnectTables): FundLinesResponse {
  assertLinePayload(tables);
  return {
    dataset: HK_CONNECT_DATASET,
    aumRule: HK_CONNECT_AUM_RULE,
    coverage: coverageOf(tables),
    productsWithoutConfirmedNav: productsWithoutConfirmedNav(tables),
    lines: assembleLines(tables),
  };
}

export function readHkConnectRelationships(tables: HkConnectTables): FundRelationshipsResponse {
  assertProducts(tables.products);
  for (const rule of tables.indexRules) assertRuleServable(rule);
  for (const edge of tables.relationships) assertEdgeServable(edge);
  assertClosedProductGraph(tables);
  return {
    dataset: HK_CONNECT_DATASET,
    aumRule: HK_CONNECT_AUM_RULE,
    edges: byOrder(tables.relationships).map(publicEdge),
  };
}

function compareScale(left: FundScaleSnapshot, right: FundScaleSnapshot): number {
  const metric = (value: FundScaleMetric) => (value === "reported_nav" ? 0 : 1);
  return (
    left.asOf.localeCompare(right.asOf) ||
    left.code.localeCompare(right.code) ||
    metric(left.metric) - metric(right.metric)
  );
}

function scaleReading(row: StoredScale, products: Map<string, StoredProduct>): FundScaleReading {
  const product = assertScaleFund(row, products);
  return {
    ...publicScale(row),
    scaleNesting: product.scaleNesting,
    targetEtf: product.targetEtf,
  };
}

export function readHkConnectScales(
  tables: HkConnectTables,
  code: string | null,
): FundScalesResponse | null {
  const products = assertProducts(tables.products);
  assertProductReferences(products);
  for (const snapshot of tables.scaleSnapshots) {
    assertScaleServable(snapshot);
    assertScaleFund(snapshot, products);
  }
  if (code != null && !products.has(code)) return null;
  return {
    dataset: HK_CONNECT_DATASET,
    aumRule: HK_CONNECT_AUM_RULE,
    snapshots: tables.scaleSnapshots
      .filter((row) => code == null || row.code === code)
      .map((row) => scaleReading(row, products))
      .sort(compareScale),
  };
}

export function readHkConnectDividends(
  tables: HkConnectTables,
  code: string | null,
): FundDividendHistory | null {
  const products = assertProducts(tables.products);
  assertProductReferences(products);
  for (const event of tables.dividendEvents) {
    assertDividendServable(event);
    assertDividendProduct(event, products);
  }
  if (code != null && !products.has(code)) return null;
  return {
    dataset: HK_CONNECT_DATASET,
    shareCountEffect: "none",
    events: tables.dividendEvents
      .filter((row) => code == null || row.code === code)
      .map(publicDividend)
      .sort(
        (left, right) =>
          left.recordDate.localeCompare(right.recordDate) || left.code.localeCompare(right.code),
      ),
  };
}

export function createHkConnectCatalogRead(tables: HkConnectTables): HkConnectRead {
  return {
    lines() {
      return Promise.resolve(readHkConnectLines(tables));
    },
    relationships() {
      return Promise.resolve(readHkConnectRelationships(tables));
    },
    scales(code) {
      return Promise.resolve(readHkConnectScales(tables, code));
    },
    dividends(code) {
      return Promise.resolve(readHkConnectDividends(tables, code));
    },
  };
}

function scaleFromParts(input: {
  displayOrder: number;
  code: string;
  asOf: string;
  metric: FundScaleMetric;
  status: FundScaleStatus;
  navYuan: string | null;
  shares: string | null;
  turnoverAvgYi: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  method: string;
  sourceUrl: string | null;
  officialExchangeTurnover: false | null;
}): StoredScale {
  const row: StoredScale = {
    ...input,
    unit: input.status === "confirmed" ? "yuan" : "yi_cny",
    window:
      input.windowStart && input.windowEnd ? `${input.windowStart}..${input.windowEnd}` : null,
  };
  assertScaleServable(row);
  return row;
}

/**
 * One-time paste review. These keys stay out of staging import only.
 * A later confirmed quarter or a disclosed cash total must stay readable.
 */
const REJECTED_SCALE_KEYS = new Set([
  "513910|2026-12-07",
  "159266|2026-12-07",
  "159333|2026-12-07",
  "159281|2026-12-07",
  "023573|2026-03-31",
]);

const REJECTED_NAV_YUAN = new Set([
  "2662000000.00",
  "312000000.00",
  "237000000.00",
  "220000000.00",
  "102000000.00",
  "2662000000",
  "312000000",
  "237000000",
  "220000000",
  "102000000",
  "26.62",
  "3.12",
  "2.37",
  "2.20",
  "2.2",
  "1.02",
]);

const PENDING_DIVIDEND_KEYS = new Set([
  "520900|2026-08-14",
  "520900|2026-11-13",
  "520660|2026-07-14",
  "520660|2026-10-19",
]);

export function acceptStagingScale(row: StagingScaleInput): FundScaleSnapshot | null {
  const dropped =
    row.ingest === false ||
    row.status === "unconfirmed" ||
    row.status === "conflict_rejected" ||
    row.metric === "calculated_market_value";
  if (dropped) {
    if (row.status === "confirmed") throw new Error("未确认规模不能标成已确认");
    return null;
  }
  if (REJECTED_SCALE_KEYS.has(`${row.code}|${row.asOf}`)) {
    throw new Error(`不提供 ${row.code} ${row.asOf} 的未确认规模`);
  }
  if (row.status !== "confirmed" && row.status !== "approximate") {
    throw new Error("规模状态无法确认");
  }
  if (row.metric !== "reported_nav" && row.metric !== "approximate_turnover") {
    throw new Error("规模口径无法确认");
  }
  const navYuan = moneyText(row.navYuan);
  if (
    (row.navYuan != null && REJECTED_NAV_YUAN.has(row.navYuan)) ||
    (navYuan != null && REJECTED_NAV_YUAN.has(navYuan))
  ) {
    throw new Error("不提供未经一手报告确认的规模");
  }
  const window = row.window ? splitWindow(row.window) : { start: null, end: null };
  const stored = scaleFromParts({
    displayOrder: 1,
    code: row.code,
    asOf: row.asOf,
    metric: row.metric,
    status: row.status,
    navYuan,
    shares: shareText(row.shares),
    turnoverAvgYi: turnoverText(row.turnoverAvgYi),
    windowStart: window.start,
    windowEnd: window.end,
    method: row.method,
    sourceUrl: row.sourceUrl,
    officialExchangeTurnover: row.status === "approximate" ? false : null,
  });
  return publicScale(stored);
}

function splitWindow(value: string): { start: string; end: string } {
  const parts = value.split("..");
  const start = parts[0];
  const end = parts[1];
  if (
    parts.length !== 2 ||
    !start ||
    !end ||
    !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(end)
  ) {
    throw new Error("近似成交额缺少窗口");
  }
  return { start, end };
}

export function acceptStagingDividend(row: StagingDividendInput): FundDividendEvent {
  if (
    row.amountStatus !== "exact" &&
    row.amountStatus !== "derived" &&
    row.amountStatus !== "pending"
  ) {
    throw new Error("分红金额状态无法确认");
  }
  const cashPer10 = cashPer10Text(row.cashPer10);
  if (!cashPer10) throw new Error("缺少每 10 份派现");
  const cashTotalYuan = moneyText(row.cashTotalYuan);
  if (
    PENDING_DIVIDEND_KEYS.has(`${row.code}|${row.recordDate}`) &&
    (row.amountStatus !== "pending" || cashTotalYuan != null)
  ) {
    throw new Error(`${row.code} ${row.recordDate} 的现金总额尚未披露`);
  }
  const event: FundDividendEvent = {
    code: row.code,
    recordDate: row.recordDate,
    exDate: row.exDate,
    cashPer10,
    cashTotalYuan,
    amountStatus: row.amountStatus,
    shareCountReduced: false,
    schemeSourceUrl: row.schemeSourceUrl,
    sourceUrl: row.sourceUrl,
    notes: row.notes,
  };
  assertDividendServable(event);
  return event;
}

function parseProduct(row: Record<string, unknown>): StoredProduct {
  const product: StoredProduct = {
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    code: requiredText(row.code, "code"),
    name: requiredText(row.name, "name"),
    manager: textOrNull(row.manager, "manager"),
    productType: oneOf(
      row.productType,
      ["index", "etf", "feeder", "ordinary_index_fund"] as const,
      "productType",
    ),
    shareClass:
      row.shareClass == null ? null : oneOf(row.shareClass, ["A", "C", "T"] as const, "shareClass"),
    tracksIndex: textOrNull(row.tracksIndex, "tracksIndex"),
    targetEtf: textOrNull(row.targetEtf, "targetEtf"),
    lineCode: requiredText(row.lineCode, "lineCode"),
    inception: dateOrNull(row.inception, "inception"),
    managementFeePct: feeText(row.managementFeePct),
    custodyFeePct: feeText(row.custodyFeePct),
    salesServiceFeePct: feeText(row.salesServiceFeePct),
    currency: oneOf(row.currency, ["CNY", "HKD"] as const, "currency"),
    buyable: flag(row.buyable, "buyable"),
    scaleNesting: oneOf(
      row.scaleNesting,
      ["not_a_fund", "etf_includes_feeders", "inside_target_etf", "direct_index"] as const,
      "scaleNesting",
    ),
    status: oneOf(row.status, ["confirmed"] as const, "status"),
    sourceUrl: textOrNull(row.sourceUrl, "sourceUrl"),
    notes: textOrNull(row.notes, "notes"),
  };
  return product;
}

function parseRule(row: Record<string, unknown>): StoredRule {
  return {
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    indexCode: requiredText(row.indexCode, "indexCode"),
    launchDate: dateOrNull(row.launchDate, "launchDate"),
    baseDate: dateOrNull(row.baseDate, "baseDate"),
    basePoint: trimAmount(row.basePoint),
    currency:
      row.currency == null ? null : oneOf(row.currency, ["HKD", "CNY"] as const, "currency"),
    sampleCountRule: intOrNull(row.sampleCountRule, "sampleCountRule"),
    weighting: requiredText(row.weighting, "weighting"),
    singleSampleCapPct: trimAmount(row.singleSampleCapPct),
    financeRealEstateCapPct: trimAmount(row.financeRealEstateCapPct),
    weightFactorNote: textOrNull(row.weightFactorNote, "weightFactorNote"),
    rebalance: textOrNull(row.rebalance, "rebalance"),
    methodologyVersion: textOrNull(row.methodologyVersion, "methodologyVersion"),
    sampleCountObserved: intOrNull(row.sampleCountObserved, "sampleCountObserved"),
    sampleCountObservedAsOf: dateOrNull(row.sampleCountObservedAsOf, "sampleCountObservedAsOf"),
    sourceUrl: textOrNull(row.sourceUrl, "sourceUrl"),
  };
}

function parseWeight(row: Record<string, unknown>): StoredWeight {
  const weightPct = weightText(row.weightPct);
  if (!weightPct) throw new Error("missing weightPct");
  return {
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    indexCode: requiredText(row.indexCode, "indexCode"),
    asOf: requiredText(row.asOf, "asOf"),
    constituent: requiredText(row.constituent, "constituent"),
    name: requiredText(row.name, "name"),
    weightPct,
    kind: oneOf(row.kind, ["observed_weight_between_rebalances"] as const, "kind"),
    status: oneOf(row.status, ["observed"] as const, "status"),
    sourceUrl: textOrNull(row.sourceUrl, "sourceUrl"),
  };
}

function parseEdge(row: Record<string, unknown>): StoredEdge {
  return {
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    fromCode: requiredText(row.fromCode, "fromCode"),
    toCode: requiredText(row.toCode, "toCode"),
    relation: oneOf(
      row.relation,
      ["tracked_by_etf", "target_etf_of_feeder", "tracked_by_ordinary_index_fund"] as const,
      "relation",
    ),
    minNetAssetPct: trimAmount(row.minNetAssetPct),
    aumNested: flag(row.aumNested, "aumNested"),
    status: oneOf(row.status, ["confirmed"] as const, "status"),
  };
}

function parseScale(row: Record<string, unknown>): StoredScale {
  const status = oneOf(row.status, ["confirmed", "approximate"] as const, "status");
  const metric = oneOf(row.metric, ["reported_nav", "approximate_turnover"] as const, "metric");
  const official = row.officialExchangeTurnover;
  if (status === "confirmed" && official != null) throw new Error("报告净资产不是成交额");
  if (status === "approximate" && official !== false) {
    throw new Error("近似成交额必须标明不是官方成交额");
  }
  return scaleFromParts({
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    code: requiredText(row.code, "code"),
    asOf: requiredText(row.asOf, "asOf"),
    metric,
    status,
    navYuan: moneyText(row.navYuan),
    shares: shareText(row.shares),
    turnoverAvgYi: turnoverText(row.turnoverAvgYi),
    windowStart: dateOrNull(row.windowStart, "windowStart"),
    windowEnd: dateOrNull(row.windowEnd, "windowEnd"),
    method: requiredText(row.method, "method"),
    sourceUrl: textOrNull(row.sourceUrl, "sourceUrl"),
    officialExchangeTurnover: status === "approximate" ? false : null,
  });
}

function parseDividend(row: Record<string, unknown>): StoredDividend {
  const cashPer10 = cashPer10Text(row.cashPer10);
  if (!cashPer10) throw new Error("缺少每 10 份派现");
  const event: StoredDividend = {
    displayOrder: positiveInt(row.displayOrder, "displayOrder"),
    code: requiredText(row.code, "code"),
    recordDate: requiredText(row.recordDate, "recordDate"),
    exDate: requiredText(row.exDate, "exDate"),
    cashPer10,
    cashTotalYuan: moneyText(row.cashTotalYuan),
    amountStatus: oneOf(row.amountStatus, ["exact", "derived", "pending"] as const, "amountStatus"),
    shareCountReduced: false,
    schemeSourceUrl: textOrNull(row.schemeSourceUrl, "schemeSourceUrl"),
    sourceUrl: textOrNull(row.sourceUrl, "sourceUrl"),
    notes: textOrNull(row.notes, "notes"),
  };
  if (row.shareCountReduced !== false) throw new Error("现金分红不减少持有人份额");
  assertDividendServable(event);
  return event;
}

export function parseHkConnectCatalog(value: unknown): HkConnectTables {
  const root = objectOf(value, "catalog");
  const tables: HkConnectTables = {
    products: arrayOf(root.products, "products").map((row, index) =>
      parseProduct(objectOf(row, `products[${index}]`)),
    ),
    indexRules: arrayOf(root.indexRules, "indexRules").map((row, index) =>
      parseRule(objectOf(row, `indexRules[${index}]`)),
    ),
    observedWeights: arrayOf(root.observedWeights, "observedWeights").map((row, index) =>
      parseWeight(objectOf(row, `observedWeights[${index}]`)),
    ),
    relationships: arrayOf(root.relationships, "relationships").map((row, index) =>
      parseEdge(objectOf(row, `relationships[${index}]`)),
    ),
    scaleSnapshots: arrayOf(root.scaleSnapshots, "scaleSnapshots").map((row, index) =>
      parseScale(objectOf(row, `scaleSnapshots[${index}]`)),
    ),
    dividendEvents: arrayOf(root.dividendEvents, "dividendEvents").map((row, index) =>
      parseDividend(objectOf(row, `dividendEvents[${index}]`)),
    ),
  };
  uniqueOrders(tables.products, "products");
  uniqueOrders(tables.indexRules, "indexRules");
  uniqueOrders(tables.observedWeights, "observedWeights");
  uniqueOrders(tables.relationships, "relationships");
  uniqueOrders(tables.scaleSnapshots, "scaleSnapshots");
  uniqueOrders(tables.dividendEvents, "dividendEvents");
  return tables;
}

function confirmedNav(
  tables: HkConnectTables,
  code: string,
  asOf: string,
): StoredScale | undefined {
  return tables.scaleSnapshots.find(
    (row) =>
      row.code === code &&
      row.asOf === asOf &&
      row.status === "confirmed" &&
      row.metric === "reported_nav",
  );
}

export function assertSeedCatalog(tables: HkConnectTables): void {
  const lines = readHkConnectLines(tables);
  const scales = readHkConnectScales(tables, null);
  const dividends = readHkConnectDividends(tables, null);
  if (!scales || !dividends) throw new Error("种子目录缺少规模或分红");
  const coverage = lines.coverage;
  if (
    coverage.products !== 31 ||
    coverage.relationships !== 28 ||
    coverage.confirmedNavSnapshots !== 26 ||
    coverage.approximateTurnoverSnapshots !== 7 ||
    coverage.dividendEvents !== 20 ||
    coverage.pendingDividendAmounts !== 4 ||
    coverage.observedWeights !== 5
  ) {
    throw new Error("种子目录行数与已确认数据包不一致");
  }
  const counts = new Map<FundProductType, number>();
  for (const product of tables.products) {
    counts.set(product.productType, (counts.get(product.productType) ?? 0) + 1);
  }
  if (counts.get("index") !== 3 || counts.get("etf") !== 8 || counts.get("feeder") !== 18) {
    throw new Error("种子目录产品类型数量不一致");
  }
  if (counts.get("ordinary_index_fund") !== 2) throw new Error("种子目录缺少普通指数基金");
  const navs: Record<string, string> = {
    "513910": "2994046791.97",
    "159266": "328917406.20",
    "159333": "263711861.11",
    "159281": "232925303.14",
    "023573": "42714519.44",
    "513920": "3510460340.27",
  };
  for (const [code, nav] of Object.entries(navs)) {
    const row = confirmedNav(tables, code, "2026-09-30");
    if (!row || row.navYuan !== nav) throw new Error(`${code} 的 2026-09-30 净资产不正确`);
  }
  const onlySeptember = tables.scaleSnapshots.filter((row) => row.code === "023573");
  if (onlySeptember.length !== 1) throw new Error("023573 只能保留 2026-09-30 净资产");
  for (const code of ["513910", "159266", "159333", "159281"]) {
    if (tables.scaleSnapshots.some((row) => row.code === code && row.asOf === "2026-12-07")) {
      throw new Error(`${code} 不能保留 2026-12-07 粘贴规模`);
    }
  }
  const turnover: Record<string, string> = {
    "513910": "1.0799",
    "159266": "0.0265",
    "159333": "0.0631",
    "159281": "0.2854",
    "520990": "0.6390",
    "520660": "0.6319",
    "520900": "0.4641",
  };
  for (const [code, amount] of Object.entries(turnover)) {
    const row = tables.scaleSnapshots.find(
      (item) => item.code === code && item.status === "approximate",
    );
    if (
      !row ||
      row.turnoverAvgYi !== amount ||
      row.windowStart !== "2026-11-13" ||
      row.windowEnd !== "2026-12-10" ||
      row.method !== HK_CONNECT_SINA_TURNOVER_METHOD
    ) {
      throw new Error(`${code} 的近似成交额不正确`);
    }
  }
  if (tables.scaleSnapshots.some((row) => row.code === "513920" && row.status === "approximate")) {
    throw new Error("513920 没有这窗口的近似成交额");
  }
  for (const code of ["032045", "032236", "931233.CSI", "931722.CSI", "HSSCSOY.HI"]) {
    if (tables.scaleSnapshots.some((row) => row.code === code && row.status === "confirmed")) {
      throw new Error(`${code} 没有已确认规模`);
    }
  }
  const amountCounts = new Map<string, number>();
  for (const event of tables.dividendEvents) {
    amountCounts.set(event.amountStatus, (amountCounts.get(event.amountStatus) ?? 0) + 1);
  }
  if (amountCounts.get("exact") !== 15 || amountCounts.get("derived") !== 1) {
    throw new Error("分红金额状态数量不一致");
  }
  const derived = tables.dividendEvents.find(
    (event) => event.code === "520990" && event.recordDate === "2025-12-22",
  );
  if (!derived || derived.amountStatus !== "derived" || derived.cashTotalYuan !== "137992974.84") {
    throw new Error("520990 2025-12-22 必须保持 derived");
  }
  const guotai = lines.lines.find((line) => line.index.code === "931722.CSI");
  const observed = guotai?.index.observedWeights.map((weight) => weight.weightPct) ?? [];
  for (const weight of ["11.83", "10.65", "10.55"]) {
    if (!observed.includes(weight)) throw new Error("931722 观察权重缺失");
  }
  if (guotai?.index.rules.sampleCountObserved !== 49) {
    throw new Error("931722 事实表样本数应为 49");
  }
  const t045 = tables.products.find((product) => product.code === "032045");
  const t236 = tables.products.find((product) => product.code === "032236");
  if (t045?.managementFeePct !== "0.30" || t236?.managementFeePct !== "0.09") {
    throw new Error("T 类管理费与份额资料不一致");
  }
}

function sqlText(value: string | null): string {
  if (value == null) return "NULL";
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlDecimal(value: string | null): string {
  if (value == null) return "NULL";
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`bad decimal ${value}`);
  return value;
}

function sqlDate(value: string | null): string {
  if (value == null) return "NULL";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`bad date ${value}`);
  return `'${value}'`;
}

function sqlInt(value: number | null): string {
  if (value == null) return "NULL";
  if (!Number.isInteger(value)) throw new Error(`bad int ${value}`);
  return String(value);
}

function insertSql(table: string, columns: string[], rows: string[][], updates: string[]): string {
  const values = rows.map((row) => `(${row.join(", ")})`).join(",\n  ");
  const assignments = updates.map((column) => `${column} = VALUES(${column})`).join(",\n  ");
  return `INSERT INTO ${table} (\n  ${columns.join(", ")}\n) VALUES\n  ${values}\nON DUPLICATE KEY UPDATE\n  ${assignments}`;
}

export function renderHkConnectSeedSql(tables: HkConnectTables): string {
  const products = insertSql(
    "fund_products",
    [
      "display_order",
      "code",
      "name",
      "manager",
      "product_type",
      "share_class",
      "tracks_index",
      "target_etf",
      "line_code",
      "inception",
      "management_fee_pct",
      "custody_fee_pct",
      "sales_service_fee_pct",
      "currency",
      "buyable",
      "scale_nesting",
      "status",
      "source_url",
      "notes",
    ],
    byOrder(tables.products).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.code),
      sqlText(row.name),
      sqlText(row.manager),
      sqlText(row.productType),
      sqlText(row.shareClass),
      sqlText(row.tracksIndex),
      sqlText(row.targetEtf),
      sqlText(row.lineCode),
      sqlDate(row.inception),
      sqlDecimal(row.managementFeePct),
      sqlDecimal(row.custodyFeePct),
      sqlDecimal(row.salesServiceFeePct),
      sqlText(row.currency),
      row.buyable ? "1" : "0",
      sqlText(row.scaleNesting),
      sqlText(row.status),
      sqlText(row.sourceUrl),
      sqlText(row.notes),
    ]),
    [
      "display_order",
      "name",
      "manager",
      "product_type",
      "share_class",
      "tracks_index",
      "target_etf",
      "line_code",
      "inception",
      "management_fee_pct",
      "custody_fee_pct",
      "sales_service_fee_pct",
      "currency",
      "buyable",
      "scale_nesting",
      "status",
      "source_url",
      "notes",
    ],
  );
  const rules = insertSql(
    "fund_index_rules",
    [
      "display_order",
      "index_code",
      "launch_date",
      "base_date",
      "base_point",
      "currency",
      "sample_count_rule",
      "weighting",
      "single_sample_cap_pct",
      "finance_real_estate_cap_pct",
      "weight_factor_note",
      "rebalance",
      "methodology_version",
      "sample_count_observed",
      "sample_count_observed_as_of",
      "source_url",
    ],
    byOrder(tables.indexRules).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.indexCode),
      sqlDate(row.launchDate),
      sqlDate(row.baseDate),
      sqlDecimal(row.basePoint),
      sqlText(row.currency),
      sqlInt(row.sampleCountRule),
      sqlText(row.weighting),
      sqlDecimal(row.singleSampleCapPct),
      sqlDecimal(row.financeRealEstateCapPct),
      sqlText(row.weightFactorNote),
      sqlText(row.rebalance),
      sqlText(row.methodologyVersion),
      sqlInt(row.sampleCountObserved),
      sqlDate(row.sampleCountObservedAsOf),
      sqlText(row.sourceUrl),
    ]),
    [
      "display_order",
      "launch_date",
      "base_date",
      "base_point",
      "currency",
      "sample_count_rule",
      "weighting",
      "single_sample_cap_pct",
      "finance_real_estate_cap_pct",
      "weight_factor_note",
      "rebalance",
      "methodology_version",
      "sample_count_observed",
      "sample_count_observed_as_of",
      "source_url",
    ],
  );
  const weights = insertSql(
    "fund_index_weight_observations",
    [
      "display_order",
      "index_code",
      "as_of",
      "constituent",
      "name",
      "weight_pct",
      "kind",
      "status",
      "source_url",
    ],
    byOrder(tables.observedWeights).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.indexCode),
      sqlDate(row.asOf),
      sqlText(row.constituent),
      sqlText(row.name),
      sqlDecimal(row.weightPct),
      sqlText(row.kind),
      sqlText(row.status),
      sqlText(row.sourceUrl),
    ]),
    ["display_order", "name", "weight_pct", "kind", "status", "source_url"],
  );
  const edges = insertSql(
    "fund_relationships",
    [
      "display_order",
      "from_code",
      "to_code",
      "relation",
      "min_net_asset_pct",
      "aum_nested",
      "status",
    ],
    byOrder(tables.relationships).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.fromCode),
      sqlText(row.toCode),
      sqlText(row.relation),
      sqlDecimal(row.minNetAssetPct),
      row.aumNested ? "1" : "0",
      sqlText(row.status),
    ]),
    ["display_order", "min_net_asset_pct", "aum_nested", "status"],
  );
  const scales = insertSql(
    "fund_scale_snapshots",
    [
      "display_order",
      "code",
      "as_of",
      "metric",
      "status",
      "nav_yuan",
      "shares",
      "turnover_avg_yi",
      "window_start",
      "window_end",
      "method",
      "source_url",
      "official_exchange_turnover",
    ],
    byOrder(tables.scaleSnapshots).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.code),
      sqlDate(row.asOf),
      sqlText(row.metric),
      sqlText(row.status),
      sqlDecimal(row.navYuan),
      sqlDecimal(row.shares),
      sqlDecimal(row.turnoverAvgYi),
      sqlDate(row.windowStart),
      sqlDate(row.windowEnd),
      sqlText(row.method),
      sqlText(row.sourceUrl),
      "0",
    ]),
    [
      "display_order",
      "status",
      "nav_yuan",
      "shares",
      "turnover_avg_yi",
      "window_start",
      "window_end",
      "method",
      "source_url",
      "official_exchange_turnover",
    ],
  );
  const dividends = insertSql(
    "fund_dividend_events",
    [
      "display_order",
      "code",
      "record_date",
      "ex_date",
      "cash_per_10",
      "cash_total_yuan",
      "amount_status",
      "share_count_reduced",
      "scheme_source_url",
      "source_url",
      "notes",
    ],
    byOrder(tables.dividendEvents).map((row) => [
      sqlInt(row.displayOrder),
      sqlText(row.code),
      sqlDate(row.recordDate),
      sqlDate(row.exDate),
      sqlDecimal(row.cashPer10),
      sqlDecimal(row.cashTotalYuan),
      sqlText(row.amountStatus),
      "0",
      sqlText(row.schemeSourceUrl),
      sqlText(row.sourceUrl),
      sqlText(row.notes),
    ]),
    [
      "display_order",
      "ex_date",
      "cash_per_10",
      "cash_total_yuan",
      "amount_status",
      "share_count_reduced",
      "scheme_source_url",
      "source_url",
      "notes",
    ],
  );
  return `-- Prepared load for 港股通央企红利. Not applied by pnpm migrate or /admin/migrate.\n-- Writes fund_dividend_events only. Does not write A-share dividend rows.\n\n${products};\n\n${rules};\n\n${weights};\n\n${edges};\n\n${scales};\n\n${dividends};\n`;
}
