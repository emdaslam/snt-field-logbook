/**
 * Pure per-record merge and per-device delta helpers for Google Drive sync.
 *
 * Idea 1: Every record carries a globally unique `syncId` and an `updatedAt`
 * timestamp, and deletions leave a `deletedAt` tombstone. Merging compares
 * timestamps per (table, syncId) so two devices editing different records—or
 * even different logs on the same day—never wipe each other out.
 *
 * Idea 4: Each device uploads only its own small delta file
 * (`snt-delta-<deviceId>-<ts>.json`) containing only records added, edited, or
 * deleted since its last push, and downloads only unseen delta files from
 * other devices.
 */

export const DELTA_PREFIX = "snt-delta-";

export type RowRecord = { id: number; syncId?: string; updatedAt?: string; createdAt?: string; [k: string]: unknown };

export type DeltaOp = {
  table: string;
  syncId: string;
  op: "upsert" | "delete";
  updatedAt: string;
  row?: RowRecord;
};

export type DeltaFile = {
  version: 3;
  deviceId: string;
  createdAt: string;
  ops: DeltaOp[];
};

export type Tombstone = {
  table: string;
  syncId: string;
  deletedAt: string;
};

export function deltaFileName(deviceId: string, stamp = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${DELTA_PREFIX}${deviceId}-${stamp}-${rand}.json`;
}

export function isDeltaFile(name: string): boolean {
  return name.startsWith(DELTA_PREFIX) && name.endsWith(".json");
}

export function newSyncId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Generate a positive safe-integer row id that will not collide across devices. */
let lastUniqueId = 0;
export function uniqueNumericId(): number {
  const candidate = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  lastUniqueId = candidate > lastUniqueId ? candidate : lastUniqueId + 1;
  return lastUniqueId;
}

function fnv1a(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) + s.charCodeAt(i)) >>> 0;
  return h >>> 0;
}

/**
 * Deterministic legacy syncId for pre-upgrade rows that lack `syncId`, so two
 * devices starting from the same pre-upgrade backup derive the exact same key.
 */
export function legacySyncId(table: string, row: Record<string, unknown>): string {
  const keyParts = [
    table,
    String(row.id ?? ""),
    String(row.createdAt ?? ""),
    String(row.logDate ?? ""),
    String(row.name ?? ""),
    String(row.title ?? ""),
  ].join("|");
  return `leg-${fnv1a(keyParts).toString(36)}-${djb2(keyParts).toString(36)}`;
}

export function ensureRowSyncMeta(
  table: string,
  row: RowRecord,
  fallbackUpdatedAt?: string
): RowRecord & { syncId: string; updatedAt: string } {
  const syncId = typeof row.syncId === "string" && row.syncId ? row.syncId : legacySyncId(table, row);
  const updatedAt =
    typeof row.updatedAt === "string" && row.updatedAt
      ? row.updatedAt
      : typeof row.createdAt === "string" && row.createdAt
        ? row.createdAt
        : fallbackUpdatedAt ?? "";
  if (row.syncId === syncId && row.updatedAt === updatedAt) {
    return row as RowRecord & { syncId: string; updatedAt: string };
  }
  return { ...row, syncId, updatedAt };
}

/**
 * Merge remote delta ops for a single table into local rows + tombstones using
 * per-record last-writer-wins (`updatedAt`).
 */
export function mergeTableOps(
  table: string,
  localRows: RowRecord[],
  localTombstones: Tombstone[],
  remoteOps: DeltaOp[]
): { rows: RowRecord[]; tombstones: Tombstone[]; changed: boolean } {
  const bySyncId = new Map<string, RowRecord & { syncId: string; updatedAt: string }>();
  const usedIds = new Set<number>();

  for (const raw of localRows) {
    const r = ensureRowSyncMeta(table, raw);
    bySyncId.set(r.syncId, r);
    if (Number.isFinite(Number(r.id))) usedIds.add(Number(r.id));
  }

  const tombBySyncId = new Map<string, Tombstone>();
  for (const t of localTombstones) {
    if (t.table !== table) continue;
    const prev = tombBySyncId.get(t.syncId);
    if (!prev || t.deletedAt > prev.deletedAt) tombBySyncId.set(t.syncId, t);
  }

  let changed = false;

  for (const op of remoteOps) {
    if (op.table !== table || !op.syncId || !op.updatedAt) continue;
    const cur = bySyncId.get(op.syncId);
    const tomb = tombBySyncId.get(op.syncId);
    const localTs = [cur?.updatedAt ?? "", tomb?.deletedAt ?? ""].sort().pop() ?? "";

    // Last-writer-wins: only apply remote op if strictly newer than local state
    // (or local has never seen this record).
    if (localTs && op.updatedAt <= localTs) continue;

    if (op.op === "delete") {
      if (cur) {
        usedIds.delete(Number(cur.id));
        bySyncId.delete(op.syncId);
        changed = true;
      }
      if (!tomb || op.updatedAt > tomb.deletedAt) {
        tombBySyncId.set(op.syncId, { table, syncId: op.syncId, deletedAt: op.updatedAt });
        changed = true;
      }
    } else if (op.op === "upsert" && op.row) {
      const incoming = ensureRowSyncMeta(table, { ...op.row, syncId: op.syncId, updatedAt: op.updatedAt });
      let id = Number(incoming.id);
      if (cur) {
        // Keep the existing local numeric id if it already exists and matches,
        // or free old id and keep incoming id if unused.
        if (id !== Number(cur.id)) {
          if (!Number.isFinite(id) || id <= 0 || usedIds.has(id)) {
            id = Number(cur.id);
          } else {
            usedIds.delete(Number(cur.id));
          }
        }
      } else if (!Number.isFinite(id) || id <= 0 || usedIds.has(id)) {
        id = uniqueNumericId();
        while (usedIds.has(id)) id++;
      }
      usedIds.add(id);
      bySyncId.set(op.syncId, { ...incoming, id });
      tombBySyncId.delete(op.syncId);
      changed = true;
    }
  }

  const otherTombstones = localTombstones.filter((t) => t.table !== table);
  return {
    rows: [...bySyncId.values()],
    tombstones: [...otherTombstones, ...tombBySyncId.values()],
    changed,
  };
}

/**
 * Coalesce a sequence of delta ops so multiple edits to the same (table, syncId)
 * collapse into the latest op by `updatedAt`.
 */
export function coalesceOps(ops: DeltaOp[]): DeltaOp[] {
  const map = new Map<string, DeltaOp>();
  for (const op of ops) {
    const key = `${op.table}:${op.syncId}`;
    const prev = map.get(key);
    if (!prev || op.updatedAt >= prev.updatedAt) {
      map.set(key, op);
    }
  }
  return [...map.values()];
}
