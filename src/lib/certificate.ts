/**
 * Official monthly-print metadata + builders for the two S&T certificate
 * formats (Form S&T./IC.3.3 inspection & testing certificate, and the
 * Annexure 3-A2 foot plate observation). Pure logic — HTML assembly is
 * string-only so certificate.check.ts can exercise it headlessly.
 */

import type { DailyLog, DeficiencyTask, Station, Staff } from "@/db/schema";
import { footplateRidesOf, footplateTrainsInRideOrder, footplateTrainHops } from "@/lib/api";
import { divisionCode } from "@/lib/railways";
import type { PcdoItem } from "@/lib/pcdo-pdf";
import { signatureImgHtml } from "@/lib/signature";

/** Extra header lines the official formats need that the staff profile does
 *  not carry. Persisted as one JSON blob under "snt.certMeta". */
export type CertExtra = {
  /** "TO, The ___" line of the IC certificate (e.g. "Sr DSTE/M/GTL"). */
  addressedTo: string;
  /** "Through ___" line (e.g. "SSE/SIG/JMDG"). Doubles as the SSE signature line. */
  throughLine: string;
  /** Section suffix for the foot plate "Division & Section" line (e.g. "KLKA-YA"). */
  sectionCode: string;
};

export const DEFAULT_CERT_EXTRA: CertExtra = { addressedTo: "", throughLine: "", sectionCode: "" };

const LS_CERT_META = "snt.certMeta";
const LS_REPAIRS_MEMORY = "snt.certRepairsMemory.v1";
const LS_REPAIRS_REQ_MEMORY = "snt.certRepairsReqMemory.v1";

/** Snapshot of the last exported "Repairs done" lists, offered as editable
 *  pre-fill for stations the next month's PCDO return leaves silent. */
export type RepairsSnapshot = { month: string; stations: { station: string; items: PcdoItem[] }[] };

export function loadRepairsMemory(): RepairsSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_REPAIRS_MEMORY);
    if (!raw) return null;
    const v = JSON.parse(raw) as RepairsSnapshot;
    if (v && typeof v.month === "string" && Array.isArray(v.stations)) return v;
  } catch {
    /* malformed blob — treat as absent */
  }
  return null;
}

export function saveRepairsMemory(snap: RepairsSnapshot): void {
  try {
    localStorage.setItem(LS_REPAIRS_MEMORY, JSON.stringify(snap));
  } catch {
    /* storage unavailable — carry-over silently disabled */
  }
}

/** Snapshot of the manually-entered "Repairs Required" footer, offered as
 *  editable pre-fill for the next month's certificate. */
export type RepairsReqSnapshot = { month: string; items: string[] };

export function loadRepairsReqMemory(): RepairsReqSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_REPAIRS_REQ_MEMORY);
    if (!raw) return null;
    const v = JSON.parse(raw) as RepairsReqSnapshot;
    if (v && typeof v.month === "string" && Array.isArray(v.items)) return v;
  } catch {
    /* malformed blob — treat as absent */
  }
  return null;
}

export function saveRepairsReqMemory(snap: RepairsReqSnapshot): void {
  try {
    localStorage.setItem(LS_REPAIRS_REQ_MEMORY, JSON.stringify(snap));
  } catch {
    /* storage unavailable — carry-over silently disabled */
  }
}

export function loadCertExtra(): CertExtra {
  try {
    const raw = localStorage.getItem(LS_CERT_META);
    if (!raw) return { ...DEFAULT_CERT_EXTRA };
    return { ...DEFAULT_CERT_EXTRA, ...(JSON.parse(raw) as Partial<CertExtra>) };
  } catch {
    return { ...DEFAULT_CERT_EXTRA };
  }
}

export function saveCertExtra(extra: CertExtra): void {
  try {
    localStorage.setItem(LS_CERT_META, JSON.stringify(extra));
  } catch {
    // Storage unavailable — the fields simply stay for this session only.
  }
}

/* ------------------------------------------------------------------ */
/* Shared HTML helpers                                                 */
/* ------------------------------------------------------------------ */

export function hEsc(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Multiline free text → HTML-safe lines joined with <br/>. Blank → placeholder. */
export function hLines(s: string | null | undefined, blank = "----"): string {
  const v = (s ?? "").trim();
  if (!v) return hEsc(blank);
  return hEsc(v).replace(/\r?\n/g, "<br/>");
}

/** "JULY 2026" from an ISO month prefix "2026-07" or period label "July 2026". */
export function monthUpper(yearMonth: string): string {
  const [y, m] = yearMonth.split("-");
  const names = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const idx = Math.max(0, Math.min(11, Number(m) - 1 || 0));
  return `${names[idx].toUpperCase()} ${y}`;
}

/** "JULY" — bare month name, for the quoted MONTH OF '…' header lines. */
export function monthName(yearMonth: string): string {
  return monthUpper(yearMonth).split(" ")[0] ?? "";
}

/** "05-07-2026" — the DD-MM-YYYY style used inside the certificate tables. */
export function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}-${m}-${y}` : iso;
}

/* ------------------------------------------------------------------ */
/* Form S&T./IC.3.3 — inspection & testing certificate                 */
/* ------------------------------------------------------------------ */

export const HOURS_BANDS = ["\u22644 Hrs", ">4 Hrs", ">8 Hrs", ">16 Hrs"] as const;

export const CONDITIONS = ["Satisfactory", "Unsatisfactory"] as const;
export type GearCondition = (typeof CONDITIONS)[number];

export const DEFAULT_GEAR_TYPE = "All Signaling & Interlocking Equipment";

export type CertRow = {
  station: string;
  dates: string[];
  nature: string;
  hours: string;
  gear: string;
  condition: string;
  repairsDone: { date: string; text: string }[];
  repairsRequired: string;
};

export type CertModel = {
  para: string;
  annexure: string;
  formNo: string;
  railway: string;
  monthName: string;
  monthYear: string;
  division: string;
  station: string;
  addressedTo: string;
  throughLine: string;
  rows: CertRow[];
  repairsRequiredFooter: string[];
  jeLine: string;
  /** Stored signature (no designation) embedded above the jeLine designation
   *  in the PDF (JSON blob; "" when unset). */
  sigPlain: string;
  /** SSE office designation printed under the "Forwarded to" line (e.g.
   *  "SSE/SIG/JMDG"). Falls back to the staff Office profile. */
  sseLine: string;
};

/** Movement kinds that never carry repair narratives. */
const NON_WORK_KINDS = new Set(["rest", "leave", "cr", "nh"]);

/**
 * Roll a month of logs into the certificate model.
 *
 * `included` holds the monthly-inspection logs the certificate covers — their
 * inspection dates / hours / condition / gear / repairs-required drive the
 * table rows, grouped per station in first-appearance order. `allMonthLogs`
 * feeds the "Repairs done during the Month" column: every non-rest/leave
 * entry touching that station with a work narrative becomes one dated item.
 *
 * ponytail: the paper form occasionally carries items dated in the closing
 * days of the previous month; this rolls strictly month-scoped items —
 * widen the window later only if that matters in practice.
 */
export function buildCertificateModel(args: {
  included: DailyLog[];
  allMonthLogs: DailyLog[];
  stations: Station[];
  deficiencies: DeficiencyTask[];
  staff?: Staff | null;
  extra: CertExtra;
  yearMonth: string;
  /** When set (a PCDO PDF was attached and parsed), the "Repairs done"
   *  column comes ONLY from here — the log-derived narratives are ignored
   *  entirely. Keyed by matched app-station name. */
  pcdoRepairs?: { station: string; items: PcdoItem[] }[];
  /** Manually-entered "Repairs Required" footer lines. When provided (even
   *  empty) these replace the deficiency-derived list; the export modal
   *  remembers them month to month. */
  repairsRequiredFooter?: string[];
}): CertModel {
  const { included, allMonthLogs, stations, deficiencies, staff, extra, yearMonth, pcdoRepairs, repairsRequiredFooter } = args;
  const nameOf = (id: number | null) => stations.find((s) => s.id === id)?.name ?? "";

  const orderedStations: string[] = [];
  for (const l of included) {
    const st = nameOf(l.inspectionStationId);
    if (st && !orderedStations.includes(st)) orderedStations.push(st);
  }

  const rows: CertRow[] = orderedStations.map((station) => {
    const atStation = included.filter((l) => nameOf(l.inspectionStationId) === station);
    const hours = sumHourBands(atStation.map((l) => l.certHours ?? ""));
    const condition = atStation.some((l) => (l.certCondition ?? "") === "Unsatisfactory")
      ? "Unsatisfactory"
      : "Satisfactory";
    const gear = atStation.map((l) => l.certGear ?? "").find(Boolean) || DEFAULT_GEAR_TYPE;
    const repairsRequired =
      atStation.map((l) => l.certRepairsReq ?? "").find((v) => v.trim()) || "";

    const items: { date: string; text: string }[] = [];
    for (const l of allMonthLogs) {
      if (NON_WORK_KINDS.has(l.movementKind ?? "")) continue;
      if (!touchesStation(l, stations, station)) continue;
      const text = (l.workDone ?? "").trim();
      if (!text) continue;
      items.push({ date: l.logDate, text });
    }
    items.sort((a, b) => a.date.localeCompare(b.date));

    let repairsDone = items;
    if (pcdoRepairs) {
      // PDF attached — its works are the sole source, oldest first.
      const fromPdf = pcdoRepairs.find((p) => p.station === station)?.items ?? [];
      repairsDone = fromPdf
        .map((it) => ({ date: it.dateIso ?? "", text: it.text }))
        .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
    }

    return {
      station,
      dates: atStation.map((l) => l.logDate),
      nature: (atStation[0]?.inspectionKind ?? "monthly").toUpperCase(),
      hours,
      gear,
      condition,
      repairsDone,
      repairsRequired,
    };
  });

  const footerStations = new Set(orderedStations);
  // Manual footer (typed in the reviewer) wins; otherwise fall back to the
  // open Signalling deficiencies at the covered stations.
  const foot = repairsRequiredFooter ?? pendingDeficiencyTitles(footerStations, deficiencies, nameOf);
  const jeLine = staff?.designation?.trim() || "";
  const officeStation =
    staff?.headquartersStationId != null
      ? nameOf(staff.headquartersStationId)
      : orderedStations[0] ?? "";

  return {
    para: "Para No. 3.3.1(a)",
    annexure: "Annexure: 3-A3",
    formNo: "Form No. S&T./IC.3.3",
    railway: staff?.railwayZone || "South Coast Railway",
    monthName: monthName(yearMonth),
    monthYear: yearMonth.split("-")[0] ?? "",
    division: staff?.railwayDivision || "",
    station: officeStation,
    addressedTo: extra.addressedTo,
    throughLine: extra.throughLine,
    rows,
    repairsRequiredFooter: foot,
    jeLine,
    sigPlain: staff?.sigPlain ?? "",
    sseLine: (extra.throughLine.trim() || staff?.office?.trim() || "").replace(/\/O\//g, "/"),
  };
}

/**
 * Sum the duration bands across all monthly entries for a station.
 * Each ">" band adds its strict floor (+1 so `>8 + >8` clears `>16` and
 * `>4 + >4` clears `>8`); `≤4 Hrs` contributes 2 hrs so a single entry stays
 * `≤4 Hrs` while three+ short visits step up to `>4 Hrs`.
 */
const BAND_MIN_HOURS: Record<string, number> = {
  "\u22644 Hrs": 2,
  ">4 Hrs": 5,
  ">8 Hrs": 9,
  ">16 Hrs": 17,
};

function sumHourBands(values: string[]): string {
  let total = 0;
  let count = 0;
  for (const v of values) {
    const h = BAND_MIN_HOURS[v];
    if (h !== undefined) {
      total += h;
      count++;
    }
  }
  if (count === 0) return "";
  if (total > 16) return ">16 Hrs";
  if (total > 8) return ">8 Hrs";
  if (total > 4) return ">4 Hrs";
  return "\u22644 Hrs";
}

/** Whether a log belongs to the station: its movement chain (the entry's
 *  station, matched by name or code), its inspection station, or any named
 *  extra-stop matches. */
export function touchesStation(l: DailyLog, stations: Station[], stationName: string): boolean {
  const raw = (l.stationMovement ?? "").trim();
  const named = (t: string): boolean => {
    if (!t) return false;
    if (t === "__footplate__" || t === "__temp__") return false;
    const byName = stations.find((s) => s.name === t);
    if (byName) return byName.name === stationName;
    const byCode = stations.find((s) => s.code && s.code.trim() !== "" && s.code === t);
    if (byCode) return byCode.name === stationName;
    return t === stationName;
  };
  if (named(raw)) return true;
  const insp = stations.find((s) => s.id === l.inspectionStationId);
  if (insp && insp.name === stationName) return true;
  for (const stop of l.extraStops ?? []) {
    if (named(stop)) return true;
  }
  return false;
}

/** Footer "Repairs Required" lines: still-open Signalling deficiencies whose
 *  station sits among the certificate's stations. */
export function pendingDeficiencyTitles(
  stationNames: Set<string>,
  deficiencies: DeficiencyTask[],
  nameOf: (id: number | null) => string
): string[] {
  const out: string[] = [];
  for (const d of deficiencies) {
    if ((d.department || "") !== "Signalling") continue;
    if (d.status === "Completed" || d.completedAt != null) continue;
    const at = nameOf(d.stationId);
    if (stationNames.size > 0 && at && !stationNames.has(at)) continue;
    const badge = d.repeatCount ? ` (×${d.repeatCount})` : "";
    out.push(`${d.title}${badge} — ${at || "section"}`);
  }
  return out;
}

/** Full certificate HTML (landscape A4). Blocks stay TOP-LEVEL — the pdf
 *  walker melts plain wrapper divs, but grouping here once hid the entire
 *  heading; keep children directly on the root. */
export function certificateHtml(m: CertModel): string {
  let h = "";
  // Para + annexure/formNo share one line (left / right) like the footplate form.
  h += `<p class="cols" data-cols="0,600"><span>Para No. 3.3.1(a)</span><span>${hEsc(m.annexure)} &middot; ${hEsc(m.formNo)}</span></p>`;
  // Title, zone and department are ONE bold block so no extra paragraph gap
  // sits between the heading and the zone; zone and department share a size.
  h += `<p class="centered" data-size="11"><strong>INSPECTION AND TESTING CERTIFICATE<br/>${hEsc(m.railway.toUpperCase())}<br/>SIGNAL &amp; TELECOMMUNICATION DEPARTMENT</strong></p>`;
  h += `<p class="centered">MONTH OF &lsquo;${hEsc(m.monthName)}&rsquo; ${hEsc(m.monthYear)}</p>`;
  h += `<p class="rule"></p>`;
  // Consecutive cols rows (same data-cols) — inner <br/> is stripped by the
  // walker, so each visual line is its own paragraph. TO/Through on the left,
  // Division/Station on the right. Empty extra still prints the division-code
  // TO fallback; never a lone dash.
  const toWhom = m.addressedTo.trim() || `Sr. DSTE/M/${divisionCode(m.division) || "Division"}`;
  const through = (m.throughLine.trim() || m.sseLine).replace(/\/O\//g, "/");
  const leftAddr = ["TO,", `The ${toWhom}`, through ? `Through ${through}` : ""];
  const divLabel = divisionCode(m.division) || m.division;
  const rightAddr = [divLabel ? `Division: ${divLabel}` : "", m.station ? `Station: ${m.station}` : ""];
  const addrRows = Math.max(leftAddr.filter(Boolean).length, rightAddr.filter(Boolean).length);
  if (addrRows > 0) {
    for (let i = 0; i < addrRows; i++) {
      const L = leftAddr[i] ?? "";
      const R = rightAddr[i] ?? "";
      if (!L && !R) continue;
      h += `<p class="cols" data-cols="0,600"><span>${hEsc(L)}</span><span>${hEsc(R)}</span></p>`;
    }
  }
  h += `<p class="certify">This is to certify that I have personally inspected and tested all the signal gears at the following stations/sections on my jurisdiction. The details of inspection carried out are shown below:</p>`;

  const nRows = m.rows.length;
  const hasFooter = m.repairsRequiredFooter.length > 0;
  h += `<table class="cert-table" data-valign="middle"><thead><tr>` +
    `<th data-align="center">Date of<br/>inspection</th><th data-align="center">Station<br/>visited</th><th data-align="center">Nature of<br/>inspection &amp;<br/>time spent</th><th data-align="center">Gear<br/>Type</th>` +
    `<th data-align="center">Condition</th><th>Repairs done during the Month</th><th data-align="center">Repairs<br/>Required</th></tr></thead><tbody>`;
  for (let ri = 0; ri < nRows; ri++) {
    const r = m.rows[ri];
    const days = r.dates.map((d) => d.slice(8));
    const first = r.dates[0] ?? "";
    const mmmyy = first ? `${monthShort(first).toUpperCase()} ${first.slice(0, 4)}` : "";
    h += `<tr>`;
    h += `<td data-align="center">${hEsc(days.join(","))}\n${hEsc(mmmyy)}</td>`;
    h += `<td data-align="center">${hEsc(r.station)}</td>`;
    h += `<td data-align="center">${hEsc(r.nature)}\n${hEsc(r.hours || "-")}</td>`;
    h += `<td data-align="center">${hEsc(r.gear)}</td>`;
    h += `<td data-align="center">${hEsc(r.condition)}</td>`;
    // Repairs done column: numbered items or dash.
    h += `<td>${
      r.repairsDone.length
        ? r.repairsDone
            .map((it, i) => {
              const d = it.date ? ddmmyyyy(it.date) : "";
              const dupe = !!d && it.text.replace(/[.)\]]+$/, "").endsWith(d);
              return `${i + 1}) ${hEsc(it.text)}${d && !dupe ? ` (${d})` : ""}`;
            })
            .join("\n")
        : "----"
    }</td>`;
    // Repairs Required column: vertically merged across all station rows when
    // there is a footer list; otherwise each cell shows its per-station value.
    if (hasFooter) {
      if (ri === 0) {
        h += `<td class="vmerge" rowspan="${nRows}" data-align="center">Details<br/>furnished<br/>below</td>`;
      }
      // Subsequent rows: an empty placeholder keeps column alignment intact.
    } else {
      h += `<td data-align="center">${hLines(r.repairsRequired)}</td>`;
    }
    h += `</tr>`;
  }
  h += `</tbody></table>`;
  if (hasFooter) {
    h += `<p data-space-top="10"><u>Repairs Required:</u></p>`;
    h += `<p>${m.repairsRequiredFooter.map((line, i) => `${i + 1}. ${hEsc(line)}`).join("<br/>")}</p>`;
  }

  // Closing block always prints — the countersign trio may not silently vanish
  // when the Details fields were left empty. The forwarding line uses the
  // division's official code ("Sr. DSTE/M/GTL"), never the long name.
  const certSigBlock = signatureImgHtml(m.sigPlain, {
    sign: "plain",
    anchor: "right",
    alignText: m.jeLine,
    alignPad: 0,
  });
  const fwd = m.addressedTo.trim() || `Sr. DSTE/M/${divisionCode(m.division) || "Division"}`;
  h += `<p data-space-top="12">Forwarded to ${hEsc(fwd)}</p>`;
  if (certSigBlock) h += certSigBlock;
  const sigGap = certSigBlock ? 4 : 20;
  if (m.sseLine && m.jeLine) {
    h += `<p class="cols" data-cols="0,600" data-space-top="${sigGap}"><span><strong>${hEsc(m.sseLine)}</strong></span><span><strong>${hEsc(m.jeLine)}</strong></span></p>`;
  } else if (m.sseLine) {
    h += `<p data-space-top="${sigGap}"><strong>${hEsc(m.sseLine)}</strong></p>`;
  } else if (m.jeLine) {
    h += `<p class="right" data-space-top="${sigGap}"><strong>${hEsc(m.jeLine)}</strong></p>`;
  }
  return h;
}

function monthShort(iso: string): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = Number(iso.split("-")[1]);
  return names[Math.max(0, Math.min(11, m - 1))] ?? "";
}

/* ------------------------------------------------------------------ */
/* Annexure 3-A2 — foot plate inspection of signals                    */
/* ------------------------------------------------------------------ */

export type ObsAnswers = Record<string, string>;

/** Default signal names used when a station has none of its own. Signals are
 *  configured per station (Settings ▸ Manage Stations) because each station
 *  carries a different set; this is only the fallback. */
export const DEFAULT_SIGNALS = ["D", "H", "S", "AD"] as const;

/** A station signal name (the column key in the visibility matrix). Free-form
 *  now — each station names its own signals. */
export type MatrixSlot = string;
export const MATRIX_SLOTS: string[] = [...DEFAULT_SIGNALS];
export const SLOT_LABEL: Record<string, string> = {
  D: "Distant",
  H: "Home",
  S: "Starter",
  AD: "Adv. Starter",
};
export const MATRIX_LAMPS = ["YY", "G", "Y", "R"] as const;

/** A station's signal names in the order they print (left to right), for one
 *  travel direction. Falls back to the other direction's list, then to
 *  {@link DEFAULT_SIGNALS} when none are configured. */
export function stationSignals(
  s:
    | { signalsUp?: string[] | null; signalsDown?: string[] | null }
    | null
    | undefined,
  direction?: "Up" | "Down" | ""
): string[] {
  const clean = (list?: string[] | null) =>
    (list ?? []).map((x) => x.trim()).filter(Boolean);
  const up = clean(s?.signalsUp);
  const down = clean(s?.signalsDown);
  const pick =
    direction === "Up" ? up : direction === "Down" ? down : up.length ? up : down;
  const list = pick.length ? pick : up.length ? up : down;
  return list.length ? list : [...MATRIX_SLOTS];
}

/** Option rows of the Visibility / LED brightness groups — a station's
 *  stored grade is ticked across its four signal columns like the sample. */
export const OBS_VIS_OPTIONS = ["Good", "Adequate", "Insufficient"] as const;
export const OBS_LED_OPTIONS = ["Excellent", "Very Good", "Good", "Out of focus"] as const;

export type ObsMatrixStation = {
  stationId: number | null;
  stationName: string;
  /** Signal names of this station per direction, in print order (left to
   *  right). Snapshotted from the station's settings when the row is added so
   *  a later rename in Settings doesn't retro-rewrite old sheets. Empty/absent
   *  = default set. */
  signalsUp?: string[];
  signalsDown?: string[];
  lamps: Partial<Record<MatrixSlot, string[]>>;
  visibility: string;
  led: string;
  interference: boolean;
  /** Via station — passed on the way, assessed for lamp discs only. Prints
   *  with blank Visibility / LED / interference cells and, like every row,
   *  in the order it was added (left to right on the printed grid). */
  via?: boolean;
};

export type ObsShiftForm = {
  general: ObsAnswers;
  signalling: ObsAnswers;
  running: ObsAnswers;
  trainLoad: string;
  observation: string;
  assistance: string;
  matrix: ObsMatrixStation[];
};

/** Observations keyed per journey. `day`/`night` stay as the shared fallback
 *  (older saved logs and trainless shifts); `journeys` holds a separate
 *  checklist per train leg, keyed by {@link footplateJourneyKey}. */
export type FootplateObs = {
  day: ObsShiftForm | null;
  night: ObsShiftForm | null;
  journeys?: Record<string, ObsShiftForm>;
};

/** Stable key for one train leg's observation sheet — mirrors the rider index
 *  + shift + direction keying the entry form uses for journey timings. */
export function footplateJourneyKey(rideIndex: number, shift: string, dir: string): string {
  const d = dir === "Up" ? "Up" : dir === "Down" ? "Dn" : "";
  return `${rideIndex}-${shift.toLowerCase()}${d}`;
}

/** Stable key for one printed foot plate sheet (log id + spec index) — the
 *  monthly export lists and selects sheets by this key. */
export function footplateSheetKey(logId: number, specIndex: number): string {
  return `${logId}:${specIndex}`;
}

/** (a)–(w) general items minus the ride-derived lines (a date / b section /
 *  c train / d engine / e LP / g guard come straight off the trip). */
export const GENERAL_ITEMS: { key: string; code: string; label: string; def: string }[] = [
  { key: "g_c_load", code: "(c) load", label: "Train load (coaches / wagons)", def: "" },
  { key: "g_f", code: "(f)", label: "Asst. Loco Pilot Name", def: "-----------" },
  { key: "g_h", code: "(h)", label: "Detonators / Flags / Flasher", def: "AVAILABLE" },
  { key: "g_i", code: "(i)", label: "Long / Short Hood Leading", def: "SHORT-HOOD" },
  { key: "g_j", code: "(j)", label: "Speedometer / Pressure Gauges", def: "WORKING" },
  { key: "g_k", code: "(k)", label: "Portable telephone / Walkie Talkie", def: "WORKING" },
  { key: "g_l", code: "(l)", label: "Mobile phone switched off during running", def: "SWITCHED OFF" },
  { key: "g_m", code: "(m)", label: "Weather (Clear / Cloudy / Foggy)", def: "CLEAR" },
  { key: "g_n", code: "(n)", label: "ALP/LP calling out signals", def: "YES" },
  { key: "g_o", code: "(o)", label: "Vigilance Control Device", def: "AVAILABLE" },
  { key: "g_p", code: "(p)", label: "Loco Pilot equipment (spectacles)", def: "AVAILABLE" },
  { key: "g_q", code: "(q)", label: "First Aid Box", def: "AVAILABLE" },
  { key: "g_r", code: "(r)", label: "Headlight, adequacy of lights in loco cabin", def: "GOOD" },
  { key: "g_s", code: "(s)", label: "Competency & medical certificate of LP/ALP", def: "AVAILABLE" },
  { key: "g_t", code: "(t)", label: "Caution orders", def: "AVAILABLE" },
  { key: "g_u", code: "(u)", label: "Loco trouble shooting guide", def: "AVAILABLE" },
  { key: "g_v", code: "(v)", label: "Fire extinguishers", def: "AVAILABLE" },
  { key: "g_w", code: "(w)", label: "Sanders working", def: "WORKING" },
];

export const SIGNALLING_ITEMS: { key: string; code: string; label: string; def: string }[] = [
  { key: "s_a", code: "(a)", label: "Visibility of signals", def: "GOOD" },
  { key: "s_b", code: "(b)", label: "Signal number, aspect & markers", def: "GOOD" },
  { key: "s_c", code: "(c)", label: "Presence boards (speed / stop / SLB / BSLB)", def: "AVAILABLE" },
  { key: "s_d", code: "(d)", label: "Hanging parts / accessories on signal posts", def: "NO HANGING PARTS" },
  { key: "s_e", code: "(e)", label: "Out-of-plumb signals", def: "NO SIGNALS" },
  { key: "s_f", code: "(f)", label: "Visibility of signals in curves", def: "GOOD" },
  { key: "s_g", code: "(g)", label: "Background light dominating aspects", def: "NO" },
  { key: "s_h", code: "(h)", label: "Signals out of use (cross-bar boards)", def: "NO SIGNALS" },
  { key: "s_i", code: "(i)", label: "Loose packing at point zones", def: "NO" },
  { key: "s_j", code: "(j)", label: "Signal dropping / improperly taken off", def: "NO" },
  { key: "s_k", code: "(k)", label: "Aspect sequence", def: "WORKING" },
  { key: "s_l", code: "(l)", label: "Loco TCAS / TPWS / DMI", def: "" },
  { key: "s_m", code: "(m)", label: "Right hand signal (arrow towards line)", def: "NO SIGNAL" },
  { key: "s_n", code: "(n)", label: "Loco pilot feedback on section signals", def: "ALL GOOD" },
];

export const RUNNING_ITEMS: { key: string; code: string; label: string; def: string }[] = [
  { key: "r_a", code: "(a)", label: "Exchange of signals with station / LC staff / p-way", def: "YES" },
  { key: "r_b", code: "(b)", label: "Alertness of gate man / station / cabin staff", def: "YES" },
  { key: "r_c", code: "(c)", label: "Delayed clearance of signal", def: "NO" },
  { key: "r_d", code: "(d)", label: "Whistling while approaching LC gate", def: "YES" },
  { key: "r_e", code: "(e)", label: "Train passed via loop though main line free", def: "YES" },
  { key: "r_f", code: "(f)", label: "Observance of speed restrictions & caution orders", def: "YES" },
  { key: "r_g", code: "(g)", label: "Looking back at the formation in curves", def: "YES" },
  { key: "r_h", code: "(h)", label: "Signal complaints in CREW BOOKING SYSTEM (last 3 months)", def: "NO COMPLAINT" },
];

export function emptyShiftForm(): ObsShiftForm {
  const mk = (items: { key: string; def: string }[]) =>
    Object.fromEntries(items.map((i) => [i.key, i.def])) as ObsAnswers;
  return {
    general: mk(GENERAL_ITEMS),
    signalling: mk(SIGNALLING_ITEMS),
    running: mk(RUNNING_ITEMS),
    trainLoad: "",
    observation: "",
    assistance: "",
    matrix: [],
  };
}

export function emptyFootplateObs(): FootplateObs {
  return { day: null, night: null };
}

/** Most recent non-empty footplate obs across the logs (sorted desc) — the
 *  prefill source for a new trip's observation sheet. */
export function latestFootplateObs(logs: DailyLog[]): FootplateObs | null {
  for (const l of logs) {
    const o = l.footplateObs;
    if (o && (o.day || o.night || (o.journeys && Object.keys(o.journeys).length > 0))) return o;
  }
  return null;
}

/** Deep clone of an obs used as prefill. */
export function prefillFromLast(obs: FootplateObs): FootplateObs {
  return JSON.parse(JSON.stringify(obs)) as FootplateObs;
}

/** One saved per-journey sheet, flattened out of a log's rides. */
export type PastJourneySheet = {
  shift: string;
  dir: "Up" | "Down" | "";
  trainNo: string;
  form: ObsShiftForm;
};

/** Every per-journey observation sheet stored on `logs` (newest log first,
 *  the order `api.logs.list` returns), flattened across all rides. Logs are
 *  scanned in that order so a later `find` is the most recent entry. */
export function pastJourneySheets(logs: DailyLog[]): PastJourneySheet[] {
  const out: PastJourneySheet[] = [];
  for (const log of logs) {
    const obs = normalizeObs(log.footplateObs);
    const journeys = obs.journeys;
    if (!journeys) continue;
    footplateRidesOf(log).forEach((ride, i) => {
      for (const tr of footplateTrainsInRideOrder(ride)) {
        const form = journeys[footplateJourneyKey(i, tr.shift, tr.dir)];
        if (form) out.push({ shift: tr.shift, dir: tr.dir, trainNo: tr.train.trainNo.trim(), form });
      }
    });
  }
  return out;
}

/** Prefill for one journey's sheet: the last-entered sheet of that train
 *  number (same shift + direction preferred); when the train number is new,
 *  the last-entered sheet of the same shift + direction combination. */
export function prefillJourneyObs(
  past: PastJourneySheet[],
  shift: string,
  dir: "Up" | "Down" | "",
  trainNo: string
): ObsShiftForm | null {
  const combo = (p: PastJourneySheet) => p.shift.toLowerCase() === shift.toLowerCase() && p.dir === dir;
  const t = trainNo.trim().toUpperCase();
  if (t) {
    const hit =
      past.find((p) => p.trainNo.toUpperCase() === t && combo(p)) ??
      past.find((p) => p.trainNo.toUpperCase() === t);
    if (hit) return hit.form;
  }
  return past.find(combo)?.form ?? null;
}

/** Normalise a stored obs so every checklist key exists with a sane value. */
export function normalizeObs(o: FootplateObs | null | undefined): FootplateObs {
  const base = emptyShiftForm();
  const fixShift = (s: ObsShiftForm | null): ObsShiftForm | null => {
    if (!s) return null;
    return {
      general: { ...base.general, ...(s.general ?? {}) },
      signalling: { ...base.signalling, ...(s.signalling ?? {}) },
      running: { ...base.running, ...(s.running ?? {}) },
      matrix: Array.isArray(s.matrix) ? s.matrix : [],
      trainLoad: s.trainLoad ?? "",
      observation: s.observation ?? "",
      assistance: s.assistance ?? "",
    };
  };
  if (!o) return { day: null, night: null };
  const journeys: Record<string, ObsShiftForm> = {};
  if (o.journeys && typeof o.journeys === "object") {
    for (const [key, form] of Object.entries(o.journeys)) {
      const fixed = fixShift(form);
      if (fixed) journeys[key] = fixed;
    }
  }
  return {
    day: fixShift(o.day),
    night: fixShift(o.night),
    ...(Object.keys(journeys).length > 0 ? { journeys } : {}),
  };
}

/** Tick count across the matrix — smoke-test hook. Counts every recorded
 *  lamp in every slot (independent of the station's configured signal names). */
export function matrixTickCount(f: ObsShiftForm): number {
  return f.matrix.reduce(
    (n, st) =>
      n +
      Object.values(st.lamps).reduce(
        (m, arr) => m + (Array.isArray(arr) ? arr.length : 0),
        0
      ),
    0
  );
}

/** One foot plate form section per shift, mapped from one trip log. */
export type FootPlateFormSpec = {
  shift: "DAY" | "NIGHT";
  /** Travel direction of this train leg ("Up" / "Down" / "" for legacy), so
   *  the DAY/NIGHT header distinguishes the two journeys of a "Both" shift. */
  direction: "Up" | "Down" | "";
  dateIso: string;
  officialName: string;
  designation: string;
  /** Stored signature (no designation) embedded above the designation in the
   *  PDF (JSON blob; "" when unset). */
  sigPlain: string;
  /** Railway division (e.g. "GTL"). */
  division: string;
  /** Boarding station name for this leg. */
  boardingStation: string;
  /** Destination station name for this leg. */
  destinationStation: string;
  trainNo: string;
  engineNo: string;
  lpName: string;
  alpName: string;
  guardName: string;
  form: ObsShiftForm;
};

/** Expand a footplate log into ONE form spec PER JOURNEY (train leg). A Day
 *  block with direction "Both" therefore prints a Day-Up and a Day-Down sheet,
 *  each with its own train details and its own observation checklist — falling
 *  back to the shift's shared sheet for logs saved before per-journey sheets.
 *  Shifts with answers but no train still print one sheet, and an untouched
 *  selection still prints a default DAY sheet so exporting never yields a
 *  blank page. When a sheet has no visibility matrix yet, rows for every
 *  station in `stations` (list order) are seeded so the printed form always
 *  carries the full station-wise grid — remove unwanted rows in the matrix
 *  editor. */
export function footplateFormSpecs(
  l: DailyLog,
  staff?: Staff | null,
  extra?: CertExtra,
  stations?: {
    id: number;
    name: string;
    signalsUp?: string[] | null;
    signalsDown?: string[] | null;
  }[]
): FootPlateFormSpec[] {
  const obs = normalizeObs(l.footplateObs);
  const rides = footplateRidesOf(l);
  const primary = rides[0] ?? null;
  const nameOf = (id: number | null) => stations?.find((s) => s.id === id)?.name ?? "";

  // Full station register as seed rows (list order) — the printed matrix
  // mirrors the office sample, which lists every station of the section. Each
  // row snapshots both directions' signal lists so the sheet's own direction
  // picks its columns at print time.
  const seededMatrix: ObsMatrixStation[] = (stations ?? []).map((s) => ({
    stationId: s.id,
    stationName: s.name,
    signalsUp: stationSignals(s, "Up"),
    signalsDown: stationSignals(s, "Down"),
    lamps: {},
    visibility: "Good",
    led: "Very Good",
    interference: false,
  }));
  const withMatrix = (form: ObsShiftForm): ObsShiftForm =>
    form.matrix.length > 0 ? form : { ...form, matrix: seededMatrix };

  const make = (
    shift: "DAY" | "NIGHT",
    direction: "Up" | "Down" | "",
    form: ObsShiftForm,
    det: { trainNo?: string; engineNo?: string; lpName?: string; alpName?: string; tmrName?: string } | null,
    boardingStation: string,
    destinationStation: string
  ): FootPlateFormSpec => ({
    shift,
    direction,
    dateIso: l.logDate,
    officialName: staff?.name ?? "",
    designation: staff?.designation ?? "",
    sigPlain: staff?.sigPlain ?? "",
    division: staff?.railwayDivision ?? "",
    boardingStation,
    destinationStation,
    trainNo: det?.trainNo ?? "",
    engineNo: det?.engineNo ?? "",
    lpName: det?.lpName ?? "",
    alpName: det?.alpName ?? "",
    guardName: det?.tmrName ?? "",
    form: withMatrix(form),
  });

  const specs: FootPlateFormSpec[] = [];
  // One sheet per train leg, in ride order. The journey's own checklist wins;
  // older logs (and unedited journeys) fall back to the shift's shared sheet,
  // then to the pristine defaults.
  rides.forEach((ride, i) => {
    const hops = footplateTrainHops(ride, nameOf(ride.boardingStationId), nameOf(ride.otherEndStationId));
    for (const tr of footplateTrainsInRideOrder(ride)) {
      const shift: "day" | "night" = tr.shift.toLowerCase() === "night" ? "night" : "day";
      const form =
        obs.journeys?.[footplateJourneyKey(i, tr.shift, tr.dir)] ??
        obs[shift] ??
        emptyShiftForm();
      const hop = hops.find((h) => h.shift === tr.shift && h.dir === tr.dir && h.train.trainNo === tr.train.trainNo);
      specs.push(make(
        shift === "day" ? "DAY" : "NIGHT",
        tr.dir,
        form,
        tr.train,
        hop?.from ?? nameOf(ride.boardingStationId),
        hop?.to ?? nameOf(ride.otherEndStationId)
      ));
    }
  });

  // A shift that has answers but no train (or a trainless legacy log) still
  // prints its sheet — but only when no ride produced a train leg. A night
  // trip prefills and saves the shared Day sheet too; printing that as a
  // second sheet was the phantom "DAY" form the 27-11 report carried.
  if (specs.length === 0) {
    for (const shift of ["day", "night"] as const) {
      const form = obs[shift];
      if (!form || !obsHasContent(form)) continue;
      specs.push(make(shift === "day" ? "DAY" : "NIGHT", "", form, null, nameOf(primary?.boardingStationId ?? null), nameOf(primary?.otherEndStationId ?? null)));
    }
  }

  // A selected trip whose sheets were never filled still prints one DAY form
  // with the checklist defaults — exporting a selection must never yield a
  // blank page.
  if (specs.length === 0) {
    const legacy = l.footplateDay;
    const det = primary
      ? primary.day?.up ?? primary.day?.down ?? null
      : legacy
        ? "direction" in legacy
          ? legacy.up ?? legacy.down
          : legacy
        : null;
    specs.push(make("DAY", "", emptyShiftForm(), det, nameOf(primary?.boardingStationId ?? null), nameOf(primary?.otherEndStationId ?? null)));
  }
  return specs;
}

function obsHasContent(f: ObsShiftForm): boolean {
  return Boolean(f.observation.trim() || f.assistance.trim() || matrixTickCount(f) > 0);
}

/** One printed Annexure 3-A2 form. Blocks stay TOP-LEVEL — the pdf walker
 *  melts plain wrapper divs, but grouping here once rendered blank pages. */
export function footplateFormHtml(spec: FootPlateFormSpec, railway: string, yearMonth: string, forwardedTo: string, sseLine: string): string {
  const f = spec.form;
  let h = "";
  // Para reference and annexure number share one line (para left, annexure
  // right-ish) like the office sample. The title, zone, month and record
  // lines are ONE bold heading block closed by a single rule — plain h1 is
  // avoided because it stamps its own rule between title and the rest.
  h += `<p class="cols" data-cols="0,600"><span>Para No. 3.3.1(c), 3.2.2(c)</span><span>Annexure: 3-A2</span></p>`;
  h += `<p class="centered" data-size="13"><strong>FOOT PLATE INSPECTION OF SIGNALS</strong></p>`;
  h += `<p class="centered" data-size="11"><strong>${hEsc(railway.toUpperCase())}<br/>MONTH OF &lsquo;${hEsc(monthName(yearMonth))}&rsquo; ${hEsc(yearMonth.split("-")[0] ?? "")}<br/>(RECORD OF OBSERVATION)</strong></p>`;
  h += `<p class="rule"></p>`;
const divisionSection = spec.division
    ? (spec.boardingStation || spec.destinationStation
      ? `${spec.division}, ${spec.boardingStation}-${spec.destinationStation}`
      : spec.division)
    : (spec.boardingStation || spec.destinationStation
      ? `${spec.boardingStation}-${spec.destinationStation}`
      : "");
  h += `<table class="hdr-table" data-valign="middle" data-center><tbody>` +
    `<tr><td data-width="180">Name of Official conducting inspection</td><td data-width="260"><strong>${hEsc(spec.officialName)}</strong></td></tr>` +
    `<tr><td data-width="180">Designation</td><td data-width="260"><strong>${hEsc(spec.designation)}</strong></td></tr>` +
    `<tr><td data-width="180">Division & Section</td><td data-width="260"><strong>${hEsc(divisionSection)}</strong></td></tr>` +
    `<tr><td data-width="180">DAY/NIGHT</td><td data-width="260"><strong>${spec.shift}${spec.direction ? ` — ${spec.direction.toUpperCase()}` : ""}</strong></td></tr></tbody></table>`;

  // Checklist sections print in the sample's two-column arrangement: the
  // first half of the items down the left, the rest beside them on the right,
  // paired row by row. Every item prints (even with a blank value) so the
  // grid keeps its row order — (a) always faces (m).
  const pv = (k: string, v: string): [string, string] => [hEsc(k), hEsc(v)];
  const twoColTable = (title: string, pairs: [string, string][]): string => {
    const half = Math.ceil(pairs.length / 2);
    let t = `<h3>${title}</h3><table class="chk-table" data-valign="middle"><tbody>`;
    for (let i = 0; i < half; i++) {
      const [rk, rv] = pairs[half + i] ?? ["", ""];
      t += `<tr><td>${pairs[i][0]}</td><td><strong>${pairs[i][1]}</strong></td><td>${rk}</td><td><strong>${rv}</strong></td></tr>`;
    }
    return t + `</tbody></table>`;
  };
  const gv = (k: string): string => f.general[k] ?? "";
  const generalPairs: [string, string][] = [
    pv("(a) Date", ddmmyyyy(spec.dateIso)),
    pv("(b) Division, Section", gv("g_b") || divisionSection),
    pv("(c) Train No, Load", [spec.trainNo, f.trainLoad].filter(Boolean).join(", ")),
    pv("(d) Engine No, Parent Shed/Depot", spec.engineNo),
    pv("(e) Loco pilot Name", spec.lpName),
    pv("(f) Asst. Loco Pilot Name", spec.alpName || gv("g_f") || "-----------"),
    pv("(g) Guard's Name", spec.guardName),
    ...GENERAL_ITEMS
      .filter((it) => it.key !== "g_c_load" && it.key !== "g_f")
      .map((it) => pv(`${it.code} ${it.label}`, gv(it.key))),
  ];

  h += twoColTable(
    "GENERAL ITEMS",
    generalPairs
  );
  h += twoColTable(
    "SIGNALLING ITEMS",
    SIGNALLING_ITEMS.map((it) => pv(`${it.code} ${it.label}`, f.signalling[it.key] ?? ""))
  );

  // Station-wise visibility grid, laid out like the sample: one continuous
  // table, a bold stub column grouping the option rows (Signal Lamp /
  // Visibility / LED brightness as real merged cells — autoTable wraps the
  // label inside the rowspan, no rotated-letter overlay), each station a
  // block of its OWN signals (D/H/S/A … in the order set in Settings), stored
  // answers as a √ in every sub-cell. Stations print in added order, left to
  // right, exactly as entered.
  const tick = (cond: boolean) => `<td data-font="rupee" data-align="center">${cond ? "\u221A" : ""}</td>`;
  const stationSlots = f.matrix.map((s) => stationSignals(s, spec.direction));
  const optionRow = (label: string, opts: readonly string[], hit: (s: ObsMatrixStation, opt: string) => boolean): string => {
    let t = "";
    opts.forEach((opt, oi) => {
      t += `<tr>${oi === 0 ? `<td rowspan="${opts.length}"><strong>${hEsc(label)}</strong></td>` : ""}<td>${hEsc(opt)}</td>`;
      f.matrix.forEach((s, si) => {
        for (let c = 0; c < stationSlots[si].length; c++) t += tick(hit(s, opt));
      });
      t += `</tr>`;
    });
    return t;
  };
  // Two-page rhythm like the office sample: page 1 carries the header and the
  // General / Signalling checklists; page 2 the Train-running items, the
  // visibility grid, the closing observations and signatures — the grid thus
  // never straddles a page boundary.
  h += `<div class="page-break"></div>`;

  h += twoColTable(
    "TRAIN RUNNING ITEMS",
    RUNNING_ITEMS.map((it) => pv(`${it.code} ${it.label}`, f.running[it.key] ?? ""))
  );

  h += `<h3>Station wise signal visibility Details</h3>`;
  h += `<table class="matrix-table" data-valign="middle"><thead><tr><th></th><th></th>`;
  f.matrix.forEach((s, si) => {
    h += `<th colspan="${stationSlots[si].length}" data-align="center">${hEsc(s.stationName)}</th>`;
  });
  h += `</tr><tr><th></th><th></th>`;
  f.matrix.forEach((_s, si) => {
    for (const sl of stationSlots[si]) h += `<th data-align="center">${hEsc(sl)}</th>`;
  });
  h += `</tr></thead><tbody>`;
  MATRIX_LAMPS.forEach((lamp, li) => {
    h += `<tr>${li === 0 ? `<td rowspan="${MATRIX_LAMPS.length}"><strong>Signal Lamp</strong></td>` : ""}<td>${hEsc(lamp)}</td>`;
    f.matrix.forEach((s, si) => {
      for (const sl of stationSlots[si]) h += tick(Boolean(s.lamps[sl]?.includes(lamp)));
    });
    h += `</tr>`;
  });
  h += optionRow("Visibility", [...OBS_VIS_OPTIONS, "Reason (Code)"], (s, opt) => s.visibility === opt);
  h += optionRow("LED brightness", OBS_LED_OPTIONS, (s, opt) => s.led === opt);
  h += `<tr><td colspan="2">Interference from fixed light / Tree branches / other structures</td>`;
  f.matrix.forEach((s, si) => {
    h += `<td colspan="${stationSlots[si].length}" data-align="center">${
      s.via ? "" : s.interference ? "YES" : "NO"
    }</td>`;
  });
  h += `</tr></tbody></table>`;

  h += `<table class="obs-table" data-valign="middle"><tbody>` +
    `<tr><td>1. Important item of observation on signalling &amp; action proposed (within own competency &amp; time frame)</td><td>${hLines(f.observation, "______")}</td></tr>` +
    `<tr><td>2. Assistance required (if any) and by whom and purpose</td><td>${hLines(f.assistance, "______")}</td></tr></tbody></table>`;

  // Closing block like the office sample: signing room above the right-hand
  // designation, then the forwarding endorsement on the left, and the SSE's
  // countersign designation below it with a gap for signing.
  const fpSigBlock = signatureImgHtml(spec.sigPlain, {
    sign: "plain",
    anchor: "right",
    alignText: spec.designation,
    alignPad: 0,
  });
  const fwd = forwardedTo || "Sr. DSTE/M/Division";
  h += `<p data-space-top="12">Forwarded to ${hEsc(fwd)}</p>`;
  if (fpSigBlock) h += fpSigBlock;
  const sigGap = fpSigBlock ? 4 : 20;
  if (sseLine && spec.designation) {
    h += `<p class="cols" data-cols="0,600" data-space-top="${sigGap}"><span><strong>${hEsc(sseLine)}</strong></span><span><strong>${hEsc(spec.designation)}</strong></span></p>`;
  } else if (sseLine) {
    h += `<p data-space-top="${sigGap}"><strong>${hEsc(sseLine)}</strong></p>`;
  } else if (spec.designation) {
    h += `<p class="right" data-space-top="${sigGap}"><strong>${hEsc(spec.designation)}</strong></p>`;
  }
  return h;
}
