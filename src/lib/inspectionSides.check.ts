import assert from "node:assert/strict";
import { computeInspectionDues, defaultNeedsSide, sideAskingKinds } from "./inspections";

assert.equal(defaultNeedsSide("monthly inspection"), true);
assert.equal(defaultNeedsSide("quarterly inspection"), true);
assert.equal(defaultNeedsSide("maintenance"), true);
assert.equal(defaultNeedsSide("joint inspection"), false);
assert.equal(defaultNeedsSide("failures"), false);

const kinds = sideAskingKinds([
  { name: "monthly inspection", needsSide: false },
  { name: "failures", needsSide: false },
]);
assert.equal(kinds.has("monthly"), true);
assert.equal(kinds.has("maintenance"), false);

const resolve = (r: {
  inspectionStationId?: number | null;
  inspectionTowardsStationId?: number | null;
  inspectionSide?: string | null;
}) => ({
  id: r.inspectionStationId ?? null,
  name: "STN-A",
  towardsId: r.inspectionSide === "Both" ? null : (r.inspectionTowardsStationId ?? null),
  towards:
    r.inspectionSide === "Both"
      ? "Both sides"
      : r.inspectionTowardsStationId === 2
        ? "STN-B"
        : r.inspectionTowardsStationId === 3
          ? "STN-C"
          : "Unspecified side",
});

// Separate sides last month + "Both sides" this month (even when one entry
// also carried `inspectionPeriodicity: "monthly"` from a footplate-in-chain day)
// must refresh both side schedules and clear the monthly due notification.
const dues = computeInspectionDues(
  [
    {
      id: 1,
      logDate: "2026-11-01",
      inspectionKind: "monthly",
      inspectionStationId: 1,
      inspectionTowardsStationId: 2,
      inspectionSide: null,
      inspectionPeriodicity: null,
    },
    {
      id: 2,
      logDate: "2026-11-02",
      inspectionKind: "monthly",
      inspectionStationId: 1,
      inspectionTowardsStationId: 3,
      inspectionSide: null,
      inspectionPeriodicity: "monthly",
    },
    {
      id: 3,
      logDate: "2026-12-03",
      inspectionKind: "monthly",
      inspectionStationId: 1,
      inspectionTowardsStationId: null,
      inspectionSide: "Both",
      inspectionPeriodicity: null,
    },
  ],
  "2026-12-04",
  resolve,
  undefined,
  undefined,
  kinds
);
assert.equal(dues.length, 0);

console.log("inspectionSides check ok");
