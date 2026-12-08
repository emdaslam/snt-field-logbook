import assert from "node:assert/strict";
import {
  coalesceOps,
  ensureRowSyncMeta,
  legacySyncId,
  mergeTableOps,
  type DeltaOp,
  type RowRecord,
  type Tombstone,
} from "./driveDelta";

// 1. Two devices adding logs on the same date merge without overwriting each other
const mobileRow: RowRecord = { id: 1001, syncId: "m-1", logDate: "2026-12-08", workDone: "Point check", updatedAt: "2026-12-08T10:00:00.000Z" };
const tabletRow: RowRecord = { id: 1002, syncId: "t-1", logDate: "2026-12-08", workDone: "Signal check", updatedAt: "2026-12-08T10:05:00.000Z" };

const m1 = mergeTableOps("dailyLogs", [mobileRow], [], [
  { table: "dailyLogs", syncId: "t-1", op: "upsert", updatedAt: tabletRow.updatedAt!, row: tabletRow },
]);
assert.equal(m1.changed, true);
assert.equal(m1.rows.length, 2);

// 2. Numeric ID collision from legacy/same-id rows preserves both records with distinct IDs
const collidingRemote: RowRecord = { id: 1001, syncId: "t-2", logDate: "2026-12-08", workDone: "Track check", updatedAt: "2026-12-08T10:06:00.000Z" };
const m2 = mergeTableOps("dailyLogs", [mobileRow], [], [
  { table: "dailyLogs", syncId: "t-2", op: "upsert", updatedAt: collidingRemote.updatedAt!, row: collidingRemote },
]);
assert.equal(m2.rows.length, 2);
assert.notEqual(m2.rows[0].id, m2.rows[1].id);

// 3. Per-record last-writer-wins & tombstones
const tombRes = mergeTableOps("dailyLogs", [mobileRow, tabletRow], [], [
  { table: "dailyLogs", syncId: "m-1", op: "delete", updatedAt: "2026-12-08T11:00:00.000Z" },
  // Older upsert must NOT resurrect a newer tombstone
  { table: "dailyLogs", syncId: "m-1", op: "upsert", updatedAt: "2026-12-08T09:00:00.000Z", row: mobileRow },
]);
assert.equal(tombRes.rows.length, 1);
assert.equal(tombRes.rows[0].syncId, "t-1");
assert.equal(tombRes.tombstones.length, 1);

// 4. Coalescing multiple edits to the same record keeps only the latest op
const ops: DeltaOp[] = [
  { table: "notes", syncId: "n-1", op: "upsert", updatedAt: "2026-12-08T08:00:00.000Z", row: { id: 1, title: "v1" } },
  { table: "notes", syncId: "n-1", op: "upsert", updatedAt: "2026-12-08T09:00:00.000Z", row: { id: 1, title: "v2" } },
];
const coalesced = coalesceOps(ops);
assert.equal(coalesced.length, 1);
assert.equal(coalesced[0].row?.title, "v2");

// 5. Legacy rows without syncId derive deterministic matching syncIds
const a = ensureRowSyncMeta("stations", { id: 5, name: "KJM", createdAt: "2026-01-01T00:00:00Z" });
const b = ensureRowSyncMeta("stations", { id: 5, name: "KJM", createdAt: "2026-01-01T00:00:00Z" });
assert.equal(a.syncId, b.syncId);
assert.equal(legacySyncId("stations", { id: 5, name: "KJM" }), legacySyncId("stations", { id: 5, name: "KJM" }));

const _unused: Tombstone[] = tombRes.tombstones;
assert.equal(_unused.length, 1);

console.log("driveDelta check ok");
