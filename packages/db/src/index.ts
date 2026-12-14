export { DATABASE_URL_ENV, connectTiDb, dateText, numOrNull, rowsOf } from "./client.js";
export type { SqlConn } from "./client.js";
export {
  createAuthStore,
  formatSqlDateTime,
  parseSqlDateTime,
  sessionRecordState,
} from "./auth.js";
export {
  HOLDING_SHARES_MAX,
  HOLDING_SHARES_MIN,
  HoldingTableMissing,
  LISTED_COMPANY_SQL,
  createHoldingStore,
  newHoldingVersion,
  validHoldingShares,
  validHoldingVersion,
} from "./holdings.js";
export type {
  AccountHoldingRow,
  HoldingDeleteResult,
  HoldingStore,
  HoldingWriteResult,
} from "./holdings.js";
export type { AuthStore, AuthUserRecord, SessionLookup, TransactionRecord } from "./auth.js";
export { IdentityTableMissing, createIdentityStore } from "./identity.js";
export type { IdentityStore } from "./identity.js";
export {
  assertDividendAuditDatabase,
  dividendAuditUpdateSql,
  writeDividendSourceAudit,
} from "./dividendAudit.js";
export { checkDividendInvariants, emptyInvariantStats } from "./dividendInvariants.js";
export type { DividendInvariantFailure, DividendInvariantStats } from "./dividendInvariants.js";
export {
  DIVIDEND_INCREMENTAL_OVERLAP_DAYS,
  MAX_EM_PAGES,
  MAX_SINA_PAGES,
  MIN_LISTED_UNIVERSE,
  ingestDividends,
  parseDividendWatermark,
  resolveDividendCrawl,
  shouldMarkMissingDelisted,
} from "./dividendJobs.js";
export type { DividendCrawlMode, DividendCrawlPlan } from "./dividendJobs.js";
export {
  companyUpsertSql,
  dividendUpsertSql,
  getStockDetail,
  listStocks,
  lookupStocks,
  markUnseenCompaniesDelisted,
  recomputeDividendSummaries,
  stockListFilter,
  summaryUpsertSql,
  insertDividendCrawlRun,
  upsertCompanies,
  upsertDividendEvents,
  watermarkUpsertSql,
} from "./dividendStore.js";
export type { DividendQualitySummary } from "./dividendStore.js";
export { readMarketFreshness, recordCronRun } from "./freshness.js";
export type { MarketFreshness } from "./freshness.js";
export {
  ingestAll,
  ingestSymbol,
  loadIncrementalBars,
  recordCrawl,
  recomputeTemperature,
} from "./jobs.js";
export { applyMigrations, defaultMigrationsDir, readMigrationFiles } from "./migrate.js";
export type { MigrationFile } from "./migrate.js";
export {
  instrumentId,
  latestDailyDate,
  listInstrumentIds,
  loadDailyBars,
  recomputeAnalytics,
  seedSymbols,
  upsertBars,
} from "./repo.js";
export { persistRotation, recomputeStoredPairs, rotationStudyParams } from "./rotationStore.js";
export {
  TEMPERATURE_BOOTSTRAP_SESSIONS,
  TEMPERATURE_METRIC,
  assertBacktestDatabase,
  databaseNameFromUrl,
  loadTemperatureSeries,
  persistTemperature,
  persistTemperatureBacktest,
  rowsForTemperatureWrite,
  temperatureBacktestInsertSql,
  temperatureUpsertSql,
} from "./temperatureStore.js";
export { splitSql } from "./sql.js";
export {
  acceptStagingDividend,
  acceptStagingScale,
  assertDividendServable,
  assertScaleServable,
  assertSeedCatalog,
  cashPer10Text,
  createHkConnectCatalogRead,
  feeText,
  moneyText,
  weightText,
  parseHkConnectCatalog,
  readHkConnectDividends,
  readHkConnectLines,
  readHkConnectRelationships,
  readHkConnectScales,
  renderHkConnectSeedSql,
  shareText,
  turnoverText,
} from "./hkConnectModel.js";
export type {
  HkConnectRead,
  HkConnectTables,
  StagingDividendInput,
  StagingScaleInput,
} from "./hkConnectModel.js";
export {
  createHkConnectStore,
  mapFundDividendRow,
  mapFundProductRow,
  mapFundScaleRow,
} from "./hkConnectStore.js";
