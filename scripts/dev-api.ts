import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { serve } from "@hono/node-server";
import {
  buildSignalRows,
  buildTemperatureReading,
  productionCandidate,
  temperatureLegs,
  temperaturePoints,
} from "@quki/analytics";
import { createHkConnectCatalogRead } from "@quki/db";
import { dedupeBars, dropClonedBaseRows, parseSeedCsv, seedToDaily } from "@quki/ingest";
import {
  SEEDED_INSTRUMENTS,
  findInstrument,
  type DailyBar,
  type TemperatureResponse,
} from "@quki/types";

import { loadHkConnectCatalog } from "../packages/db/src/hkConnectCatalog.js";
import { createApp, type MarketSource } from "../workers/site/src/app.js";
import {
  getFixtureStock,
  listFixtureStocks,
  lookupFixtureStocks,
} from "../workers/site/src/stockFixture.js";

const cache = new Map<string, DailyBar[]>();
const temperatureCache = new Map<string, TemperatureResponse | null>();
const hkConnect = createHkConnectCatalogRead(loadHkConnectCatalog());

function load(symbol: string): DailyBar[] {
  const cached = cache.get(symbol);
  if (cached) return cached;
  const path = resolve("data/seed", `${symbol}.csv`);
  if (!existsSync(path)) return [];
  const text = readFileSync(path, "utf8");
  const bars = seedToDaily(dropClonedBaseRows(dedupeBars(parseSeedCsv(text))));
  cache.set(symbol, bars);
  return bars;
}

const source: MarketSource = {
  mode: "fixture",
  async listInstruments() {
    return [...SEEDED_INSTRUMENTS];
  },
  async getDailyBars(symbol: string) {
    const instrument = findInstrument(symbol);
    if (!instrument) return null;
    return load(symbol);
  },
  async countInstruments() {
    return SEEDED_INSTRUMENTS.length;
  },
  async listStocks(query) {
    return listFixtureStocks(query);
  },
  async getStock(code, years) {
    return getFixtureStock(code, years);
  },
  async lookupStocks(codes) {
    return { items: await lookupFixtureStocks(codes), isSample: true };
  },
  async getTemperature(query) {
    const key = `${query.family}:${query.broad}`;
    const cached = temperatureCache.get(key);
    if (cached !== undefined) return cached;
    const legs = temperatureLegs(query.family, query.broad);
    const reading = buildTemperatureReading(
      temperaturePoints(
        buildSignalRows({
          priceDaily: load(legs.priceSymbol),
          totalReturnDaily: load(legs.totalReturnSymbol),
          broadDaily: load(legs.broadSymbol),
        }),
        productionCandidate(),
      ),
      legs,
    );
    temperatureCache.set(key, reading);
    return reading;
  },
  getHkConnectLines() {
    return hkConnect.lines();
  },
  getHkConnectRelationships() {
    return hkConnect.relationships();
  },
  getHkConnectScales(code) {
    return hkConnect.scales(code);
  },
  getHkConnectDividends(code) {
    return hkConnect.dividends(code);
  },
};

// Fixture mode stays logged out. Do not attach TiDB or an IdP here.
const app = createApp(source);
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`quki api (fixture seed CSVs, hk-connect catalog) http://127.0.0.1:${port}`);
});
