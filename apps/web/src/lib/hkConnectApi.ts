import type { FundDividendHistory, FundLinesResponse, FundScalesResponse } from "@quki/types";

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !body) {
    throw new Error(body?.message || `加载失败（${response.status}）`);
  }
  return body;
}

export function fetchHkConnectLines(): Promise<FundLinesResponse> {
  return fetch("/api/funds/hk-connect-soe/lines").then((response) =>
    readJson<FundLinesResponse>(response),
  );
}

/** All snapshots. Feeder NAV stays on its own row; callers must not add it to the ETF. */
export function fetchHkConnectScales(): Promise<FundScalesResponse> {
  return fetch("/api/funds/hk-connect-soe/scales").then((response) =>
    readJson<FundScalesResponse>(response),
  );
}

export function fetchHkConnectDividends(): Promise<FundDividendHistory> {
  return fetch("/api/funds/hk-connect-soe/dividends").then((response) =>
    readJson<FundDividendHistory>(response),
  );
}
