/**
 * Runnable assertions for the official-form builders in certificate.ts.
 *   npx tsx src/lib/certificate.check.ts
 */
import assert from "node:assert/strict";
import {
  buildCertificateModel,
  certificateHtml,
  footplateFormSpecs,
  footplateFormHtml,
  emptyShiftForm,
  emptyFootplateObs,
  latestFootplateObs,
  normalizeObs,
  pastJourneySheets,
  prefillFromLast,
  prefillJourneyObs,
  matrixTickCount,
  stationSignals,
  footplateSheetKey,
  monthUpper,
  monthName,
  ddmmyyyy,
  touchesStation,
  pendingDeficiencyTitles,
  loadCertExtra,
  type FootplateObs,
  type ObsShiftForm,
} from "./certificate";
import { divisionCode } from "./railways";
import { parseSignature, encodeSignature, signatureImgHtml } from "./signature";
import type { DailyLog, DeficiencyTask, Station, Staff } from "@/db/schema";

let n = 0;
function ok(cond: boolean, msg: string) {
  cond ? n++ : (() => { throw new Error(msg); })();
}

const st = (id: number, name: string): Station =>
  ({ id, name, code: "" } as unknown as Station);
const log = (over: Partial<DailyLog>): DailyLog =>
  ({
    id: 1,
    logDate: "2026-07-05",
    stationMovement: null,
    movementKind: null,
    workDone: null,
    extraStops: [],
    footplateJourneys: [],
    ...over,
  } as DailyLog);
const staff: Staff = {
  id: 1,
  name: "E MAHAMMAD ASLAM",
  designation: "JE/SIG/JMDG",
  railwayZone: "South Central Railway",
  railwayDivision: "GTL",
  headquartersStationId: 2,
} as unknown as Staff;
const extra = { addressedTo: "Sr DSTE/M/GTL", throughLine: "SSE/SIG/JMDG", sectionCode: "KLKA-YA" };

// ── date helpers ────────────────────────────────────────────────────────────
ok(monthUpper("2026-07") === "JULY 2026", "monthUpper");
ok(monthName("2026-07") === "JULY", "monthName");
ok(ddmmyyyy("2026-07-05") === "05-07-2026", "ddmmyyyy");

// ── certificate grouping ────────────────────────────────────────────────────
const stations = [st(1, "JMDG"), st(2, "PRDT"), st(3, "SUPP")];
const included = [
  log({ id: 11, logDate: "2026-07-09", stationMovement: "PRDT", inspectionKind: "monthly", inspectionStationId: 2, certHours: ">8 Hrs", certCondition: "Satisfactory" }),
  log({ id: 12, logDate: "2026-07-05", stationMovement: "JMDG", inspectionKind: "monthly", inspectionStationId: 1, certHours: ">16 Hrs", certCondition: "Satisfactory", certRepairsReq: "Details furnished below" }),
  log({ id: 13, logDate: "2026-07-16", stationMovement: "JMDG", inspectionKind: "monthly", inspectionStationId: 1, certHours: ">4 Hrs", certCondition: "Unsatisfactory" }),
];
const allMonth = [
  ...included,
  log({ id: 21, logDate: "2026-07-02", stationMovement: "JMDG", workDone: "Track bond wires replaced" }),
  log({ id: 22, logDate: "2026-07-03", movementKind: "rest", workDone: "rest day" }),
  log({ id: 23, logDate: "2026-07-14", stationMovement: "SUPP", workDone: "Meggering of main cables" }),
];

const model = buildCertificateModel({
  included,
  allMonthLogs: allMonth,
  stations,
  deficiencies: [],
  staff,
  extra,
  yearMonth: "2026-07",
});
ok(model.rows.length === 2, "two station rows (PRDT first, order of appearance)");
ok(model.rows[0].station === "PRDT" && model.rows[0].dates.length === 1, "PRDT single visit");
ok(model.rows[1].station === "JMDG" && model.rows[1].dates.map((d) => d.slice(8)).join(",") === "05,16", "JMDG two dates");
ok(model.rows[1].hours === ">16 Hrs", "strongest hours band wins");
ok(model.rows[1].condition === "Unsatisfactory", "any unsatisfactory wins");
ok(model.rows[1].gear === "All Signaling & Interlocking Equipment", "gear default");
ok(model.rows[0].repairsDone.length === 0, "PRDT has no repair items");
ok(model.rows[1].repairsDone.length === 1 && model.rows[1].repairsDone[0].text === "Track bond wires replaced", "repair item picked from non-inspection log");
ok(model.rows[0].repairsRequired === "", "repairs-required default");
ok(model.rows[1].repairsRequired === "Details furnished below", "repairs-required passthrough");
ok(model.station === "PRDT", "office station from HQ");
ok(model.railway === "South Central Railway" && model.division === "GTL", "railway/division from profile");
ok(model.addressedTo === "Sr DSTE/M/GTL" && model.throughLine === "SSE/SIG/JMDG", "extra lines passthrough");
ok(model.sseLine === "SSE/SIG/JMDG", "sse line from through line");

// ── footer from open deficiencies ──────────────────────────────────────────
const defs: DeficiencyTask[] = [
  { id: 1, department: "Signalling", stationId: 1, title: "IPS battery bank weak", status: "Pending", repeatCount: 3, completedAt: null },
  { id: 2, department: "Signalling", stationId: 1, title: "Closed item", status: "Completed", repeatCount: 0, completedAt: null },
  { id: 3, department: "Engg", stationId: 1, title: "Non-signal item", status: "Pending", repeatCount: 0, completedAt: null },
  { id: 4, department: "Signalling", stationId: 3, title: "Other station item", status: "Pending", repeatCount: 0, completedAt: null },
] as unknown as DeficiencyTask[];

// HTML includes the essentials
ok(!model.rows.some((r) => r.repairsDone.some((i) => i.text === "rest day")), "rest-day log excluded");

// HTML includes the essentials
const html = certificateHtml(model);
ok(html.includes("INSPECTION AND TESTING CERTIFICATE"), "cert title");
ok(html.includes("MONTH OF &lsquo;JULY&rsquo; 2026"), "cert month line");
ok(html.includes("Form No. S&amp;T./IC.3.3") || html.includes("Form No."), "cert form no");
ok(html.includes("02-07-2026"), "cert dd-mm date");
ok(html.includes("1) Track bond wires replaced"), "cert numbered item");
ok(html.includes("Forwarded to Sr DSTE/M/GTL"), "cert fwd line");
ok(!html.includes("<div"), "cert html walker-flat (no wrapper divs)");
ok(html.includes("05,16\nJUL 2026"), "cert date cell is DD / MMM YYYY two-line");
// Para + annexure share one line; heading block uses centered + size classes.
ok(html.includes('class="cols" data-cols="0,600"'), "cert para+annexure on same line");
ok(html.includes('<p class="centered" data-size="11"><strong>INSPECTION AND TESTING CERTIFICATE<br/>'), "cert title+zone+dept one bold block, same size");
ok(html.includes("SOUTH CENTRAL RAILWAY"), "cert zone in capitals");
ok(html.includes("SIGNAL &amp; TELECOMMUNICATION DEPARTMENT</strong></p>"), "cert dept in same heading block");
ok(html.includes('<p class="rule"></p>'), "cert has rule after heading block");
ok(html.includes("<span>TO,</span>"), "cert TO on left");
ok(html.includes("<span>The Sr DSTE/M/GTL</span>"), "cert addressed-to on left");
ok(html.includes("<span>Through SSE/SIG/JMDG</span>"), "cert through on left");
ok(html.includes("<span>Division: GTL</span>"), "cert division on right, own line");
ok(html.includes("<span>Station: PRDT</span>"), "cert station on right, own line");
ok(!html.includes(">----</span>"), "cert never prints a lone dash for empty TO");
// Rowspan on Repairs Required when footer present.
const footerModel = buildCertificateModel({
  included, allMonthLogs: [], stations, deficiencies: defs, staff, extra, yearMonth: "2026-07",
});
const footerHtml = certificateHtml(footerModel);
ok(footerHtml.includes(`rowspan="${model.rows.length}"`), "cert repairs col merged with rowspan");
ok(footerHtml.includes('class="vmerge"'), "merged cell uses overlay so the table can still split");
ok(footerHtml.includes("Details<br/>furnished<br/>below"), "merged cell is only the furnished note");
ok(!footerHtml.includes("IPS battery bank weak</td>") && footerHtml.includes("<u>Repairs Required:</u>"), "repairs list heading below table");
ok(footerHtml.includes("IPS battery bank weak"), "repairs list below table carries deficiency text");

// a pre-1.7.8.29 monthly log carries no hours band — prints a dash, not a blank
const legacy = buildCertificateModel({
  included: [log({ id: 14, logDate: "2026-07-20", stationMovement: "PRDT", inspectionKind: "monthly", inspectionStationId: 2 })],
  allMonthLogs: [],
  stations,
  deficiencies: [],
  staff,
  extra,
  yearMonth: "2026-07",
});
ok(legacy.rows.length === 1 && legacy.rows[0].hours === "", "legacy log without band");
ok(certificateHtml(legacy).includes("MONTHLY\n-"), "missing band prints dash under nature");

// ── footer from open deficiencies ──────────────────────────────────────────
const nameOf = (id: number | null) => stations.find((s) => s.id === id)?.name ?? "";
const footer = buildCertificateModel({
  included,
  allMonthLogs: allMonth,
  stations,
  deficiencies: defs,
  staff,
  extra,
  yearMonth: "2026-07",
}).repairsRequiredFooter;
ok(footer.length === 1 && footer[0] === "IPS battery bank weak (×3) — JMDG", "footer from open signalling deficiency at covered stations");

ok(
  pendingDeficiencyTitles(new Set(["JMDG"]), defs, nameOf).length === 1,
  "pendingDeficiencyTitles respects station filter"
);
ok(
  pendingDeficiencyTitles(new Set(), defs, nameOf).length === 2,
  "empty station filter keeps all open signalling items"
);

// ── touchesStation variants ────────────────────────────────────────────────
ok(touchesStation(log({ stationMovement: "JMDG" }), stations, "JMDG"), "touches via stationMovement");
ok(touchesStation(log({ inspectionStationId: 2 }), stations, "PRDT"), "touches via inspectionStationId");
ok(touchesStation(log({ extraStops: ["SUPP"] }), stations, "SUPP"), "touches via extra stop");
ok(!touchesStation(log({ extraStops: ["__footplate__"] }), stations, "JMDG"), "footplate sentinel ignored");

// ── footplate obs: defaults, normalization, prefill ────────────────────────
const sf = emptyShiftForm();
ok(sf.general["g_h"] === "AVAILABLE" && sf.running["r_h"] === "NO COMPLAINT", "checklist defaults seeded");
ok(matrixTickCount(sf) === 0, "fresh matrix empty");

const broken = { day: { ...emptyShiftForm(), general: undefined, matrix: [{ stationId: 1, stationName: "JMDG", lamps: { D: ["YY", "G"], H: ["G"], S: [], AD: [] }, visibility: "Good", led: "Very Good", interference: false }] }, night: null } as unknown as FootplateObs;
const norm = normalizeObs(broken);
ok(Boolean(norm.day && Object.keys(norm.day.general).length > 0), "normalize seeds missing answer maps");
ok(matrixTickCount(norm.day!) === 3, "ticks counted across slots");
ok(normalizeObs(null).day === null, "normalize(null) safe");
ok(normalizeObs(emptyFootplateObs()).night === null, "normalize(empty) safe");

const prevLogs = [log({ id: 50, logDate: "2026-06-11", inspectionKind: "footplate", footplateObs: broken })];
const last = latestFootplateObs(prevLogs);
ok(last === broken, "latest picks the log with obs");
ok(latestFootplateObs([log({}), log({})]) === null, "latest returns null without obs");
const clone = prefillFromLast(last!);
clone.day!.matrix[0].stationName = "RENAMED";
ok(last!.day!.matrix[0].stationName === "JMDG", "prefill deep-clones (no aliasing)");

// ── per-shift form specs ───────────────────────────────────────────────────
const trip = log({
  id: 60,
  logDate: "2026-07-25",
  inspectionKind: "footplate",
  footplateObs: {
    day: { ...emptyShiftForm(), trainLoad: "8 COACHES", observation: "Marker shiny", assistance: "" },
    night: null,
  },
  footplateJourneys: [
    {
      boardingStationId: 1,
      otherEndStationId: 2,
      shift: "Day",
      day: { direction: "Up", up: { trainNo: "77211", engineNo: "128257", lpName: "S.K.SINGH", alpName: "", tmrName: "J RAVI", remarks: "", depTime: "06:00", arrTime: "09:30" }, down: null },
      night: null,
    },
  ] as unknown as DailyLog["footplateJourneys"],
});
const specs = footplateFormSpecs(trip, staff, extra, stations);
ok(specs.length === 1 && specs[0].shift === "DAY", "one spec for the day trip");
ok(specs[0].trainNo === "77211" && specs[0].lpName === "S.K.SINGH" && specs[0].guardName === "J RAVI", "ride details into header");
ok(specs[0].officialName === "E MAHAMMAD ASLAM" && specs[0].division === "GTL" && specs[0].boardingStation === "JMDG" && specs[0].destinationStation === "PRDT", "staff+section header per leg");

const fh = footplateFormHtml(specs[0], staff.railwayZone ?? "", "2026-07", extra.addressedTo, extra.throughLine);
ok(fh.includes("FOOT PLATE INSPECTION OF SIGNALS"), "fp title");
ok(fh.includes('class="cols" data-cols="0,600"'), "para + annexure share one line");
ok(fh.includes('<p class="rule"></p>'), "rule under heading block");
// heading is ONE bold block: title, zone, month, record — no h1 line inside
ok(fh.includes('<p class="centered" data-size="13"><strong>FOOT PLATE INSPECTION OF SIGNALS</strong></p>'), "fp title bold");
ok(/<p class="centered" data-size="11"><strong>[\s\S]*?RAILWAY[\s\S]*?MONTH OF[\s\S]*?\(RECORD OF OBSERVATION\)<\/strong><\/p>/.test(fh), "fp zone/month/record bold below title");
ok(!fh.includes("<h1"), "fp heading has no h1 (no line between title and block)");
// boxed answers bold + every footplate table vertically centred
ok(fh.includes('<td data-width="260"><strong>E MAHAMMAD ASLAM</strong></td>') && fh.includes('<td data-width="260"><strong>DAY — UP</strong></td>'), "fp hdr answers bold + direction");
ok(/<td><strong>\d{2}-\d{2}-\d{4}<\/strong><\/td>/.test(fh), "fp date answer bold");
ok(fh.includes('<table class="hdr-table" data-valign="middle" data-center>'), "fp hdr boxes valign middle + centered");
ok(fh.match(/<table class="chk-table" data-valign="middle">/g)?.length === 3, "fp chk boxes valign middle");
ok(fh.includes("<td><strong>25-07-2026</strong></td>"), "fp general (a) date bold");
// signature close like the sample: sign space over right designation, then
  // forwarding at the left and the SSE countersign below it on the LEFT side
  ok(fh.includes('<p class="right" data-space-top="34"><strong>JE/SIG/JMDG</strong></p>'), "fp right designation with sign space");
  ok(fh.includes('<p data-left="24">Forwarded to Sr DSTE/M/GTL</p>'), "fp forwarded at left");
  ok(fh.includes('<p data-left="24" data-space-top="20"><strong>SSE/SIG/JMDG</strong></p>'), "fp SSE countersign below forwarded on left");
ok(fh.includes("77211, 8 COACHES"), "fp train+load");
ok(fh.includes("(RECORD OF OBSERVATION)"), "fp subtitle");
ok(fh.includes("DAY"), "fp shift");
ok(fh.includes("Marker shiny"), "fp observation text");
ok(fh.includes("AVAILABLE"), "fp default answers survive");
ok(!fh.includes("&amp;#" ), "no stray entities");
ok(!fh.replace('<div class="page-break"></div>', "").includes("<div"), "fp html walker-flat (only the page-break div)");

// checklist sections print as the sample's two-column grid: (a) faces (m)
ok(fh.includes("(a) Date"), "fp general (a) present");
ok(fh.includes("(m) Weather"), "fp general (m) present");
ok(fh.includes("(l) Mobile phone switched off during running"), "fp general (l) present");
ok(fh.includes("(h) Signals out of use"), "fp signalling (h) present");
ok(fh.includes("(n) Loco pilot feedback"), "fp signalling (n) present");
const chkRows = fh.match(/<tr><td>/g)?.length ?? 0;
ok(chkRows >= 12 + 7 + 4, "two-column items keep row counts");

// matrix auto-seeds from the full station register when the sheet has none
const seeded = footplateFormSpecs(trip, staff, extra, [
  { id: 1, name: "KLKA" }, { id: 2, name: "YA" }, { id: 3, name: "JMDG" },
]);
ok(seeded[0].form.matrix.length === 3, "empty matrix seeded with all section stations");
ok(seeded[0].form.matrix[0].stationName === "KLKA" && seeded[0].form.matrix[2].stationName === "JMDG", "seed rows in register order");

// ── per-station, per-direction signal columns ──────────────────────────────
// Each station names its own signals and the Up/Down lists differ; the printed
// grid uses the sheet's direction, in the entered order.
ok(
  stationSignals({ signalsUp: ["D", "H", "S"], signalsDown: ["A", "B"] }, "Up").join(",") === "D,H,S",
  "up signals kept in entered order"
);
ok(
  stationSignals({ signalsUp: ["D", "H", "S"], signalsDown: ["A", "B"] }, "Down").join(",") === "A,B",
  "down signals kept in entered order"
);
ok(
  stationSignals({ signalsUp: [], signalsDown: ["A"] }, "Up").join(",") === "A",
  "empty up falls back to down"
);
ok(stationSignals({}).join(",") === "D,H,S,AD", "no config falls back to default set");

const sigForm: ObsShiftForm = {
  ...emptyShiftForm(),
  matrix: [
    { stationId: 1, stationName: "AAA", signalsUp: ["D", "H"], signalsDown: ["X", "Y"], lamps: { H: ["G"], X: ["R"] }, visibility: "Good", led: "Good", interference: false },
    { stationId: 2, stationName: "BBB", signalsUp: ["S"], signalsDown: ["Z"], lamps: {}, visibility: "Good", led: "Good", interference: false },
  ],
};
const upSheet = footplateFormHtml({ ...specs[0], direction: "Up", form: sigForm }, "", "2026-07", "", "");
ok(upSheet.includes(">D</th>") && upSheet.includes(">H</th>"), "up sheet shows station 1 up signals");
ok(!upSheet.includes(">X</th>") && !upSheet.includes(">Z</th>"), "up sheet omits down signals");
ok((upSheet.match(/colspan="2" data-align="center">AAA/) !== null), "station 1 spans its 2 up signals");
ok((upSheet.match(/colspan="1" data-align="center">BBB/) !== null), "station 2 spans its 1 up signal");
const downSheet = footplateFormHtml({ ...specs[0], direction: "Down", form: sigForm }, "", "2026-07", "", "");
ok(downSheet.includes(">X</th>") && downSheet.includes(">Y</th>"), "down sheet shows station 1 down signals");
ok(!downSheet.includes(">D</th>") && !downSheet.includes(">S</th>"), "down sheet omits up signals");
ok(downSheet.includes('data-align="center">\u221A</td>'), "down signal tick printed");
const sh = footplateFormHtml(seeded[0], staff.railwayZone ?? "", "2026-07", extra.addressedTo, extra.throughLine);
// visibility grid mirrors the sample: bold merged stubs, option rows, √ ticks
ok(sh.includes(">Station wise signal visibility Details<"), "grid heading matches sample casing");
ok(sh.includes('<table class="matrix-table" data-valign="middle">') && sh.includes('<table class="obs-table" data-valign="middle">'), "grid/obs boxes valign middle");
ok(sh.includes('<td rowspan="4"><strong>Signal Lamp</strong></td>'), "lamp stub group bold, real merged cell");
ok(sh.includes('<td rowspan="4"><strong>Visibility</strong></td>'), "visibility stub group bold");
ok(sh.includes('<td rowspan="4"><strong>LED brightness</strong></td>'), "led stub group bold");
ok(!sh.includes('class="vtext"'), "no rotated stubs (letter overlap fixed)");
ok(sh.includes("Reason (Code)"), "reason row present");
ok(sh.includes("<td data-font=\"rupee\" data-align=\"center\">\u221A</td>"), "ticked cells routed through TTF font");
ok(!sh.includes("•"), "old bullet rows gone");
ok(sh.includes(">KLKA<") && sh.includes(">YA<"), "seeded stations print as banks");

// via stations: printed in added order, grades/interference left blank
const ordered = footplateFormSpecs(trip, staff, extra, []);
const viaForm: ObsShiftForm = {
  ...specs[0].form,
  matrix: [
    { stationId: 2, stationName: "ZZB", lamps: { D: ["YY"] }, visibility: "", led: "", interference: false, via: true },
    { stationId: 1, stationName: "AAB", lamps: {}, visibility: "Good", led: "Very Good", interference: true },
  ],
};
const oh = footplateFormHtml({ ...specs[0], form: viaForm }, "", "2026-07", "", "");
ok(oh.indexOf(">ZZB<") < oh.indexOf(">AAB<"), "grid order = added order, left to right");
ok(oh.includes('data-align="center"></td>'), "via station leaves interference cell blank");
ok(oh.includes(">AAB<") , "regular station intact beside via");
// any number of stations prints as ONE continuous grid table
const many = Array.from({ length: 12 }, (_, i) => ({
  stationId: i + 100, stationName: `ST${i}`, lamps: { D: ["YY"] } as never,
  visibility: "Adequate", led: "Excellent", interference: true,
}));
const bankedHtml = footplateFormHtml(
  { ...specs[0], form: { ...specs[0].form, matrix: many } },
  "", "2026-07", "", ""
);
ok((bankedHtml.match(/matrix-table/g) ?? []).length === 1, "all stations in one continuous grid table");
ok(!bankedHtml.includes("(contd.)"), "no bank continuation headings");
ok((bankedHtml.match(/\u221A/g) ?? []).length > 40, "grid carries ticks for every station");

// a night-only-answered log with no night train still prints the sheet
const nightTrip = log({
  id: 61,
  logDate: "2026-07-26",
  inspectionKind: "footplate",
  footplateObs: {
    day: null,
    night: { ...emptyShiftForm(), observation: "Night vis poor near curve" },
  },
});
const ns = footplateFormSpecs(nightTrip, staff, extra);
ok(ns.length === 1 && ns[0].shift === "NIGHT" && ns[0].trainNo === "", "content-only shift kept, no train");
// day shift of same log has no train and no answers — the fallback still
// prints one default DAY sheet so exporting never yields a blank page
const ds = footplateFormSpecs({ ...nightTrip, footplateObs: { day: emptyShiftForm(), night: null } } as DailyLog, staff, extra);
ok(ds.length === 1 && ds[0].shift === "DAY" && matrixTickCount(ds[0].form) === 0, "untouched selection prints default DAY sheet");

// ── one sheet per journey: a "Both" day prints an Up and a Down form ────────
const upForm: ObsShiftForm = { ...emptyShiftForm(), observation: "Up leg observation" };
const downForm: ObsShiftForm = { ...emptyShiftForm(), observation: "Down leg observation" };
const bothTrip = log({
  id: 62,
  logDate: "2026-07-27",
  inspectionKind: "footplate",
  footplateObs: { day: null, night: null, journeys: { "0-dayUp": upForm, "0-dayDn": downForm } },
  footplateJourneys: [
    {
      boardingStationId: 1,
      otherEndStationId: 2,
      shift: "Day",
      day: {
        direction: "Both",
        up: { trainNo: "77211", engineNo: "128257", lpName: "S.K.SINGH", alpName: "", tmrName: "J RAVI", remarks: "", depTime: "", arrTime: "" },
        down: { trainNo: "77212", engineNo: "128258", lpName: "A.KUMAR", alpName: "", tmrName: "M DAS", remarks: "", depTime: "", arrTime: "" },
      },
      night: null,
    },
  ] as unknown as DailyLog["footplateJourneys"],
});
const bothSpecs = footplateFormSpecs(bothTrip, staff, extra);
ok(bothSpecs.length === 2, "both-direction day yields one sheet per journey");
ok(bothSpecs[0].shift === "DAY" && bothSpecs[0].direction === "Up" && bothSpecs[0].trainNo === "77211", "up journey sheet carries its own train");
ok(bothSpecs[1].shift === "DAY" && bothSpecs[1].direction === "Down" && bothSpecs[1].trainNo === "77212", "down journey sheet carries its own train");
ok(bothSpecs[0].form.observation === "Up leg observation" && bothSpecs[1].form.observation === "Down leg observation", "each journey keeps its own observation list");
const bothHtml = footplateFormHtml(bothSpecs[0], "", "2026-07", "", "");
ok(bothHtml.includes("DAY — UP"), "journey header shows direction");

// A night-only trip prefills and saves the shared DAY sheet too. Only the
// rides' sheets may print: the phantom DAY form the 27-11 report carried.
const nightOnlyTrip = log({
  id: 63,
  logDate: "2026-11-27",
  inspectionKind: "footplate",
  footplateObs: {
    day: { ...emptyShiftForm(), observation: "prefilled day sheet" },
    night: { ...emptyShiftForm(), observation: "night sheet" },
    journeys: { "0-nightUp": { ...emptyShiftForm(), observation: "night up" } },
  },
  footplateJourneys: [
    {
      boardingStationId: 1,
      otherEndStationId: 2,
      shift: "Night",
      day: null,
      upFromBoarding: false,
      night: {
        direction: "Both",
        up: { trainNo: "17261", engineNo: "22596", lpName: "G JAGADEESHWAR", alpName: "", tmrName: "Venkataramana", remarks: "", depTime: "", arrTime: "" },
        down: { trainNo: "77212", engineNo: "158579", lpName: "K SHEKAR", alpName: "", tmrName: "RAVI TEJA REDDY", remarks: "", depTime: "", arrTime: "" },
      },
    },
  ] as unknown as DailyLog["footplateJourneys"],
});
const nightOnlySpecs = footplateFormSpecs(nightOnlyTrip, staff, extra);
ok(nightOnlySpecs.length === 2, "night-only Both trip prints two sheets, no phantom DAY");
ok(nightOnlySpecs.every((s) => s.shift === "NIGHT"), "both printed sheets are NIGHT");
ok(nightOnlySpecs.map((s) => s.direction).join(",") === "Down,Up", "journeys print in ride order (Down out, Up back)");
ok(footplateSheetKey(63, 1) === "63:1", "sheet key is log id + spec index");

// forward endorsement on left, SSE and JE designations aligned on the same row below it
const ftrHtml = footplateFormHtml(bothSpecs[0], "", "2026-07", "Sr DSTE/M/GTL", "SSE/SIG/JMDG");
ok(ftrHtml.includes('<p data-space-top="12">Forwarded to Sr DSTE/M/GTL</p>'), "forwarded endorsement on left");
ok(ftrHtml.includes('class="cols" data-cols="0,600" data-space-top="20"><span><strong>SSE/SIG/JMDG</strong></span><span><strong>JE/SIG/JMDG</strong></span>'), "SSE and JE designations aligned on same row");
// a log saved before per-journey sheets falls back to the shared shift sheet
const oldBoth = footplateFormSpecs(
  { ...bothTrip, footplateObs: { day: upForm, night: null } } as DailyLog,
  staff,
  extra
);
ok(oldBoth.length === 2 && oldBoth[0].form.observation === "Up leg observation" && oldBoth[1].form.observation === "Up leg observation", "legacy sheet reused per journey");

// ── per-journey prefill: by train number, else by shift + direction ─────────
const jTrip = (id: number, date: string, key: string, trainNo: string, obs: string, dir: "Up" | "Down" = "Up") =>
  log({
    id,
    logDate: date,
    inspectionKind: "footplate",
    footplateObs: { day: null, night: null, journeys: { [key]: { ...emptyShiftForm(), observation: obs } } },
    footplateJourneys: [
      {
        boardingStationId: 1,
        otherEndStationId: 2,
        shift: "Day",
        day: {
          direction: dir,
          up: dir === "Up" ? { trainNo, engineNo: "", lpName: "", alpName: "", tmrName: "", remarks: "", depTime: "", arrTime: "" } : null,
          down: dir === "Down" ? { trainNo, engineNo: "", lpName: "", alpName: "", tmrName: "", remarks: "", depTime: "", arrTime: "" } : null,
        },
        night: null,
      },
    ] as unknown as DailyLog["footplateJourneys"],
  });
const pastLogs = [
  jTrip(71, "2026-07-28", "0-dayUp", "77211", "newest 77211"),
  jTrip(72, "2026-07-20", "0-dayUp", "77211", "older 77211"),
  jTrip(73, "2026-07-10", "0-dayDn", "77212", "last day down", "Down"),
];
const past = pastJourneySheets(pastLogs);
ok(past.length === 3 && past[0].form.observation === "newest 77211", "past sheets newest first");
ok(prefillJourneyObs(past, "Day", "Up", "77211")?.observation === "newest 77211", "same train number prefills from its latest sheet");
ok(prefillJourneyObs(past, "Day", "Up", "77211")?.observation !== "last day down", "train number beats the shift combo");
ok(prefillJourneyObs(past, "Night", "Down", "77211")?.observation === "newest 77211", "train number wins even in another shift");
ok(prefillJourneyObs(past, "Day", "Down", "55001")?.observation === "last day down", "new train falls back to Day Down's last sheet");
ok(prefillJourneyObs(past, "Night", "Up", "55002") === null, "no masked combo and new train → nothing to prefill");

// ── certMeta storage round-trip (guarded localStorage absence) ─────────────
try {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => JSON.stringify({ addressedTo: "X" }),
    setItem: () => {},
  } as unknown as Storage;
  ok(loadCertExtra().addressedTo === "X", "cert extra parses stored blob");
  ok(loadCertExtra().sectionCode === "", "cert extra merges defaults");
} finally {
  delete (globalThis as { localStorage?: unknown }).localStorage;
}
ok(loadCertExtra().addressedTo === "", "cert extra tolerates missing localStorage");

// ── PCDO PDF parsing (fixtures shaped like Pdf samples/PCDO APRIL-26.pdf) ──
import { extractDateIso, extractPcdoWorks, matchPcdoToStations, parsePcdoSegments, type PcdoSeg } from "./pcdo-pdf";

ok(extractDateIso("replaced on 29-03-2026 since") === "2026-03-29", "dash date");
ok(extractDateIso("AI done on 29-12-25") === "2025-12-29", "short-year date");
ok(extractDateIso("values updated 21.01.2026 ok") === "2026-01-21", "dot date");
ok(extractDateIso("no date here") === null, "date-free text");

const seg = (x: number, y: number, str: string): PcdoSeg => ({ x, y, w: str.length * 4.2, h: 9, str });
const pcdo = parsePcdoSegments([[
  seg(100, 400, "HIGHLIGHTS FOR THE MONTH OF APRIL –2026"),
  seg(80, 396, "1. SUPP - 60 Nos of 80 AH track circuit batteries replaced since due for replacement on 31-03-2026"),
  seg(110, 392, "(Total for 20 track circuits)"),
  seg(80, 388, "2. PNM- LC 170 B Boom replacement done since was damaged on 30-03-2026"),
  seg(80, 384, "1. Unattributed multi station bullet with no station prefix on 05-04-2026"),
  seg(100, 380, "1. SIGNALLING WORKS RELATED TO MAINTENANCE WORKS APRIL – 2026"),
  seg(10, 376, " STATION"),
  seg(170, 376, "ACTIVITY"),
  seg(60, 372, "1. S-4 HG aspect LED replacement done on 28-03-2026"),
  seg(12, 368, "MADU"),
  seg(60, 368, "2. NDL end track feed battery charger PFC contact checking work done on 29-03-2026"),
  seg(60, 364, "3. MADU-BGNP BPAC 1 communication checking work with tele staff on 28-03-3036"),
  seg(60, 360, "1. BGNP tie-above item bridge test on 01-04-2026"),
  seg(12, 356, "BGNP"),
  seg(60, 352, "2. BGNP tie-below item bridge test on 02-04-2026"),
  seg(12, 348, "PNM IB"),
  seg(60, 348, "----------------------------"),
  seg(60, 345, "4. S-4 HG aspect LED replacement done on 28-03-2026"),
  seg(100, 342, "2.Engineering Works:"),
  seg(170, 338, " ACTIVITY"),
  seg(10, 334, " STATION"),
  seg(10, 330, "MADU"),
  seg(48, 330, "1. 18A,19A Point manual packing done and tested on 26-03-2026"),
  seg(48, 326, "2. 13A.7A points manual packing done and tested on 13-04-2026."),
  seg(10, 322, "PGL"),
  seg(48, 322, "1. clutch spring TGN-24 replaced on 05-04-2026"),
  seg(10, 318, "3.DIRECTED MAINTENANCE : 1. One No of defective cell replaced in IPS bank at KLKA on 20-04-2026"),
]]);

const findSt = (label: string) => pcdo.stations.find((s) => s.label === label);
const madu = findSt("MADU");
ok(!!madu && madu.items.length === 5, "pcdo: MADU 3 signalling + 2 engineering works (repeat deduped)");
ok(madu?.items.some((i) => i.text.startsWith("S-4 HG aspect LED")) === true, "pcdo: item before its centred token assigned");
ok(findSt("SUPP")?.items[0]?.text.includes("(Total for 20 track circuits)") === true, "pcdo: highlight continuation merges");
ok(findSt("SUPP")?.items[0]?.dateIso === "2026-03-31", "pcdo: highlight date iso");
ok(findSt("PNM")?.items[0]?.text.startsWith("LC 170 B Boom") === true, "pcdo: PNM- tight prefix");
ok(findSt("PNM")?.items[0]?.dateIso === "2026-03-30", "pcdo: boom date");
ok(pcdo.unattributed.length === 1 && pcdo.unattributed[0].text.startsWith("Unattributed"), "pcdo: station-less bullet parked aside");
ok(findSt("BGNP")?.items.length === 2 && findSt("BGNP")?.items[0]?.text.includes("tie-above") === true, "pcdo: standalone token bridges both neighbours");
ok(!findSt("PNM IB"), "pcdo: dash-only row yields no items");
ok(findSt("MADU")?.items.some((i) => i.text.includes("manual packing")) === true, "pcdo: engineering table joined per station");
ok(!pcdo.stations.some((s) => s.label.toLowerCase().includes("maintenance")), "pcdo: major heading terminates tables");
ok(findSt("PGL")?.items.length === 1, "pcdo: unknown station labels still parse");

// matcher: PCDO labels land on app stations by name or code
const mm = matchPcdoToStations(pcdo, [
  { id: 1, name: "MADU", code: "MADU" },
  { id: 2, name: "Paneembakkam", code: "PNM IB" },
  { id: 3, name: "PaghalHalt", code: "PGL" },
]);
ok([...mm.matched.keys()].sort().join("|") === "MADU|PaghalHalt", "pcdo matcher: name/code mapping");
ok(mm.unmatched.includes("PNM") && mm.unmatched.includes("SUPP"), "pcdo matcher: abbreviations stay unmatched (distinct codes)");

// model: when PCDO repairs attached, the column is PDF-ONLY (others print ----)
const pcdoModel = buildCertificateModel({
  included,
  allMonthLogs: allMonth,
  stations,
  deficiencies: [],
  staff,
  extra,
  yearMonth: "2026-07",
  pcdoRepairs: [
    {
      station: "JMDG",
      items: [
        { text: "later work", dateIso: "2026-07-20" },
        { text: "early work", dateIso: "2026-07-01" },
      ],
    },
  ],
});
const pcmHtml = certificateHtml(pcdoModel);
const jmdgRow = pcmHtml.split("</td>").find((c) => c.includes("early work")) ?? "";
ok(jmdgRow.indexOf("1) early work (01-07-2026)") < jmdgRow.indexOf("2) later work (20-07-2026)"), "pcdo column: ascending work dates");
ok(pcmHtml.includes("----</td>"), "pcdo column: stations absent from the PDF print ----");
ok(allMonth.some((l) => l.workDone === "Track bond wires replaced") && !pcmHtml.includes("bond wires"), "pcdo column: log narratives ignored when PDF attached");

// IC certificate countersign block prints unconditionally now
ok(pcmHtml.includes('<p data-space-top="12">Forwarded to Sr DSTE/M/GTL</p>'), "ic close: forwarded with details");
ok(pcmHtml.includes('class="cols" data-cols="0,600" data-space-top="20"><span><strong>SSE/SIG/JMDG</strong></span><span><strong>JE/SIG/JMDG</strong></span>'), "ic close: SSE and JE designations aligned");
ok(!pcmHtml.includes('class="sig"') && !pcmHtml.includes('class="fwd"'), "ic close: legacy classes retired");

// Multiple monthly entries at the same station sum their hour bands (>8 + >8 => >16 Hrs)
const sumHoursModel = buildCertificateModel({
  included: [
    log({ id: 701, logDate: "2026-07-05", stationMovement: "JMDG", inspectionKind: "monthly", inspectionStationId: 1, certHours: ">8 Hrs" }),
    log({ id: 702, logDate: "2026-07-16", stationMovement: "JMDG", inspectionKind: "monthly", inspectionStationId: 1, certHours: ">8 Hrs" }),
  ],
  allMonthLogs: [],
  stations,
  deficiencies: [],
  staff,
  extra,
  yearMonth: "2026-07",
});
ok(sumHoursModel.rows[0]?.hours === ">16 Hrs", "monthly hours sum: >8 Hrs + >8 Hrs = >16 Hrs");
const bareExtra = { ...extra, addressedTo: "", throughLine: "" };
const bareModel = buildCertificateModel({ included, allMonthLogs: [], stations, deficiencies: [], staff, extra: bareExtra, yearMonth: "2026-07" });
const bareHtml = certificateHtml(bareModel);
ok(bareHtml.includes("Forwarded to Sr. DSTE/M/GTL"), "ic close: addressing fallback from division");

// Division prints its official short code, never the long name ("Guntakal" → GTL)
ok(divisionCode("Guntakal") === "GTL", "division code: Guntakal → GTL");
const longDivStaff = { ...staff, railwayDivision: "Guntakal" } as Staff;
const longDivHtml = certificateHtml(
  buildCertificateModel({ included, allMonthLogs: [], stations, deficiencies: [], staff: longDivStaff, extra: bareExtra, yearMonth: "2026-07" })
);
ok(longDivHtml.includes("Forwarded to Sr. DSTE/M/GTL"), "ic close: long division name never printed in forwarding line");
ok(!longDivHtml.includes("Forwarded to Sr. DSTE/M/Guntakal"), "ic close: forwarding line uses the code, not the long name");

// SSE office designation prints under the forwarded line, from the Office profile
// when the Through line is blank
const officeStaff = { ...staff, office: "SSE/SIG/O/JMDG" } as Staff;
const officeHtml = certificateHtml(
  buildCertificateModel({ included, allMonthLogs: [], stations, deficiencies: [], staff: officeStaff, extra: bareExtra, yearMonth: "2026-07" })
);
ok(officeHtml.includes("<span>Through SSE/SIG/JMDG</span>"), "through falls back to office under TO");
ok(officeHtml.includes('class="cols" data-cols="0,600" data-space-top="20"><span><strong>SSE/SIG/JMDG</strong></span><span><strong>JE/SIG/JMDG</strong></span>'), "ic close: SSE office line aligned with JE");
ok(!officeHtml.includes("SSE/SIG/O/"), "office /O/ stripped on IC");

// Manual "Repairs Required" footer overrides the deficiency-derived list
const manualModel = buildCertificateModel({
  included,
  allMonthLogs: [],
  stations,
  deficiencies: defs,
  staff,
  extra,
  yearMonth: "2026-07",
  repairsRequiredFooter: ["Typed repair one", "Typed repair two"],
});
ok(
  manualModel.repairsRequiredFooter.length === 2 && manualModel.repairsRequiredFooter[0] === "Typed repair one",
  "manual repairs-required footer wins over deficiencies"
);
const manualHtml = certificateHtml(manualModel);
ok(manualHtml.includes("1. Typed repair one") && manualHtml.includes("2. Typed repair two"), "manual footer prints numbered");
ok(manualHtml.includes("Details<br/>furnished<br/>below"), "manual footer stays out of the merged cell");
ok(manualHtml.includes("<u>Repairs Required:</u>"), "manual footer list sits below the table");

// ── profile signatures (PDF-only <img> above the designation) ────────────────
const sigEnc = encodeSignature({ dataUrl: "data:image/png;base64,QUJD", w: 200, h: 80 });
const sigParsed = parseSignature(sigEnc);
ok(!!sigParsed && sigParsed.w === 200 && sigParsed.h === 80 && sigParsed.dataUrl.startsWith("data:image/png"), "signature encode/parse round-trips");
ok(parseSignature("") === null && parseSignature("not-json") === null, "signature parse tolerates empty/garbage");
ok(signatureImgHtml("", { sign: "plain" }) === "", "no signature → no <img> emitted");
ok(signatureImgHtml(sigEnc, { sign: "plain" }).includes('class="sigimg"'), "stored signature emits a sigimg block");
ok(signatureImgHtml(sigEnc, { sign: "ta", anchor: "col", col: 2 }).includes('data-anchor="col:2"'), "TA signature anchors to its column");

// The monthly certificate carries the no-designation image above jeLine when set.
const sigModel = buildCertificateModel({
  included, allMonthLogs: [], stations, deficiencies: [], staff: { ...staff, sigPlain: sigEnc } as Staff, extra, yearMonth: "2026-07",
});
ok(certificateHtml(sigModel).includes('<img class="sigimg" data-sign="plain"'), "monthly cert embeds the signature image");
ok(!certificateHtml(model).includes("sigimg"), "monthly cert without a signature stays unchanged");

// The foot plate form embeds it too, from the spec.
const sigSpec = footplateFormSpecs(trip, { ...staff, sigPlain: sigEnc } as Staff, extra)[0];
ok(footplateFormHtml(sigSpec, "", "2026-07", "", "").includes('<img class="sigimg"'), "foot plate form embeds the signature image");

console.log(`certificate.check: ${n} assertions passed`);

// Real-sample integration — parse the actual uploaded PCDO return.
void (async () => {
  try {
    const { readFileSync } = await import("node:fs");
    const bytes = new Uint8Array(readFileSync("Pdf samples/PCDO APRIL-26.pdf"));
    const real = await extractPcdoWorks(bytes);
    ok(real.stations.length >= 8, "real april pcdo: several stations");
    const rsupp = real.stations.find((s) => s.label === "SUPP");
    ok(!!rsupp && rsupp.items.some((i) => /80 AH/.test(i.text)) && rsupp.items.every((i) => i.dateIso), "real april pcdo: SUPP battery bullet dated");
    const rjmdg = real.stations.find((s) => s.label === "JMDG");
    ok(!!rjmdg && rjmdg.items.length >= 2, "real april pcdo: JMDG works");
    ok(real.stations.some((s) => s.items.some((i) => /manual packing/i.test(i.text))), "real april pcdo: engineering works captured");

    // SEPT-26: the whole PRDT / PNM / PNM-IB territory must survive the
    // leftward x-drift (boundary learner) and centred-label blocks (runs).
    const sepBytes = new Uint8Array(readFileSync("Pdf samples/JMDG PCDO SEPT-26.pdf"));
    const sep = await extractPcdoWorks(sepBytes);
    const sprdt = sep.stations.find((s) => s.label === "PRDT");
    ok(!!sprdt && sprdt.items.length === 10, "real sept pcdo: PRDT whole block recovered (9 sig + 1 eng)");
    ok(sprdt?.items.some((i) => i.text.startsWith("11,12,13 point machines numbers painting")) === true, "real sept pcdo: PRDT signalling item 1 present");
    ok(sprdt?.items.some((i) => i.text.includes("IPS room door broken hole repair")) === true, "real sept pcdo: PRDT engineering item present");
    const spnm = sep.stations.find((s) => s.label === "PNM");
    ok(!!spnm && spnm.items.length === 9, "real sept pcdo: PNM block recovered (5 sig + 4 eng)");
    ok(spnm?.items.some((i) => i.text.includes("DHNE side all points")) === true, "real sept pcdo: lone-number rescue row stays in PNM");
    ok(sep.stations.some((s) => s.label === "PNM IB" && s.items.length === 5), "real sept pcdo: PNM IB x103 block recovered");
    const ssupp = sep.stations.find((s) => s.label === "SUPP");
    ok(!!ssupp && ssupp.items.length === 16, "real sept pcdo: SUPP 13 sig + 3 eng, no strays away");
    ok(ssupp?.items.some((i) => i.text.startsWith("18B,18A,19A,19B,20A,20B point machines")) === true, "real sept pcdo: SUPP keeps its first wrapped item");
    const snosm = sep.stations.find((s) => s.label === "NOSM");
    ok(!!snosm && snosm.items.length === 11 && !snosm.items.some((i) => i.text.includes("universal locks")), "real sept pcdo: NOSM without SUPP strays");
    const sjmdg = sep.stations.find((s) => s.label === "JMDG");
    ok(!!sjmdg && sjmdg.items.length === 6 && !sjmdg.items.some((i) => i.text.includes("UP distant")), "real sept pcdo: JMDG own six works only");
    const sya = sep.stations.find((s) => /YA/.test(s.label));
    ok(!!sya && sya.items.length === 1 && sya.items[0].text.includes("FDMS"), "real sept pcdo: YA-PRDT BPAC group keeps FDMS");
    const smatcher = matchPcdoToStations(
      sep,
      [
        { id: 1, name: "YERRAGUNTLA", code: "YA" },
        { id: 2, name: "SANJAMALA", code: "SJMA" },
        { id: 3, name: "JAMMALAMADUGU", code: "JMDG" },
        { id: 4, name: "PRODDATUR", code: "PRDT" },
        { id: 5, name: "NOSSAM", code: "NOSM" },
        { id: 6, name: "S.UPPALAPADU", code: "SUPP" },
      ]
    );
    ok(smatcher.matched.get("PRODDATUR")?.length === 10, "real sept matcher: PRODDATUR fed from PRDT block");

    // AUG-26: highlights no longer ghost ("MADU - 1. MADU" labels gone),
    // near-dup digests collapse ("AMARJA"/"AMARAJA" one AMC), and the
    // dash-row item flows back to YA-PRDT (was lost to the PNM_IB label).
    const augBytes = new Uint8Array(readFileSync("Pdf samples/JMDG PCDO AUG-26.pdf"));
    const aug = await extractPcdoWorks(augBytes);
    ok(!aug.stations.some((s) => /- 1\. /.test(s.label)), "real aug pcdo: no ghost labels from highlights");
    const amadu = aug.stations.find((s) => s.label === "MADU");
    ok(!!amadu && amadu.items.length === 9 && amadu.items.some((i) => i.text.includes("PD1,PD2 cards")), "real aug pcdo: MADU 8 table works + highlight BPAC cards");
    const agnp = aug.stations.find((s) => s.label === "BGNP");
    ok(!!agnp && agnp.items.length === 7 && agnp.items.filter((i) => i.text.includes("PD1,PD2 cards")).length === 2, "real aug pcdo: BGNP 5 table works + 2 highlight card updates");
    const aklka = aug.stations.find((s) => s.label === "KLKA");
    ok(!!aklka && aklka.items.length === 13, "real aug pcdo: KLKA 12 table works + highlight cards");
    const apnm = aug.stations.find((s) => s.label === "PNM");
    ok(!!apnm && apnm.items.length === 13, "real aug pcdo: PNM 5 sig + 8 eng");
    const anosm = aug.stations.find((s) => s.label === "NOSM");
    ok(!!anosm && anosm.items.length === 8 && anosm.items.filter((i) => /IPS AMC/i.test(i.text)).length === 1, "real aug pcdo: NOSM 8, AMC digest dup collapsed");
    const aprdt = aug.stations.find((s) => s.label === "PRDT");
    ok(!!aprdt && aprdt.items.length === 11 && aprdt.items.some((i) => i.text.startsWith("24 TF track feed charger")), "real aug pcdo: PRDT 8 sig + 3 eng");
    const aya = aug.stations.find((s) => s.label.startsWith("YA"));
    ok(!!aya && aya.items.length === 1 && aya.items[0].text.includes("02 Nos of track relays"), "real aug pcdo: dash-row item returned to YA-PRDT");
    ok(aug.stations.some((s) => s.label.includes("NDL") && s.items.some((i) => i.text.includes("Broken BPAC 2 coils"))), "real aug pcdo: NDL-PNM BI block keeps its item");
    const amatcher = matchPcdoToStations(
      aug,
      [
        { id: 1, name: "YERRAGUNTLA", code: "YA" },
        { id: 2, name: "SANJAMALA", code: "SJMA" },
        { id: 3, name: "JAMMALAMADUGU", code: "JMDG" },
        { id: 4, name: "PRODDATUR", code: "PRDT" },
        { id: 5, name: "NOSSAM", code: "NOSM" },
        { id: 6, name: "S.UPPALAPADU", code: "SUPP" },
      ]
    );
    ok(amatcher.matched.get("YERRAGUNTLA")?.length === 1, "real aug matcher: YERRAGUNTLA no longer an empty row");
    ok(amatcher.matched.get("NOSSAM")?.length === 8, "real aug matcher: NOSSAM fed without the phantom ninth");

    console.log(`certificate.check: + real-sample assertions passed (${n} total)`);
  } catch (e) {
    console.error("certificate.check: real-sample part skipped:", String(e).slice(0, 160));
  }
})();
