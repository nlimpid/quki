import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { parseHkConnectCatalog, type HkConnectTables } from "./hkConnectModel.js";

let cached: HkConnectTables | null = null;

function catalogPath(): string {
  return fileURLToPath(new URL("../../../data/seed/hk-connect-soe/catalog.json", import.meta.url));
}

/**
 * In-repo seed for local reads. Callers get a copy. This does not open a database.
 * The 2026-09-30 row counts are checked by tests, not when this loads.
 */
export function loadHkConnectCatalog(): HkConnectTables {
  if (!cached) {
    cached = parseHkConnectCatalog(JSON.parse(readFileSync(catalogPath(), "utf8")));
  }
  return structuredClone(cached);
}
