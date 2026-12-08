/**
 * Fully offline data store.
 *
 * Everything the logbook records lives in the device's own IndexedDB — there is
 * no server, no network call and no external service anywhere in this file.
 * Each "table" is a keyed array of rows, mirroring the shape the UI already
 * expects, with a simple auto-increment id per table.
 */

import { collectAppSettings, applyAppSettings } from "./appSettings";
import {
  coalesceOps,
  ensureRowSyncMeta,
  mergeTableOps,
  newSyncId,
  uniqueNumericId,
  type DeltaOp,
  type RowRecord,
  type Tombstone,
} from "./driveDelta";

export const TABLES = [
  "stations",
  "staff",
  "tags",
  "dailyLogs",
  "deficiencyTasks",
  "plannedWorks",
  "notes",
  "noteCategories",
  "materials",
  "materialReceipts",
  "materialUsages",
  "materialTransfers",
  "materialStations",
  "equipmentTypes",
] as const;

export type TableName = (typeof TABLES)[number];

type Row = { id: number; [k: string]: unknown };

const DB_NAME = "snt-logbook";
const DB_VERSION = 1;
const STORE = "kv";

let dbPromise: Promise<IDBDatabase> | null = null;

/** If the WebView's storage never answers (blocked by a stale connection, or a
 *  wedged IndexedDB), fail instead of leaving every read/write pending forever
 *  — otherwise the app sits on "Loading logbook…" with no way out. */
const DB_OPEN_TIMEOUT_MS = 10000;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      dbPromise = null;
      reject(new Error("This device has no offline storage available."));
      return;
    }
    const fail = (err: unknown) => {
      // Let the next call try again instead of reusing a rejected promise.
      dbPromise = null;
      reject(err instanceof Error ? err : new Error("Could not open offline storage"));
    };
    const timer = setTimeout(
      () => fail(new Error("Opening offline storage timed out")),
      DB_OPEN_TIMEOUT_MS
    );
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    // Another connection holds the upgrade open (or a delete is pending):
    // abandon this attempt rather than hang on "Loading logbook…".
    req.onblocked = () => {
      clearTimeout(timer);
      fail(new Error("Offline storage is busy in another window"));
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      fail(req.error);
    };
  });
  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ------------------------------------------------------------------ */
/* In-memory cache so reads stay instant after the first load          */
/* ------------------------------------------------------------------ */

const cache = new Map<TableName, Row[]>();

const PENDING_OPS_KEY = "snt.pendingSyncOps";
const TOMBSTONES_KEY = "snt.syncTombstones";

let mutations = 0;
let lock: Promise<unknown> = Promise.resolve();

export function mutationCount(): number {
  return mutations;
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function readPendingSyncOps(): Promise<DeltaOp[]> {
  return (await idbGet<DeltaOp[]>(PENDING_OPS_KEY)) ?? [];
}

export async function readTombstones(): Promise<Tombstone[]> {
  return (await idbGet<Tombstone[]>(TOMBSTONES_KEY)) ?? [];
}

/** Remove uploaded ops while preserving any newer local edits made during upload. */
export async function clearUploadedSyncOps(uploaded: DeltaOp[]): Promise<void> {
  if (uploaded.length === 0) return;
  return withLock(async () => {
    const uploadedAt = new Map<string, string>();
    for (const op of uploaded) {
      const k = `${op.table}:${op.syncId}`;
      const prev = uploadedAt.get(k);
      if (!prev || op.updatedAt > prev) uploadedAt.set(k, op.updatedAt);
    }
    const cur = await readPendingSyncOps();
    const remaining = cur.filter((op) => {
      const u = uploadedAt.get(`${op.table}:${op.syncId}`);
      return !u || op.updatedAt > u;
    });
    await idbSet(PENDING_OPS_KEY, remaining);
  });
}

async function trackTableDiff(table: TableName, prevRows: Row[], nextRows: Row[]): Promise<void> {
  const now = new Date().toISOString();
  const prevMap = new Map<string, RowRecord & { syncId: string; updatedAt: string }>();
  for (const r of prevRows) {
    const m = ensureRowSyncMeta(table, r);
    prevMap.set(m.syncId, m);
  }
  const nextMap = new Map<string, RowRecord & { syncId: string; updatedAt: string }>();
  const newOps: DeltaOp[] = [];
  for (const r of nextRows) {
    const m = ensureRowSyncMeta(table, r, now);
    nextMap.set(m.syncId, m);
    const old = prevMap.get(m.syncId);
    if (!old || old !== r) {
      // Only emit if content actually differs when both existed
      if (!old || JSON.stringify(old) !== JSON.stringify(m)) {
        newOps.push({
          table,
          syncId: m.syncId,
          op: "upsert",
          updatedAt: m.updatedAt || now,
          row: m,
        });
      }
    }
  }
  const newTombstones: Tombstone[] = [];
  for (const [syncId] of prevMap) {
    if (!nextMap.has(syncId)) {
      newOps.push({ table, syncId, op: "delete", updatedAt: now });
      newTombstones.push({ table, syncId, deletedAt: now });
    }
  }
  if (newOps.length > 0) {
    const curOps = await readPendingSyncOps();
    await idbSet(PENDING_OPS_KEY, coalesceOps([...curOps, ...newOps]));
  }
  if (newTombstones.length > 0) {
    const curTombs = await readTombstones();
    const tMap = new Map<string, Tombstone>();
    for (const t of [...curTombs, ...newTombstones]) {
      const k = `${t.table}:${t.syncId}`;
      const prev = tMap.get(k);
      if (!prev || t.deletedAt > prev.deletedAt) tMap.set(k, t);
    }
    await idbSet(TOMBSTONES_KEY, [...tMap.values()]);
  }
}

async function putTable(table: TableName, rows: Row[], trackSync = true) {
  const prev = trackSync ? await readTable(table) : null;
  mutations++;
  cache.set(table, rows);
  await idbSet(table, rows);
  if (trackSync && prev) {
    await trackTableDiff(table, prev, rows);
  }
}

export async function readTable<T = Row>(table: TableName): Promise<T[]> {
  if (cache.has(table)) return cache.get(table)! as unknown as T[];
  const rows = (await idbGet<Row[]>(table)) ?? [];
  cache.set(table, rows);
  return rows as unknown as T[];
}

export async function writeTable(table: TableName, rows: Row[]) {
  return withLock(() => putTable(table, rows));
}
function nextId(rows: Row[]) {
  return rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
}

/* ------------------------------------------------------------------ */
/* Generic CRUD                                                        */
/* ------------------------------------------------------------------ */

export async function insert<T extends object>(table: TableName, values: T): Promise<T & Row> {
  return withLock(async () => {
    const rows = await readTable(table);
    const v = values as Record<string, unknown>;
    const now = new Date().toISOString();
    const row = {
      ...v,
      id: typeof v.id === "number" && v.id > 0 ? v.id : uniqueNumericId(),
      syncId: typeof v.syncId === "string" && v.syncId ? v.syncId : newSyncId(),
      createdAt: v.createdAt ?? now,
      updatedAt: v.updatedAt ?? now,
    } as unknown as T & Row;
    await putTable(table, [...rows, row]);
    return row;
  });
}

export async function update<T extends object>(
  table: TableName,
  id: number,
  patch: T
): Promise<(T & Row) | null> {
  return withLock(async () => {
    const rows = await readTable(table);
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) return null;
    const base = ensureRowSyncMeta(table, rows[i]);
    const merged = {
      ...base,
      ...(patch as Record<string, unknown>),
      id,
      syncId: base.syncId,
      updatedAt: new Date().toISOString(),
    } as unknown as T & Row;
    const next = [...rows];
    next[i] = merged;
    await putTable(table, next);
    return merged;
  });
}

/** Merge remote delta ops into local tables using per-record last-writer-wins. */
export async function applyRemoteDeltaOps(ops: DeltaOp[]): Promise<boolean> {
  if (ops.length === 0) return false;
  return withLock(async () => {
    const byTable = new Map<TableName, DeltaOp[]>();
    for (const op of ops) {
      if (!TABLES.includes(op.table as TableName)) continue;
      const t = op.table as TableName;
      if (!byTable.has(t)) byTable.set(t, []);
      byTable.get(t)!.push(op);
    }
    let tombstones = await readTombstones();
    let anyChanged = false;
    for (const [table, tableOps] of byTable) {
      const localRows = await readTable(table);
      const res = mergeTableOps(table, localRows, tombstones, tableOps);
      tombstones = res.tombstones;
      if (res.changed) {
        await putTable(table, res.rows as Row[], false);
        anyChanged = true;
      }
    }
    if (anyChanged) {
      await idbSet(TOMBSTONES_KEY, tombstones);
    }
    return anyChanged;
  });
}

export async function remove(table: TableName, id: number): Promise<void> {
  return withLock(async () => {
    const rows = await readTable(table);
    await putTable(
      table,
      rows.filter((r) => r.id !== id)
    );
  });
}

/* ------------------------------------------------------------------ */
/* Whole-database export / import (the backup file)                    */
/* ------------------------------------------------------------------ */

export async function exportAll(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    version: 5,
    offline: true,
    settings: collectAppSettings(),
  };
  for (const t of TABLES) out[t] = await readTable(t);
  return out;
}

export async function importAll(
  payload: Record<string, unknown>,
  abortIf?: () => boolean
): Promise<boolean> {
  return withLock(async () => {
    if (abortIf?.()) return false;
    for (const t of TABLES) {
      const rows = payload[t];
      if (Array.isArray(rows)) {
        let auto = 0;
        const clean = rows.map((r) => {
          const row = { ...(r as Record<string, unknown>) };
          const n = Number(row.id);
          row.id = Number.isFinite(n) && n > 0 ? n : ++auto;
          return ensureRowSyncMeta(t, row as Row, String(payload.exportedAt ?? "")) as Row;
        });
        await putTable(t, clean, false);
      }
    }
    if (payload.settings && typeof payload.settings === "object") {
      applyAppSettings(payload.settings as Record<string, string>);
    }
    return true;
  });
}

export async function clearAll(): Promise<void> {
  for (const t of TABLES) await writeTable(t, []);
  await idbSet(DELETED_DEFAULTS_KEY, {});
}

/* ------------------------------------------------------------------ */
/* First-run defaults                                                  */
/* ------------------------------------------------------------------ */

const DEFAULT_TAGS = [
  { name: "monthly inspection", color: "#2563eb", needsSide: true },
  { name: "quarterly inspection", color: "#0e7490", needsSide: true },
  { name: "joint inspection", color: "#059669" },
  { name: "maintenance", color: "#0d9488", needsSide: true },
  { name: "failures", color: "#dc2626" },
  { name: "point oiling", color: "#ea580c" },
  { name: "battery distilled water", color: "#0d9488" },
];

const DEFAULT_NOTE_CATEGORIES = [
  { name: "Installation", color: "#2563eb" },
  { name: "Equipment", color: "#0e7490" },
  { name: "Contact", color: "#059669" },
  { name: "Instruction", color: "#b45309" },
  { name: "General", color: "#64748b" },
];

const DEFAULT_EQUIPMENT = [
  "general",
  "point",
  "signal",
  "block instrument",
  "IPS",
  "BPAC",
  "MSDAC",
  "TRACK CIRCUIT",
  "PANEL",
  "WIRE COILS",
  "CABLE",
  "BATTERY",
  "GENERATOR",
  "RELAYS",
  "DATALOGGER",
  "EI",
  "records",
];

/** Names of default reference rows the user has deliberately deleted, keyed by
 *  table and lower-cased, so the first-run top-up never resurrects them after
 *  an app update. Persisted in the kv store, not in the exported tables. */
const DELETED_DEFAULTS_KEY = "snt.deletedDefaults";

async function readDeletedDefaults(): Promise<Record<string, string[]>> {
  return (await idbGet<Record<string, string[]>>(DELETED_DEFAULTS_KEY)) ?? {};
}

async function rememberDeletedDefault(
  table: TableName,
  name: string,
  defaults: { name: string }[]
): Promise<void> {
  const lower = name.trim().toLowerCase();
  if (!lower || !defaults.some((d) => d.name.toLowerCase() === lower)) return;
  const map = await readDeletedDefaults();
  const list = map[table] ?? [];
  if (list.includes(lower)) return;
  await idbSet(DELETED_DEFAULTS_KEY, { ...map, [table]: [...list, lower] });
}

/** Remember that a default tag name was deliberately deleted so an app update
 *  never re-adds it. */
export function recordDeletedDefaultTag(name: string): Promise<void> {
  return rememberDeletedDefault("tags", name, DEFAULT_TAGS);
}

export function recordDeletedDefaultCategory(name: string): Promise<void> {
  return rememberDeletedDefault("noteCategories", name, DEFAULT_NOTE_CATEGORIES);
}

export function recordDeletedDefaultEquipment(name: string): Promise<void> {
  return rememberDeletedDefault("equipmentTypes", name, DEFAULT_EQUIPMENT.map((n) => ({ name: n })));
}

/** Seed only on a genuinely empty database, so a restore is never polluted. */
export async function seedIfEmpty(): Promise<void> {
  const [tags, cats, stations, staff, logs] = await Promise.all([
    readTable("tags"),
    readTable("noteCategories"),
    readTable("stations"),
    readTable("staff"),
    readTable("dailyLogs"),
  ]);

  if (tags.length === 0 && cats.length === 0 && stations.length === 0 && staff.length === 0 && logs.length === 0) {
    await writeTable(
      "tags",
      DEFAULT_TAGS.map((t, i) => ({ ...t, id: i + 1, createdAt: new Date().toISOString() }))
    );
    await writeTable(
      "noteCategories",
      DEFAULT_NOTE_CATEGORIES.map((c, i) => ({ ...c, id: i + 1, createdAt: new Date().toISOString() }))
    );
    await writeTable(
      "equipmentTypes",
      DEFAULT_EQUIPMENT.map((n, i) => ({ name: n, id: i + 1, createdAt: new Date().toISOString() }))
    );
    return;
  }

  // Top up the reference tables if they alone are empty
  if (tags.length === 0) {
    await writeTable(
      "tags",
      DEFAULT_TAGS.map((t, i) => ({ ...t, id: i + 1, createdAt: new Date().toISOString() }))
    );
  }
  if (cats.length === 0) {
    const deletedCats = (await readDeletedDefaults()).noteCategories ?? [];
    await writeTable(
      "noteCategories",
      DEFAULT_NOTE_CATEGORIES.filter((c) => !deletedCats.includes(c.name.toLowerCase())).map(
        (c, i) => ({ ...c, id: i + 1, createdAt: new Date().toISOString() })
      )
    );
  }

  // Top up default equipment names added after first install, unless the user
  // has deliberately deleted that name.
  const deletedEq = (await readDeletedDefaults()).equipmentTypes ?? [];
  const eqRows = await readTable<Row>("equipmentTypes");
  if (eqRows.length === 0) {
    await writeTable(
      "equipmentTypes",
      DEFAULT_EQUIPMENT.filter((n) => !deletedEq.includes(n.toLowerCase())).map((n, i) => ({
        name: n,
        id: i + 1,
        createdAt: new Date().toISOString(),
      }))
    );
  } else {
    const have = new Set(eqRows.map((r) => String(r.name).toLowerCase()));
    const missing = DEFAULT_EQUIPMENT.filter(
      (n) => !have.has(n.toLowerCase()) && !deletedEq.includes(n.toLowerCase())
    );
    if (missing.length > 0) {
      let auto = eqRows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
      await writeTable("equipmentTypes", [
        ...eqRows,
        ...missing.map((n) => ({ name: n, id: ++auto, createdAt: new Date().toISOString() })),
      ]);
    }
  }

  // Top up default tags added after first install (e.g. "point oiling"), but
  // never resurrect tags the user has deliberately deleted.
  const deletedTags = (await readDeletedDefaults()).tags ?? [];
  const tagRows = await readTable<Row>("tags");
  const have = new Set(tagRows.map((t) => String(t.name).toLowerCase()));
  const missing = DEFAULT_TAGS.filter(
    (t) => !have.has(t.name.toLowerCase()) && !deletedTags.includes(t.name.toLowerCase())
  );
  let auto = tagRows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
  const next = [
    ...tagRows.map((t) => {
      const n = String(t.name ?? "").toLowerCase();
      if (n.includes("monthly") || n.includes("quarterly") || n === "maintenance") {
        return t.needsSide ? t : { ...t, needsSide: true };
      }
      return t;
    }),
    ...missing.map((t) => ({
      ...t,
      id: ++auto,
      createdAt: new Date().toISOString(),
    })),
  ];
  const changed =
    missing.length > 0 ||
    next.some((t, i) => t !== tagRows[i]);
  if (changed) await writeTable("tags", next);
}
