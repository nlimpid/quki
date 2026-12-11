import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  assertSeedCatalog,
  parseHkConnectCatalog,
  type HkConnectTables,
} from "./hkConnectModel.js";

let cached: HkConnectTables | null = null;

function catalogPath(): string {
  return fileURLToPath(new URL("../../../data/seed/hk-connect-soe/catalog.json", import.meta.url));
}

/** In-repo seed. Callers get a copy. This does not open a database. */
export function loadHkConnectCatalog(): HkConnectTables {
  if (!cached) {
    const tables = parseHkConnectCatalog(JSON.parse(readFileSync(catalogPath(), "utf8")));
    assertSeedCatalog(tables);
    cached = tables;
  }
  return structuredClone(cached);
}
