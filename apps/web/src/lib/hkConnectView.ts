import type {
  FundDividendEvent,
  FundLine,
  FundObservedWeight,
  FundProduct,
  FundScaleReading,
} from "@quki/types";

const LINE_SHORT_LABEL: Record<string, string> = {
  "931233.CSI": "中证",
  "931722.CSI": "国新",
  "HSSCSOY.HI": "恒生",
};

const STATUS_LABEL = {
  exact: "已披露",
  derived: "年报推算",
  pending: "待披露",
} as const;

const OBSERVED_FALLBACK = "这些是观察权重，不是编制方案里的样本权重上限。";

export type NavAmount = {
  yuanLabel: string;
  /** Null when the yuan amount rounds to 0.00 亿元, so a small fund is not shown as zero. */
  yiLabel: string | null;
  asOf: string;
  sourceUrl: string | null;
};

export type NavCell = { kind: "amounts"; rows: NavAmount[] } | { kind: "absent"; label: string };

export type TurnoverAmount = {
  amountLabel: string;
  caption: string;
  windowLabel: string | null;
  asOf: string;
  sourceUrl: string | null;
};

export type TurnoverCell =
  | { kind: "amounts"; rows: TurnoverAmount[] }
  | { kind: "none"; label: "—"; caption: "无近似成交额" }
  | { kind: "offExchange"; label: "—"; caption: "无场内成交额" };

export type FeeLine = {
  management: string;
  custody: string;
  sales: string;
};

export type ProductRow = {
  kind: "etf" | "feeder" | "ordinary";
  code: string;
  name: string;
  manager: string | null;
  shareClass: string | null;
  inception: string | null;
  fees: FeeLine;
  nestingLabel: string;
  nav: NavCell;
  turnover: TurnoverCell;
  sourceUrl: string | null;
  targetEtf: string | null;
};

export type EtfBlock = {
  product: ProductRow;
  feeders: ProductRow[];
};

export type DividendRow = {
  key: string;
  code: string;
  name: string;
  recordDate: string;
  exDate: string;
  cashPer10Label: string;
  totalLabel: string;
  totalPending: boolean;
  statusLabel: string;
  notes: string | null;
  schemeHref: string | null;
  noticeHref: string | null;
  singleHref: string | null;
};

export type ObservedRow = {
  key: string;
  constituent: string;
  name: string;
  weightLabel: string;
  asOf: string;
  sourceUrl: string | null;
};

export type RulesView = {
  weighting: string;
  singleSampleCap: string | null;
  financeRealEstateCap: string | null;
  rebalance: string | null;
  methodologyVersion: string | null;
  weightFactorNote: string | null;
  sampleRule: string | null;
  sampleObserved: string | null;
  sampleObservedAsOf: string | null;
  launchDate: string | null;
  baseDate: string | null;
  basePoint: string | null;
  currencyLabel: string | null;
  sourceUrl: string | null;
};

export type LinePresentation = {
  code: string;
  name: string;
  manager: string | null;
  notBuyableLabel: "不可直接买入";
  rules: RulesView;
  /** Separate from rules. Null when this line has no observed weights. */
  observedNote: string | null;
  observed: ObservedRow[];
  etfs: EtfBlock[];
  ordinary: ProductRow[];
  dividends: DividendRow[];
};

export type ScaleSummary = {
  navAsOf: string | null;
  turnoverAsOf: string | null;
};

export function lineOptionLabel(code: string): string {
  const stem = code.split(".")[0] ?? code;
  const short = LINE_SHORT_LABEL[code];
  return short ? `${short} ${stem}` : stem;
}

export function lineSearchValue(codes: readonly string[], requested: string | null): string | null {
  if (codes.length === 0) return null;
  if (requested && codes.includes(requested)) return requested;
  return codes[0] ?? null;
}

export function loadErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  if (
    message.length === 0 ||
    message.length > 80 ||
    /:\/\/|\\|\bselect\b|\binsert\b|password|\bsql\b/i.test(message)
  ) {
    return "港股通央企红利加载失败";
  }
  return message;
}

export function sourceHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatYuan(value: string): string {
  const parts = splitAmount(value);
  if (!parts) return "—";
  const cents = (parts.frac + "00").slice(0, 2);
  const grouped = parts.whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${cents} 元`;
}

/** Unit conversion of the same yuan amount. Never a second measurement and never a sum. */
export function formatYi(value: string): string | null {
  const parts = splitAmount(value);
  if (!parts) return null;
  const cents = BigInt(parts.whole + (parts.frac + "00").slice(0, 2));
  const hundredths = (cents + 50_000_000n) / 100_000_000n;
  if (hundredths === 0n) return null;
  const int = hundredths / 100n;
  const dec = (hundredths % 100n).toString().padStart(2, "0");
  const grouped = int.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${dec} 亿元`;
}

export function feeLabel(value: string | null): string {
  return value == null ? "—" : `${value}%`;
}

export function approximateCaption(method: string): string {
  const body = method.trim();
  return body ? `近似 · ${body} · 非官方` : "近似 · 非官方";
}

/** Drop storage reminders such as "保持 null" while keeping the disclosed calculation. */
export function publicDividendNote(notes: string | null): string | null {
  if (!notes) return null;
  const cleaned = notes
    .replace(/[，。]\s*amount_status\s*保持\s*derived\s*。?$/i, "")
    .replace(/[，。]\s*保持\s*null\s*。?$/i, "")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function cashTotalLabel(event: Pick<FundDividendEvent, "amountStatus" | "cashTotalYuan">): {
  label: string;
  pending: boolean;
} {
  if (event.amountStatus === "pending") return { label: "待披露", pending: true };
  if (event.cashTotalYuan == null) return { label: "—", pending: false };
  return { label: formatYuan(event.cashTotalYuan), pending: false };
}

export function scaleSummary(scales: readonly FundScaleReading[]): ScaleSummary {
  return {
    navAsOf: latestDate(
      scales
        .filter((row) => row.metric === "reported_nav" && row.status === "confirmed")
        .map((row) => row.asOf),
    ),
    turnoverAsOf: latestDate(
      scales
        .filter((row) => row.metric === "approximate_turnover" && row.status === "approximate")
        .map((row) => row.asOf),
    ),
  };
}

export function presentLine(
  line: FundLine,
  scales: readonly FundScaleReading[],
  events: readonly FundDividendEvent[],
): LinePresentation {
  const latestNavAsOf = scaleSummary(scales).navAsOf;
  const names = new Map<string, string>();
  const etfs = line.etfs.map((group) => {
    names.set(group.product.code, group.product.name);
    const feeders = group.feeders.map((fund) => {
      names.set(fund.code, fund.name);
      return productRow(fund, "feeder", scales, latestNavAsOf);
    });
    return {
      product: productRow(group.product, "etf", scales, latestNavAsOf),
      feeders,
    };
  });
  const ordinary = line.ordinaryIndexFunds.map((fund) => {
    names.set(fund.code, fund.name);
    return productRow(fund, "ordinary", scales, latestNavAsOf);
  });
  const codes = new Set(names.keys());
  const observed = line.index.observedWeights.map((weight) => observedRow(weight));
  return {
    code: line.index.code,
    name: line.index.name,
    manager: line.index.manager,
    notBuyableLabel: "不可直接买入",
    rules: rulesView(line),
    observedNote:
      observed.length > 0
        ? readableObservationNote(line.index.weightObservationNote ?? OBSERVED_FALLBACK, observed)
        : null,
    observed,
    etfs,
    ordinary,
    dividends: events
      .filter((event) => codes.has(event.code))
      .map((event) => dividendRow(event, names.get(event.code) ?? event.code))
      .sort(
        (left, right) =>
          right.recordDate.localeCompare(left.recordDate) || left.code.localeCompare(right.code),
      ),
  };
}

export function absentNavLabel(product: FundProduct, latestNavAsOf: string | null): string {
  if (product.productType === "index") return "—";
  const dated = latestNavAsOf ? `无 ${latestNavAsOf} 报告规模` : "无报告期净资产";
  const fresh =
    product.inception != null && latestNavAsOf != null && product.inception > latestNavAsOf;
  return fresh ? `—（新设份额，${dated}）` : `—（${dated}）`;
}

function productRow(
  product: FundProduct,
  kind: ProductRow["kind"],
  scales: readonly FundScaleReading[],
  latestNavAsOf: string | null,
): ProductRow {
  return {
    kind,
    code: product.code,
    name: product.name,
    manager: product.manager,
    shareClass: product.shareClass,
    inception: product.inception,
    fees: {
      management: feeLabel(product.managementFeePct),
      custody: feeLabel(product.custodyFeePct),
      sales: feeLabel(product.salesServiceFeePct),
    },
    nestingLabel: nestingLabel(product),
    nav: navCell(product, scales, latestNavAsOf),
    turnover: turnoverCell(product, scales),
    sourceUrl: sourceHref(product.sourceUrl),
    targetEtf: product.targetEtf,
  };
}

function nestingLabel(product: FundProduct): string {
  if (product.productType === "feeder" || product.scaleNesting === "inside_target_etf") {
    return "联接 · 规模已含于目标 ETF";
  }
  if (product.productType === "ordinary_index_fund" || product.scaleNesting === "direct_index") {
    return "直接跟踪指数 · 无目标 ETF";
  }
  return "ETF · 跟踪指数";
}

function navCell(
  product: FundProduct,
  scales: readonly FundScaleReading[],
  latestNavAsOf: string | null,
): NavCell {
  const rows = scales
    .filter(
      (row) =>
        row.code === product.code &&
        row.metric === "reported_nav" &&
        row.status === "confirmed" &&
        row.navYuan != null,
    )
    .sort((left, right) => right.asOf.localeCompare(left.asOf));
  if (rows.length === 0) return { kind: "absent", label: absentNavLabel(product, latestNavAsOf) };
  return {
    kind: "amounts",
    rows: rows.map((row) => ({
      yuanLabel: formatYuan(row.navYuan ?? ""),
      yiLabel: formatYi(row.navYuan ?? ""),
      asOf: row.asOf,
      sourceUrl: sourceHref(row.sourceUrl),
    })),
  };
}

function turnoverCell(product: FundProduct, scales: readonly FundScaleReading[]): TurnoverCell {
  if (product.productType !== "etf")
    return { kind: "offExchange", label: "—", caption: "无场内成交额" };
  const rows = scales
    .filter(
      (row) =>
        row.code === product.code &&
        row.metric === "approximate_turnover" &&
        row.status === "approximate" &&
        row.turnoverAvgYi != null,
    )
    .sort((left, right) => right.asOf.localeCompare(left.asOf));
  if (rows.length === 0) return { kind: "none", label: "—", caption: "无近似成交额" };
  return {
    kind: "amounts",
    rows: rows.map((row) => ({
      amountLabel: `${row.turnoverAvgYi} 亿元`,
      caption: approximateCaption(row.method),
      windowLabel: windowLabel(row),
      asOf: row.asOf,
      sourceUrl: sourceHref(row.sourceUrl),
    })),
  };
}

function windowLabel(row: FundScaleReading): string | null {
  if (row.windowStart && row.windowEnd) return `${row.windowStart} 至 ${row.windowEnd}`;
  if (row.window?.includes("..")) return row.window.replace("..", " 至 ");
  return row.window;
}

function rulesView(line: FundLine): RulesView {
  const rules = line.index.rules;
  return {
    weighting: rules.weighting,
    singleSampleCap: rules.singleSampleCapPct == null ? null : `${rules.singleSampleCapPct}%`,
    financeRealEstateCap:
      rules.financeRealEstateCapPct == null ? null : `${rules.financeRealEstateCapPct}%`,
    rebalance: rules.rebalance,
    methodologyVersion: rules.methodologyVersion,
    weightFactorNote: rules.weightFactorNote,
    sampleRule: rules.sampleCountRule == null ? null : String(rules.sampleCountRule),
    sampleObserved: rules.sampleCountObserved == null ? null : String(rules.sampleCountObserved),
    sampleObservedAsOf: rules.sampleCountObservedAsOf,
    launchDate: rules.launchDate,
    baseDate: rules.baseDate,
    basePoint: rules.basePoint,
    currencyLabel: rules.currency === "HKD" ? "港元" : rules.currency === "CNY" ? "人民币" : null,
    sourceUrl: sourceHref(rules.sourceUrl),
  };
}

function observedRow(weight: FundObservedWeight): ObservedRow {
  return {
    key: `${weight.constituent}|${weight.asOf}|${weight.weightPct}`,
    constituent: weight.constituent,
    name: weight.name,
    weightLabel: `${weight.weightPct}%`,
    asOf: weight.asOf,
    sourceUrl: sourceHref(weight.sourceUrl),
  };
}

function dividendRow(event: FundDividendEvent, name: string): DividendRow {
  const total = cashTotalLabel(event);
  const scheme = sourceHref(event.schemeSourceUrl);
  const notice = sourceHref(event.sourceUrl);
  const same = scheme != null && scheme === notice;
  return {
    key: `${event.code}|${event.recordDate}`,
    code: event.code,
    name,
    recordDate: event.recordDate,
    exDate: event.exDate,
    cashPer10Label: `${event.cashPer10} 元`,
    totalLabel: total.label,
    totalPending: total.pending,
    statusLabel: STATUS_LABEL[event.amountStatus],
    notes: publicDividendNote(event.notes),
    schemeHref: same ? null : scheme,
    noticeHref: same ? null : notice,
    singleHref: same ? scheme : null,
  };
}

function splitAmount(value: string): { whole: string; frac: string } | null {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const [whole = "0", frac = ""] = value.split(".");
  return { whole, frac };
}

function readableObservationNote(note: string, rows: readonly { asOf: string }[]): string {
  const dates = new Set(rows.map((row) => row.asOf));
  const date = dates.size === 1 ? [...dates][0] : "观察日";
  return note.replaceAll("as_of", date ?? "观察日");
}

function latestDate(dates: readonly string[]): string | null {
  let latest: string | null = null;
  for (const date of dates) {
    if (latest == null || date > latest) latest = date;
  }
  return latest;
}
