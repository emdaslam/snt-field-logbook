"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useData } from "./DataProvider";
import { useBackClose } from "@/lib/backButton";
import { Modal, Field, inputClass, Chip, PrimaryButton } from "./ui";
import { api, toISODate, fmtDate, pcdoEntriesOf, footplateTrainHops, footplateTrainsInRideOrder, moveLeg, tempStationNames, tempStationSuggestions, legStationOptions } from "@/lib/api";
import {
  DEPARTMENTS,
  PRIORITIES,
  LEAVE_KINDS_PRIMARY,
  LEAVE_KINDS_OTHER,
  MOVEMENT_TYPES,
  MOVEMENT_LABEL,
  DEPARTMENT_COLORS,
  COUNTER_EQUIPMENT,
  variableKmText,
  emptyPcdoEntry,
  type PcdoEntry,
  type CounterReset,
  type Priority,
} from "@/lib/types";
import {
  escalatedPriority,
  repeatBadge,
  titleSuggestions,
  REPEAT_NORMAL_FLOOR,
  REPEAT_URGENT_FLOOR,
} from "@/lib/repeatPriority";
import { AUTO_TIMINGS } from "@/lib/timingsMode";
import { tripTimes, journeyTrainTimes } from "@/lib/travel";
import { loadTaGenConfig, type TaRateKey } from "@/lib/taGenConfig";
import {
  loadStationSides,
  savedSidesFor,
  saveStationSidesFor,
  type StationSides,
} from "@/lib/stationSides";
import { EMPTY_STATION_DRAFT, StationFields, stationPayload, type StationDraft } from "./StationForm";
import { customLegRows } from "./exports";
import {
  kindFromTags,
  kindFromTagName,
  INSPECTION_RULES,
  JOINT_DEPARTMENTS,
  PERIODICITIES,
  PERIODIC_KINDS,
  KIND_PERIODICITIES,
  jointPeriodOf,
  FOOTPLATE_DIRECTIONS,
  intervalFor,
  addDays,
} from "@/lib/inspections";
import type {
  Attachment,
  DailyLog,
  DeficiencyTask,
  PlannedWork,
  Station,
  FootplateBlock,
  FootplateJourneyTrain,
  FootplateRide,
  JourneyLeg,
} from "@/db/schema";
import {
  CONDITIONS,
  DEFAULT_GEAR_TYPE,
  GENERAL_ITEMS,
  HOURS_BANDS,
  MATRIX_LAMPS,
  OBS_LED_OPTIONS,
  OBS_VIS_OPTIONS,
  SIGNALLING_ITEMS,
  RUNNING_ITEMS,
  SLOT_LABEL,
  emptyShiftForm,
  footplateJourneyKey,
  latestFootplateObs,
  normalizeObs,
  pastJourneySheets,
  prefillFromLast,
  prefillJourneyObs,
  stationSignals,
  type GearCondition,
  type MatrixSlot,
  type ObsMatrixStation,
  type ObsShiftForm,
} from "@/lib/certificate";

/** Sentinel value stored in `extraMovements` to represent a Footplate journey
 *  in the movement chain. A real station name is a string; this marker is used
 *  instead so the pickers and `syncLegs` can place the Footplate ride (road to
 *  boarding station + train legs) anywhere among the station stops. */
const FOOTPLATE_SLOT = "__footplate__";

/** Sentinel for the Station / Movement picker: type a one-off name that is
 *  stored only on this log (and extra stops), never written to the stations
 *  profile. */
const TEMP_STATION = "__temp__";

function isTempStationName(name: string, list: Array<{ name: string }>) {
  const n = name.trim();
  if (!n || n === TEMP_STATION || n === FOOTPLATE_SLOT) return false;
  return !list.some((s) => s.name === n);
}

type ChainTravelSnap = {
  hqName: string;
  timeDep: string;
  timeArr: string;
  travelMode: "road" | "train";
  travelTrainNo: string;
  returnTimeDep: string;
  returnTimeArr: string;
  returnMode: "road" | "train";
  returnTrainNo: string;
};

type ChainFpSnap = {
  boardingLabel: string;
  otherEndLabel: string;
  boardingId: number | null;
  otherEndId: number | null;
  fpDay: boolean;
  fpNight: boolean;
  fpDayDir: string;
  fpNightDir: string;
  fpDayUp: FootplateJourneyTrain;
  fpDayDn: FootplateJourneyTrain;
  fpNightUp: FootplateJourneyTrain;
  fpNightDn: FootplateJourneyTrain;
  upFromBoarding: boolean;
};

type ChainSnap = {
  travel: ChainTravelSnap;
  fp: ChainFpSnap[];
  label: (v: string) => string;
};

const EMPTY_FP_TRAIN: FootplateJourneyTrain = {
  trainNo: "",
  engineNo: "",
  lpName: "",
  alpName: "",
  tmrName: "",
  remarks: "",
  depTime: "",
  arrTime: "",
};

type FpRideDraft = {
  boardingId: number | null;
  otherEndId: number | null;
  fpDay: boolean;
  fpNight: boolean;
  fpDayDir: string;
  fpNightDir: string;
  fpDayUp: FootplateJourneyTrain;
  fpDayDn: FootplateJourneyTrain;
  fpNightUp: FootplateJourneyTrain;
  fpNightDn: FootplateJourneyTrain;
  upFromBoarding: boolean;
};

function emptyFpRide(): FpRideDraft {
  return {
    boardingId: null,
    otherEndId: null,
    fpDay: false,
    fpNight: false,
    fpDayDir: "",
    fpNightDir: "",
    fpDayUp: { ...EMPTY_FP_TRAIN },
    fpDayDn: { ...EMPTY_FP_TRAIN },
    fpNightUp: { ...EMPTY_FP_TRAIN },
    fpNightDn: { ...EMPTY_FP_TRAIN },
    upFromBoarding: true,
  };
}

function trainFromBlock(
  t: FootplateJourneyTrain | FootplateBlock["up"] | null | undefined
): FootplateJourneyTrain {
  return t ? { ...EMPTY_FP_TRAIN, ...t } : { ...EMPTY_FP_TRAIN };
}

function draftFromRide(r: FootplateRide): FpRideDraft {
  const day = r.day;
  const night = r.night;
  const shift = (r.shift ?? "").split(",").map((s) => s.trim());
  return {
    boardingId: r.boardingStationId || null,
    otherEndId: r.otherEndStationId || null,
    fpDay: shift.includes("Day") || Boolean(day),
    fpNight: shift.includes("Night") || Boolean(night),
    fpDayDir: day?.direction || "",
    fpNightDir: night?.direction || "",
    fpDayUp: trainFromBlock(day?.up),
    fpDayDn: trainFromBlock(day?.down),
    fpNightUp: trainFromBlock(night?.up),
    fpNightDn: trainFromBlock(night?.down),
    upFromBoarding: r.upFromBoarding !== false,
  };
}

function draftHasBothDirections(d: FpRideDraft): boolean {
  const dirs = new Set<string>();
  const add = (active: boolean, dir: string) => {
    if (!active) return;
    if (dir === "Both" || dir === "Up") dirs.add("Up");
    if (dir === "Both" || dir === "Down") dirs.add("Down");
  };
  add(d.fpDay, d.fpDayDir);
  add(d.fpNight, d.fpNightDir);
  return dirs.has("Up") && dirs.has("Down");
}

function snapFromDraft(
  d: FpRideDraft,
  boardingLabel: string,
  otherEndLabel: string
): ChainFpSnap {
  return {
    boardingLabel,
    otherEndLabel,
    boardingId: d.boardingId,
    otherEndId: d.otherEndId,
    fpDay: d.fpDay,
    fpNight: d.fpNight,
    fpDayDir: d.fpDayDir,
    fpNightDir: d.fpNightDir,
    fpDayUp: d.fpDayUp,
    fpDayDn: d.fpDayDn,
    fpNightUp: d.fpNightUp,
    fpNightDn: d.fpNightDn,
    upFromBoarding: d.upFromBoarding,
  };
}

/** Pure builder — kept at module scope so React Compiler does not treat the
 *  Footplate fields as mutated by `setJourneyLegs` (which would skip
 *  compilation of the autoGenTimes memo). */
function buildChainLegs(
  filled: string[],
  cur: JourneyLeg[],
  travel: ChainTravelSnap,
  fps: ChainFpSnap[],
  label: (v: string) => string
): JourneyLeg[] {
  const used = new Set<number>();
  const reuse = (
    from: string,
    to: string,
    mode: "road" | "train",
    trainNo: string,
    fallback: JourneyLeg
  ): JourneyLeg => {
    const exact = cur.findIndex(
      (l, i) => !used.has(i) && l.from === from && l.to === to && l.mode === mode && l.trainNo === trainNo
    );
    if (exact >= 0) {
      used.add(exact);
      return cur[exact];
    }
    const loose = cur.findIndex(
      (l, i) => !used.has(i) && l.from === from && l.to === to && l.mode === mode
    );
    if (loose >= 0) {
      used.add(loose);
      return cur[loose];
    }
    const byTrain = cur.findIndex(
      (l, i) =>
        !used.has(i) &&
        mode === "train" &&
        Boolean(trainNo) &&
        l.mode === "train" &&
        l.trainNo === trainNo
    );
    if (byTrain >= 0) {
      used.add(byTrain);
      return { ...cur[byTrain], from, to };
    }
    return fallback;
  };
  const legs: JourneyLeg[] = [];
  let fromStation = travel.hqName;
  let isFirst = true;
  let fpIdx = 0;
  for (const m of filled) {
    if (m === FOOTPLATE_SLOT) {
      const fp = fps[fpIdx++] ?? {
        boardingLabel: "",
        otherEndLabel: "",
        boardingId: null,
        otherEndId: null,
        fpDay: false,
        fpNight: false,
        fpDayDir: "",
        fpNightDir: "",
        fpDayUp: { ...EMPTY_FP_TRAIN },
        fpDayDn: { ...EMPTY_FP_TRAIN },
        fpNightUp: { ...EMPTY_FP_TRAIN },
        fpNightDn: { ...EMPTY_FP_TRAIN },
        upFromBoarding: true,
      };
      const boarding = fp.boardingLabel;
      const otherEnd = fp.otherEndLabel;
      const roadFit: JourneyLeg = {
        from: fromStation,
        to: boarding,
        timeDep: isFirst ? travel.timeDep || null : null,
        timeArr: isFirst ? travel.timeArr || null : null,
        mode: "road",
        trainNo: isFirst && travel.travelMode === "train" ? travel.travelTrainNo : "",
      };
      if (boarding && boarding !== fromStation) {
        legs.push(reuse(fromStation, boarding, "road", roadFit.trainNo, roadFit));
      }
      let lastTo = boarding || fromStation;
      if (fp.boardingId && fp.otherEndId && fp.boardingId !== fp.otherEndId && boarding && otherEnd) {
        const hops = footplateTrainHops(
          {
            upFromBoarding: fp.upFromBoarding,
            day: fp.fpDay ? { direction: fp.fpDayDir, up: fp.fpDayUp, down: fp.fpDayDn } : null,
            night: fp.fpNight ? { direction: fp.fpNightDir, up: fp.fpNightUp, down: fp.fpNightDn } : null,
          },
          boarding,
          otherEnd
        );
        for (const h of hops) {
          const train = h.train as FootplateJourneyTrain;
          const exact = cur.findIndex(
            (l, i) =>
              !used.has(i) &&
              l.from === h.from &&
              l.to === h.to &&
              l.mode === "train" &&
              l.trainNo === train.trainNo
          );
          const loose =
            exact < 0
              ? cur.findIndex(
                  (l, i) => !used.has(i) && l.from === h.from && l.to === h.to && l.mode === "train"
                )
              : -1;
          const hit = exact >= 0 ? exact : loose;
          if (hit >= 0) used.add(hit);
          const prev = hit >= 0 ? cur[hit] : null;
          const timeDep =
            exact >= 0 ? train.depTime || prev?.timeDep || null : prev?.timeDep || train.depTime || null;
          const timeArr =
            exact >= 0 ? train.arrTime || prev?.timeArr || null : prev?.timeArr || train.arrTime || null;
          legs.push({
            from: h.from,
            to: h.to,
            timeDep,
            timeArr,
            mode: "train",
            trainNo: train.trainNo,
          });
          lastTo = h.to;
        }
      }
      fromStation = lastTo;
      isFirst = false;
      continue;
    }
    const to = label(m);
    const fit: JourneyLeg = {
      from: fromStation,
      to,
      timeDep: isFirst && legs.length === 0 ? travel.timeDep || null : null,
      timeArr: isFirst && legs.length === 0 ? travel.timeArr || null : null,
      mode: isFirst && legs.length === 0 ? travel.travelMode : "road",
      trainNo: isFirst && legs.length === 0 && travel.travelMode === "train" ? travel.travelTrainNo : "",
    };
    legs.push(reuse(fromStation, to, fit.mode, fit.trainNo, fit));
    fromStation = to;
    isFirst = false;
  }
  if (fromStation !== travel.hqName) {
    const retFit: JourneyLeg = {
      from: fromStation,
      to: travel.hqName,
      timeDep: travel.returnTimeDep || null,
      timeArr: travel.returnTimeArr || null,
      mode: travel.returnMode,
      trainNo: travel.returnMode === "train" ? travel.returnTrainNo : "",
    };
    legs.push(reuse(fromStation, travel.hqName, retFit.mode, retFit.trainNo, retFit));
  }
  return legs;
}

async function filesToAttachments(files: FileList | null): Promise<Attachment[]> {
  if (!files) return [];
  const out: Attachment[] = [];
  for (const f of Array.from(files)) {
    // Skip very large non-PDF files; PDFs (e.g. scanned manuals) are kept
    // so they can be stored and opened on this device.
    if (f.size > 2_000_000 && f.type !== "application/pdf") continue;
    const dataUrl = await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.readAsDataURL(f);
    });
    out.push({ name: f.name, type: f.type, dataUrl });
  }
  return out;
}

/** File picker + thumbnail grid used by any form that stores attachments. */
export function AttachmentField({
  value,
  onChange,
}: {
  value: Attachment[];
  onChange: (v: Attachment[]) => void;
}) {
  return (
    <Field label="Attachments (photos/files)" as="div">
      <input
        type="file"
        multiple
        accept="image/*,application/pdf"
        className="text-sm"
        onChange={async (e) => {
          const atts = await filesToAttachments(e.target.files);
          onChange([...value, ...atts]);
        }}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {value.map((a, i) => (
          <div key={i} className="relative">
            {a.type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.dataUrl} alt={a.name} className="h-16 w-16 rounded-lg border border-slate-200 object-cover" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
                PDF
              </div>
            )}
            <button
              onClick={() => onChange(value.filter((_, x) => x !== i))}
              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs text-white"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </Field>
  );
}

/** One journey leg of the Travel Details block: a By Road / By Train toggle
 *  (Road is the default) and, when By Train is chosen, a train number field. */
function TravelLeg({
  title,
  mode,
  setMode,
  trainNo,
  setTrainNo,
}: {
  title: string;
  mode: "road" | "train";
  setMode: (m: "road" | "train") => void;
  trainNo: string;
  setTrainNo: (v: string) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-slate-600">{title}</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode("road")}
          className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${
            mode === "road"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-slate-300 text-slate-600"
          }`}
        >
          By Road
        </button>
        <button
          type="button"
          onClick={() => setMode("train")}
          className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${
            mode === "train"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-slate-300 text-slate-600"
          }`}
        >
          By Train
        </button>
      </div>
      {mode === "train" && (
        <label className="mt-1.5 block">
          <span className="mb-0.5 block text-[11px] text-slate-600">Train No</span>
          <input
            type="text"
            className={inputClass}
            value={trainNo}
            placeholder="e.g. 12626"
            onChange={(e) => setTrainNo(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}

/** When both Time dept and Time arr are ---, default the leg to By Train with
 *  train no ---. */
function withTrainIfBothTimesDashed(leg: JourneyLeg): JourneyLeg {
  if (leg.timeDep !== "---" || leg.timeArr !== "---") return leg;
  return { ...leg, mode: "train", trainNo: "---" };
}

/** Previous vertical position of each leg card, keyed by the leg object —
 *  powers the slide animation when the drag handle reorders rows. */
const legPrevTops = new WeakMap<object, number>();

/** One editable journey leg in the custom-export-rows editor. */
function JourneyLegRow({
  leg,
  index,
  dragging,
  stationsList,
  hqName,
  onChange,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  onRemove,
  canRemove,
  onHandleDown,
  onHandleMove,
  onHandleEnd,
}: {
  leg: JourneyLeg;
  index: number;
  dragging: boolean;
  stationsList: Array<{ id?: number; name: string; code: string }>;
  hqName: string;
  onChange: (l: JourneyLeg) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onRemove: () => void;
  canRemove: boolean;
  onHandleDown: (e: React.PointerEvent) => void;
  onHandleMove: (e: React.PointerEvent) => void;
  onHandleEnd: () => void;
}) {
  const [showOtherFrom, setShowOtherFrom] = useState(
    leg.from !== "" &&
      !stationsList.some((s) => s.name === leg.from || s.code === leg.from) &&
      leg.from !== hqName
  );
  const [showOtherTo, setShowOtherTo] = useState(
    leg.to !== "" &&
      !stationsList.some((s) => s.name === leg.to || s.code === leg.to) &&
      leg.to !== hqName
  );
  const rowRef = useRef<HTMLDivElement>(null);
  // FLIP: slide the card from a snapshotted pre-reorder position to its new slot.
  // Snapshots are only recorded right before a reorder (Move Up/Down or drag) so
  // typing or keyboard/viewport shifts never trigger a spurious bounce.
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el || el.dataset.legDragging) return;
    const prevTop = legPrevTops.get(leg);
    if (prevTop === undefined) return;
    legPrevTops.delete(leg);
    const top = el.getBoundingClientRect().top;
    const dy = prevTop - top;
    if (Math.abs(dy) < 1) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    requestAnimationFrame(() => {
      if (el.dataset.legDragging) return;
      el.style.transition = "transform 240ms ease-out";
      el.style.transform = "";
    });
  });
  return (
    <div
      ref={rowRef}
      className={`rounded-lg border bg-white p-3 ${
        dragging
          ? "relative z-10 border-sky-400 shadow-lg ring-2 ring-sky-200"
          : "border-slate-200"
      }`}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <span
            role="button"
            aria-label={`Hold and drag to move leg ${index + 1}`}
            className={`-m-1 cursor-grab touch-none select-none rounded p-1 active:cursor-grabbing ${
              dragging ? "text-sky-600" : "text-slate-400 hover:text-slate-600"
            }`}
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleEnd}
            onPointerCancel={onHandleEnd}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2.5 4h11M2.5 8h11M2.5 12h11"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </span>
          Leg {index + 1}
        </span>
        <div className="flex items-center gap-1.5">
          {(canMoveUp || canMoveDown) && (
            <>
              <button
                type="button"
                onClick={onMoveUp}
                disabled={!canMoveUp}
                aria-label={`Move leg ${index + 1} up`}
                title="Move up"
                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 active:scale-95 disabled:pointer-events-none disabled:opacity-30"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4 10l4-4 4 4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                onClick={onMoveDown}
                disabled={!canMoveDown}
                aria-label={`Move leg ${index + 1} down`}
                title="Move down"
                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 active:scale-95 disabled:pointer-events-none disabled:opacity-30"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4 6l4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </>
          )}
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="ml-1 text-xs text-red-500 hover:text-red-700"
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">From</span>
          {!showOtherFrom ? (
            <select
              className={inputClass}
              value={leg.from === hqName ? hqName : leg.from}
              onChange={(e) => {
                if (e.target.value === "___other") {
                  setShowOtherFrom(true);
                  return;
                }
                onChange({ ...leg, from: e.target.value });
              }}
            >
                <option value="">— Select —</option>
                <option value={hqName}>HQ ({hqName})</option>
              {stationsList.map((s) => (
                <option key={s.id ?? s.name} value={s.code?.trim() ? s.code : s.name}>
                  {s.name}
                  {s.code?.trim() ? ` (${s.code})` : ""}
                </option>
              ))}
              <option value="___other">— Other —</option>
            </select>
          ) : (
            <input
              type="text"
              className={inputClass}
              value={leg.from}
              placeholder="Free text…"
              onChange={(e) => {
                onChange({ ...leg, from: e.target.value });
                if (e.target.value && stationsList.some((s) => s.name === e.target.value || s.code === e.target.value)) {
                  setShowOtherFrom(false);
                }
              }}
              onBlur={() => {
                if (!leg.from.trim()) setShowOtherFrom(false);
              }}
            />
          )}
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">To</span>
          {!showOtherTo ? (
            <select
              className={inputClass}
              value={leg.to === hqName ? hqName : leg.to}
              onChange={(e) => {
                if (e.target.value === "___other") {
                  setShowOtherTo(true);
                  return;
                }
                onChange({ ...leg, to: e.target.value });
              }}
            >
              <option value="">— Select —</option>
              {stationsList.map((s) => (
                <option key={s.id ?? s.name} value={s.code?.trim() ? s.code : s.name}>
                  {s.name}
                  {s.code?.trim() ? ` (${s.code})` : ""}
                </option>
              ))}
              <option value="___other">— Other —</option>
            </select>
          ) : (
            <input
              type="text"
              className={inputClass}
              value={leg.to}
              placeholder="Free text…"
              onChange={(e) => {
                onChange({ ...leg, to: e.target.value });
                if (e.target.value && stationsList.some((s) => s.name === e.target.value || s.code === e.target.value)) {
                  setShowOtherTo(false);
                }
              }}
              onBlur={() => {
                if (!leg.to.trim()) setShowOtherTo(false);
              }}
            />
          )}
        </label>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <span className="mb-0.5 block text-[11px] text-slate-600">Time dept</span>
          <div className="flex items-center gap-2">
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={leg.timeDep === "---" ? "" : (leg.timeDep ?? "")}
              disabled={leg.timeDep === "---"}
              onChange={(e) => onChange({ ...leg, timeDep: e.target.value || null })}
            />
            <label className="flex flex-shrink-0 items-center gap-1 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={leg.timeDep === "---"}
                onChange={(e) =>
                  onChange(
                    withTrainIfBothTimesDashed({
                      ...leg,
                      timeDep: e.target.checked ? "---" : null,
                    })
                  )
                }
              />
              ---
            </label>
          </div>
        </div>
        <div>
          <span className="mb-0.5 block text-[11px] text-slate-600">Time arr</span>
          <div className="flex items-center gap-2">
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={leg.timeArr === "---" ? "" : (leg.timeArr ?? "")}
              disabled={leg.timeArr === "---"}
              onChange={(e) => onChange({ ...leg, timeArr: e.target.value || null })}
            />
            <label className="flex flex-shrink-0 items-center gap-1 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={leg.timeArr === "---"}
                onChange={(e) =>
                  onChange(
                    withTrainIfBothTimesDashed({
                      ...leg,
                      timeArr: e.target.checked ? "---" : null,
                    })
                  )
                }
              />
              ---
            </label>
          </div>
        </div>
      </div>
      <div className="mt-2">
        <TravelLeg
          title=""
          mode={leg.timeDep === "---" && leg.timeArr === "---" ? "train" : leg.mode}
          setMode={(m) =>
            onChange(
              leg.timeDep === "---" && leg.timeArr === "---"
                ? { ...leg, mode: "train", trainNo: "---" }
                : { ...leg, mode: m }
            )
          }
          trainNo={leg.timeDep === "---" && leg.timeArr === "---" ? "---" : leg.trainNo}
          setTrainNo={(v) =>
            onChange(
              leg.timeDep === "---" && leg.timeArr === "---"
                ? { ...leg, mode: "train", trainNo: "---" }
                : { ...leg, trainNo: v }
            )
          }
        />
      </div>
    </div>
  );
}

/**
 * Typed "Temporary station…" entry with Google-style suggestions of the
 * temporary station names used on earlier logs. Typing a new name still wins —
 * the suggestions only ever fill the box, they never restrict it.
 */
function TempStationInput({
  value,
  onChange,
  suggestions,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: string[];
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const matches = tempStationSuggestions(suggestions, value);
  return (
    <div className="relative">
      <input
        type="text"
        className={inputClass}
        value={value}
        placeholder="Type the station name — not saved to the stations list"
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
      />
      {focused && matches.length > 0 && (
        <div className="absolute inset-x-0 top-full z-20 mt-0.5 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <p className="border-b border-slate-100 bg-slate-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Previously used
          </p>
          {matches.map((name) => (
            <button
              key={name}
              type="button"
              className="block w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-sky-50"
              onMouseDown={(e) => {
                // Keep the input focused so the list re-filters instead of flashing away.
                e.preventDefault();
                onChange(name);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * "Towards which side?" picker. A station's two remembered sides (its saved
 * pair, seeded from the two most recently used sides) are shown as quick
 * options alongside "Both sides" and "Pick another station…". Picking a
 * station that is not remembered for a station that already holds two
 * remembered sides asks which one the new side replaces.
 */
function TowardsSidePicker({
  label,
  stations,
  taggedStationId,
  savedSides,
  value,
  isBoth,
  onPick,
  onStationSidesChange,
}: {
  label: string;
  stations: { id: number; name: string }[];
  taggedStationId: number | null;
  savedSides: number[];
  value: number | null;
  isBoth: boolean;
  onPick: (sideId: number | null, both: boolean) => void;
  onStationSidesChange: (sides: StationSides) => void;
}) {
  const [full, setFull] = useState(false);
  const [pendingNew, setPendingNew] = useState<number | null>(null);
  useBackClose(pendingNew != null, () => setPendingNew(null));
  const showFull = full || savedSides.length === 0;
  // An entry being edited may hold a side that is no longer in the remembered
  // pair — keep it visible in the quick list.
  const quickIds = value != null && !savedSides.includes(value) ? [...savedSides, value] : savedSides;
  const allOthers = stations.filter((s) => s.id !== taggedStationId);
  const stationName = (id: number | null | undefined) =>
    stations.find((s) => s.id === id)?.name ?? "the station";
  const commitPair = (pair: number[]) => {
    if (taggedStationId) onStationSidesChange(saveStationSidesFor(taggedStationId, pair));
  };
  const choose = (sideId: number) => {
    if (savedSides.includes(sideId) || sideId === value) {
      setFull(false);
      onPick(sideId, false);
      return;
    }
    if (savedSides.length < 2) {
      // A free slot — the new side just joins the pair.
      commitPair([...savedSides, sideId]);
      setFull(false);
      onPick(sideId, false);
      return;
    }
    setPendingNew(sideId);
  };
  const replaceWith = (index: number) => {
    if (pendingNew == null || !savedSides[index]) return;
    const next = [...savedSides];
    next[index] = pendingNew;
    commitPair(next);
    setPendingNew(null);
    setFull(false);
    onPick(pendingNew, false);
  };
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
      <select
        className={inputClass}
        value={isBoth ? "__both__" : value ?? ""}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "") {
            setFull(false);
            onPick(null, false);
          } else if (v === "__both__") {
            setFull(false);
            onPick(null, true);
          } else if (v === "__other__") {
            setFull(true);
          } else {
            choose(Number(v));
          }
        }}
      >
        <option value="">— Select side —</option>
        {showFull ? (
          <>
            <option value="__both__">Both sides</option>
            {allOthers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} side
              </option>
            ))}
          </>
        ) : (
          <>
            {quickIds.map((id) => {
              const s = stations.find((x) => x.id === id);
              if (!s) return null;
              return (
                <option key={id} value={id}>
                  {s.name} side
                </option>
              );
            })}
            <option value="__both__">Both sides</option>
            <option value="__other__">Pick another station…</option>
          </>
        )}
      </select>
      <Modal open={pendingNew != null} onClose={() => setPendingNew(null)} title="Replace a remembered side">
        <p className="text-sm text-slate-700">
          {stationName(taggedStationId)} already remembers{" "}
          <strong>{stationName(savedSides[0])}</strong> and{" "}
          <strong>{stationName(savedSides[1])}</strong> as the sides of the station. Picking{" "}
          <strong>{stationName(pendingNew)}</strong> replaces one of them.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {[0, 1].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => replaceWith(i)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Replace {stationName(savedSides[i])}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPendingNew(null)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600"
          >
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
}

export function DailyLogForm({
  open,
  onClose,
  existing,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  existing?: DailyLog | null;
  initialDate?: string;
}) {
  const { tags, stations, logs, refresh, currentUser, autoSync } = useData();
  // Temporary station names typed on earlier logs — the suggestion pool for
  // every "Temporary station…" box on this form.
  const previousTempStations = useMemo(() => tempStationNames(logs, stations), [logs, stations]);
  const [logDate, setLogDate] = useState(existing?.logDate ?? initialDate ?? toISODate(new Date()));
  const [movement, setMovement] = useState(existing?.stationMovement ?? "");
  const [timeDep, setTimeDep] = useState(existing?.timeDep ?? (!AUTO_TIMINGS ? "08:00" : ""));
  const [timeArr, setTimeArr] = useState(existing?.timeArr ?? (!AUTO_TIMINGS ? "09:00" : ""));
  const [returnTimeDep, setReturnTimeDep] = useState(
    existing?.returnTimeDep ?? (!AUTO_TIMINGS ? "16:30" : "")
  );
  const [returnTimeArr, setReturnTimeArr] = useState(
    existing?.returnTimeArr ?? (!AUTO_TIMINGS ? "17:30" : "")
  );
  // How the HQ → station journey was made: "road" (default) or "train", with
  // the train number when by train. The same pair describes the return journey.
  const [travelMode, setTravelMode] = useState<"road" | "train">(
    existing?.travelMode === "train" ? "train" : "road"
  );
  const [travelTrainNo, setTravelTrainNo] = useState(existing?.travelTrainNo ?? "");
  const [returnMode, setReturnMode] = useState<"road" | "train">(
    existing?.returnMode === "train" ? "train" : "road"
  );
  const [returnTrainNo, setReturnTrainNo] = useState(existing?.returnTrainNo ?? "");
  // Custom export rows — when ON the user edits individual Diary / TA rows
  // directly. When OFF the existing fixed Timings + Travel Details sections
  // drive the exports (default two-leg layout). Saved as `journeyLegs` on the
  // log; an empty array means "not customised". Two or more movements turn
  // this on automatically. A single movement stays on the Timings form until
  // the user taps "Edit the rows".
  const [editExportRows, setEditExportRows] = useState<boolean>(
    Array.isArray(existing?.journeyLegs) && existing.journeyLegs.length > 0
  );
  const [journeyLegs, setJourneyLegs] = useState<JourneyLeg[]>(() => {
    if (Array.isArray(existing?.journeyLegs) && existing.journeyLegs.length > 0) {
      return (existing.journeyLegs as JourneyLeg[]).map(withTrainIfBothTimesDashed);
    }
    return [];
  });
  // True once the user tapped "Edit the rows" in this session — the native
  // back key cancels the row edit only in that case.
  const [editRowsTapped, setEditRowsTapped] = useState(false);
  // The row state the form was opened with (saved custom legs, or "not
  // customised") — "Cancel edit" restores the rows and edit mode to this.
  const initialRowsRef = useRef<{ edit: boolean; legs: JourneyLeg[] }>({
    edit: Array.isArray(existing?.journeyLegs) && existing.journeyLegs.length > 0,
    legs: Array.isArray(existing?.journeyLegs) ? (existing.journeyLegs as JourneyLeg[]) : [],
  });
  // HQ station name (code when set, else name) used as default From / To for
  // auto-generated legs so the rows mirror the actual export output.
  const hqStation = stations.find(
    (s) => s.id === currentUser?.headquartersStationId
  );
  const hqName = hqStation?.code?.trim() ? hqStation.code : hqStation?.name || "";
  // The exports print station codes (or the name when a station has no code),
  // so the chain legs use the same label the default two-leg layout prints.
  const legLabel = (v: string) => {
    const st = stations.find((s) => s.name === v || s.code === v);
    return st?.code?.trim() ? st.code : st?.name || v;
  };
  // Additional movement stops for the same entry. Selecting two or more
  // movements (the first in the Station/Movement picker, the rest below it)
  // turns the entry into an editable export-row chain: HQ → m0 → m1 → … → HQ.
  // ponytail: extraStops (including []) is authoritative. Reconstructing extras
  // from journeyLegs treated Footplate train legs as extra movements. Pre-extraStops
  // logs that only stored the chain as legs reopen as a single movement.
  const [extraMovements, setExtraMovements] = useState<string[]>(() =>
    Array.isArray(existing?.extraStops) ? existing.extraStops.filter((m) => m.trim()) : []
  );
  const [fpRides, setFpRides] = useState<FpRideDraft[]>(() => {
    const stored: FootplateRide[] =
      Array.isArray(existing?.footplateJourneys) && existing.footplateJourneys.length > 0
        ? existing.footplateJourneys
        : existing?.footplateJourney
          ? [
              {
                boardingStationId: existing.footplateJourney.boardingStationId,
                otherEndStationId: existing.footplateJourney.otherEndStationId,
                shift: existing.footplateJourney.shift,
                day: existing.footplateDay ?? null,
                night: existing.footplateNight ?? null,
              },
            ]
          : [];
    const drafts = stored.map(draftFromRide);
    const n =
      (existing?.movementKind === "footplate" ? 1 : 0) +
      extraMovements.filter((m) => m === FOOTPLATE_SLOT).length;
    while (drafts.length < n) drafts.push(emptyFpRide());
    return drafts;
  });
  // Latest chain inputs, written each render after the Footplate fields exist.
  // `syncLegs` reads only this ref so React Compiler does not treat fpDay etc.
  // as mutated by setJourneyLegs (which would skip autoGenTimes compilation).
  const chainSnapRef = useRef<ChainSnap | null>(null);
  // Single-movement entries keep the Timings form until the user taps
  // "Edit the rows". Saved single-entry custom legs reopen already unlocked.
  const singleRowEditRef = useRef(
    Array.isArray(existing?.journeyLegs) &&
      existing.journeyLegs.length > 0 &&
      !(Array.isArray(existing?.extraStops) && existing.extraStops.length > 0)
  );
  const applyLegs = (filled: string[]) => {
    const snap = chainSnapRef.current;
    if (!snap) return;
    setJourneyLegs((cur) => buildChainLegs(filled, cur, snap.travel, snap.fp, snap.label));
  };
  const syncLegs = (chain: string[]) => {
    const filled = chain.filter((m) => m.trim() && m !== TEMP_STATION);
    if (filled.length >= 2) {
      singleRowEditRef.current = true;
      setEditExportRows(true);
      applyLegs(filled);
      return;
    }
    if (filled.length === 1 && singleRowEditRef.current) {
      setEditExportRows(true);
      applyLegs(filled);
      return;
    }
    setEditExportRows(false);
    setJourneyLegs([]);
  };
  const [movementKind, setMovementKind] = useState<"station" | "rest" | "leave" | "cr" | "nh" | "footplate">(
    existing?.movementKind === "rest" ||
      existing?.movementKind === "leave" ||
      existing?.movementKind === "cr" ||
      existing?.movementKind === "nh" ||
      existing?.movementKind === "footplate"
      ? existing.movementKind
      : "station"
  );
  const [leaveKind, setLeaveKind] = useState(existing?.leaveKind ?? "");
  const [crFrom, setCrFrom] = useState(existing?.crFrom ?? "");
  const [workDone, setWorkDone] = useState(existing?.workDone ?? "");
  const [taPercent, setTaPercent] = useState(String(existing?.taPercent ?? 70));
  // For stations with a variable distance (one side ≤ 8 km, the other > 8 km):
  // whether the day's work was done at/after the station's KMs marker, which is
  // what makes the entry claimable in the TA Journal.
  const [taAtVariableKm, setTaAtVariableKm] = useState<boolean | null>(
    existing?.taAtVariableKm ?? null
  );
  const [tagIds, setTagIds] = useState<number[]>(existing?.tagIds ?? []);
  const [attachments, setAttachments] = useState<Attachment[]>(existing?.attachments ?? []);
  const [inspectionSide, setInspectionSide] = useState(existing?.inspectionSide ?? "");
  const taTakenOnSameDate = logs.some(
    (l) => l.logDate === logDate && l.id !== existing?.id && (l.taPercent ?? 0) > 0
  );
  const isSpecial =
    movementKind === "rest" || movementKind === "leave" || movementKind === "cr" || movementKind === "nh";
  const movementLabel = MOVEMENT_LABEL[movementKind] ?? movementKind;
  // Rest / Leave / CR and a date that already has a TA claim: no TA for this entry
  const taLocked = isSpecial || taTakenOnSameDate;
  // A station with a variable distance only qualifies for TA when the work was
  // done at/after its KMs marker (the "greater than 8 km" side).
  const variableStation = stations.find((s) => s.name === movement);
  const isVariableSplit =
    movementKind === "station" &&
    variableStation?.distanceFromHq === "variable" &&
    currentUser?.headquartersStationId != null &&
    variableStation.id !== currentUser.headquartersStationId;
  const variableKm = isVariableSplit ? variableKmText(variableStation.variableKm) : null;
  const variableTaPending = isVariableSplit && taAtVariableKm !== true;
  const taPercentEffective = taLocked || variableTaPending ? "0" : taPercent;
  const selectedTagNames = tagIds
    .map((id) => tags.find((t) => t.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  const inspectionKind = kindFromTags(selectedTagNames);
  const [saving, setSaving] = useState(false);
  const [addingStation, setAddingStation] = useState(false);
  const [newStationDraft, setNewStationDraft] = useState<StationDraft>(EMPTY_STATION_DRAFT);
  const [tempPrimary, setTempPrimary] = useState(() => {
    const mv = existing?.stationMovement ?? "";
    const k = existing?.movementKind;
    if (k === "rest" || k === "leave" || k === "cr" || k === "nh" || k === "footplate") return false;
    return isTempStationName(mv, stations);
  });
  const [pcdoOpen, setPcdoOpen] = useState(pcdoEntriesOf(existing).length > 0);
  const [pcdoCards, setPcdoCards] = useState<PcdoEntry[]>(() => pcdoEntriesOf(existing));
  const emptyCounter: CounterReset = {
    equipment: "MSDAC",
    stationId: null,
    nextStationId: null,
    failures: 0,
    testing: 0,
  };
  const patchPcdoCard = (i: number, patch: Partial<PcdoEntry>) =>
    setPcdoCards((prev) => prev.map((c, x) => (x === i ? { ...c, ...patch } : c)));
  const addPcdoCard = (stationId: number | null = null) =>
    setPcdoCards((prev) => [...prev, emptyPcdoEntry(stationId)]);
  const removePcdoCard = (i: number) => setPcdoCards((prev) => prev.filter((_, x) => x !== i));
  const toggleCardDept = (i: number, dept: string) =>
    setPcdoCards((prev) =>
      prev.map((c, x) => {
        if (x !== i) return c;
        return c.works.some((w) => w.department === dept)
          ? { ...c, works: c.works.filter((w) => w.department !== dept) }
          : { ...c, works: [...c.works, { department: dept, work: "" }] };
      })
    );
  const setCardWork = (i: number, dept: string, work: string) =>
    setPcdoCards((prev) =>
      prev.map((c, x) =>
        x === i ? { ...c, works: c.works.map((w) => (w.department === dept ? { ...w, work } : w)) } : c
      )
    );
  const addCardCounter = (i: number) =>
    setPcdoCards((prev) =>
      prev.map((c, x) => (x === i ? { ...c, counterResets: [...c.counterResets, { ...emptyCounter }] } : c))
    );
  const patchCardCounter = (i: number, ci: number, patch: Partial<CounterReset>) =>
    setPcdoCards((prev) =>
      prev.map((c, x) =>
        x === i
          ? { ...c, counterResets: c.counterResets.map((r, ri) => (ri === ci ? { ...r, ...patch } : r)) }
          : c
      )
    );
  const removeCardCounter = (i: number, ci: number) =>
    setPcdoCards((prev) =>
      prev.map((c, x) =>
        x === i ? { ...c, counterResets: c.counterResets.filter((_, ri) => ri !== ci) } : c
      )
    );
  const pcdoCardHasContent = (c: PcdoEntry) =>
    c.works.some((w) => w.work.trim()) ||
    (Number(c.discSpecialWork) || 0) +
      (Number(c.discFailure) || 0) +
      (Number(c.discMaintenance) || 0) +
      (Number(c.discNotPermitted) || 0) >
      0 ||
    c.counterResets.some((r) => (Number(r.failures) || 0) + (Number(r.testing) || 0) > 0);
  const [inspectionTowardsId, setInspectionTowardsId] = useState<number | null>(
    existing?.inspectionTowardsStationId ?? null
  );
  const [inspectionStationOverride, setInspectionStationOverride] = useState<number | null>(() => {
    if (!existing?.inspectionStationId) return null;
    const mv = stations.find((s) => s.name === existing.stationMovement);
    if (!mv) return existing.inspectionStationId;
    return mv.id === existing.inspectionStationId ? null : existing.inspectionStationId;
  });
  const [jointDept, setJointDept] = useState(existing?.inspectionJointDept ?? "");
  const [periodicity, setPeriodicity] = useState<string>(() =>
    inspectionKind === "joint"
      ? jointPeriodOf(existing?.inspectionPeriodicity)
      : (existing?.inspectionPeriodicity ?? "monthly")
  );
  const [fpDay, setFpDay] = useState(
    (existing?.footplateShift ?? "").split(",").map((s) => s.trim()).includes("Day")
  );
  const [fpNight, setFpNight] = useState(
    (existing?.footplateShift ?? "").split(",").map((s) => s.trim()).includes("Night")
  );

  // ── Official print fields ────────────────────────────────────────────────
  // Form S&T./IC.3.3 columns driven by the monthly-inspection entry itself.
  const [certHours, setCertHours] = useState(existing?.certHours ?? "");
  const [certCondition, setCertCondition] = useState<GearCondition>(
    (existing?.certCondition as GearCondition) ?? "Satisfactory"
  );
  const [certGear, setCertGear] = useState(existing?.certGear ?? DEFAULT_GEAR_TYPE);
  const [certRepairsReq, setCertRepairsReq] = useState(existing?.certRepairsReq ?? "");

  // Annexure 3-A2 observation sheets (one per shift). A brand-new footplate
  // entry inherits the previous trip's answers so only deviations need touch;
  // editing keeps the entry's own sheets.
  const initObsShift = (sh: "day" | "night"): ObsShiftForm => {
    const own = normalizeObs(existing?.footplateObs);
    if (own[sh]) return own[sh]!;
    const last = latestFootplateObs(logs.filter((l) => l.id !== existing?.id));
    if (last) {
      const cloned = normalizeObs(prefillFromLast(last));
      if (cloned[sh]) return cloned[sh]!;
    }
    return emptyShiftForm();
  };
  const [obsDay, setObsDay] = useState<ObsShiftForm>(() => initObsShift("day"));
  const [obsNight, setObsNight] = useState<ObsShiftForm>(() => initObsShift("night"));
  // Per-journey sheets (one per train leg). Older entries only have day/night;
  // missing journeys fall back to the shift sheet until edited.
  const [obsJourneyForms, setObsJourneyForms] = useState<Record<string, ObsShiftForm>>(
    () => normalizeObs(existing?.footplateObs).journeys ?? {}
  );
  // Past entries' journey sheets (newest first) — prefill source for the
  // current journeys' observation tabs.
  const pastJourneyObs = useMemo(
    () => pastJourneySheets(logs.filter((l) => l.id !== existing?.id)),
    [logs, existing?.id]
  );
  // The train legs the current rides produce — one observation tab each,
  // labelled with its own footplate details.
  const obsJourneys = fpRides.flatMap((d, i) =>
    footplateTrainsInRideOrder({
      upFromBoarding: d.upFromBoarding,
      day: d.fpDay ? { direction: d.fpDayDir, up: d.fpDayUp, down: d.fpDayDn } : null,
      night: d.fpNight ? { direction: d.fpNightDir, up: d.fpNightUp, down: d.fpNightDn } : null,
    }).map((tr) => {
      const shift = (tr.shift.toLowerCase() === "night" ? "night" : "day") as "day" | "night";
      const trainNo = (tr.train.trainNo ?? "").trim();
      const details =
        [
          trainNo ? `Train ${trainNo}` : "",
          tr.train.engineNo?.trim() ? `Engine ${tr.train.engineNo.trim()}` : "",
          tr.train.lpName?.trim() ? `LP ${tr.train.lpName.trim()}` : "",
          tr.train.alpName?.trim() ? `ALP ${tr.train.alpName.trim()}` : "",
        ]
          .filter(Boolean)
          .join("  ·  ");
      return {
        key: footplateJourneyKey(i, tr.shift, tr.dir),
        shift,
        dir: tr.dir,
        label: `${tr.shift}${tr.dir ? ` ${tr.dir}` : ""}${fpRides.length > 1 ? ` · ride ${i + 1}` : ""}${trainNo ? ` · ${trainNo}` : ""}`,
        details,
        prefill: prefillJourneyObs(pastJourneyObs, tr.shift, tr.dir, trainNo) ?? undefined,
      };
    })
  );

  const emptyFp: FootplateJourneyTrain = {
    trainNo: "",
    engineNo: "",
    lpName: "",
    alpName: "",
    tmrName: "",
    remarks: "",
    depTime: "",
    arrTime: "",
  };
  const fpBlock = (b: FootplateBlock | null | undefined) => ({
    direction: (b && "direction" in b && b.direction) || "",
    up: b && "direction" in b && b.up ? { ...emptyFp, ...b.up } : { ...emptyFp },
    down: b && "direction" in b && b.down ? { ...emptyFp, ...b.down } : { ...emptyFp },
  });
  const dayBlock = fpBlock(existing?.footplateDay);
  const nightBlock = fpBlock(existing?.footplateNight);
  const [fpDayDir, setFpDayDir] = useState(dayBlock.direction);
  const [fpDayUp, setFpDayUp] = useState<FootplateJourneyTrain>(dayBlock.up);
  const [fpDayDn, setFpDayDn] = useState<FootplateJourneyTrain>(dayBlock.down);
  const [fpNightDir, setFpNightDir] = useState(nightBlock.direction);
  const [fpNightUp, setFpNightUp] = useState<FootplateJourneyTrain>(nightBlock.up);
  const [fpNightDn, setFpNightDn] = useState<FootplateJourneyTrain>(nightBlock.down);
  // Side (towards station id) recorded for tags marked "asks for side"
  const [tagSides, setTagSides] = useState<Record<number, number>>(existing?.tagSides ?? {});
  const [error, setError] = useState("");

  // Selecting a station / Rest / Leave / CR / NH. Non-station movements force
  // TA to zero (no travel allowance) — except Footplate, which is a working
  // tour and keeps TA. Remarks on Rest / Leave / CR / NH stay on the log.
  const selectMovement = (v: string) => {
    if (v === "footplate") {
      if (isSpecial) setWorkDone("");
      if (movementKind !== "footplate") {
        setFpRides((prev) => [emptyFpRide(), ...prev]);
      }
      setTempPrimary(false);
      setMovementKind("footplate");
      setMovement("Footplate");
      syncLegs([FOOTPLATE_SLOT, ...extraMovements]);
      return;
    }
    if (v === "rest" || v === "leave" || v === "cr" || v === "nh") {
      setTempPrimary(false);
      if (
        movementKind !== "rest" &&
        movementKind !== "leave" &&
        movementKind !== "cr" &&
        movementKind !== "nh"
      ) {
        setWorkDone("");
      }
      setMovementKind(v);
      setLeaveKind("");
      setCrFrom("");
      setTaPercent("0");
      setMovement(v === "rest" ? "Rest" : v === "leave" ? "Leave" : v === "cr" ? "CR" : "NH");
      setExtraMovements([]);
      setFpRides([]);
      singleRowEditRef.current = false;
      setEditExportRows(false);
      setJourneyLegs([]);
      return;
    }
    if (isSpecial) setWorkDone("");
    if (movementKind === "footplate") {
      setFpRides((prev) => prev.slice(1));
    }
    if (v === TEMP_STATION) {
      setMovementKind("station");
      setMovement("");
      setTempPrimary(true);
      setTaAtVariableKm(null);
      syncLegs(["", ...extraMovements]);
      return;
    }
    setTempPrimary(false);
    setMovementKind("station");
    setMovement(v);
    setTaAtVariableKm(null);
    const st = stations.find((s) => s.name === v);
    if (st && currentUser?.headquartersStationId != null && st.id === currentUser.headquartersStationId) {
      setTaPercent("0");
    }
    syncLegs([v, ...extraMovements]);
  };

  const setLeave = (k: string) => {
    setLeaveKind(k);
    setMovement(`Leave (${k})`);
  };

  const setCrDate = (d: string) => {
    setCrFrom(d);
    setMovement(d ? `CR (worked ${fmtDate(d)})` : "CR");
  };

  // PCDO station mirrors the log entry; when the movement isn't a station
  // (Rest/Leave/CR/NH) it falls back to the manually picked station below.
  const resolvedStation = stations.find((s) => s.name === movement);
  const isHeadquarters = resolvedStation?.id === currentUser?.headquartersStationId;
  // Footplate movement helpers — boarding / other-end stations and the summary
  // text stored in stationMovement and printed in the Diary / TA exports.
  const rideLabel = (d: FpRideDraft) => {
    const b = stations.find((s) => s.id === d.boardingId);
    const o = stations.find((s) => s.id === d.otherEndId);
    return {
      boarding: b ? legLabel(b.name) : "",
      otherEnd: o ? legLabel(o.name) : "",
    };
  };
  useEffect(() => {
    chainSnapRef.current = {
      travel: {
        hqName,
        timeDep,
        timeArr,
        travelMode,
        travelTrainNo,
        returnTimeDep,
        returnTimeArr,
        returnMode,
        returnTrainNo,
      },
      fp: fpRides.map((d) => {
        const l = rideLabel(d);
        return snapFromDraft(d, l.boarding, l.otherEnd);
      }),
      label: legLabel,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hqName,
    timeDep,
    timeArr,
    travelMode,
    travelTrainNo,
    returnTimeDep,
    returnTimeArr,
    returnMode,
    returnTrainNo,
    fpRides,
    legLabel,
  ]);
  const firstRide = fpRides[0];
  const firstBoarding = firstRide ? stations.find((s) => s.id === firstRide.boardingId) : undefined;
  const firstOtherEnd = firstRide ? stations.find((s) => s.id === firstRide.otherEndId) : undefined;
  const fpMovementText =
    movementKind === "footplate" && firstBoarding && firstOtherEnd
      ? `Footplate: ${firstBoarding.name} → ${firstOtherEnd.name}`
      : "Footplate";
  const primarySlot = movementKind === "footplate" ? FOOTPLATE_SLOT : movement;
  const hasFootplateInChain = movementKind === "footplate" || extraMovements.includes(FOOTPLATE_SLOT);
  const extraFpIndex = (extraIdx: number) =>
    (movementKind === "footplate" ? 1 : 0) +
    extraMovements.slice(0, extraIdx).filter((m) => m === FOOTPLATE_SLOT).length;
  const addExtraMovement = () => setExtraMovements((prev) => [...prev, ""]);
  const changeExtraMovement = (i: number, v: string) => {
    const prevVal = extraMovements[i];
    const next = extraMovements.map((m, idx) => (idx === i ? v : m));
    setExtraMovements(next);
    if (prevVal !== FOOTPLATE_SLOT && v === FOOTPLATE_SLOT) {
      const at = extraFpIndex(i);
      setFpRides((prev) => {
        const copy = [...prev];
        copy.splice(at, 0, emptyFpRide());
        return copy;
      });
    } else if (prevVal === FOOTPLATE_SLOT && v !== FOOTPLATE_SLOT) {
      const at = extraFpIndex(i);
      setFpRides((prev) => prev.filter((_, idx) => idx !== at));
    }
    syncLegs([primarySlot, ...next]);
  };
  const removeExtraMovement = (i: number) => {
    if (extraMovements[i] === FOOTPLATE_SLOT) {
      const at = extraFpIndex(i);
      setFpRides((prev) => prev.filter((_, idx) => idx !== at));
    }
    const next = extraMovements.filter((_, idx) => idx !== i);
    setExtraMovements(next);
    syncLegs([primarySlot, ...next]);
  };
  const startSingleRowEdit = () => {
    const filled = [primarySlot, ...extraMovements].filter((m) => m.trim() && m !== TEMP_STATION);
    if (filled.length === 0) return;
    singleRowEditRef.current = true;
    setEditRowsTapped(true);
    setEditExportRows(true);
    applyLegs(filled);
  };
  const cancelRowEdit = () => {
    setEditRowsTapped(false);
    const init = initialRowsRef.current;
    const filled = [primarySlot, ...extraMovements].filter((m) => m.trim() && m !== TEMP_STATION);
    // The row editor is structural for entries with two or more movements (and
    // for single custom entries that saved legs) — only a plain single entry
    // reverts to the Timings block.
    if (init.legs.length > 0 || filled.length >= 2) {
      singleRowEditRef.current = true;
      setEditExportRows(true);
      if (init.legs.length > 0) setJourneyLegs(init.legs);
      else applyLegs(filled);
    } else {
      singleRowEditRef.current = false;
      setEditExportRows(false);
      setJourneyLegs([]);
    }
  };
  // While the user entered row editing via "Edit the rows", the native back
  // key cancels it instead of closing the whole form
  useBackClose(editRowsTapped && editExportRows, cancelRowEdit);

  // Hold-and-drag reordering of the export legs (three-line handle on each
  // row). The dragged card follows the finger 1:1 via a raw transform; the
  // ref carries the live drag index, the state only drives the highlight.
  const [dragLegIndex, setDragLegIndex] = useState<number | null>(null);
  const dragLegIndexRef = useRef<number | null>(null);
  const legsEditorRef = useRef<HTMLDivElement | null>(null);
  // Grab offset plus the dragged card's layout position at drag start. Slot
  // layout never moves mid-drag (transforms don't affect offsetTop), so every
  // slot's viewport top stays derivable from these two numbers.
  const dragGrabRef = useRef(0);
  const dragBaseTopRef = useRef(0);
  const dragBaseOffsetRef = useRef(0);
  const snapshotLegTops = () => {
    const children = legsEditorRef.current?.children;
    if (!children) return;
    journeyLegs.forEach((legObj, idx) => {
      const el = children[idx] as HTMLElement | undefined;
      if (el && !el.dataset.legDragging) {
        legPrevTops.set(legObj, el.getBoundingClientRect().top);
      }
    });
  };
  const reorderLegs = (from: number, to: number) => {
    snapshotLegTops();
    setJourneyLegs((prev) => moveLeg(prev, from, to));
  };
  const startLegDrag = (i: number, e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const node = legsEditorRef.current?.children[i] as HTMLElement | undefined;
    if (node) {
      node.dataset.legDragging = "1";
      node.style.transition = "none";
      node.style.transform = "";
      dragBaseTopRef.current = node.getBoundingClientRect().top;
      dragBaseOffsetRef.current = node.offsetTop;
      dragGrabRef.current = e.clientY - dragBaseTopRef.current;
    }
    dragLegIndexRef.current = i;
    setDragLegIndex(i);
  };
  const moveLegDrag = (e: React.PointerEvent) => {
    const from = dragLegIndexRef.current;
    const rows = legsEditorRef.current
      ? (Array.from(legsEditorRef.current.children) as HTMLElement[])
      : [];
    if (from === null || rows.length < 2) return;
    const node = rows[from];
    const slotTop = (el: HTMLElement) =>
      dragBaseTopRef.current + (el.offsetTop - dragBaseOffsetRef.current);
    const cardTop = e.clientY - dragGrabRef.current;
    node.style.transform = `translateY(${cardTop - slotTop(node)}px)`;
    // Swap only once more than half of the neighbour has slid under the
    // dragged card — the card itself keeps tracking the finger throughout.
    const movingDown = cardTop > slotTop(node);
    let target = from;
    if (
      movingDown &&
      from < rows.length - 1 &&
      cardTop + node.offsetHeight - slotTop(rows[from + 1]) > rows[from + 1].offsetHeight / 2
    ) {
      target = from + 1;
    } else if (
      !movingDown &&
      from > 0 &&
      slotTop(rows[from - 1]) + rows[from - 1].offsetHeight - cardTop >
        rows[from - 1].offsetHeight / 2
    ) {
      target = from - 1;
    }
    if (target === from) return;
    // Hand the follow transform to the node that hosts the dragged leg after
    // the swap; the displaced node falls back to its own FLIP slide.
    delete node.dataset.legDragging;
    node.style.transform = "";
    const next = rows[target];
    next.dataset.legDragging = "1";
    next.style.transition = "none";
    next.style.transform = `translateY(${cardTop - slotTop(next)}px)`;
    snapshotLegTops();
    setJourneyLegs((prev) => moveLeg(prev, from, target));
    dragLegIndexRef.current = target;
    setDragLegIndex(target);
  };
  const endLegDrag = () => {
    const idx = dragLegIndexRef.current;
    dragLegIndexRef.current = null;
    if (idx !== null) {
      const node = legsEditorRef.current?.children[idx] as HTMLElement | undefined;
      const legObj = journeyLegs[idx];
      if (node && legObj) {
        delete node.dataset.legDragging;
        // Snapshot the dragged visual position so the row FLIP settles the
        // card into its slot smoothly instead of snapping.
        legPrevTops.set(legObj, node.getBoundingClientRect().top);
        node.style.transition = "none";
        node.style.transform = "";
      }
    }
    setDragLegIndex(null);
  };
  // Saved custom rows are authoritative on open: the first run of this
  // effect would rebuild them from the chain + ride data and clobber
  // edited or removed legs/times. Skip that first run when the entry
  // already has saved legs; later fpRides changes still rebuild.
  const skipFirstFpSyncRef = useRef(
    Array.isArray(existing?.journeyLegs) && existing.journeyLegs.length > 0
  );
  useEffect(() => {
    if (skipFirstFpSyncRef.current) {
      skipFirstFpSyncRef.current = false;
      return;
    }
    if (!hasFootplateInChain) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    syncLegs([primarySlot, ...extraMovements]);
  }, [fpRides]); // eslint-disable-line react-hooks/exhaustive-deps
  const chainStations = (() => {
    const names: string[] = [];
    if (movementKind === "station" && movement.trim() && movement !== TEMP_STATION) names.push(movement);
    for (const m of extraMovements) {
      if (m && m !== FOOTPLATE_SLOT && m !== TEMP_STATION && !names.includes(m)) names.push(m);
    }
    return names
      .map((n) => stations.find((s) => s.name === n))
      .filter((s): s is (typeof stations)[number] => Boolean(s));
  })();
  // From / To picks in the row editor: saved stations plus the temporary
  // stations this log's movement chain uses.
  const legStationChoices = legStationOptions(
    stations,
    [movementKind === "station" ? movement : "", ...extraMovements].filter(
      (m) => m && m !== FOOTPLATE_SLOT && m !== TEMP_STATION
    )
  );
  const taggedStationId =
    (inspectionStationOverride && chainStations.some((s) => s.id === inspectionStationOverride)
      ? inspectionStationOverride
      : null) ??
    chainStations[0]?.id ??
    resolvedStation?.id ??
    null;
  // The two sides remembered per station for the "towards which side?" pickers
  const [stationSides, setStationSides] = useState<StationSides>(() => loadStationSides());
  const taggedSavedSides = savedSidesFor(taggedStationId, stationSides, logs);
  const pcdoDate = logDate;
  const needsSideTags = tags.filter((t) => t.needsSide && !kindFromTagName(t.name));
  const kindIntervalDays = (() => {
    if (inspectionKind && PERIODIC_KINDS.includes(inspectionKind))
      return intervalFor(inspectionKind, periodicity);
    for (const id of tagIds) {
      const t = tags.find((x) => x.id === id);
      if (t && t.remindEnabled && t.remindIntervalDays) return t.remindIntervalDays;
    }
    return INSPECTION_RULES[inspectionKind ?? "monthly"].intervalDays;
  })();

  // Auto-timings build — the four tour times (and the footplate train-leg
  // times) are pre-filled from the TA rate's window and the station's travel
  // range, exactly as the exports would generate them. A field shows its
  // generated value only until the user types something into it; whatever is
  // typed is what gets stored and printed, so untouched fields keep following
  // the auto-generation settings on every export.
  const autoGenTimes = useMemo(() => {
    if (!AUTO_TIMINGS) return null;
    if (isSpecial || isHeadquarters) return null;
    const win = loadTaGenConfig();
    const pct = Number(taPercentEffective) || 0;
    const rate: TaRateKey = pct === 100 || pct === 30 ? (String(pct) as TaRateKey) : "70";
    if (hasFootplateInChain) {
      const first = fpRides[0];
      const boarding = first ? stations.find((s) => s.id === first.boardingId) : undefined;
      if (!boarding) return null;
      const g = tripTimes(logDate, pct, boarding.travelMin, boarding.travelMax, win[rate]);
      const trains: Array<{ key: string; train: FootplateJourneyTrain }> = [];
      fpRides.forEach((d, i) => {
        const ordered = footplateTrainsInRideOrder({
          upFromBoarding: d.upFromBoarding,
          day: d.fpDay ? { direction: d.fpDayDir, up: d.fpDayUp, down: d.fpDayDn } : null,
          night: d.fpNight ? { direction: d.fpNightDir, up: d.fpNightUp, down: d.fpNightDn } : null,
        });
        for (const tr of ordered) {
          const shift = tr.shift.toLowerCase();
          const dir = tr.dir === "Up" ? "Up" : tr.dir === "Down" ? "Dn" : "";
          trains.push({
            key: dir ? `${i}-${shift}${dir}` : `${i}-${shift}`,
            train: tr.train as FootplateJourneyTrain,
          });
        }
      });
      const fpShown: Record<string, { depTime: string; arrTime: string }> = {};
      if (trains.length > 0) {
        const slots = journeyTrainTimes(
          logDate,
          pct,
          boarding.travelMin,
          boarding.travelMax,
          trains.length,
          win[rate]
        );
        trains.forEach((tr, i) => {
          const s = slots[i];
          fpShown[tr.key] = {
            depTime: tr.train.depTime || s.dep || "",
            arrTime: tr.train.arrTime || s.arr || "",
          };
        });
      }
      return {
        base: { outDep: g.outDep, outArr: g.outArr, retDep: g.retDep, retArr: g.retArr },
        fpShown,
      };
    }
    const st = stations.find((s) => s.name === movement);
    if (!st) return null;
    const g = tripTimes(logDate, pct, st.travelMin, st.travelMax, win[rate]);
    return {
      base: { outDep: g.outDep, outArr: g.outArr, retDep: g.retDep, retArr: g.retArr },
      fpShown: {},
    };
  }, [
    movementKind,
    movement,
    logDate,
    taPercentEffective,
    hasFootplateInChain,
    fpRides,
    stations,
    isSpecial,
    isHeadquarters,
  ]);
  const shownDep = AUTO_TIMINGS ? timeDep || autoGenTimes?.base.outDep || "" : timeDep;
  const shownArr = AUTO_TIMINGS ? timeArr || autoGenTimes?.base.outArr || "" : timeArr;
  const shownRetDep = AUTO_TIMINGS ? returnTimeDep || autoGenTimes?.base.retDep || "" : returnTimeDep;
  const shownRetArr = AUTO_TIMINGS ? returnTimeArr || autoGenTimes?.base.retArr || "" : returnTimeArr;
  // Live Diary preview of just this entry (custom export rows only). It reuses
  // customLegRows so the preview matches exactly what the Diary export prints.
  const previewMiss = AUTO_TIMINGS ? "" : "not entered in daily log";
  // The Diary prints the variable-KM note with the work text when the log
  // confirms the work happened at/after the station's KMs marker.
  const previewWork = `${workDone || "-"}${
    isVariableSplit && taAtVariableKm === true && variableKm != null ? ` at ${variableKm} KMs` : ""
  }`;
  const diaryPreviewRows = editExportRows
    ? customLegRows(
        journeyLegs.map(withTrainIfBothTimesDashed),
        hqName,
        {
          outDep: AUTO_TIMINGS ? shownDep : timeDep || previewMiss,
          outArr: AUTO_TIMINGS ? shownArr : timeArr || previewMiss,
          retDep: AUTO_TIMINGS ? shownRetDep : returnTimeDep || previewMiss,
          retArr: AUTO_TIMINGS ? shownRetArr : returnTimeArr || previewMiss,
        },
        previewMiss
      )
    : [];
  const shownFpTrain = (key: string, train: FootplateJourneyTrain): FootplateJourneyTrain => {
    const slot = AUTO_TIMINGS ? autoGenTimes?.fpShown?.[key] : undefined;
    return slot
      ? { ...train, depTime: train.depTime || slot.depTime, arrTime: train.arrTime || slot.arrTime }
      : train;
  };
  const shownFpDayUp = shownFpTrain("dayUp", fpDayUp);
  const shownFpDayDn = shownFpTrain("dayDn", fpDayDn);
  const shownFpNightUp = shownFpTrain("nightUp", fpNightUp);
  const shownFpNightDn = shownFpTrain("nightDn", fpNightDn);
  const patchFpRide = (i: number, patch: Partial<FpRideDraft>) =>
    setFpRides((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  async function createStation() {
    if (!newStationDraft.name.trim()) return;
    const created = await api.stations.create(stationPayload(newStationDraft));
    await refresh();
    selectMovement(created.name);
    setNewStationDraft(EMPTY_STATION_DRAFT);
    setAddingStation(false);
  }

  async function save() {
    setError("");
    if (movementKind === "station" && !movement.trim()) {
      setError("Enter the station name, or pick a saved station.");
      return;
    }
    if (pcdoOpen) {
      const filled = pcdoCards.filter(pcdoCardHasContent);
      if (filled.length === 0) {
        setError("Enter PCDO special work, disconnections or counters for at least one station.");
        return;
      }
      for (const [i, c] of filled.entries()) {
        if (!c.stationId) {
          setError(`Pick the station for PCDO entry ${i + 1}.`);
          return;
        }
        for (const r of c.counterResets) {
          const hasCount = (Number(r.failures) || 0) + (Number(r.testing) || 0) > 0;
          if (r.equipment !== "MSDAC" && hasCount) {
            const fromId = r.stationId ?? c.stationId;
            if (!fromId || !r.nextStationId) {
              setError(`Select both stations for the ${r.equipment} counter reset.`);
              return;
            }
            if (fromId === r.nextStationId) {
              setError(`The two stations for the ${r.equipment} counter reset must be different.`);
              return;
            }
          }
        }
      }
    }
    setSaving(true);
    const isFp = movementKind === "footplate";
    const fpInChain = hasFootplateInChain;
    const first = fpRides[0];
    const fpShift = first
      ? [first.fpDay ? "Day" : "", first.fpNight ? "Night" : ""].filter(Boolean).join(",") || null
      : fpInChain
        ? [fpDay ? "Day" : "", fpNight ? "Night" : ""].filter(Boolean).join(",") || null
        : null;
    const strip = (t: FootplateJourneyTrain | null): FootplateJourneyTrain | null =>
      t && (t.trainNo || t.engineNo || t.lpName || t.alpName || t.tmrName || t.remarks)
        ? {
            trainNo: t.trainNo,
            engineNo: t.engineNo,
            lpName: t.lpName,
            alpName: t.alpName,
            tmrName: t.tmrName,
            remarks: t.remarks,
            depTime: t.depTime,
            arrTime: t.arrTime,
          }
        : null;
    const fpBlock = (
      shiftActive: boolean,
      dir: string,
      up: FootplateJourneyTrain,
      down: FootplateJourneyTrain
    ): FootplateBlock | null => {
      if (!shiftActive) return null;
      if (dir === "Up") return { direction: "Up", up: strip(up), down: null };
      if (dir === "Down") return { direction: "Down", up: null, down: strip(down) };
      return { direction: "Both", up: strip(up), down: strip(down) };
    };
    const ridesPayload: FootplateRide[] = fpRides.map((d) => ({
      boardingStationId: d.boardingId ?? 0,
      otherEndStationId: d.otherEndId ?? 0,
      shift: [d.fpDay ? "Day" : "", d.fpNight ? "Night" : ""].filter(Boolean).join(",") || null,
      day: fpBlock(d.fpDay, d.fpDayDir, d.fpDayUp, d.fpDayDn),
      night: fpBlock(d.fpNight, d.fpNightDir, d.fpNightUp, d.fpNightDn),
      upFromBoarding: draftHasBothDirections(d) ? d.upFromBoarding : true,
    }));
    const firstRidePayload = ridesPayload[0];
    const savedPcdo = pcdoOpen
      ? pcdoCards
          .map((c) => ({
            stationId: c.stationId,
            works: c.works
              .map((w) => ({ department: w.department, work: w.work.trim() }))
              .filter((w) => w.work),
            discSpecialWork: Number(c.discSpecialWork) || 0,
            discFailure: Number(c.discFailure) || 0,
            discMaintenance: Number(c.discMaintenance) || 0,
            discNotPermitted: Number(c.discNotPermitted) || 0,
            counterResets: c.counterResets
              .map((r) => ({
                equipment: r.equipment,
                stationId: r.equipment === "MSDAC" ? null : (r.stationId ?? c.stationId),
                nextStationId: r.equipment === "MSDAC" ? null : r.nextStationId,
                failures: Number(r.failures) || 0,
                testing: Number(r.testing) || 0,
              }))
              .filter((r) => r.failures > 0 || r.testing > 0),
          }))
          .filter(
            (c) =>
              c.works.length > 0 ||
              c.discSpecialWork + c.discFailure + c.discMaintenance + c.discNotPermitted > 0 ||
              c.counterResets.length > 0
          )
      : [];
    const firstPcdo = savedPcdo[0];
    const discSum = savedPcdo.reduce(
      (a, c) => ({
        sw: a.sw + c.discSpecialWork,
        fa: a.fa + c.discFailure,
        mt: a.mt + c.discMaintenance,
        np: a.np + c.discNotPermitted,
      }),
      { sw: 0, fa: 0, mt: 0, np: 0 }
    );
    const savedLegs =
      editExportRows && journeyLegs.length > 0
        ? journeyLegs.map(withTrainIfBothTimesDashed)
        : [];
    const payload = {
      id: existing?.id,
      logDate,
      stationMovement: isFp ? fpMovementText : movement,
      // Headquarters movements carry no clock times (the Diary prints "AT <HQ>").
      // In the auto-timings build a field only holds a value once the user typed
      // one (or an entry already stores one) — untouched fields stay null so the
      // exports keep generating them from the TA settings.
      // When custom export rows are active, mirror the first / last leg back
      // into the legacy time fields so the LogDetail modal and auto-gen still
      // have something to show.
      timeDep:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0
            ? (savedLegs[0].timeDep && savedLegs[0].timeDep !== "---" ? savedLegs[0].timeDep : null)
            : timeDep || null)
          : null,
      timeArr:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0
            ? (savedLegs[0].timeArr && savedLegs[0].timeArr !== "---" ? savedLegs[0].timeArr : null)
            : timeArr || null)
          : null,
      returnTimeDep:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0
            ? (savedLegs[savedLegs.length - 1].timeDep && savedLegs[savedLegs.length - 1].timeDep !== "---"
                ? savedLegs[savedLegs.length - 1].timeDep
                : null)
            : returnTimeDep || null)
          : null,
      returnTimeArr:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0
            ? (savedLegs[savedLegs.length - 1].timeArr && savedLegs[savedLegs.length - 1].timeArr !== "---"
                ? savedLegs[savedLegs.length - 1].timeArr
                : null)
            : returnTimeArr || null)
          : null,
      travelMode:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0 ? savedLegs[0].mode : travelMode)
          : null,
      travelTrainNo:
        (movementKind === "station" || isFp) && !isHeadquarters &&
        (savedLegs.length > 0 ? savedLegs[0].mode : travelMode) === "train"
          ? (savedLegs.length > 0 ? (savedLegs[0].trainNo.trim() || null) : (travelTrainNo.trim() || null))
          : null,
      returnMode:
        (movementKind === "station" || isFp) && !isHeadquarters ?
          (savedLegs.length > 0 ? savedLegs[savedLegs.length - 1].mode : returnMode)
          : null,
      returnTrainNo:
        (movementKind === "station" || isFp) && !isHeadquarters &&
        (savedLegs.length > 0 ? savedLegs[savedLegs.length - 1].mode : returnMode) === "train"
          ? (savedLegs.length > 0 ? (savedLegs[savedLegs.length - 1].trainNo.trim() || null) : (returnTrainNo.trim() || null))
          : null,
      journeyLegs: savedLegs,
      movementKind: movementKind !== "station" ? movementKind : null,
      leaveKind: movementKind === "leave" ? leaveKind || null : null,
      crFrom: movementKind === "cr" ? crFrom || null : null,
      workDone: workDone.trim() || null,
      ta: null,
      taPercent: taLocked || variableTaPending ? 0 : Number(taPercent) || 0,
      // Only meaningful for stations with a variable distance — answers the
      // "did you work at/after the KMs marker?" question for the TA Journal.
      taAtVariableKm: isVariableSplit ? taAtVariableKm === true : null,
      // The log's own inspection columns keep the TAGGED periodic inspection
      // (e.g. monthly at a station). A footplate ride in the movement chain is
      // tracked separately by the scheduler from the footplate columns, so a
      // day carrying both now produces two schedules — previously the ride
      // clobbered the tagged inspection and the monthly tag was lost.
      inspectionKind: inspectionKind,
      inspectionStationId:
        inspectionKind === "footplate"
          ? fpInChain
            ? firstRidePayload?.boardingStationId || null
            : taggedStationId
          : inspectionKind
            ? taggedStationId
            : null,
      inspectionTowardsStationId:
        inspectionKind && inspectionKind !== "footplate" && inspectionSide !== "Both"
          ? inspectionTowardsId
          : null,
      inspectionSide: inspectionKind && inspectionSide === "Both" ? "Both" : null,
      certHours: inspectionKind === "monthly" ? certHours || null : null,
      certCondition: inspectionKind === "monthly" ? certCondition : null,
      certGear: inspectionKind === "monthly" ? certGear.trim() || null : null,
      certRepairsReq: inspectionKind === "monthly" ? certRepairsReq.trim() || null : null,
      // Journey-mode footplate rides carry shift sheets whatever the entry's
      // inspection kind — a monthly day with an "also footplate" ride is
      // printed by the Annexure export, so its sheets must save too
      // (spec-skipping keeps unworked shifts out of the print). A footplate
      // among several movements (station entry) saves them just the same.
      footplateObs:
        fpInChain || fpDay || fpNight
          ? {
              day: fpInChain || fpDay ? obsDay : null,
              night: fpInChain || fpNight ? obsNight : null,
              ...(Object.keys(obsJourneyForms).length > 0 ? { journeys: obsJourneyForms } : {}),
            }
          : null,
      inspectionJointDept: inspectionKind === "joint" ? jointDept || null : null,
      inspectionPeriodicity:
        fpInChain || (inspectionKind && PERIODIC_KINDS.includes(inspectionKind)) ? periodicity : null,
      inspectionRemindDays: null,
      extraStops: extraMovements.filter((m) => m.trim() && m !== TEMP_STATION),
      footplateJourneys: fpInChain ? ridesPayload : [],
      footplateShift: fpInChain
        ? fpShift
        : inspectionKind === "footplate"
          ? [fpDay ? "Day" : "", fpNight ? "Night" : ""].filter(Boolean).join(",") || null
          : null,
      footplateDirection: null,
      footplateUp: null,
      footplateDown: null,
      footplateDay: firstRidePayload
        ? firstRidePayload.day
        : inspectionKind === "footplate" && fpDay
          ? fpBlock(true, fpDayDir, fpDayUp, fpDayDn)
          : null,
      footplateNight: firstRidePayload
        ? firstRidePayload.night
        : inspectionKind === "footplate" && fpNight
          ? fpBlock(true, fpNightDir, fpNightUp, fpNightDn)
          : null,
      footplateJourney: firstRidePayload
        ? {
            boardingStationId: firstRidePayload.boardingStationId,
            otherEndStationId: firstRidePayload.otherEndStationId,
            direction: first
              ? first.fpDay
                ? first.fpDayDir
                : first.fpNight
                  ? first.fpNightDir
                  : ""
              : "",
            shift: firstRidePayload.shift,
            outbound: first
              ? first.fpDay
                ? first.fpDayDir === "Down"
                  ? strip(first.fpDayDn)
                  : strip(first.fpDayUp)
                : first.fpNight
                  ? first.fpNightDir === "Down"
                    ? strip(first.fpNightDn)
                    : strip(first.fpNightUp)
                  : null
              : null,
            inbound: first
              ? first.fpDay && first.fpDayDir === "Both"
                ? strip(first.fpDayDn)
                : first.fpNight && first.fpNightDir === "Both"
                  ? strip(first.fpNightDn)
                  : null
              : null,
          }
        : null,
      ownerStaffId: existing?.ownerStaffId ?? currentUser?.id ?? null,
      pcdoEntries: savedPcdo,
      pcdoWorks: firstPcdo?.works ?? [],
      pcdoWork: savedPcdo.flatMap((c) => c.works.map((w) => w.work)).join("\n") || null,
      pcdoStationId: firstPcdo?.stationId ?? null,
      pcdoDate: savedPcdo.length > 0 ? pcdoDate : null,
      hasDisconnections: discSum.sw + discSum.fa + discSum.mt + discSum.np > 0,
      discSpecialWork: discSum.sw,
      discFailure: discSum.fa,
      discMaintenance: discSum.mt,
      discNotPermitted: discSum.np,
      counterResets: savedPcdo.flatMap((c) =>
        c.counterResets.map((r) => ({
          ...r,
          stationId: r.stationId ?? c.stationId,
        }))
      ),
      tagIds,
      tagSides,
      attachments,
    };
    if (existing) await api.logs.update(payload);
    else {
      await api.logs.create(payload);
    }
    // Automatic cloud sync (silent, only when switched on and signed in to
    // Drive in the Android app) on any entry, new or edited.
    void autoSync();
    await refresh();
    setSaving(false);
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={existing ? "Edit Daily Log" : "Add Daily Log"} wide>
      <Field label="Date">
        <input type="date" className={inputClass} value={logDate} onChange={(e) => setLogDate(e.target.value)} />
      </Field>
      <Field label="Station / Movement" as="div">
        <div className="flex gap-2">
          <select
            className={inputClass}
            value={
              movementKind === "station"
                ? tempPrimary || isTempStationName(movement, stations)
                  ? TEMP_STATION
                  : stations.some((s) => s.name === movement)
                    ? movement
                    : ""
                : movementKind
            }
            onChange={(e) => selectMovement(e.target.value)}
          >
            <option value="">— Select movement —</option>
            <option value="" disabled>
              — Stations —
            </option>
            {stations.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
            <option value={TEMP_STATION}>Temporary station…</option>
            <option value="" disabled>
              — Movements —
            </option>
            {MOVEMENT_TYPES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setAddingStation((v) => !v)}
            className="flex-shrink-0 rounded-lg border border-emerald-500 px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            {addingStation ? "Cancel" : "+ Add"}
          </button>
        </div>
        {movementKind === "station" && (tempPrimary || isTempStationName(movement, stations)) && (
          <div className="mt-2">
            <TempStationInput
              value={movement}
              autoFocus={!movement.trim()}
              suggestions={previousTempStations}
              onChange={(v) => {
                if (stations.some((s) => s.name === v)) {
                  selectMovement(v);
                  return;
                }
                setTempPrimary(true);
                setMovementKind("station");
                setMovement(v);
                setTaAtVariableKm(null);
                syncLegs([v, ...extraMovements]);
              }}
            />
            <p className="mt-1 text-xs text-slate-500">
              Used on this log only. It will not be added to Settings → Stations.
            </p>
          </div>
        )}
        {addingStation && (
          <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5">
            <p className="mb-1.5 text-xs font-medium text-emerald-800">
              New station — name is required; distance from HQ and travel time are used by the TA journal.
            </p>
            <StationFields draft={newStationDraft} onChange={setNewStationDraft} />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNewStationDraft(EMPTY_STATION_DRAFT);
                  setAddingStation(false);
                }}
                className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={createStation}
                disabled={!newStationDraft.name.trim()}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save station
              </button>
            </div>
          </div>
        )}

        {movementKind === "leave" && (
          <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-2.5">
            <p className="mb-1.5 text-xs font-medium text-violet-800">Leave type</p>
            <div className="grid grid-cols-3 gap-2">
              {LEAVE_KINDS_PRIMARY.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLeave(k)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                    leaveKind === k
                      ? "border-violet-600 bg-surface text-violet-800"
                      : "border-violet-200 text-violet-600"
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {LEAVE_KINDS_OTHER.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLeave(k)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                    leaveKind === k
                      ? "border-violet-600 bg-surface text-violet-800"
                      : "border-violet-200 text-violet-600"
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
            {!leaveKind && (
              <p className="mt-1.5 text-xs text-amber-600">Select a leave type.</p>
            )}
          </div>
        )}

        {movementKind === "cr" && (
          <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5">
            <p className="mb-1.5 text-xs font-medium text-sky-800">Worked on rest day</p>
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600">Date</span>
              <input
                type="date"
                className={inputClass}
                value={crFrom}
                max={logDate || undefined}
                onChange={(e) => setCrDate(e.target.value)}
              />
            </label>
            {!crFrom && (
              <p className="mt-1.5 text-xs text-amber-600">Select the rest day you worked on.</p>
            )}
          </div>
        )}

        {(movementKind === "station" || movementKind === "footplate") &&
          movement.trim() !== "" &&
          !isHeadquarters && (
          <div className="mt-2 space-y-2">
            {extraMovements.map((m, i) => (
              <div key={i} className="space-y-1">
                <div className="flex gap-2">
                  <select
                    className={inputClass}
                    value={
                      m === FOOTPLATE_SLOT
                        ? FOOTPLATE_SLOT
                        : m === TEMP_STATION || isTempStationName(m, stations)
                          ? TEMP_STATION
                          : m
                    }
                    onChange={(e) => changeExtraMovement(i, e.target.value)}
                  >
                    <option value="">— Select another stop —</option>
                    {stations
                      .filter((s) => s.id !== currentUser?.headquartersStationId)
                      .map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    <option value={TEMP_STATION}>Temporary station…</option>
                    <option value={FOOTPLATE_SLOT}>Footplate</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeExtraMovement(i)}
                    className="flex-shrink-0 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                </div>
                {(m === TEMP_STATION || isTempStationName(m, stations)) && (
                  <TempStationInput
                    value={m === TEMP_STATION ? "" : m}
                    suggestions={previousTempStations}
                    onChange={(v) => changeExtraMovement(i, v)}
                  />
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={addExtraMovement}
              className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              + Add another movement
            </button>
            {extraMovements.length > 0 && (
              <p className="text-xs text-slate-500">
                With two or more movements the entry prints as one row per leg —
                HQ → stop → … → stop → HQ — in the Diary and TA Journal
                exports. Each extra stop can be a saved station, a temporary
                station (this log only) or Footplate; each Footplate asks for
                its own boarding, trains and times.
              </p>
            )}
          </div>
        )}
      </Field>
      <Field label={isSpecial ? "Remarks (optional)" : "Work Done"}>
        <textarea
          className={inputClass}
          rows={4}
          value={workDone}
          placeholder={
            isSpecial
              ? "Optional note for yourself — not printed in Diary or TA."
              : "Describe the work carried out…"
          }
          onChange={(e) => setWorkDone(e.target.value)}
        />
        {isSpecial && (
          <span className="mt-1 block text-xs text-slate-500">
            For your reference only — not printed in the Diary or TA Journal.
          </span>
        )}
      </Field>
      {isVariableSplit && (
        <Field label={variableKm != null ? `Worked at ${variableKm} KMs?` : "Worked at the station's KMs marker?"} as="div">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTaAtVariableKm(true)}
              className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                taAtVariableKm === true
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-300 text-slate-600"
              }`}
            >
              Yes — at/after {variableKm} KMs
            </button>
            <button
              type="button"
              onClick={() => setTaAtVariableKm(false)}
              className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                taAtVariableKm === false
                  ? "border-slate-600 bg-slate-600 text-white"
                  : "border-slate-300 text-slate-600"
              }`}
            >
              No — within 8 km
            </button>
          </div>
          {variableTaPending ? (
            <span className="mt-1 block text-xs text-amber-600">
              This station{"'"}s distance is variable — TA is only claimed when the work was done at/after{" "}
              {variableKm != null ? `${variableKm} KMs` : "the station's KMs marker"}.
            </span>
          ) : (
            <span className="mt-1 block text-xs text-slate-500">
              {variableKm != null ? `at/after ${variableKm} KMs` : "at/after the station's KMs marker"} — the
              entry will be included in the TA Journal.
            </span>
          )}
        </Field>
      )}
      {isSpecial ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
          No TA is claimed for {movementLabel} — assumed <strong>0%</strong>.
        </div>
      ) : (
      <Field label="TA (%)">
        <select
          className={inputClass}
          value={taPercentEffective}
          disabled={taTakenOnSameDate}
          onChange={(e) => setTaPercent(e.target.value)}
        >
          <option value="100">100 %</option>
          <option value="70">70 %</option>
          <option value="30">30 %</option>
          <option value="0">0 %</option>
        </select>
        {taTakenOnSameDate && (
          <span className="mt-1 block text-xs text-amber-600">
            Only one TA claim is allowed per date — this date already has one.
          </span>
        )}
        {isHeadquarters && (
          <span className="mt-1 block text-xs text-slate-500">
            Headquarters station — no travel allowance claimed.
          </span>
        )}
        <span className="mt-1 block text-xs text-slate-500">
          Claiming <strong>{taPercentEffective}%</strong>
        </span>
      </Field>
      )}
      {hasFootplateInChain && (
        <div className="mb-3 space-y-3">
          {fpRides.map((ride, i) => {
            const boarding = stations.find((s) => s.id === ride.boardingId);
            const otherEnd = stations.find((s) => s.id === ride.otherEndId);
            return (
              <FootplateRidePanel
                key={i}
                index={i}
                total={fpRides.length}
                ride={ride}
                stations={stations}
                onChange={(patch) => patchFpRide(i, patch)}
                shownDayUp={shownFpTrain(`${i}-dayUp`, ride.fpDayUp)}
                shownDayDn={shownFpTrain(`${i}-dayDn`, ride.fpDayDn)}
                shownNightUp={shownFpTrain(`${i}-nightUp`, ride.fpNightUp)}
                shownNightDn={shownFpTrain(`${i}-nightDn`, ride.fpNightDn)}
                periodicity={periodicity}
                setPeriodicity={setPeriodicity}
                showPeriodicity={i === 0 && PERIODIC_KINDS.includes("footplate")}
                logDate={logDate}
                boardingName={boarding?.name}
                otherEndName={otherEnd?.name}
              />
            );
          })}
        </div>
      )}
      {hasFootplateInChain && (
        <ObsSheetsEditor
          dayActive
          nightActive
          day={obsDay}
          setDay={setObsDay}
          night={obsNight}
          setNight={setObsNight}
          stations={stations}
          journeys={obsJourneys}
          journeyForms={obsJourneyForms}
          setJourneyForm={(key, form) =>
            setObsJourneyForms((prev) => ({ ...prev, [key]: form }))
          }
        />
      )}
      {!isSpecial && !isHeadquarters && movementKind === "footplate" && !editExportRows && (
        <>
          <Field label="Timings" as="div">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              {AUTO_TIMINGS && (
                <p className="mb-2 text-xs text-slate-500">
                  Pre-filled from your TA Auto-Generation settings — edit any time to override the
                  tour for this day; untouched entries keep following the settings.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-0.5 block text-[11px] text-slate-600">
                    Time of departure from HQ
                  </span>
                  <input
                    type="time"
                    className={inputClass}
                    value={shownDep}
                    onChange={(e) => setTimeDep(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] text-slate-600">
                    Time of arrival at boarding station
                  </span>
                  <input
                    type="time"
                    className={inputClass}
                    value={shownArr}
                    onChange={(e) => setTimeArr(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] text-slate-600">
                    Time of departure from boarding station (to HQ)
                  </span>
                  <input
                    type="time"
                    className={inputClass}
                    value={shownRetDep}
                    onChange={(e) => setReturnTimeDep(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] text-slate-600">
                    Time of arrival at HQ
                  </span>
                  <input
                    type="time"
                    className={inputClass}
                    value={shownRetArr}
                    onChange={(e) => setReturnTimeArr(e.target.value)}
                  />
                </label>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {AUTO_TIMINGS
                  ? "Edited times are printed verbatim in the Diary and TA Journal exports."
                  : "These times are printed verbatim in the Diary and TA Journal exports."}
              </p>
              <button
                type="button"
                onClick={startSingleRowEdit}
                className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit the rows
              </button>
            </div>
          </Field>
          <Field label="Travel Details" as="div">
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <TravelLeg
                title="On-board journey (HQ → boarding station)"
                mode={travelMode}
                setMode={setTravelMode}
                trainNo={travelTrainNo}
                setTrainNo={setTravelTrainNo}
              />
              <TravelLeg
                title="Return journey (boarding station → HQ)"
                mode={returnMode}
                setMode={setReturnMode}
                trainNo={returnTrainNo}
                setTrainNo={setReturnTrainNo}
              />
              <p className="text-xs text-slate-500">
                By Road is selected by default. Choose By Train to enter the train number — both are printed
                in the Diary and TA Journal exports.
              </p>
            </div>
          </Field>
        </>
      )}
      {!isSpecial && !isHeadquarters && (movementKind === "station" || editExportRows) && (
        <>
          {editExportRows ? (
            <Field label="Diary / TA export rows" as="div">
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  These rows come from the movements you picked above — the chain is HQ →
                  stop → … → stop → HQ. Edit any leg&apos;s From / To, times or Road /
                  Train details here; the first leg feeds the primary tour timings and the
                  last leg the return. Tick --- on Time dept or Time arr to print --- in
                  the Diary / TA instead of a clock time. Use &quot;Add another
                  movement&quot; in Station / Movement above to add another stop.
                </p>
                <div className="space-y-2" ref={legsEditorRef}>
                  {journeyLegs.map((leg, i) => (
                    <JourneyLegRow
                      key={i}
                      leg={leg}
                      index={i}
                      dragging={dragLegIndex === i}
                      stationsList={legStationChoices}
                      hqName={hqName}
                      onChange={(updated) =>
                        setJourneyLegs((prev) => prev.map((l, idx) => (idx === i ? updated : l)))
                      }
                      onMoveUp={() => reorderLegs(i, i - 1)}
                      onMoveDown={() => reorderLegs(i, i + 1)}
                      canMoveUp={i > 0}
                      canMoveDown={i < journeyLegs.length - 1}
                      onRemove={() => setJourneyLegs((prev) => prev.filter((_, idx) => idx !== i))}
                      canRemove={journeyLegs.length > 1}
                      onHandleDown={(e) => startLegDrag(i, e)}
                      onHandleMove={moveLegDrag}
                      onHandleEnd={endLegDrag}
                    />
                  ))}
                </div>
                <div className="mt-1 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setJourneyLegs((prev) => [
                        ...prev,
                        {
                          from: "",
                          to: "",
                          timeDep: null,
                          timeArr: null,
                          mode: "road",
                          trainNo: "",
                        },
                      ])
                    }
                    className="flex-1 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    + Add leg
                  </button>
                  <button
                    type="button"
                    onClick={cancelRowEdit}
                    className="flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Cancel edit
                  </button>
                </div>
                {AUTO_TIMINGS && (
                  <p className="mt-1 text-xs text-slate-500">
                    Blank times on the first and last legs are filled from your TA Auto-Generation
                    settings; middle-leg blanks print as &quot;not entered in daily log&quot;.
                    Tick --- to print --- instead of a generated or blank time.
                  </p>
                )}
              </div>
              {diaryPreviewRows.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold text-slate-600">
                    Diary preview (this entry)
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-600">
                        <tr>
                          <th className="px-2 py-1.5">Date</th>
                          <th className="px-2 py-1.5">Train No</th>
                          <th className="px-2 py-1.5">Time Dep</th>
                          <th className="px-2 py-1.5">Time Arr</th>
                          <th className="px-2 py-1.5">From</th>
                          <th className="px-2 py-1.5">To</th>
                          <th className="px-2 py-1.5">Nature of Work</th>
                        </tr>
                      </thead>
                      <tbody>
                        {diaryPreviewRows.map((leg, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="whitespace-nowrap px-2 py-1.5">
                              {i === 0 ? logDate.split("-").reverse().join("-") : ""}
                            </td>
                            <td className="px-2 py-1.5">{leg.trainNo}</td>
                            <td className="px-2 py-1.5 text-slate-600">{leg.dep}</td>
                            <td className="px-2 py-1.5 text-slate-600">{leg.arr}</td>
                            <td className="px-2 py-1.5 text-slate-600">{leg.from}</td>
                            <td className="px-2 py-1.5 text-slate-600">{leg.to}</td>
                            <td className="px-2 py-1.5 text-slate-600">
                              {i === 0 ? previewWork : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Field>
          ) : (
            <Field label="Timings" as="div">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                {AUTO_TIMINGS && (
                  <p className="mb-2 text-xs text-slate-500">
                    Pre-filled from your TA Auto-Generation settings — edit any time to override the
                    tour for this day; untouched entries keep following the settings.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600">
                      Time of departure from HQ
                    </span>
                    <input
                      type="time"
                      className={inputClass}
                      value={shownDep}
                      onChange={(e) => setTimeDep(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600">
                      Time of arrival at station
                    </span>
                    <input
                      type="time"
                      className={inputClass}
                      value={shownArr}
                      onChange={(e) => setTimeArr(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600">
                      Time of departure from station
                    </span>
                    <input
                      type="time"
                      className={inputClass}
                      value={shownRetDep}
                      onChange={(e) => setReturnTimeDep(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600">
                      Time of arrival at HQ
                    </span>
                    <input
                      type="time"
                      className={inputClass}
                      value={shownRetArr}
                      onChange={(e) => setReturnTimeArr(e.target.value)}
                    />
                  </label>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {AUTO_TIMINGS
                    ? "Edited times are printed verbatim in the Diary and TA Journal exports."
                    : "These times are printed verbatim in the Diary and TA Journal exports."}
                </p>
                <button
                  type="button"
                  onClick={startSingleRowEdit}
                  className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Edit the rows
                </button>
              </div>
            </Field>
          )}
          {!editExportRows && (
            <Field label="Travel Details" as="div">
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <TravelLeg
                  title="On-board journey (HQ → station)"
                  mode={travelMode}
                  setMode={setTravelMode}
                  trainNo={travelTrainNo}
                  setTrainNo={setTravelTrainNo}
                />
                <TravelLeg
                  title="Return journey (station → HQ)"
                  mode={returnMode}
                  setMode={setReturnMode}
                  trainNo={returnTrainNo}
                  setTrainNo={setReturnTrainNo}
                />
                <p className="text-xs text-slate-500">
                  By Road is selected by default. Choose By Train to enter the train number — both are printed
                  in the Diary and TA Journal exports.
                </p>
              </div>
            </Field>
          )}
        </>
      )}

      {/* PCDO — one card per station (works, disconnections, counters) */}
      <div className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={pcdoOpen}
            onChange={(e) => {
              const on = e.target.checked;
              setPcdoOpen(on);
              if (on && pcdoCards.length === 0) addPcdoCard(resolvedStation?.id ?? null);
            }}
            className="h-4 w-4 accent-indigo-600"
          />
          <span className="text-sm font-semibold text-indigo-900">PCDO</span>
        </label>
        <p className="mt-1 text-xs text-indigo-700/80">
          Tick to report special work, disconnections and counter resets in the PCDO return
          (26th of last month → 25th of this month). Add one card per station.
        </p>

        {pcdoOpen && (
          <div className="mt-3 space-y-3">
            {pcdoCards.map((card, i) => {
              const discTotal =
                (Number(card.discSpecialWork) || 0) +
                (Number(card.discFailure) || 0) +
                (Number(card.discMaintenance) || 0) +
                (Number(card.discNotPermitted) || 0);
              const counterTotal = card.counterResets.reduce(
                (n, r) => n + (Number(r.failures) || 0) + (Number(r.testing) || 0),
                0
              );
              const stationLabel = card.stationId
                ? stations.find((x) => x.id === card.stationId)?.name
                : null;
              return (
                <div key={i} className="rounded-lg border border-indigo-200 bg-surface p-2.5">
                  <div className="mb-2 flex items-end gap-2">
                    <label className="block min-w-0 flex-1">
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        Station{" "}
                        <span className="font-normal text-slate-400">
                          {pcdoCards.length > 1 ? `(entry ${i + 1})` : "(defaults to the movement station)"}
                        </span>
                      </span>
                      <select
                        className={inputClass}
                        value={card.stationId ?? ""}
                        onChange={(e) =>
                          patchPcdoCard(i, { stationId: e.target.value ? Number(e.target.value) : null })
                        }
                      >
                        <option value="">— Select station —</option>
                        {stations.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {pcdoCards.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePcdoCard(i)}
                        className="mb-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-red-200 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {!card.stationId && (
                    <p className="mb-2 text-xs text-amber-600">
                      Pick a station so this entry is grouped correctly in the PCDO export.
                    </p>
                  )}

                  <span className="mb-1 block text-xs font-medium text-slate-700">Special work</span>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {DEPARTMENTS.map((d) => {
                      const on = card.works.some((w) => w.department === d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleCardDept(i, d)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            on ? "bg-indigo-600 text-white" : "bg-surface text-slate-600 ring-1 ring-slate-300"
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                  {card.works.map((w) => (
                    <label key={w.department || "__legacy"} className="mb-2 block">
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        {w.department ? (
                          <>
                            <span
                              className="mr-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                              style={{ backgroundColor: DEPARTMENT_COLORS[w.department] }}
                            >
                              {w.department}
                            </span>
                            Special Work Details
                          </>
                        ) : (
                          "Special Work Details"
                        )}
                      </span>
                      <textarea
                        className={inputClass}
                        rows={3}
                        value={w.work}
                        placeholder={`Describe the ${w.department ? w.department.toLowerCase() : "special"} work carried out…`}
                        onChange={(e) => setCardWork(i, w.department, e.target.value)}
                      />
                    </label>
                  ))}

                  <span className="mb-1 block text-xs font-medium text-amber-900">Disconnections given</span>
                  <div className="mb-1 grid grid-cols-2 gap-2">
                    {(
                      [
                        ["discSpecialWork", "Special Work"],
                        ["discFailure", "Failure"],
                        ["discMaintenance", "Maintenance"],
                        ["discNotPermitted", "Not Permitted"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="block">
                        <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
                        <input
                          type="number"
                          min="0"
                          className={inputClass}
                          value={card[key]}
                          onChange={(e) => patchPcdoCard(i, { [key]: Number(e.target.value) || 0 })}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="mb-2 text-xs font-semibold text-amber-900">
                    Total disconnections: {discTotal}
                  </p>

                  <span className="mb-1 block text-xs font-medium text-teal-900">Counter resets</span>
                  {card.counterResets.map((r, ci) => {
                    const isSection = r.equipment !== "MSDAC";
                    const fromId = r.stationId ?? card.stationId;
                    return (
                      <div key={ci} className="mb-2 rounded-lg border border-teal-200 bg-teal-50/40 p-2.5">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="block min-w-[11rem] flex-1">
                            <span className="mb-1 block text-xs font-medium text-slate-700">Equipment</span>
                            <select
                              className={inputClass}
                              value={r.equipment}
                              onChange={(e) =>
                                patchCardCounter(i, ci, {
                                  equipment: e.target.value as CounterReset["equipment"],
                                  stationId: e.target.value === "MSDAC" ? null : r.stationId,
                                  nextStationId: e.target.value === "MSDAC" ? null : r.nextStationId,
                                })
                              }
                            >
                              {COUNTER_EQUIPMENT.map((eq) => (
                                <option key={eq} value={eq}>
                                  {eq}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block w-24">
                            <span className="mb-1 block text-xs font-medium text-slate-700">Failures</span>
                            <input
                              type="number"
                              min="0"
                              className={inputClass}
                              value={r.failures}
                              onChange={(e) =>
                                patchCardCounter(i, ci, { failures: Number(e.target.value) || 0 })
                              }
                            />
                          </label>
                          <label className="block w-24">
                            <span className="mb-1 block text-xs font-medium text-slate-700">Testing</span>
                            <input
                              type="number"
                              min="0"
                              className={inputClass}
                              value={r.testing}
                              onChange={(e) =>
                                patchCardCounter(i, ci, { testing: Number(e.target.value) || 0 })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => removeCardCounter(i, ci)}
                            className="mb-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-red-200 text-sm font-semibold text-red-600 hover:bg-red-50"
                          >
                            ×
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">
                          {isSection ? (
                            <>
                              Between{" "}
                              <strong className="text-slate-800">{stationLabel || "this station"}</strong>{" "}
                              and the next station:
                            </>
                          ) : (
                            <>
                              Counter at{" "}
                              <strong className="text-slate-800">{stationLabel || "this station"}</strong>
                            </>
                          )}
                        </p>
                        {isSection && (
                          <label className="mt-1.5 block">
                            <span className="mb-1 block text-xs font-medium text-slate-700">
                              Next station{" "}
                              <span className="font-normal text-slate-400">(far end of the section)</span>
                            </span>
                            <select
                              className={inputClass}
                              value={r.nextStationId ?? ""}
                              onChange={(e) =>
                                patchCardCounter(i, ci, {
                                  nextStationId: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                            >
                              <option value="">— Select next station —</option>
                              {stations
                                .filter((s) => s.id !== fromId)
                                .map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                            </select>
                            {!r.nextStationId && (
                              <span className="mt-1 block text-xs text-amber-600">
                                Select the next station so this counter reset is grouped correctly in the
                                PCDO export.
                              </span>
                            )}
                          </label>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => addCardCounter(i)}
                      className="rounded-lg border border-teal-600 px-3 py-1.5 text-sm font-semibold text-teal-700 hover:bg-teal-50"
                    >
                      + Add counter reset
                    </button>
                    <p className="text-xs font-semibold text-teal-900">Total resets: {counterTotal}</p>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => addPcdoCard(null)}
              className="rounded-lg border border-indigo-600 px-3 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              + Add station
            </button>
          </div>
        )}
      </div>


      <Field label="Tags" as="div">
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              color={t.color}
              active={tagIds.includes(t.id)}
              onClick={() => {
                if (tagIds.includes(t.id)) {
                  setTagIds((prev) => prev.filter((x) => x !== t.id));
                  setTagSides((prev) => {
                    const next = { ...prev };
                    delete next[t.id];
                    return next;
                  });
                } else {
                  setTagIds((prev) => [...prev, t.id]);
                }
              }}
            />
          ))}
        </div>
        {tagIds.length > 0 && needsSideTags.length > 0 && (
          <div className="mt-2 space-y-3">
            {needsSideTags
              .filter((t) => tagIds.includes(t.id))
              .map((t) => (
                <div key={t.id}>
                  <TowardsSidePicker
                    label={`${t.name} — towards which side?`}
                    stations={stations}
                    taggedStationId={taggedStationId}
                    savedSides={taggedSavedSides}
                    value={tagSides[t.id] ? tagSides[t.id] : null}
                    isBoth={tagSides[t.id] === 0}
                    onPick={(id, both) =>
                      setTagSides((prev) => ({
                        ...prev,
                        [t.id]: both ? 0 : id ?? 0,
                      }))
                    }
                    onStationSidesChange={setStationSides}
                  />
                  {tagSides[t.id] == null && (
                    <span className="mt-1 block text-xs text-amber-600">
                      Select the side this work was done towards.
                    </span>
                  )}
                </div>
              ))}
          </div>
        )}
      </Field>
      {inspectionKind && (
        <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50/70 p-3">
          <p className="text-sm font-semibold text-sky-900">
            {INSPECTION_RULES[inspectionKind].label}
          </p>
          <p className="mt-1 text-xs text-sky-800">
            Done at{" "}
            <strong className={taggedStationId ? "" : "text-amber-600"}>
              {taggedStationId
                ? stations.find((x) => x.id === taggedStationId)?.name
                : movement || "no station selected above"}
            </strong>
            {chainStations.length <= 1 ? " — taken from this log entry." : ""}
          </p>
          {inspectionKind !== "footplate" && chainStations.length > 1 && (
            <label className="mt-2 block">
              <span className="mb-1 block text-xs font-medium text-slate-700">
                Applies at which station?
              </span>
              <select
                className={inputClass}
                value={taggedStationId ?? ""}
                onChange={(e) =>
                  setInspectionStationOverride(e.target.value ? Number(e.target.value) : null)
                }
              >
                {chainStations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {inspectionKind !== "footplate" && (
            <div className="mt-2">
              <TowardsSidePicker
                label="Towards which side?"
                stations={stations}
                taggedStationId={taggedStationId}
                savedSides={taggedSavedSides}
                value={inspectionTowardsId}
                isBoth={inspectionSide === "Both"}
                onPick={(id, both) => {
                  setInspectionTowardsId(id);
                  setInspectionSide(both ? "Both" : "");
                }}
                onStationSidesChange={setStationSides}
              />
            </div>
          )}

          {inspectionKind === "monthly" && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white/80 p-2.5">
              <p className="mb-2 text-xs font-semibold text-slate-700">
                Certificate (Form S&amp;T./IC.3.3) columns
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Time spent</span>
                  <select
                    className={`${inputClass} py-1.5 text-sm`}
                    value={certHours}
                    onChange={(e) => setCertHours(e.target.value)}
                  >
                    <option value="">—</option>
                    {HOURS_BANDS.map((hb) => (
                      <option key={hb} value={hb}>{hb}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Condition</span>
                  <select
                    className={`${inputClass} py-1.5 text-sm`}
                    value={certCondition}
                    onChange={(e) => setCertCondition(e.target.value as GearCondition)}
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-2 block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">Gear type covered</span>
                <input
                  className={`${inputClass} py-1.5 text-sm`}
                  value={certGear}
                  onChange={(e) => setCertGear(e.target.value)}
                />
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Repairs required <span className="text-slate-400">(blank prints —)</span>
                </span>
                <input
                  className={`${inputClass} py-1.5 text-sm`}
                  value={certRepairsReq}
                  placeholder="----"
                  onChange={(e) => setCertRepairsReq(e.target.value)}
                />
              </label>
            </div>
          )}

          {PERIODIC_KINDS.includes(inspectionKind) && (
            <label className="mt-2 block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Periodicity</span>
              <div className="flex gap-2">
                {KIND_PERIODICITIES[inspectionKind as "joint" | "footplate"].map((pd) => (
                  <button
                    key={pd}
                    type="button"
                    onClick={() => setPeriodicity(pd)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium capitalize ${
                      periodicity === pd
                        ? "border-sky-600 bg-sky-50 text-sky-800"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    {pd}
                  </button>
                ))}
              </div>
            </label>
          )}

          {inspectionKind === "footplate" && movementKind === "footplate" && (
            <p className="mt-2 text-xs text-sky-800">
              The Day/Night shift, direction and train details are captured in the{" "}
              <strong>Footplate Journey</strong> section above.
            </p>
          )}

          {inspectionKind === "footplate" && movementKind !== "footplate" && (
            <>
              <label className="mt-2 block">
                <span className="mb-1 block text-xs font-medium text-slate-700">
                  Day or Night? <span className="font-normal text-slate-400">(select both if applicable)</span>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFpDay((v) => !v)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                      fpDay
                        ? "border-cyan-600 bg-cyan-50 text-cyan-800"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    ☀ Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setFpNight((v) => !v)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                      fpNight
                        ? "border-cyan-600 bg-cyan-50 text-cyan-800"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    🌙 Night
                  </button>
                </div>
              </label>

              {!fpDay && !fpNight && (
                <span className="mt-1 block text-xs text-amber-600">
                  Select Day and/or Night — you can record both in one entry.
                </span>
              )}

              {fpDay && (
                <ShiftDetails
                  label="☀ Day"
                  direction={fpDayDir}
                  setDirection={setFpDayDir}
                  up={shownFpDayUp}
                  setUp={setFpDayUp}
                  down={shownFpDayDn}
                  setDown={setFpDayDn}
                />
              )}
              {fpNight && (
                <ShiftDetails
                  label="🌙 Night"
                  direction={fpNightDir}
                  setDirection={setFpNightDir}
                  up={shownFpNightUp}
                  setUp={setFpNightUp}
                  down={shownFpNightDn}
                  setDown={setFpNightDn}
                />
              )}
            </>
          )}

          {/* Below the footplate journey details when a footplate ride is in
              the movement chain; here only for station entries that record a
              footplate inspection tag with Day / Night shifts above. */}
          {!hasFootplateInChain && (fpDay || fpNight) && (
              <ObsSheetsEditor
                dayActive={fpDay}
                nightActive={fpNight}
                day={obsDay}
                setDay={setObsDay}
                night={obsNight}
                setNight={setObsNight}
                stations={stations}
                journeys={obsJourneys}
                journeyForms={obsJourneyForms}
                setJourneyForm={(key, form) =>
                  setObsJourneyForms((prev) => ({ ...prev, [key]: form }))
                }
              />
            )}

          {inspectionKind === "joint" && (
            <label className="mt-2 block">
              <span className="mb-1 block text-xs font-medium text-slate-700">
                Joint inspection done with
              </span>
              <select
                className={inputClass}
                value={jointDept}
                onChange={(e) => setJointDept(e.target.value)}
              >
                <option value="">— Select department —</option>
                {JOINT_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              {!jointDept && (
                <span className="mt-1 block text-xs text-amber-600">
                  Select the department this joint inspection was carried out with.
                </span>
              )}
            </label>
          )}

          {inspectionKind === "footplate" ? (
            movementKind === "footplate" ? (
              firstBoarding && firstOtherEnd && firstBoarding.id !== firstOtherEnd.id && firstRide && (firstRide.fpDay || firstRide.fpNight) ? (
                <p className="mt-1.5 text-xs text-sky-800">
                  <strong>
                    {[firstRide.fpDay ? "Day" : "", firstRide.fpNight ? "Night" : ""].filter(Boolean).join(" + ")}
                  </strong>{" "}
                  footplate {firstBoarding.name} → {firstOtherEnd.name} · {periodicity} cycle — next due{" "}
                  <strong>{addDays(logDate, intervalFor(inspectionKind, periodicity))}</strong>.
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-amber-600">
                  Complete the Footplate Journey above (boarding & other end, direction, Day/Night).
                </p>
              )
            ) : resolvedStation && (fpDay || fpNight) ? (
              <p className="mt-1.5 text-xs text-sky-800">
                <strong>
                  {[fpDay ? "Day" : "", fpNight ? "Night" : ""].filter(Boolean).join(" + ")}
                </strong>{" "}
                footplate at <strong>{resolvedStation.name}</strong> · {periodicity} cycle — next due{" "}
                <strong>{addDays(logDate, intervalFor(inspectionKind, periodicity))}</strong>.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-amber-600">
                Select the station above, then Day and/or Night.
              </p>
            )
          ) : taggedStationId && (inspectionSide === "Both" || inspectionTowardsId) ? (
            <p className="mt-1.5 text-xs text-sky-800">
              At <strong>{stations.find((x) => x.id === taggedStationId)?.name}</strong> towards{" "}
              <strong>
                {inspectionSide === "Both"
                  ? "Both sides"
                  : `${stations.find((x) => x.id === inspectionTowardsId)?.name} side`}
              </strong>
              {inspectionKind === "joint" && jointDept ? ` with ${jointDept}` : ""} · recurs every{" "}
              {kindIntervalDays} days — next due{" "}
              <strong>{addDays(logDate, kindIntervalDays)}</strong>.
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-amber-600">
              Select the station and the side here so this inspection is tracked.
            </p>
          )}
        </div>
      )}

      <AttachmentField value={attachments} onChange={setAttachments} />
      <div className="mt-4 flex justify-end">
        {error && <p className="mr-3 text-sm font-medium text-red-600">{error}</p>}
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save Log"}</PrimaryButton>
      </div>
    </Modal>
  );
}

export function DeficiencyForm({
  open,
  onClose,
  existing,
  defaultStationId,
}: {
  open: boolean;
  onClose: () => void;
  existing?: DeficiencyTask | null;
  /** Suggested "Affected Station", e.g. the station of the most recent daily
   * log entry; the user can still change it. Ignored when `existing` is set. */
  defaultStationId?: number | null;
}) {
  const { stations, staff, deficiencies, refresh, autoSync } = useData();
  const [department, setDepartment] = useState(existing?.department ?? "Signalling");
  const [stationId, setStationId] = useState<number | null>(existing?.stationId ?? defaultStationId ?? null);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  // `priority` is what the row will carry; `basePriority` is what the user
  // last chose manually. Repeating a deficiency raises the floor on top of
  // the base (never weakens it) — see escalatedPriority().
  const [priority, setPriority] = useState<Priority>((existing?.priority as Priority | undefined) ?? "Normal");
  const [basePriority, setBasePriority] = useState<Priority>((existing?.priority as Priority | undefined) ?? "Normal");
  // How many later rounds this same deficiency has been recorded in again.
  const [repeatCount, setRepeatCount] = useState(existing?.repeatCount ?? 0);
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const [attachments, setAttachments] = useState<Attachment[]>(existing?.attachments ?? []);
  const [saving, setSaving] = useState(false);

  const mappedStaff = staff.find((s) => stationId != null && s.stationIds.includes(stationId));

  // Earlier entries (excluding the one being edited), most recent first.
  const earlierDefs = deficiencies.filter((d) => d.id !== existing?.id);
  const suggestedTitles = titleSuggestions(title.trim(), earlierDefs.map((d) => d.title));

  /** Record-again counter change: priority follows the repeat floor. */
  const setRepeats = (n: number) => {
    const v = Math.max(0, n);
    setRepeatCount(v);
    setPriority(escalatedPriority(basePriority, v));
  };

  /** Picked an earlier title: copy it in and count one more repeat of it. */
  const pickEarlier = (t: string) => {
    const prev = earlierDefs.find((d) => d.title === t);
    setTitle(t);
    const next = (prev?.repeatCount ?? 0) + 1;
    const p = (prev?.priority as Priority | undefined) ?? "Normal";
    setBasePriority(p);
    setRepeatCount(next);
    setPriority(escalatedPriority(p, next));
  };

  async function save() {
    setSaving(true);
    const payload = {
      id: existing?.id,
      department,
      stationId,
      title,
      description,
      priority,
      repeatCount,
      dueDate: dueDate || null,
      attachments,
    };
    if (existing) await api.deficiencies.update(payload);
    else await api.deficiencies.create(payload);
    void autoSync();
    await refresh();
    setSaving(false);
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={existing ? "Edit Deficiency Task" : "Add Deficiency Task"} wide>
      <Field label="Deficiency Department">
        <select className={inputClass} value={department} onChange={(e) => setDepartment(e.target.value)}>
          {DEPARTMENTS.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </Field>
      <Field label="Affected Station">
        <select
          className={inputClass}
          value={stationId ?? ""}
          onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">— Select station —</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {stationId && (
        <p className="-mt-1 mb-3 text-xs text-emerald-700">
          {mappedStaff ? `Routed to: ${mappedStaff.name} (${mappedStaff.designation ?? "staff"})` : "No staff mapped to this station"}
        </p>
      )}
      <Field label="Task Title">
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      {suggestedTitles.length > 0 && (
        <div className="-mt-2 mb-2 overflow-hidden rounded-xl border border-blue-200 bg-blue-50/60">
          <p className="px-2.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-blue-800">
            Entered earlier — tap to record this one again
          </p>
          {suggestedTitles.map((t) => {
            const prev = earlierDefs.find((d) => d.title === t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => pickEarlier(t)}
                className="block w-full px-2.5 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-100 active:bg-blue-100"
              >
                <span className="font-medium">{t}</span>
                <span className="ml-1.5 text-xs text-slate-500">
                  {prev && <>· {stations.find((s) => s.id === prev.stationId)?.name ?? "—"}</>}
                  {prev?.repeatCount ? ` · ×${prev.repeatCount}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <Field label="Description">
        <textarea className={inputClass} rows={3} value={description ?? ""} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Recorded Again">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRepeats(repeatCount - 1)}
            className="h-9 w-9 flex-shrink-0 rounded-lg border border-slate-300 text-lg leading-none text-slate-600 active:scale-95"
            aria-label="One repeat fewer"
          >
            −
          </button>
          <span className={`w-10 text-center text-sm font-semibold ${repeatCount > 0 ? "text-amber-700" : "text-slate-500"}`}>
            {repeatCount === 0 ? "New" : `×${repeatCount}`}
          </span>
          <button
            type="button"
            onClick={() => setRepeats(repeatCount + 1)}
            className="h-9 w-9 flex-shrink-0 rounded-lg border border-amber-400 bg-amber-50 text-lg leading-none text-amber-700 active:scale-95"
            aria-label="One repeat more"
          >
            +
          </button>
          <span className="text-xs leading-snug text-slate-500">
            Same deficiency again in a later round? {REPEAT_NORMAL_FLOOR}+ repeats mean at least Normal,{" "}
            {REPEAT_URGENT_FLOOR}+ mean Urgent.
          </span>
        </div>
      </Field>
      <Field label="Priority">
        <div className="flex gap-2">
          {PRIORITIES.map((p) => (
            <button
              key={p}
              onClick={() => {
                setPriority(p);
                setBasePriority(p);
              }}
              className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                priority === p ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"
              }`}
            >
              {p}{p === priority ? repeatBadge(repeatCount) : ""}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Due Date">
        <input type="date" className={inputClass} value={dueDate ?? ""} onChange={(e) => setDueDate(e.target.value)} />
      </Field>
      <AttachmentField value={attachments} onChange={setAttachments} />
      <div className="mt-4 flex justify-end">
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save Task"}</PrimaryButton>
      </div>
    </Modal>
  );
}

export function PlannedWorkForm({
  open,
  onClose,
  existing,
  convertFrom,
}: {
  open: boolean;
  onClose: () => void;
  existing?: PlannedWork | null;
  /** When set, the form starts pre-filled from a deficiency and converts it
   * into a planned work. The deficiency is set to Planned (not Completed) so
   * it only counts as a completed deficiency once the planned work is done. */
  convertFrom?: DeficiencyTask | null;
}) {
  const { stations, refresh, currentUser, autoSync } = useData();
  const [title, setTitle] = useState(existing?.title ?? convertFrom?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? convertFrom?.description ?? "");
  const [plannedDate, setPlannedDate] = useState(
    existing?.plannedDate ?? convertFrom?.dueDate ?? toISODate(new Date())
  );
  const [stationId, setStationId] = useState<number | null>(
    existing?.stationId ?? convertFrom?.stationId ?? null
  );
  const [department, setDepartment] = useState(
    existing?.department ?? convertFrom?.department ?? "Signalling"
  );
  const [materialRemarks, setMaterialRemarks] = useState(existing?.materialRemarks ?? "");
  const [attachments, setAttachments] = useState<Attachment[]>(existing?.attachments ?? []);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const payload = {
      id: existing?.id,
      title,
      description,
      plannedDate,
      stationId,
      convertFromId: existing?.convertFromId ?? convertFrom?.id ?? null,
      department,
      materialRemarks,
      attachments,
      ownerStaffId: existing?.ownerStaffId ?? currentUser?.id ?? null,
    };
    if (existing) await api.planned.update(payload);
    else await api.planned.create(payload);
    // Converting: the deficiency it came from is only Planned until its
    // planned work is actually completed, so it neither stays pending nor
    // counts as a completed deficiency yet.
    if (convertFrom && !existing) {
      await api.deficiencies.update({ id: convertFrom.id, status: "Planned" });
    }
    void autoSync();
    await refresh();
    setSaving(false);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={convertFrom ? "Convert Deficiency to Planned Work" : existing ? "Edit Planned Work" : "Add Future Planned Work"}
      wide
    >
      {convertFrom && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Converting the deficiency “{convertFrom.title}” — saving moves it to
          your planned works. It will be counted as a completed deficiency only
          when this planned work is completed.
        </div>
      )}
      <Field label="Work Title">
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Description">
        <textarea className={inputClass} rows={3} value={description ?? ""} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Planned Date">
        <input type="date" className={inputClass} value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} />
        <span className="mt-1 block text-xs text-slate-500">
          A reminder alert triggers automatically 3 days before this date.
        </span>
      </Field>
      <Field label="Associated Station (optional)">
        <select
          className={inputClass}
          value={stationId ?? ""}
          onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">— None —</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Department">
        <select className={inputClass} value={department} onChange={(e) => setDepartment(e.target.value)}>
          {DEPARTMENTS.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </Field>
      <Field label="Required Material / Remarks">
        <textarea
          className={inputClass}
          rows={2}
          value={materialRemarks ?? ""}
          onChange={(e) => setMaterialRemarks(e.target.value)}
        />
      </Field>
      <AttachmentField value={attachments} onChange={setAttachments} />
      <div className="mt-4 flex justify-end">
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save Work"}</PrimaryButton>
      </div>
    </Modal>
  );
}

function TrainDetails({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FootplateJourneyTrain;
  onChange: (v: FootplateJourneyTrain) => void;
}) {
  const set = (k: keyof FootplateJourneyTrain) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...value, [k]: e.target.value });
  const cls =
    "w-full rounded-md border border-slate-300 bg-surface px-2 py-1.5 text-sm outline-none focus:border-cyan-500";
  return (
    <div className="mt-2 rounded-lg border border-cyan-200 bg-surface p-2.5">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-cyan-800">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">Train No.</span>
          <input className={cls} value={value.trainNo} onChange={set("trainNo")} />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">Engine No.</span>
          <input className={cls} value={value.engineNo} onChange={set("engineNo")} />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">LP Name</span>
          <input className={cls} value={value.lpName} onChange={set("lpName")} />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">ALP Name</span>
          <input className={cls} value={value.alpName} onChange={set("alpName")} />
        </label>
        <label className="col-span-2 block">
          <span className="mb-0.5 block text-[11px] text-slate-600">TMR Name</span>
          <input className={cls} value={value.tmrName} onChange={set("tmrName")} />
        </label>
        <label className="col-span-2 block">
          <span className="mb-0.5 block text-[11px] text-slate-600">
            Remarks <span className="font-normal text-slate-400">(deficiency, if any)</span>
          </span>
          <input className={cls} value={value.remarks} onChange={set("remarks")} />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">Time of boarding</span>
          <input
            type="time"
            className={cls}
            value={value.depTime}
            onChange={set("depTime")}
          />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[11px] text-slate-600">Time of alighting</span>
          <input
            type="time"
            className={cls}
            value={value.arrTime}
            onChange={set("arrTime")}
          />
        </label>
      </div>
    </div>
  );
}

function FootplateRidePanel({
  index,
  total,
  ride,
  stations,
  onChange,
  shownDayUp,
  shownDayDn,
  shownNightUp,
  shownNightDn,
  periodicity,
  setPeriodicity,
  showPeriodicity,
  logDate,
  boardingName,
  otherEndName,
}: {
  index: number;
  total: number;
  ride: FpRideDraft;
  stations: { id: number; name: string }[];
  onChange: (patch: Partial<FpRideDraft>) => void;
  shownDayUp: FootplateJourneyTrain;
  shownDayDn: FootplateJourneyTrain;
  shownNightUp: FootplateJourneyTrain;
  shownNightDn: FootplateJourneyTrain;
  periodicity: string;
  setPeriodicity: (v: string) => void;
  showPeriodicity: boolean;
  logDate: string;
  boardingName?: string;
  otherEndName?: string;
}) {
  const title = total > 1 ? `Footplate Journey ${index + 1}` : "Footplate Journey";
  return (
    <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 p-3">
      <p className="text-sm font-semibold text-cyan-900">{title}</p>
      <p className="mt-1 text-xs text-cyan-800">
        Boarding station, other end, and Day / Night trains for this Footplate stop.
        Each Footplate in the chain has its own details and its own export legs.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">
            Boarding station <span className="font-normal text-slate-400">(from HQ)</span>
          </span>
          <select
            className={inputClass}
            value={ride.boardingId ?? ""}
            onChange={(e) => onChange({ boardingId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">— Select boarding station —</option>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">
            Other end station <span className="font-normal text-slate-400">(far end)</span>
          </span>
          <select
            className={inputClass}
            value={ride.otherEndId ?? ""}
            onChange={(e) => onChange({ otherEndId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">— Select other end —</option>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {ride.boardingId != null && ride.boardingId === ride.otherEndId && (
        <p className="mt-1 text-xs text-amber-600">
          Boarding and other end must be different stations.
        </p>
      )}
      <p className="mt-2 text-xs text-cyan-800">
        For each shift you select below, pick the direction (Up / Down / Both) and enter the train
        details — Train No, Engine No, LP, ALP, TMR and Remarks (deficiency noted while on the engine).
      </p>
      <span className="mb-1 mt-2 block text-xs font-medium text-slate-700">
        Day or Night? <span className="font-normal text-slate-400">(select both if applicable)</span>
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange({ fpDay: !ride.fpDay })}
          className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
            ride.fpDay ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-300 text-slate-600"
          }`}
        >
          Day
        </button>
        <button
          type="button"
          onClick={() => onChange({ fpNight: !ride.fpNight })}
          className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
            ride.fpNight ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-300 text-slate-600"
          }`}
        >
          Night
        </button>
      </div>
      {!ride.fpDay && !ride.fpNight && (
        <p className="mt-1 text-xs text-amber-600">Select Day and/or Night.</p>
      )}
      {ride.fpDay && (
        <ShiftDetails
          label="Day"
          direction={ride.fpDayDir}
          setDirection={(v) => onChange({ fpDayDir: v })}
          up={shownDayUp}
          setUp={(v) => onChange({ fpDayUp: v })}
          down={shownDayDn}
          setDown={(v) => onChange({ fpDayDn: v })}
        />
      )}
      {ride.fpNight && (
        <ShiftDetails
          label="Night"
          direction={ride.fpNightDir}
          setDirection={(v) => onChange({ fpNightDir: v })}
          up={shownNightUp}
          setUp={(v) => onChange({ fpNightUp: v })}
          down={shownNightDn}
          setDown={(v) => onChange({ fpNightDn: v })}
        />
      )}
      {draftHasBothDirections(ride) && boardingName && otherEndName && ride.boardingId !== ride.otherEndId && (
        <UpWayPicker
          boardingName={boardingName}
          otherEndName={otherEndName}
          upFromBoarding={ride.upFromBoarding}
          onChange={(v) => onChange({ upFromBoarding: v })}
        />
      )}
      {showPeriodicity && (
        <label className="mt-2 block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Periodicity</span>
          <div className="flex gap-2">
            {PERIODICITIES.map((pd) => (
              <button
                key={pd}
                type="button"
                onClick={() => setPeriodicity(pd)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium capitalize ${
                  periodicity === pd
                    ? "border-cyan-600 bg-cyan-50 text-cyan-800"
                    : "border-slate-300 text-slate-600"
                }`}
              >
                {pd}
              </button>
            ))}
          </div>
        </label>
      )}
      {boardingName &&
        otherEndName &&
        ride.boardingId !== ride.otherEndId &&
        (ride.fpDay || ride.fpNight) && (
          <p className="mt-1.5 text-xs text-cyan-800">
            <strong>
              {[ride.fpDay ? "Day" : "", ride.fpNight ? "Night" : ""].filter(Boolean).join(" + ")}
            </strong>{" "}
            footplate {boardingName} → {otherEndName}
            {showPeriodicity ? (
              <>
                {" "}
                · {periodicity} cycle — next due{" "}
                <strong>{addDays(logDate, intervalFor("footplate", periodicity))}</strong>
              </>
            ) : null}
            .
          </p>
        )}
    </div>
  );
}

function ShiftDetails({
  label,
  direction,
  setDirection,
  up,
  setUp,
  down,
  setDown,
}: {
  label: string;
  direction: string;
  setDirection: (v: string) => void;
  up: FootplateJourneyTrain;
  setUp: (v: FootplateJourneyTrain) => void;
  down: FootplateJourneyTrain;
  setDown: (v: FootplateJourneyTrain) => void;
}) {
  return (
    <div className="mt-2 rounded-lg border border-cyan-200 bg-surface p-2.5">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-cyan-800">{label}</p>
      <span className="mb-1 block text-[11px] text-slate-600">Direction</span>
      <div className="flex gap-2">
        {FOOTPLATE_DIRECTIONS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDirection(d)}
            className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              direction === d
                ? "border-cyan-600 bg-cyan-50 text-cyan-800"
                : "border-slate-300 text-slate-600"
            }`}
          >
            {d}
          </button>
        ))}
      </div>
      {direction === "Up" && <TrainDetails label={`${label} Up Train`} value={up} onChange={setUp} />}
      {direction === "Down" && <TrainDetails label={`${label} Down Train`} value={down} onChange={setDown} />}
      {direction === "Both" && (
        <>
          <TrainDetails label={`${label} Up Train`} value={up} onChange={setUp} />
          <TrainDetails label={`${label} Down Train`} value={down} onChange={setDown} />
        </>
      )}
    </div>
  );
}

function UpWayPicker({
  boardingName,
  otherEndName,
  upFromBoarding,
  onChange,
}: {
  boardingName: string;
  otherEndName: string;
  upFromBoarding: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="mt-2">
      <span className="mb-1 block text-xs font-medium text-slate-700">
        Which way is Up? <span className="font-normal text-slate-400">(Down is the opposite)</span>
      </span>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`rounded-lg border px-3 py-2 text-left text-sm font-medium ${
            upFromBoarding ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-300 text-slate-600"
          }`}
        >
          Up: {boardingName} → {otherEndName}
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`rounded-lg border px-3 py-2 text-left text-sm font-medium ${
            !upFromBoarding ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-300 text-slate-600"
          }`}
        >
          Up: {otherEndName} → {boardingName}
        </button>
      </div>
    </div>
  );
}

/* ── Annexure 3-A2 foot plate observation editors ─────────────────────── */

type ObsListItem = { key: string; code: string; label: string; def: string };

function ObsChecklist({
  title,
  items,
  values,
  onChange,
}: {
  title: string;
  items: ObsListItem[];
  values: Record<string, string>;
  onChange: (key: string, v: string) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</p>
      <div className="space-y-1">
        {items.map((it) => (
          <label key={it.key} className="flex items-center gap-2">
            <span className="w-44 flex-shrink-0 text-[11px] leading-tight text-slate-600">
              {it.code} {it.label}
            </span>
            <input
              className={`${inputClass} py-1 text-xs`}
              value={values[it.key] ?? ""}
              onChange={(e) => onChange(it.key, e.target.value)}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

// OBS_VIS_OPTIONS / OBS_LED_OPTIONS live in certificate.ts next to the print
// builder — the selects and the printed √ ticks must use the same spellings.

function ObsMatrixEditor({
  value,
  onChange,
  stations,
  direction = "",
}: {
  value: ObsMatrixStation[];
  onChange: (v: ObsMatrixStation[]) => void;
  stations: Station[];
  /** Travel direction of the current sheet — picks each station's UP or DOWN
   *  signal list for the lamp rows. Empty falls back to UP, then DOWN. */
  direction?: "Up" | "Down" | "";
}) {
  const remaining = stations.filter((s) => !value.some((m) => m.stationId === s.id));
  const addStation = (idStr: string, via: boolean) => {
    if (!idStr) return;
    const s = stations.find((x) => x.id === Number(idStr));
    if (!s) return;
    // Rows print in array order — first added is left-most in the exported
    // grid. Each row snapshots BOTH directions' signal names so the sheet's
    // own direction picks its columns. Regular stations get grade dropdowns;
    // via stations only discs.
    const signalsUp = stationSignals(s, "Up");
    const signalsDown = stationSignals(s, "Down");
    onChange([
      ...value,
      via
        ? { stationId: s.id, stationName: s.name, signalsUp, signalsDown, lamps: {}, visibility: "", led: "", interference: false, via: true }
        : { stationId: s.id, stationName: s.name, signalsUp, signalsDown, lamps: {}, visibility: "Good", led: "Very Good", interference: false },
    ]);
  };
  const patch = (i: number, p: Partial<ObsMatrixStation>) =>
    onChange(value.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const toggleLamp = (i: number, slot: MatrixSlot, lamp: string) =>
    patch(i, {
      lamps: {
        ...value[i].lamps,
        [slot]: value[i].lamps[slot]?.includes(lamp)
          ? value[i].lamps[slot]!.filter((l) => l !== lamp)
          : [...(value[i].lamps[slot] ?? []), lamp],
      },
    });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-xs font-bold uppercase tracking-wide text-slate-500">
          Station visibility matrix
        </p>
        <select
          className={`${inputClass} w-40 py-1 text-xs`}
          value=""
          onChange={(e) => addStation(e.target.value, false)}
        >
          <option value="">+ Add station</option>
          {remaining.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      {value.length === 0 && (
        <p className="text-[11px] text-slate-400">
          Add the stations of the run in order — they print left to right
          exactly as listed here. Tap the lamp buttons (YY/G/Y/R) to record
          which aspects showed each colour — they print as √ ticks.
        </p>
      )}
      {value.map((st, i) => (
        <div key={`${st.stationId}-${i}`} className="rounded-lg border border-slate-200 p-2">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-800">
              {st.stationName}
              {st.via && <span className="ml-1.5 text-[10px] font-normal text-slate-400">via · discs only</span>}
            </p>
            <button
              type="button"
              className="text-[11px] font-medium text-red-500"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
          <div className="space-y-1">
            {stationSignals(st, direction).map((slot) => (
              <div key={slot} className="flex items-center gap-1.5">
                <span className="w-20 flex-shrink-0 text-[10px] text-slate-500" title={SLOT_LABEL[slot] ?? ""}>
                  {slot}
                  {SLOT_LABEL[slot] ? <span className="text-slate-400"> · {SLOT_LABEL[slot]}</span> : null}
                </span>
                {MATRIX_LAMPS.map((lamp) => (
                  <button
                    key={lamp}
                    type="button"
                    onClick={() => toggleLamp(i, slot, lamp)}
                    className={`h-6 w-9 rounded border text-[10px] font-semibold ${
                      st.lamps[slot]?.includes(lamp)
                        ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                        : "border-slate-300 text-slate-400"
                    }`}
                  >
                    {lamp}
                  </button>
                ))}
              </div>
            ))}
          </div>
          {!st.via && (
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              <select
                className={`${inputClass} py-1 text-[11px]`}
                value={st.visibility}
                onChange={(e) => patch(i, { visibility: e.target.value })}
              >
                {OBS_VIS_OPTIONS.map((v) => (<option key={v} value={v}>Vis: {v}</option>))}
              </select>
              <select
                className={`${inputClass} py-1 text-[11px]`}
                value={st.led}
                onChange={(e) => patch(i, { led: e.target.value })}
              >
                {OBS_LED_OPTIONS.map((v) => (<option key={v} value={v}>LED: {v}</option>))}
              </select>
              <button
                type="button"
                onClick={() => patch(i, { interference: !st.interference })}
                className={`rounded-lg border py-1 text-[11px] font-medium ${
                  st.interference
                    ? "border-amber-500 bg-amber-50 text-amber-700"
                    : "border-slate-300 text-slate-500"
                }`}
              >
                Interference: {st.interference ? "YES" : "NO"}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function ObsSheetsEditor({
  dayActive,
  nightActive,
  day,
  setDay,
  night,
  setNight,
  stations,
  journeys = [],
  journeyForms = {},
  setJourneyForm,
}: {
  dayActive: boolean;
  nightActive: boolean;
  day: ObsShiftForm;
  setDay: (v: ObsShiftForm) => void;
  night: ObsShiftForm;
  setNight: (v: ObsShiftForm) => void;
  stations: Station[];
  journeys?: {
    key: string;
    shift: "day" | "night";
    /** Travel direction of this train leg ("Up" / "Down" / ""), used to pick
     *  each station's direction-specific signals for the matrix. */
    dir?: "Up" | "Down" | "";
    label: string;
    /** The journey's own footplate details (train / engine / LP / ALP). */
    details?: string;
    /** Prefill from that train's (or shift + direction's) last-entered sheet. */
    prefill?: ObsShiftForm;
  }[];
  journeyForms?: Record<string, ObsShiftForm>;
  setJourneyForm?: (key: string, form: ObsShiftForm) => void;
}) {
  // With train legs present we show one tab per journey (Day Up / Day Down ...);
  // otherwise fall back to the day/night shift tabs of older entries.
  const perJourney = journeys.length > 0 && Boolean(setJourneyForm);
  const tabs: {
    key: string;
    label: string;
    shift: "day" | "night";
    dir: "Up" | "Down" | "";
    details?: string;
    prefill?: ObsShiftForm;
  }[] = perJourney
    ? journeys.map((j) => ({
        key: j.key,
        label: j.label,
        shift: j.shift,
        dir: j.dir ?? "",
        details: j.details,
        prefill: j.prefill,
      }))
    : [
        ...(dayActive ? [{ key: "day", label: "☀ Day sheet", shift: "day" as const, dir: "" as const }] : []),
        ...(nightActive ? [{ key: "night", label: "🌙 Night sheet", shift: "night" as const, dir: "" as const }] : []),
      ];
  const [tab, setTab] = useState<string>(tabs[0]?.key ?? "day");
  const [open, setOpen] = useState(false);
  const activeKey = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key ?? "day";
  const current = tabs.find((t) => t.key === activeKey) ?? tabs[0];
  const active: ObsShiftForm =
    perJourney && current
      ? journeyForms[current.key] ?? current.prefill ?? (current.shift === "night" ? night : day)
      : current?.shift === "night"
        ? night
        : day;
  const setActive = (v: ObsShiftForm) => {
    if (perJourney && current) setJourneyForm!(current.key, v);
    else if (current?.shift === "night") setNight(v);
    else setDay(v);
  };
  const ans = (patch: Partial<Record<"general" | "signalling" | "running", Record<string, string>>>) =>
    setActive({
      ...active,
      ...patch,
    });

  return (
    <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-xs font-semibold text-indigo-900">
          Observation sheet (Annexure 3-A2){open ? " ▲" : " ▼"}
        </span>
        <span className="text-[10px] text-indigo-500">
          {open ? "hide" : perJourney ? "prefilled from this train's last trip" : "defaults prefilled from last trip"}
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          {tabs.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium capitalize ${
                    activeKey === t.key ? "border-indigo-500 bg-indigo-50 text-indigo-800" : "border-slate-300 text-slate-500"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {perJourney && current?.details && (
            <p className="rounded-md bg-white/80 px-2 py-1 text-xs font-medium text-slate-700">
              {current.details}
            </p>
          )}
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600">
              Train load <span className="text-slate-400">(printed after the train no.)</span>
            </span>
            <input
              className={`${inputClass} py-1 text-xs`}
              value={active.trainLoad}
              placeholder="e.g. 8 COACHES"
              onChange={(e) => setActive({ ...active, trainLoad: e.target.value })}
            />
          </label>
          <ObsChecklist
            title="General items"
            items={GENERAL_ITEMS}
            values={active.general}
            onChange={(k, v) => ans({ general: { ...active.general, [k]: v } })}
          />
          <ObsChecklist
            title="Signalling items"
            items={SIGNALLING_ITEMS}
            values={active.signalling}
            onChange={(k, v) => ans({ signalling: { ...active.signalling, [k]: v } })}
          />
          <ObsMatrixEditor
            value={active.matrix}
            onChange={(matrix) => setActive({ ...active, matrix })}
            stations={stations}
            direction={current?.dir ?? ""}
          />
          <ObsChecklist
            title="Train running items"
            items={RUNNING_ITEMS}
            values={active.running}
            onChange={(k, v) => ans({ running: { ...active.running, [k]: v } })}
          />
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600">
              1. Important observation &amp; action proposed
            </span>
            <textarea
              className={`${inputClass} text-xs`}
              rows={2}
              value={active.observation}
              onChange={(e) => setActive({ ...active, observation: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600">
              2. Assistance required (whom &amp; purpose)
            </span>
            <textarea
              className={`${inputClass} text-xs`}
              rows={2}
              value={active.assistance}
              onChange={(e) => setActive({ ...active, assistance: e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
}
