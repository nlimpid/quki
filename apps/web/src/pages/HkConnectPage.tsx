import type { FundDividendHistory, FundLinesResponse, FundScalesResponse } from "@quki/types";
import { Button } from "@heroui/react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { FilterGroup } from "../components/FilterGroup.js";
import {
  fetchHkConnectDividends,
  fetchHkConnectLines,
  fetchHkConnectScales,
} from "../lib/hkConnectApi.js";
import {
  lineOptionLabel,
  lineSearchValue,
  loadErrorText,
  presentLine,
  scaleSummary,
  type DividendRow,
  type EtfBlock,
  type LinePresentation,
  type NavCell,
  type ProductRow,
  type TurnoverCell,
} from "../lib/hkConnectView.js";
import { usePageTitle } from "../lib/pageTitle.js";
import { DividendShell } from "./DividendShell.js";

type Loaded = {
  lines: FundLinesResponse;
  scales: FundScalesResponse;
  dividends: FundDividendHistory;
};

export function HkConnectPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("line");
  const [attempt, setAttempt] = useState(0);
  const request = String(attempt);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [seenRequest, setSeenRequest] = useState(request);
  if (seenRequest !== request) {
    setSeenRequest(request);
    setError(null);
  }
  const loading = loadedKey !== request && error === null;
  const codes = data?.lines.lines.map((line) => line.index.code) ?? [];
  const selected = lineSearchValue(codes, requested);
  const line = data?.lines.lines.find((item) => item.index.code === selected) ?? null;
  const view =
    data && line ? presentLine(line, data.scales.snapshots, data.dividends.events) : null;
  const summary = data ? scaleSummary(data.scales.snapshots) : null;

  usePageTitle(view ? `${view.name} · 港股通央企红利 · quki` : "港股通央企红利 · quki");

  useEffect(() => {
    const cancelled = { current: false };
    const key = String(attempt);
    void Promise.all([fetchHkConnectLines(), fetchHkConnectScales(), fetchHkConnectDividends()])
      .then(([lines, scales, dividends]) => {
        if (cancelled.current) return;
        setData({ lines, scales, dividends });
        setLoadedKey(key);
      })
      .catch((reason: unknown) => {
        if (cancelled.current) return;
        setError(loadErrorText(reason));
        setLoadedKey(key);
      });
    return () => {
      cancelled.current = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!requested || !selected || requested === selected) return;
    const next = new URLSearchParams(params);
    next.set("line", selected);
    setParams(next, { replace: true });
  }, [params, requested, selected, setParams]);

  return (
    <DividendShell activeNav="hkConnect">
      <div className="page-head">
        <div>
          <h1 className="page-title">港股通央企红利</h1>
          <p className="page-sub">三条指数线分开看 · 无 K 线 · 指数不能直接买入</p>
        </div>
        {summary?.navAsOf || summary?.turnoverAsOf ? (
          <div className="asof">
            {summary.navAsOf ? (
              <div>
                报告净资产截至 <span className="mono">{summary.navAsOf}</span>
              </div>
            ) : null}
            {summary.turnoverAsOf ? (
              <div>
                近似成交额截至 <span className="mono">{summary.turnoverAsOf}</span> · 非官方
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {loading ? (
        <section className="div-card hero">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="skeleton skel-row" />
          ))}
        </section>
      ) : null}
      {!loading && error ? (
        <section className="div-card hero">
          <div className="state-block">
            {error}
            <div>
              <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
                重试
              </Button>
            </div>
          </div>
        </section>
      ) : null}
      {!loading && !error && data && view && selected ? (
        <>
          <section className="div-card hero" aria-label="规模规则">
            <p className="fund-rule">{data.lines.aumRule}</p>
          </section>
          <div className="div-toolbar">
            <FilterGroup
              label="指数线"
              value={selected}
              options={codes.map((code) => ({ id: code, label: lineOptionLabel(code) }))}
              onChange={(code) => {
                const next = new URLSearchParams(params);
                next.set("line", code);
                setParams(next);
              }}
            />
          </div>
          <IndexCard view={view} />
          {view.observed.length > 0 ? <ObservedCard view={view} /> : null}
          <section className="fund-gap" aria-label="跟踪指数的 ETF">
            <h2 className="fund-title">跟踪这只指数的 ETF</h2>
            <p className="yield-note">
              联接基金列在目标 ETF 下面。联接规模已包含在该 ETF 的净资产中，两层不相加。
            </p>
            {view.etfs.map((block) => (
              <EtfCard key={block.product.code} block={block} />
            ))}
          </section>
          {view.ordinary.length > 0 ? <OrdinaryCard rows={view.ordinary} /> : null}
          <DividendCard rows={view.dividends} />
        </>
      ) : null}
      {!loading && !error && data && data.lines.lines.length === 0 ? (
        <section className="div-card hero">
          <div className="state-block">没有指数线</div>
        </section>
      ) : null}
    </DividendShell>
  );
}

function IndexCard({ view }: { view: LinePresentation }) {
  const rules = view.rules;
  return (
    <section className="div-card hero fund-gap" aria-label="编制规则">
      <h2 className="fund-title">
        {view.name} <span className="mono subdued">{view.code}</span>
      </h2>
      {view.manager ? <p className="subdued">{view.manager}</p> : null}
      <span className="badge">{view.notBuyableLabel}</span>
      <div className="hero-grid">
        <Metric label="发布" value={rules.launchDate} />
        <Metric label="基日" value={rules.baseDate} />
        <Metric label="基点" value={rules.basePoint == null ? null : `${rules.basePoint} 点`} />
        <Metric label="货币" value={rules.currencyLabel} />
        {rules.singleSampleCap ? <Metric label="单样本上限" value={rules.singleSampleCap} /> : null}
        {rules.financeRealEstateCap ? (
          <Metric label="金融地产上限" value={rules.financeRealEstateCap} />
        ) : null}
        <div className="metric">
          <label>样本数</label>
          <div className="v" style={{ fontSize: 18 }}>
            {rules.sampleRule ?? "—"}
          </div>
          <div className="subdued">
            {rules.sampleRule == null ? "方案未列" : "方案"}
            {rules.sampleObserved
              ? ` · 观察 ${rules.sampleObserved}${rules.sampleObservedAsOf ? ` · ${rules.sampleObservedAsOf}` : ""}`
              : null}
          </div>
        </div>
      </div>
      <p className="yield-note">加权：{rules.weighting}</p>
      {rules.rebalance ? <p className="yield-note">调样：{rules.rebalance}</p> : null}
      {rules.methodologyVersion ? (
        <p className="yield-note">方案版本：{rules.methodologyVersion}</p>
      ) : null}
      {rules.weightFactorNote ? (
        <p className="yield-note">权重因子：{rules.weightFactorNote}</p>
      ) : null}
      <SourceLink href={rules.sourceUrl}>编制方案</SourceLink>
    </section>
  );
}

function ObservedCard({ view }: { view: LinePresentation }) {
  return (
    <section className="div-card fund-gap" aria-label="观察权重">
      <div className="hero" style={{ paddingBottom: 8 }}>
        <h2 className="fund-title">观察权重</h2>
        <p className="yield-note">{view.observedNote}</p>
      </div>
      <div className="div-table-wrap list-table">
        <table className="div-table">
          <thead>
            <tr>
              <th>成分</th>
              <th>名称</th>
              <th className="num">观察权重</th>
              <th className="num">日期</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            {view.observed.map((row) => (
              <tr key={row.key}>
                <td className="mono">{row.constituent}</td>
                <td>{row.name}</td>
                <td className="num mono">{row.weightLabel}</td>
                <td className="num mono subdued">{row.asOf}</td>
                <td>
                  <SourceLink href={row.sourceUrl}>来源</SourceLink>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stock-cards">
        {view.observed.map((row) => (
          <article key={row.key} className="stock-card">
            <div className="stock-card-top">
              <strong>
                {row.name} <span className="mono subdued">{row.constituent}</span>
              </strong>
              <span className="mono">{row.weightLabel}</span>
            </div>
            <div className="subdued">
              观察权重 · <span className="mono">{row.asOf}</span>
              {row.sourceUrl ? (
                <>
                  {" "}
                  <SourceLink href={row.sourceUrl}>来源</SourceLink>
                </>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function EtfCard({ block }: { block: EtfBlock }) {
  const rows = [block.product, ...block.feeders];
  return (
    <article className="div-card fund-gap" aria-label={`ETF ${block.product.code}`}>
      <div className="div-table-wrap list-table">
        <table className="div-table">
          <thead>
            <tr>
              <th className="fund-name">产品</th>
              <th>成立</th>
              <th>费率</th>
              <th>报告净资产</th>
              <th>近似日均成交额</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code} className={row.kind === "feeder" ? "fund-child" : undefined}>
                <td className="fund-name">
                  <ProductIdentity row={row} />
                </td>
                <td className="mono fund-meta">{row.inception ?? "—"}</td>
                <td className="fund-figure">
                  <FeeLines fees={row.fees} />
                </td>
                <td className="fund-figure">
                  <NavFigure nav={row.nav} />
                </td>
                <td className="fund-figure">
                  <TurnoverFigure turnover={row.turnover} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stock-cards">
        {rows.map((row) => (
          <ProductCard key={row.code} row={row} showTurnover />
        ))}
      </div>
    </article>
  );
}

function OrdinaryCard({ rows }: { rows: ProductRow[] }) {
  return (
    <section className="div-card fund-gap" aria-label="普通场外指数基金">
      <div className="hero" style={{ paddingBottom: 8 }}>
        <h2 className="fund-title">普通场外指数基金</h2>
        <p className="yield-note">直接跟踪这只指数，没有目标 ETF。</p>
      </div>
      <div className="div-table-wrap list-table">
        <table className="div-table">
          <thead>
            <tr>
              <th className="fund-name">产品</th>
              <th>成立</th>
              <th>费率</th>
              <th>报告净资产</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code}>
                <td className="fund-name">
                  <ProductIdentity row={row} />
                </td>
                <td className="mono fund-meta">{row.inception ?? "—"}</td>
                <td className="fund-figure">
                  <FeeLines fees={row.fees} />
                </td>
                <td className="fund-figure">
                  <NavFigure nav={row.nav} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stock-cards">
        {rows.map((row) => (
          <ProductCard key={row.code} row={row} showTurnover={false} />
        ))}
      </div>
    </section>
  );
}

function DividendCard({ rows }: { rows: DividendRow[] }) {
  return (
    <section className="div-card fund-gap" aria-label="基金现金分红">
      <div className="hero" style={{ paddingBottom: rows.length === 0 ? 20 : 8 }}>
        <h2 className="fund-title">基金现金分红</h2>
        <p className="yield-note">
          现金分红不减少持有人份额。没有收录的产品不在表里，也不显示为 0。
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="state-block fund-empty">这条指数线没有现金分红记录</div>
      ) : null}
      {rows.length > 0 ? (
        <>
          <div className="div-table-wrap list-table">
            <table className="div-table">
              <thead>
                <tr>
                  <th>登记日</th>
                  <th>除息日</th>
                  <th>产品</th>
                  <th className="num">每10份派现</th>
                  <th className="num">现金总额</th>
                  <th>状态</th>
                  <th className="fund-note">说明</th>
                  <th>来源</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="mono">{row.recordDate}</td>
                    <td className="mono">{row.exDate}</td>
                    <td className="fund-name">
                      {row.name} <span className="mono subdued">{row.code}</span>
                    </td>
                    <td className="num mono">{row.cashPer10Label}</td>
                    <td
                      className={row.totalPending ? undefined : "num mono"}
                      data-amount={row.totalPending ? "pending" : "amount"}
                    >
                      {row.totalLabel}
                    </td>
                    <td>
                      <span className="badge">{row.statusLabel}</span>
                    </td>
                    <td className="fund-note subdued">{row.notes ?? "—"}</td>
                    <td>
                      <DividendLinks row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="stock-cards">
            {rows.map((row) => (
              <article key={row.key} className="stock-card">
                <div className="stock-card-top">
                  <strong>
                    {row.name} <span className="mono subdued">{row.code}</span>
                  </strong>
                  <span className="badge">{row.statusLabel}</span>
                </div>
                <div className="subdued">
                  登记 <span className="mono">{row.recordDate}</span>
                  {" · "}
                  除息 <span className="mono">{row.exDate}</span>
                  {" · "}
                  每10份 <span className="mono">{row.cashPer10Label}</span>
                </div>
                <div>
                  现金总额{" "}
                  <span data-amount={row.totalPending ? "pending" : "amount"}>
                    {row.totalLabel}
                  </span>
                </div>
                {row.notes ? <p className="yield-note">{row.notes}</p> : null}
                <DividendLinks row={row} />
              </article>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function ProductCard({ row, showTurnover }: { row: ProductRow; showTurnover: boolean }) {
  return (
    <article className={row.kind === "feeder" ? "stock-card fund-child" : "stock-card"}>
      <ProductIdentity row={row} />
      <div className="subdued">
        成立 <span className="mono">{row.inception ?? "—"}</span>
      </div>
      <FeeLines fees={row.fees} />
      <div>
        报告净资产 <NavFigure nav={row.nav} />
      </div>
      {showTurnover ? (
        <div>
          近似日均成交额 <TurnoverFigure turnover={row.turnover} />
        </div>
      ) : null}
    </article>
  );
}

function ProductIdentity({ row }: { row: ProductRow }) {
  return (
    <div>
      <strong>
        {row.name} <span className="mono subdued">{row.code}</span>
      </strong>{" "}
      {row.shareClass ? <span className="badge">{row.shareClass}类</span> : null}
      {row.manager ? <div className="subdued">{row.manager}</div> : null}
      <div>
        <span className="badge">{row.nestingLabel}</span>
        {row.targetEtf ? <span className="mono subdued"> {row.targetEtf}</span> : null}
        {row.sourceUrl ? (
          <>
            {" "}
            <SourceLink href={row.sourceUrl}>概要</SourceLink>
          </>
        ) : null}
      </div>
    </div>
  );
}

function FeeLines({ fees }: { fees: ProductRow["fees"] }) {
  return (
    <span className="fund-fees">
      <span>管理费 {fees.management}</span>
      <span>托管费 {fees.custody}</span>
      <span>销售服务费 {fees.sales}</span>
    </span>
  );
}

function NavFigure({ nav }: { nav: NavCell }) {
  if (nav.kind === "absent") return <span className="fund-keep">{nav.label}</span>;
  return (
    <span>
      {nav.rows.map((row) => (
        <span key={`${row.asOf}-${row.yuanLabel}`} className="fund-figure-row">
          <span className="mono fund-keep">{row.yuanLabel}</span>
          {row.yiLabel ? <span className="subdued fund-keep">即 {row.yiLabel}</span> : null}
          <span className="subdued fund-keep">{row.asOf}</span>
          {row.sourceUrl ? (
            <>
              {" "}
              <SourceLink href={row.sourceUrl}>来源</SourceLink>
            </>
          ) : null}
        </span>
      ))}
    </span>
  );
}

function TurnoverFigure({ turnover }: { turnover: TurnoverCell }) {
  if (turnover.kind === "amounts") {
    return (
      <span>
        {turnover.rows.map((row) => (
          <span key={`${row.asOf}-${row.amountLabel}`} className="fund-figure-row">
            <span className="mono fund-keep">{row.amountLabel}</span>{" "}
            <KeptText text={row.caption} turnover="approximate" />
            {row.windowLabel ? <span className="subdued fund-keep">{row.windowLabel}</span> : null}
            {row.sourceUrl ? (
              <>
                {" "}
                <SourceLink href={row.sourceUrl}>来源</SourceLink>
              </>
            ) : null}
          </span>
        ))}
      </span>
    );
  }
  return (
    <span>
      <span className="fund-keep">{turnover.label}</span>{" "}
      <KeptText text={turnover.caption} turnover={turnover.kind} />
    </span>
  );
}

function KeptText({ text, turnover }: { text: string; turnover: string }) {
  const parts = text.split(" · ");
  return (
    <span className="subdued" data-turnover={turnover}>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} className="fund-keep">
          {index > 0 ? " · " : ""}
          {part}
        </span>
      ))}
    </span>
  );
}

function DividendLinks({ row }: { row: DividendRow }) {
  if (!row.singleHref && !row.schemeHref && !row.noticeHref) return null;
  return (
    <span className="fund-links">
      {row.singleHref ? <SourceLink href={row.singleHref}>来源</SourceLink> : null}
      {row.schemeHref ? <SourceLink href={row.schemeHref}>方案</SourceLink> : null}
      {row.noticeHref ? <SourceLink href={row.noticeHref}>公告</SourceLink> : null}
    </span>
  );
}

function Metric({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="metric">
      <label>{label}</label>
      <div className="v" style={{ fontSize: 18 }}>
        {value ?? "—"}
      </div>
    </div>
  );
}

function SourceLink({ href, children }: { href: string | null; children: string }) {
  if (!href) return null;
  return (
    <a className="fund-source" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
