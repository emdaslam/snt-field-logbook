"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "./DataProvider";
import { useBackClose } from "@/lib/backButton";
import { api } from "@/lib/api";
import { inputClass, PrimaryButton, Chip, Modal, Field } from "./ui";
import { DEPARTMENTS, STATION_DISTANCE_LABEL, STATION_DISTANCE_OPTIONS, variableKmText, type StationDistance } from "@/lib/types";
import { RAILWAY_ZONES, DEFAULT_RAILWAY_ZONE, divisionsOf, defaultDivisionFor, railwayLabel } from "@/lib/railways";
import { EMPTY_STATION_DRAFT, StationFields, stationPayload, parseSignals, type StationDraft } from "./StationForm";
import { FeatureTutorials } from "./FeatureTutorials";
import { BackupModal } from "./BackupModal";
import { RestoreModal } from "./RestoreModal";
import { FONT_SIZES, FONT_SIZE_LABEL, FONT_FAMILIES, FONT_FAMILY_LABEL, FONT_FAMILY_CSS, THEMES, THEME_LABEL, APP_VERSION } from "@/lib/types";
import { AUTO_TIMINGS } from "@/lib/timingsMode";
import {
  loadAiConfig,
  aiDefaults,
  testAiConnection,
  listAiModels,
  AI_EXPORT_PASSWORD,
  AI_KEYS,
  type AiConfig,
} from "@/lib/aiExport";
import {
  TA_RATE_KEYS,
  TA_RATE_LABEL,
  loadTaGenConfig,
  saveTaGenConfig,
  type TaGenConfig,
  type TaGenWindow,
  type TaRateKey,
} from "@/lib/taGenConfig";
import { defaultNeedsSide } from "@/lib/inspections";
import {
  driveIsConfigured,
  driveStatus,
  signInToDrive,
  signOutFromDrive,
  pullFromDrive,
  refreshDriveTotal,
  type DriveResult,
  type DriveProgress,
} from "@/lib/drive";
import { formatBytes } from "@/lib/backup";
import { parseSignature, encodeSignature } from "@/lib/signature";
import type { Staff, Station, Tag } from "@/db/schema";

const GROUPS = [
  { id: "account", label: "Account & Directory" },
  { id: "tags", label: "Tags & Notifications" },
  { id: "backup", label: "Backup & Drive" },
  { id: "appearance", label: "Appearance & Font Size" },
  { id: "ai", label: "AI Export" },
  { id: "about", label: "About" },
] as const;
type GroupId = (typeof GROUPS)[number]["id"];

/** Minimum horizontal drag distance (px) that commits a tab swipe. */
const SWIPE_THRESHOLD = 48;

export function Settings() {
  const { stations, staff, tags, currentUser, refresh, fontSize, setFontSize, fontFamily, setFontFamily, theme, setTheme, contentScale, setContentScale, reminderDays, setReminderDays, footplateReminder, setFootplateReminder, jointReminder, setJointReminder } = useData();
  const [group, setGroup] = useState<GroupId>("account");
  const [newStation, setNewStation] = useState<StationDraft>(EMPTY_STATION_DRAFT);
  const [editStation, setEditStation] = useState<Station | null>(null);
  const [editStaff, setEditStaff] = useState<Staff | null>(null);
  const [addStaff, setAddStaff] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<{ tag: Tag | null } | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState(false);
  const [reminderDraft, setReminderDraft] = useState("");
  const [editingFpReminder, setEditingFpReminder] = useState(false);
  const [fpDraft, setFpDraft] = useState({
    monthlyEnabled: true,
    monthlyDays: "",
    monthlyWarn: "",
    quarterlyEnabled: true,
    quarterlyDays: "",
    quarterlyWarn: "",
  });
  const [taGen, setTaGen] = useState<TaGenConfig>(() => loadTaGenConfig());
  const [aiCfg, setAiCfg] = useState<AiConfig>(() => loadAiConfig());
  const [aiBaseUrl, setAiBaseUrl] = useState(() => {
    try { return localStorage.getItem(AI_KEYS.baseUrl) ?? ""; } catch { return ""; }
  });
  const [aiApiKey, setAiApiKey] = useState(() => {
    try { return localStorage.getItem(AI_KEYS.apiKey) ?? ""; } catch { return ""; }
  });
  const [aiModel, setAiModel] = useState(() => {
    try { return localStorage.getItem(AI_KEYS.model) ?? ""; } catch { return ""; }
  });
  const [aiModels, setAiModels] = useState<{ id: string }[]>([]);
  const [aiModelsLoading, setAiModelsLoading] = useState(false);
  const [aiModelsErr, setAiModelsErr] = useState<string | null>(null);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiSaveOk, setAiSaveOk] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiEnableOpen, setAiEnableOpen] = useState(false);
  const [aiPw, setAiPw] = useState("");
  const [aiPwErr, setAiPwErr] = useState(false);

  // Horizontal swipe between the tab groups: the content slides in smoothly
  // (see .tab-enter-* in globals.css) and the heading row scrolls the
  // active tab chip into view. touchAction: "pan-y" on the root keeps vertical
  // scrolling native while horizontal moves reach us (even on blank areas).
  const [lastDir, setLastDir] = useState<1 | -1>(1);
  const chipsRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const visibleGroups = AUTO_TIMINGS ? GROUPS : GROUPS.filter((g) => g.id !== "ai");
  const groupIndex = visibleGroups.findIndex((g) => g.id === group);
  const modalOpen = !!(editStaff || addStaff || editStation || editingTag || backupOpen || restoreOpen || aiEnableOpen);

  // Save one signature image (or null to clear) on the current user. The whole
  // record is spread so an unrelated profile edit can never wipe the other
  // signature; only the target field is overridden.
  async function saveSig(field: "sigPlain" | "sigDesignation", encoded: string | null) {
    if (!currentUser) return;
    if (field === "sigPlain") {
      await api.staff.update({ ...currentUser, sigPlain: encoded });
    } else {
      await api.staff.update({ ...currentUser, sigDesignation: encoded });
    }
    await refresh();
  }

  // The native back key closes the open settings modal first
  useBackClose(modalOpen || tutorialOpen, () => {
    if (addStaff) setAddStaff(false);
    else if (editStaff) setEditStaff(null);
    else if (editStation) setEditStation(null);
    else if (editingTag) setEditingTag(null);
    else if (backupOpen) setBackupOpen(false);
    else if (restoreOpen) setRestoreOpen(false);
    else if (aiEnableOpen) setAiEnableOpen(false);
    else setTutorialOpen(false);
  });

  // Footplate reminder draft edit
  const startFpReminderEdit = () => {
    setFpDraft({
      monthlyEnabled: footplateReminder.monthly.enabled,
      monthlyDays: footplateReminder.monthly.periodicityDays != null ? String(footplateReminder.monthly.periodicityDays) : "",
      monthlyWarn: footplateReminder.monthly.warnDays != null ? String(footplateReminder.monthly.warnDays) : "",
      quarterlyEnabled: footplateReminder.quarterly.enabled,
      quarterlyDays: footplateReminder.quarterly.periodicityDays != null ? String(footplateReminder.quarterly.periodicityDays) : "",
      quarterlyWarn: footplateReminder.quarterly.warnDays != null ? String(footplateReminder.quarterly.warnDays) : "",
    });
    setEditingFpReminder(true);
  };
  const saveFpReminder = () => {
    const days = (s: string): number | null => {
      const v = Math.round(Number(s));
      return s.trim() !== "" && Number.isFinite(v) && v >= 1 ? v : null;
    };
    const warn = (s: string): number | null => {
      const v = Math.round(Number(s));
      return s.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
    };
    setFootplateReminder({
      monthly: {
        enabled: fpDraft.monthlyEnabled,
        periodicityDays: days(fpDraft.monthlyDays),
        warnDays: warn(fpDraft.monthlyWarn),
      },
      quarterly: {
        enabled: fpDraft.quarterlyEnabled,
        periodicityDays: days(fpDraft.quarterlyDays),
        warnDays: warn(fpDraft.quarterlyWarn),
      },
    });
    setEditingFpReminder(false);
  };

  // Joint inspection reminder draft edit
  const [editingJointReminder, setEditingJointReminder] = useState(false);
  const [jrDraft, setJrDraft] = useState({
    halfYearlyEnabled: true,
    halfYearlyDays: "",
    halfYearlyWarn: "",
    quarterlyEnabled: true,
    quarterlyDays: "",
    quarterlyWarn: "",
  });
  const startJointReminderEdit = () => {
    setJrDraft({
      halfYearlyEnabled: jointReminder["half yearly"].enabled,
      halfYearlyDays: jointReminder["half yearly"].periodicityDays != null ? String(jointReminder["half yearly"].periodicityDays) : "",
      halfYearlyWarn: jointReminder["half yearly"].warnDays != null ? String(jointReminder["half yearly"].warnDays) : "",
      quarterlyEnabled: jointReminder.quarterly.enabled,
      quarterlyDays: jointReminder.quarterly.periodicityDays != null ? String(jointReminder.quarterly.periodicityDays) : "",
      quarterlyWarn: jointReminder.quarterly.warnDays != null ? String(jointReminder.quarterly.warnDays) : "",
    });
    setEditingJointReminder(true);
  };
  const saveJointReminder = () => {
    const days = (s: string): number | null => {
      const v = Math.round(Number(s));
      return s.trim() !== "" && Number.isFinite(v) && v >= 1 ? v : null;
    };
    const warn = (s: string): number | null => {
      const v = Math.round(Number(s));
      return s.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
    };
    setJointReminder({
      "half yearly": {
        enabled: jrDraft.halfYearlyEnabled,
        periodicityDays: days(jrDraft.halfYearlyDays),
        warnDays: warn(jrDraft.halfYearlyWarn),
      },
      quarterly: {
        enabled: jrDraft.quarterlyEnabled,
        periodicityDays: days(jrDraft.quarterlyDays),
        warnDays: warn(jrDraft.quarterlyWarn),
      },
    });
    setEditingJointReminder(false);
  };

  // Keep the active tab chip visible/centred in the heading row.
  useEffect(() => {
    const active = chipsRef.current?.querySelector<HTMLElement>(`[data-group="${group}"]`);
    active?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [group]);

  const selectGroup = (g: GroupId) => {
    const i = visibleGroups.findIndex((x) => x.id === g);
    setLastDir(i >= groupIndex ? 1 : -1);
    setGroup(g);
  };

  const persistAi = (patch: { enabled?: boolean; baseUrl?: string; apiKey?: string; model?: string }) => {
    try {
      if (patch.enabled !== undefined) localStorage.setItem(AI_KEYS.enabled, patch.enabled ? "1" : "0");
      if (patch.baseUrl !== undefined) localStorage.setItem(AI_KEYS.baseUrl, patch.baseUrl);
      if (patch.apiKey !== undefined) localStorage.setItem(AI_KEYS.apiKey, patch.apiKey);
      if (patch.model !== undefined) localStorage.setItem(AI_KEYS.model, patch.model);
    } catch {
      /* storage unavailable */
    }
    setAiCfg(loadAiConfig());
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (modalOpen) return;
    const t = e.touches[0];
    swipeStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipeStart.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    // Only clearly-horizontal gestures switch tabs; vertical pans scroll.
    if (Math.abs(dx) <= Math.abs(dy) || Math.abs(dx) < SWIPE_THRESHOLD) return;
    swipeStart.current = null;
    const next = visibleGroups[groupIndex + (dx < 0 ? 1 : -1)];
    if (next) selectGroup(next.id);
  };
  const onTouchEnd = () => {
    swipeStart.current = null;
  };

  const stationLabel = (ids: number[]) =>
    ids.length === 0
      ? "No stations"
      : ids.map((id) => stations.find((s) => s.id === id)?.name ?? "?").join(", ");

  return (
    <div
      className="space-y-4 p-4 pb-24 landscape:flex landscape:h-full landscape:min-h-0 landscape:flex-1 landscape:flex-col landscape:overflow-hidden landscape:space-y-0 landscape:p-0 landscape:pb-0"
      style={{ touchAction: "pan-y" }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div className="landscape:flex landscape:min-h-0 landscape:flex-1 landscape:overflow-hidden">
      <div className="sticky top-0 z-10 -mx-4 bg-slate-100/95 px-3 pb-2 pt-1 backdrop-blur landscape:static landscape:mx-0 landscape:w-[13rem] landscape:flex-shrink-0 landscape:overflow-y-auto landscape:border-r landscape:border-slate-200/80 landscape:px-3 landscape:py-3">
        <div ref={chipsRef} className="flex gap-1 overflow-x-auto rounded-2xl bg-slate-200/70 p-1 ring-1 ring-slate-200/80 landscape:flex-col landscape:overflow-visible">
          {visibleGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              data-group={g.id}
              onClick={() => selectGroup(g.id)}
              className={`flex-shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-semibold transition active:scale-[0.98] landscape:w-full landscape:text-left ${
                 group === g.id
                   ? "lift bg-surface text-blue-800 ring-1 ring-black/5"
                   : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div
        key={group}
        className={`space-y-4 ${lastDir === 1 ? "tab-enter-right" : "tab-enter-left"} landscape:min-h-0 landscape:flex-1 landscape:overflow-y-auto landscape:p-4`}
      >
      {group === "account" && (
        <>
      {/* Current User Profile */}
      <Section title="My Profile" accent="#2563eb">
        {currentUser ? (
          <div>
            <p className="text-sm font-semibold tracking-tight text-slate-800">
              {currentUser.name}
              {currentUser.designation ? <span className="font-medium text-slate-500"> · {currentUser.designation}</span> : null}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{currentUser.department} · {stationLabel(currentUser.stationIds)}</p>
            <p className="text-xs text-slate-500">{railwayLabel(currentUser.railwayZone, currentUser.railwayDivision)}</p>
            <button
              onClick={() => setEditStaff(currentUser)}
              className="mt-3 rounded-xl bg-gradient-to-b from-blue-700 to-blue-800 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-900/20 transition hover:from-blue-600 hover:to-blue-700 active:scale-[0.98]"
            >
              Edit My Profile
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate-400">No current user set. Add staff and mark one as “current user”.</p>
        )}
      </Section>

      {currentUser && (
        <Section title="Signatures" accent="#7c3aed">
          <p className="mb-3 text-xs text-slate-500">
            Stored with your profile and backed up with it. Printed above the signature line in PDF
            exports only — Word and Excel leave them out.
          </p>
          <SignatureField
            label="Signature (no designation)"
            hint="Diary, Muster, Monthly certificate and Foot plate"
            value={currentUser.sigPlain ?? ""}
            onSet={(v) => saveSig("sigPlain", v)}
          />
          <SignatureField
            label="Signature (with designation)"
            hint="TA Journal"
            value={currentUser.sigDesignation ?? ""}
            onSet={(v) => saveSig("sigDesignation", v)}
          />
        </Section>
      )}

      {/* Stations */}
      <Section title="Manage Stations" accent="#0e7490">
        <div className="mb-3 space-y-2">
          <StationFields draft={newStation} onChange={setNewStation} />
          <button
            onClick={async () => {
              if (!newStation.name.trim()) return;
              await api.stations.create(stationPayload(newStation));
              setNewStation(EMPTY_STATION_DRAFT);
              await refresh();
            }}
            className="rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-emerald-900/20 transition hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98]"
          >
            Add
          </button>
        </div>
        <ul className="space-y-1.5">
          {stations.map((s) => {
            const isHq = currentUser?.headquartersStationId != null && s.id === currentUser.headquartersStationId;
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-slate-800">
                    {s.name} {s.code && <span className="text-slate-400">({s.code})</span>}
                    {isHq && <span className="ml-1 inline-block align-middle"><Chip label="HQ" color="#059669" /></span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    {STATION_DISTANCE_LABEL[(s.distanceFromHq ?? "below8") as StationDistance]}
                    {s.distanceFromHq === "variable" && variableKmText(s.variableKm) != null
                      ? ` · at ${s.variableKm} KMs`
                      : ""}
                    {" · "}
                    {s.travelMin === s.travelMax
                      ? `${s.travelMin ?? 0} min`
                      : `${s.travelMin ?? 0}–${s.travelMax ?? 0} min`} from HQ
                  </span>
                </span>
                <span className="flex flex-shrink-0 gap-1">
                  <button onClick={() => setEditStation(s)} className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 active:scale-95">Edit</button>
                  <button onClick={async () => { if (confirm("Remove station?")) { await api.stations.remove(s.id); await refresh(); } }} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 active:scale-95">Remove</button>
                </span>
              </li>
            );
          })}
        </ul>
      </Section>

      {/* TA Auto-Generation — personal (auto timings) build only */}
      {AUTO_TIMINGS && (
        <Section title="TA Auto-Generation" accent="#d97706">
          <p className="mb-3 text-xs text-slate-500">
            Choose the departure window, return-arrival window and tour-duration condition used to
            auto-generate the timings in the Diary / TA Journal exports, per TA rate. The station
            reach times are still derived from each station’s travel time from HQ.
          </p>
          {TA_RATE_KEYS.map((k) => (
            <TaWindowEditor
              key={k}
              rate={k}
              value={taGen[k]}
              onChange={(v) => setTaGen((prev) => ({ ...prev, [k]: v }))}
            />
          ))}
          <div className="mt-3 flex items-center justify-end gap-3">
            <button
              onClick={() => setTaGen(loadTaGenConfig())}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
            >
              Reset
            </button>
            <PrimaryButton onClick={() => saveTaGenConfig(taGen)}>Save TA Settings</PrimaryButton>
          </div>
        </Section>
      )}

      {/* Staff Directory (editable) */}
      <Section title="Staff Directory" accent="#7c3aed">
        <div className="mb-3 flex justify-end">
          <button onClick={() => setAddStaff(true)} className="rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 px-3 py-1.5 text-sm font-semibold text-white shadow-md shadow-emerald-900/20 transition hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98]">
            + Add Staff
          </button>
        </div>
        <ul className="space-y-1.5">
          {staff.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-slate-800">
                  {s.name} {s.isCurrentUser && <span className="ml-1 inline-block align-middle"><Chip label="You" color="#059669" /></span>}
                </p>
                <p className="text-xs text-slate-500">{s.designation ?? "—"} · {s.department ?? "—"}</p>
                <p className="text-xs text-slate-400">Stations: {stationLabel(s.stationIds)}</p>
                <p className="text-xs text-slate-400">
                  HQ: {stations.find((x) => x.id === s.headquartersStationId)?.name ?? "not set"}
                </p>
              </div>
              <div className="flex flex-shrink-0 gap-1">
                <button onClick={() => setEditStaff(s)} className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 active:scale-95">Edit</button>
                <button onClick={async () => { if (confirm("Delete this staff member?")) { await api.staff.remove(s.id); await refresh(); } }} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 active:scale-95">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
        </>
      )}

      {group === "tags" && (
        <>
      {/* Tags */}
      <Section title="Manage Custom Tags" accent="#7c3aed">
        <div className="mb-3 flex justify-end">
          <button
            onClick={() => setEditingTag({ tag: null })}
            className="rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 px-3 py-1.5 text-sm font-semibold text-white shadow-md shadow-emerald-900/20 transition hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98]"
          >
            + Add Tag
          </button>
        </div>
        <ul className="space-y-1.5">
          {tags.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm">
              <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <Chip label={t.name} color={t.color} />
                  {t.needsSide && (
                    <span className="text-[10px] font-medium text-slate-400">asks for side</span>
                  )}
                </span>
                <span className="text-xs text-slate-400">
                  {t.remindEnabled ? (
                    <>
                      every {t.remindIntervalDays || "—"} day{t.remindIntervalDays !== 1 ? "s" : ""} · warn{" "}
                      {t.remindBeforeDays || "—"} day{t.remindBeforeDays !== 1 ? "s" : ""} before
                    </>
                  ) : (
                    "no reminder"
                  )}
                </span>
              </span>
              <span className="flex flex-shrink-0 gap-1">
                <button onClick={() => setEditingTag({ tag: t })} className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 active:scale-95">
                  Edit
                </button>
                <button
                  onClick={async () => {
                    if (confirm("Delete this tag? It will be removed from all entries.")) {
                      await api.tags.remove(t.id);
                      await refresh();
                    }
                  }}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 active:scale-95"
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
          {tags.length === 0 && <p className="py-3 text-sm text-slate-400">No custom tags yet.</p>}
        </ul>
        <p className="mt-2 text-xs text-slate-400">
          Toggle <strong>Remind me</strong> to get a notification for any tag’s next due date — inspection
          tags (e.g. “point oiling”, “monthly inspection”) are tracked per station/side, every other tag by
          its last use. Tick <strong>asks for side</strong> to be asked which station side the work was done
          towards when the tag is picked in a log entry.
        </p>
      </Section>

      {/* Notifications */}
      <Section title="Notifications" accent="#dc2626">
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
          <p className="text-sm font-semibold text-slate-800">
            Deficiency and planned work reminder
          </p>
          <p className="mb-3 mt-1 text-xs text-slate-400">
            Days before a due date to start warning about deficiency tasks and planned works.
          </p>
          {!editingReminder ? (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-700">
                Current: <strong>{reminderDays}</strong> day{reminderDays !== 1 ? "s" : ""}
              </span>
              <button
                onClick={() => {
                  setReminderDraft(String(reminderDays));
                  setEditingReminder(true);
                }}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 active:scale-[0.98]"
              >
                Edit
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={30}
                value={reminderDraft}
                onChange={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (!Number.isFinite(v)) return;
                  setReminderDraft(String(v));
                }}
                className="w-20 rounded-xl border border-slate-200 bg-surface px-2 py-2 text-center text-sm text-slate-800"
              />
              <PrimaryButton
                onClick={() => {
                  setReminderDays(Number(reminderDraft));
                  setEditingReminder(false);
                }}
              >
                Save
              </PrimaryButton>
              <button
                onClick={() => setEditingReminder(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Default is 3 days. Overdue items always warn regardless of this value.
        </p>
        <div className="mt-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
          <p className="text-sm font-semibold text-slate-800">
            Footplate inspection reminder
          </p>
          <p className="mb-3 mt-1 text-xs text-slate-400">
            Every direction (Up / Down) you do for Day and Night is tracked
            separately: after the periodicity passes from its last done date, a
            reminder starts a set number of days before it is due.
          </p>
          {!editingFpReminder ? (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-700">
                Monthly {footplateReminder.monthly.enabled ? "on" : "off"} ·
                Quarterly {footplateReminder.quarterly.enabled ? "on" : "off"}
              </span>
              <button
                onClick={startFpReminderEdit}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 active:scale-[0.98]"
              >
                Edit
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {(["monthly", "quarterly"] as const).map((per) => (
                <div
                  key={per}
                  className="rounded-xl border border-slate-100 bg-surface p-3"
                >
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={
                        per === "monthly"
                          ? fpDraft.monthlyEnabled
                          : fpDraft.quarterlyEnabled
                      }
                      onChange={(e) =>
                        setFpDraft((d) =>
                          per === "monthly"
                            ? { ...d, monthlyEnabled: e.target.checked }
                            : { ...d, quarterlyEnabled: e.target.checked }
                        )
                      }
                      className="h-4 w-4 accent-blue-800"
                    />
                    Remind me before the {per} footplate inspection is due
                  </label>
                  <div className="mt-2 flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      Periodicity (days)
                      <input
                        type="number"
                        min={1}
                        disabled={
                          per === "monthly"
                            ? !fpDraft.monthlyEnabled
                            : !fpDraft.quarterlyEnabled
                        }
                        value={
                          per === "monthly"
                            ? fpDraft.monthlyDays
                            : fpDraft.quarterlyDays
                        }
                        onChange={(e) =>
                          setFpDraft((d) =>
                            per === "monthly"
                              ? { ...d, monthlyDays: e.target.value }
                              : { ...d, quarterlyDays: e.target.value }
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-sm text-slate-800"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      Warn (days before due)
                      <input
                        type="number"
                        min={0}
                        disabled={
                          per === "monthly"
                            ? !fpDraft.monthlyEnabled
                            : !fpDraft.quarterlyEnabled
                        }
                        value={
                          per === "monthly"
                            ? fpDraft.monthlyWarn
                            : fpDraft.quarterlyWarn
                        }
                        onChange={(e) =>
                          setFpDraft((d) =>
                            per === "monthly"
                              ? { ...d, monthlyWarn: e.target.value }
                              : { ...d, quarterlyWarn: e.target.value }
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-sm text-slate-800"
                      />
                    </label>
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <PrimaryButton onClick={saveFpReminder}>Save</PrimaryButton>
                <button
                  onClick={() => setEditingFpReminder(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Blank fields keep the defaults: monthly every 30 days, warned 5 days
          before due; quarterly every 90 days, warned 5 days before due.
          Overdue footplate inspections always warn regardless.
        </p>
        <div className="mt-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
          <p className="text-sm font-semibold text-slate-800">
            Joint inspection reminder
          </p>
          <p className="mb-3 mt-1 text-xs text-slate-400">
            Every joint inspection is tracked per station and per partner
            department (Engg / OHE), each on its own half yearly or quarterly
            cycle: after the periodicity passes from its last done date, a
            reminder starts a set number of days before it is due.
          </p>
          {!editingJointReminder ? (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-700">
                Half yearly {jointReminder["half yearly"].enabled ? "on" : "off"} ·
                Quarterly {jointReminder.quarterly.enabled ? "on" : "off"}
              </span>
              <button
                onClick={startJointReminderEdit}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 active:scale-[0.98]"
              >
                Edit
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {(["half yearly", "quarterly"] as const).map((per) => (
                <div
                  key={per}
                  className="rounded-xl border border-slate-100 bg-surface p-3"
                >
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={
                        per === "half yearly"
                          ? jrDraft.halfYearlyEnabled
                          : jrDraft.quarterlyEnabled
                      }
                      onChange={(e) =>
                        setJrDraft((d) =>
                          per === "half yearly"
                            ? { ...d, halfYearlyEnabled: e.target.checked }
                            : { ...d, quarterlyEnabled: e.target.checked }
                        )
                      }
                      className="h-4 w-4 accent-blue-800"
                    />
                    Remind me before the {per} joint inspection is due
                  </label>
                  <div className="mt-2 flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      Periodicity (days)
                      <input
                        type="number"
                        min={1}
                        disabled={
                          per === "half yearly"
                            ? !jrDraft.halfYearlyEnabled
                            : !jrDraft.quarterlyEnabled
                        }
                        value={
                          per === "half yearly" ? jrDraft.halfYearlyDays : jrDraft.quarterlyDays
                        }
                        onChange={(e) =>
                          setJrDraft((d) =>
                            per === "half yearly"
                              ? { ...d, halfYearlyDays: e.target.value }
                              : { ...d, quarterlyDays: e.target.value }
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-sm text-slate-800"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      Warn (days before due)
                      <input
                        type="number"
                        min={0}
                        disabled={
                          per === "half yearly"
                            ? !jrDraft.halfYearlyEnabled
                            : !jrDraft.quarterlyEnabled
                        }
                        value={
                          per === "half yearly" ? jrDraft.halfYearlyWarn : jrDraft.quarterlyWarn
                        }
                        onChange={(e) =>
                          setJrDraft((d) =>
                            per === "half yearly"
                              ? { ...d, halfYearlyWarn: e.target.value }
                              : { ...d, quarterlyWarn: e.target.value }
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-sm text-slate-800"
                      />
                    </label>
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <PrimaryButton onClick={saveJointReminder}>Save</PrimaryButton>
                <button
                  onClick={() => setEditingJointReminder(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Blank fields keep the defaults: half yearly every 180 days, warned 5
          days before due; quarterly every 90 days, warned 5 days before due.
          Overdue joint inspections always warn regardless.
        </p>
      </Section>
        </>
      )}

      {group === "backup" && (
        <>
      {/* Backup */}
      <Section title="Data Backup & Restore" accent="#059669">
        <div className="flex flex-wrap gap-2">
          <PrimaryButton onClick={() => setBackupOpen(true)}>Export Database (JSON)</PrimaryButton>
          <button
            onClick={() => setRestoreOpen(true)}
            className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 active:scale-[0.98]"
          >
            Import / Restore JSON
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          This app works fully offline — all records live on this device only. Export a backup file regularly
          and keep it somewhere safe; importing it restores everything. Importing replaces all existing data.
        </p>
      </Section>

      {/* Google Drive sync */}
      <DriveSyncSection />
        </>
      )}

      {group === "appearance" && (
        <>
      {/* Appearance */}
      <Section title="Appearance" accent="#4f46e5">
        <p className="mb-2 text-sm font-medium text-slate-600">Theme</p>
        <div className="grid grid-cols-2 gap-2 landscape:grid-cols-4">
          {THEMES.map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition active:scale-[0.98] ${
                theme === t
                  ? "lift border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-100"
                  : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              {THEME_LABEL[t]}
            </button>
          ))}
        </div>
        <p className="mb-2 text-sm font-medium text-slate-600">Font style</p>
        <div className="grid grid-cols-2 gap-2 landscape:grid-cols-4">
          {FONT_FAMILIES.map((f) => (
            <button
              key={f}
              onClick={() => setFontFamily(f)}
              className={`rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition active:scale-[0.98] ${
                fontFamily === f
                  ? "lift border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-100"
                  : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
              }`}
              style={{ fontFamily: FONT_FAMILY_CSS[f] }}
            >
              {FONT_FAMILY_LABEL[f]}
            </button>
          ))}
        </div>
        <p className="mb-2 text-sm font-medium text-slate-600">Font size (applies to the whole app)</p>
        <div className="flex gap-2">
          {FONT_SIZES.map((f) => (
            <button
              key={f}
              onClick={() => setFontSize(f)}
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium capitalize transition active:scale-[0.98] ${
                fontSize === f
                  ? "lift border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-100"
                  : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              {FONT_SIZE_LABEL[f]}
            </button>
          ))}
        </div>
        <p className="mb-2 mt-3 text-sm font-medium text-slate-600">
          Entry text size (log entries, deficiencies, planned works)
        </p>
        <div className="flex gap-2">
          {[
            { v: 100, l: "Normal" },
            { v: 125, l: "Larger" },
            { v: 150, l: "Largest" },
          ].map((o) => (
            <button
              key={o.v}
              onClick={() => setContentScale(o.v)}
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition active:scale-[0.98] ${
                contentScale === o.v
                  ? "lift border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-100"
                  : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              {o.l}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Scales only the written text of logged entries, deficiencies and planned works on the Home and
          Tasks tabs. The rest of the app keeps the font size chosen above.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          PDF exports ask for their own text size on every export and remember the last one used per export type.
        </p>
      </Section>
        </>
      )}

      {group === "ai" && AUTO_TIMINGS && (
        <Section title="AI Export Polish" accent="#0284c7">
          <p className="mb-3 text-sm text-slate-600">
            When enabled, Colour and plain PDF / Word exports ask your AI model for layout polish — palette, column widths, cell padding, zebra rows and Total-row tint — then apply it. If the AI is unreachable the export keeps the standard modern colour look. Excel never goes through the AI.
          </p>
          <button
            onClick={() => (aiCfg.enabled ? persistAi({ enabled: false }) : setAiEnableOpen(true))}
            className={`w-full rounded-xl border px-3 py-2.5 text-sm font-medium transition active:scale-[0.98] ${
              aiCfg.enabled
                 ? "lift border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {aiCfg.enabled ? "Enabled" : "Disabled"}
          </button>
          <p className="mt-2 mb-4 text-xs text-slate-400">
            Switching on asks for a password; switching off does not. The key stays on this device (and in Settings backup).
          </p>
          <Field label="Base URL">
            <input
              className={inputClass}
              value={aiBaseUrl}
              placeholder={aiDefaults().baseUrl || "https://api.openai.com/v1"}
              onChange={(e) => setAiBaseUrl(e.target.value)}
            />
          </Field>
          <Field label="API key">
            <input
              type="password"
              className={inputClass}
              value={aiApiKey}
              placeholder={aiCfg.hasCredential && !aiApiKey ? "Using the build default" : "sk-..."}
              onChange={(e) => setAiApiKey(e.target.value)}
            />
          </Field>
          <Field label="Model">
            <div className="flex gap-2">
              <select
                className={`${inputClass} flex-1`}
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
              >
                <option value="">— select or type below —</option>
                {aiModels.map((m) => (
                  <option key={m.id} value={m.id}>{m.id}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={aiModelsLoading}
                onClick={async () => {
                  setAiModelsLoading(true);
                  setAiModelsErr(null);
                  const r = await listAiModels(loadAiConfig());
                  if (r.models.length > 0) {
                    setAiModels(r.models);
                    setAiModel(r.models.find((m) => m.id === aiModel)?.id ?? r.models[0].id ?? "");
                  } else {
                    setAiModelsErr(r.error ?? "No models returned.");
                  }
                  setAiModelsLoading(false);
                }}
                className="rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                {aiModelsLoading ? "…" : "Load models"}
              </button>
            </div>
            {aiModelsErr && <p className="mt-1 text-xs text-red-600">{aiModelsErr}</p>}
          </Field>
          <button
            disabled={aiSaving}
            onClick={() => {
              setAiSaving(true);
              setAiSaveOk(false);
              persistAi({ baseUrl: aiBaseUrl, apiKey: aiApiKey, model: aiModel });
              setTimeout(() => { setAiSaveOk(true); setAiSaving(false); }, 400);
            }}
            className="mt-3 w-full rounded-xl bg-gradient-to-b from-blue-700 to-blue-800 px-3 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-900/20 transition hover:from-blue-600 hover:to-blue-700 disabled:opacity-50"
          >
            {aiSaving ? "Saving…" : aiSaveOk ? "Saved" : "Save settings"}
          </button>
          <button
            disabled={aiTesting}
            onClick={async () => {
              setAiTesting(true);
              setAiTestMsg(null);
              const r = await testAiConnection(loadAiConfig());
              setAiTestMsg({ ok: r.ok, text: r.message });
              setAiTesting(false);
            }}
            className="mt-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-50"
          >
            {aiTesting ? "Testing…" : "Test connection"}
          </button>
          {aiTestMsg && (
            <p className={`mt-2 text-sm ${aiTestMsg.ok ? "text-emerald-700" : "text-red-600"}`}>
              {aiTestMsg.text}
            </p>
          )}
        </Section>
      )}

      {group === "about" && (
      <Section title="About" accent="#1e3a8a">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-blue-900 text-2xl font-black text-white shadow-md shadow-blue-900/30">
            S&amp;T
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-slate-800">S&amp;T Field Logbook</p>
            <p className="text-xs text-slate-500">Version {APP_VERSION}</p>
            <p className="mt-1 text-xs text-slate-500">
              Developed by <span className="font-semibold text-slate-700">E.MD. Aslam, JE/SIG/JMDG</span>
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-400">
          An offline-first field logbook for Railway S&amp;T section staff: daily log entries, inspections,
          deficiencies, planned works, PCDO records, reminders and PDF exports. Data stays on this device
          and can be backed up to Google Drive.
        </p>
        <div className="mt-4 flex flex-col gap-2">
        <button
          onClick={() => setTutorialOpen(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-surface p-3 text-left shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3" /></svg>
          </span>
          <span className="text-sm font-semibold text-slate-800">Watch tutorials</span>
        </button>
        <button
          onClick={() => window.open("https://chat.whatsapp.com/Czo7IqkoKz50HAXsCktdRf?s=cl&p=a&ilr=1", "_blank", "noopener")}
          className="flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-surface p-3 text-left shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          </span>
          <span className="text-sm font-semibold text-slate-800">Join WhatsApp feedback group</span>
        </button>
        <p className="mt-4 text-xs leading-snug text-slate-500">
          This group is the central hub for the Signalling &amp; Telecom department&apos;s official PDFs, technical manuals, and important updates.
        </p>
        <button
          onClick={() => window.open("https://t.me/+H41qMXKWHow2MzY1", "_blank", "noopener")}
          className="flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-surface p-3 text-left shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
          </span>
          <span className="text-sm font-semibold text-slate-800">S&amp;T manuals Telegram group</span>
        </button>
        <button
          onClick={() => window.open("https://chat.whatsapp.com/JFZMkGBHbnnG2BezVzrqOg", "_blank", "noopener")}
          className="flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-surface p-3 text-left shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
          </span>
          <span className="text-sm font-semibold text-slate-800">S&amp;T manuals WhatsApp group</span>
        </button>
        </div>
      </Section>
      )}

      </div>
      </div>

      {(editStaff || addStaff) && (
        <StaffEditor
          existing={editStaff}
          onClose={() => { setEditStaff(null); setAddStaff(false); }}
        />
      )}
      {editStation && (
        <StationEditor
          station={editStation}
          onClose={async () => { setEditStation(null); await refresh(); }}
        />
      )}
      {editingTag && (
        <TagEditor
          existing={editingTag.tag}
          onClose={async () => { setEditingTag(null); await refresh(); }}
        />
      )}
      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} />
      <RestoreModal open={restoreOpen} onClose={() => setRestoreOpen(false)} />
      <Modal
        open={aiEnableOpen}
        onClose={() => { setAiEnableOpen(false); setAiPw(""); setAiPwErr(false); }}
        title="Enable AI Export Polish"
      >
        <p className="mb-3 text-sm text-slate-600">
          Entering the password switches on AI polish for Colour PDF and Word exports. It can be switched back off any time from here (no password needed).
        </p>
        <input
          type="password"
          value={aiPw}
          onChange={(e) => { setAiPw(e.target.value); setAiPwErr(false); }}
          className={inputClass}
          placeholder="Password"
          autoFocus
        />
        {aiPwErr && <p className="mt-2 text-sm text-red-600">Incorrect password — try again.</p>}
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => {
              if (aiPw === AI_EXPORT_PASSWORD) {
                persistAi({ enabled: true });
                setAiEnableOpen(false);
                setAiPw("");
                setAiPwErr(false);
              } else setAiPwErr(true);
            }}
            className="flex-1 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-900"
          >
            Enable
          </button>
          <button
            onClick={() => { setAiEnableOpen(false); setAiPw(""); setAiPwErr(false); }}
            className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600"
          >
            Cancel
          </button>
        </div>
      </Modal>
      {tutorialOpen && <FeatureTutorials replay onClose={() => setTutorialOpen(false)} />}
    </div>
  );
}

function StaffEditor({ existing, onClose }: { existing: Staff | null; onClose: () => void }) {
  const { stations, staff, refresh } = useData();
  const [form, setForm] = useState({
    name: existing?.name ?? "",
    designation: existing?.designation ?? "",
    office: existing?.office ?? "",
    pfNo: existing?.pfNo ?? "",
    buNo: existing?.buNo ?? "",
    phone: existing?.phone ?? "",
    email: existing?.email ?? "",
    department: existing?.department ?? "Signalling",
    payMetric: existing?.payMetric ?? "",
    pay: existing?.pay ?? "",
    taRate: existing?.taRate != null && existing.taRate !== "" ? String(existing.taRate) : "",
    stationIds: existing?.stationIds ?? [],
    headquartersStationId: existing?.headquartersStationId ?? null,
    railwayZone: existing?.railwayZone?.trim() || DEFAULT_RAILWAY_ZONE,
    railwayDivision:
      existing?.railwayDivision?.trim() ||
      defaultDivisionFor(existing?.railwayZone?.trim() || DEFAULT_RAILWAY_ZONE),
    isCurrentUser: existing?.isCurrentUser ?? false,
  });
  const [saving, setSaving] = useState(false);

  const anyCurrent = staff.some((s) => s.isCurrentUser && s.id !== existing?.id);

  function toggleStation(id: number) {
    setForm((f) => ({
      ...f,
      stationIds: f.stationIds.includes(id) ? f.stationIds.filter((x) => x !== id) : [...f.stationIds, id],
    }));
  }

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    // If setting this staff as current user, unset any other current user first
    if (form.isCurrentUser && anyCurrent) {
      const others = staff.filter((s) => s.isCurrentUser && s.id !== existing?.id);
      for (const o of others) {
        await api.staff.update({ ...o, isCurrentUser: false });
      }
    }
    if (existing) await api.staff.update({ id: existing.id, ...form, taRate: form.taRate !== "" ? form.taRate : null });
    else await api.staff.create({ ...form, taRate: form.taRate !== "" ? form.taRate : null });
    await refresh();
    setSaving(false);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={existing ? "Edit Staff" : "Add Staff"} wide>
      <Field label="Name">
        <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Designation">
        <input className={inputClass} value={form.designation ?? ""} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
      </Field>
      <Field label="Office (muster header, e.g. SSE/SIG/O/JMDG)">
        <input className={inputClass} value={form.office ?? ""} onChange={(e) => setForm({ ...form, office: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="PF No">
          <input className={inputClass} value={form.pfNo ?? ""} onChange={(e) => setForm({ ...form, pfNo: e.target.value })} />
        </Field>
        <Field label="B.U. No">
          <input className={inputClass} value={form.buNo ?? ""} onChange={(e) => setForm({ ...form, buNo: e.target.value })} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Phone">
          <input className={inputClass} value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Email">
          <input className={inputClass} value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
      </div>
      <Field label="Department">
        <select className={inputClass} value={form.department ?? ""} onChange={(e) => setForm({ ...form, department: e.target.value })}>
          {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Pay Metric">
          <input className={inputClass} value={form.payMetric ?? ""} onChange={(e) => setForm({ ...form, payMetric: e.target.value })} placeholder="e.g. L-VI" />
        </Field>
        <Field label="Pay">
          <input className={inputClass} value={form.pay ?? ""} onChange={(e) => setForm({ ...form, pay: e.target.value })} placeholder="e.g. 42,300/-" />
        </Field>
      </div>
      <span className="mb-3 block text-xs text-slate-500">
        Pay Metric and Pay appear in the TA Journal header, matching the official form.
      </span>
      <Field label="TA Rate (₹ per day)">
        <input
          className={inputClass}
          type="number"
          min={0}
          step="0.01"
          placeholder="e.g. 1000"
          value={form.taRate}
          onChange={(e) => setForm({ ...form, taRate: e.target.value })}
        />
        <span className="mt-1 block text-xs text-slate-500">
          Used in the TA Journal AMOUNT column — days are multiplied by this rate. Leave blank to keep it unset.
        </span>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Railway Zone">
          <select
            className={inputClass}
            value={form.railwayZone}
            onChange={(e) => {
              const zone = e.target.value;
              setForm({ ...form, railwayZone: zone, railwayDivision: defaultDivisionFor(zone) });
            }}
          >
            {RAILWAY_ZONES.map((z) => (
              <option key={z.code} value={z.name}>
                {z.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Division">
          <select
            className={inputClass}
            value={form.railwayDivision}
            onChange={(e) => setForm({ ...form, railwayDivision: e.target.value })}
            disabled={divisionsOf(form.railwayZone).length === 0}
          >
            {divisionsOf(form.railwayZone).length === 0 ? (
              <option value="">— None —</option>
            ) : (
              divisionsOf(form.railwayZone).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))
            )}
          </select>
        </Field>
      </div>
      <span className="mb-3 block text-xs text-slate-500">
        Printed on the TA Journal heading. Nothing picked falls back to South Coast Railway, Guntakal.
      </span>
      <Field label="Headquarters Station">
        <select
          className={inputClass}
          value={form.headquartersStationId ?? ""}
          onChange={(e) =>
            setForm({ ...form, headquartersStationId: e.target.value ? Number(e.target.value) : null })
          }
        >
          <option value="">— Select headquarters —</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          Used as the “from” station for every movement in the Diary export.
        </span>
      </Field>

      <Field label="Assigned Stations (select multiple)" as="div">
        <div className="flex flex-wrap gap-2">
          {stations.length === 0 && <p className="text-xs text-slate-400">Add stations first.</p>}
          {stations.map((s) => (
            <Chip
              key={s.id}
              label={s.name}
              color="#0e7490"
              active={form.stationIds.includes(s.id)}
              onClick={() => toggleStation(s.id)}
            />
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-400">Tap to attach/detach. One person can hold multiple stations.</p>
      </Field>
      <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={form.isCurrentUser}
          onChange={(e) => setForm({ ...form, isCurrentUser: e.target.checked })}
          className="h-4 w-4 accent-emerald-600"
        />
        Set as current user (this device)
      </label>
      <div className="mt-4 flex justify-end">
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save"}</PrimaryButton>
      </div>
    </Modal>
  );
}

/** Editor for one TA rate's auto-generation window (auto timings build only). */
function TaWindowEditor({
  rate,
  value,
  onChange,
}: {
  rate: TaRateKey;
  value: TaGenWindow;
  onChange: (v: TaGenWindow) => void;
}) {
  const set = (patch: Partial<TaGenWindow>) => onChange({ ...value, ...patch });
  return (
    <div className="mb-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
      <p className="mb-2 text-sm font-semibold text-slate-800">{TA_RATE_LABEL[rate]}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Departure from HQ">
          <div className="flex items-center gap-2">
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={value.depStart}
              onChange={(e) => set({ depStart: e.target.value })}
            />
            <span className="flex-shrink-0 text-slate-400">to</span>
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={value.depEnd}
              onChange={(e) => set({ depEnd: e.target.value })}
            />
          </div>
        </Field>
        <Field label="Return arrival at HQ">
          <div className="flex items-center gap-2">
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={value.retStart}
              onChange={(e) => set({ retStart: e.target.value })}
            />
            <span className="flex-shrink-0 text-slate-400">to</span>
            <input
              type="time"
              className={`${inputClass} min-w-0 flex-1`}
              value={value.retEnd}
              onChange={(e) => set({ retEnd: e.target.value })}
            />
          </div>
        </Field>
      </div>
      <Field label="Tour duration condition">
        <div className="flex items-center gap-2">
          <span className="w-20 flex-shrink-0 text-sm text-slate-500">more than</span>
          <input
            className={`${inputClass} min-w-0 flex-1`}
            type="number"
            min={1}
            max={24}
            step={0.5}
            value={value.minHrs}
            onChange={(e) => set({ minHrs: Number(e.target.value) || 0 })}
          />
          <span className="flex-shrink-0 text-sm text-slate-500">hrs</span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="w-20 flex-shrink-0 text-sm text-slate-500">less than</span>
          <input
            className={`${inputClass} min-w-0 flex-1`}
            type="number"
            min={1}
            max={24}
            step={0.5}
            value={value.maxHrs}
            onChange={(e) => set({ maxHrs: Number(e.target.value) || 0 })}
          />
          <span className="flex-shrink-0 text-sm text-slate-500">hrs</span>
        </div>
      </Field>
    </div>
  );
}

function StationEditor({ station, onClose }: { station: Station; onClose: () => void }) {
  const { currentUser, refresh } = useData();
  const isHq = currentUser?.headquartersStationId != null && station.id === currentUser.headquartersStationId;
  const [form, setForm] = useState({
    name: station.name,
    code: station.code ?? "",
    distanceFromHq: isHq ? "below8" : (station.distanceFromHq ?? "below8"),
    variableKm: station.variableKm != null ? String(station.variableKm) : "",
    travelMin: isHq ? "0" : String(station.travelMin ?? 0),
    travelMax: isHq ? "0" : String(station.travelMax ?? 0),
    signalsUp: (station.signalsUp ?? []).join(", "),
    signalsDown: (station.signalsDown ?? []).join(", "),
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    const min = Math.max(0, Math.round(Number(form.travelMin)) || 0);
    const max = Math.max(min, Math.round(Number(form.travelMax)) || 0);
    await api.stations.update({
      id: station.id,
      name: form.name.trim(),
      code: form.code.trim() || null,
      // The headquarters station is always "below 8 km" with 0 minutes of travel.
      distanceFromHq: isHq ? "below8" : (form.distanceFromHq as StationDistance),
      variableKm:
        !isHq && form.distanceFromHq === "variable"
          ? form.variableKm.trim() || null
          : null,
      travelMin: isHq ? 0 : min,
      travelMax: isHq ? 0 : max,
      signalsUp: parseSignals(form.signalsUp),
      signalsDown: parseSignals(form.signalsDown),
    });
    setSaving(false);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={isHq ? "Edit Station (Headquarters)" : "Edit Station"}>
      <Field label="Station name">
        <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Code">
        <input className={inputClass} value={form.code} placeholder="Optional" onChange={(e) => setForm({ ...form, code: e.target.value })} />
      </Field>
      {isHq && (
        <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-500">
          This is the headquarters station — distance is fixed at below 8 km and travel time at 0 min.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Distance from HQ">
          <select
            className={inputClass}
            disabled={isHq}
            value={form.distanceFromHq}
            onChange={(e) => setForm({ ...form, distanceFromHq: e.target.value })}
          >
            {STATION_DISTANCE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>
        {!isHq && form.distanceFromHq === "variable" && (
          <Field label="Variable KMs marker">
            <input
              className={inputClass}
              type="text"
              maxLength={12}
              placeholder="KMs"
              value={form.variableKm}
              onChange={(e) => setForm({ ...form, variableKm: e.target.value })}
            />
            <span className="mt-1 block text-xs text-slate-500">
              The KMs at which the “greater than 8 km” side starts — e.g. “8+”. During a log at this
              station you will be asked whether the work was done at/after this marker.
            </span>
          </Field>
        )}
        <Field label="Travel time from HQ (min)">
          <div className="flex items-center gap-2">
            <input
              className={inputClass}
              type="number"
              min={0}
              disabled={isHq}
              placeholder="min"
              value={form.travelMin}
              onChange={(e) => setForm({ ...form, travelMin: e.target.value })}
            />
            <span className="text-slate-400">to</span>
            <input
              className={inputClass}
              type="number"
              min={0}
              disabled={isHq}
              placeholder="max"
              value={form.travelMax}
              onChange={(e) => setForm({ ...form, travelMax: e.target.value })}
            />
          </div>
          {!isHq && (
            <span className="mt-1 block text-xs text-slate-500">
              e.g. 40 to 55 — the range the trip typically takes.
            </span>
          )}
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Signals — UP direction">
          <input
            className={inputClass}
            placeholder="e.g. D, H, S, AD"
            value={form.signalsUp}
            onChange={(e) => setForm({ ...form, signalsUp: e.target.value })}
          />
          <span className="mt-1 block text-xs text-slate-500">
            Signal names in the order they should print, comma separated.
          </span>
        </Field>
        <Field label="Signals — DOWN direction">
          <input
            className={inputClass}
            placeholder="e.g. D, H, S, AD"
            value={form.signalsDown}
            onChange={(e) => setForm({ ...form, signalsDown: e.target.value })}
          />
          <span className="mt-1 block text-xs text-slate-500">
            Up and Down differ — enter this station&apos;s Down signals separately.
          </span>
        </Field>
      </div>
      <div className="mt-4 flex justify-end">
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save"}</PrimaryButton>
      </div>
    </Modal>
  );
}

function TagEditor({ existing, onClose }: { existing: Tag | null; onClose: () => void }) {
  const [form, setForm] = useState({
    name: existing?.name ?? "",
    color: existing?.color ?? "#2563eb",
    needsSide: existing
      ? Boolean(existing.needsSide) || defaultNeedsSide(existing.name)
      : false,
    // Reminders are on by default (the built-in rule applies until the user
    // sets an interval); unchecking switches this tag's reminders off.
    remindEnabled: existing?.remindEnabled ?? true,
    remindIntervalDays: existing?.remindIntervalDays ? String(existing.remindIntervalDays) : "",
    remindBeforeDays: existing?.remindBeforeDays ? String(existing.remindBeforeDays) : "",
  });
  const [saving, setSaving] = useState(false);

  const interval = Number(form.remindIntervalDays) || null;
  const before = Number(form.remindBeforeDays) || null;

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      color: form.color,
      needsSide: form.needsSide,
      remindEnabled: form.remindEnabled,
      remindIntervalDays: form.remindEnabled ? interval : null,
      remindBeforeDays: form.remindEnabled ? before : null,
    };
    if (existing) await api.tags.update({ id: existing.id, ...payload });
    else await api.tags.create(payload);
    setSaving(false);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={existing ? "Edit Tag" : "Add Tag"}>
      <Field label="Tag name">
        <input
          className={inputClass}
          value={form.name}
          placeholder="e.g. monthly inspection"
          onChange={(e) => {
            const name = e.target.value;
            setForm((f) => ({
              ...f,
              name,
              needsSide: defaultNeedsSide(name) ? true : f.needsSide,
            }));
          }}
        />
      </Field>
      <Field label="Colour">
        <input
          type="color"
          value={form.color}
          onChange={(e) => setForm({ ...form, color: e.target.value })}
          className="h-10 w-16 rounded-lg border border-slate-300"
        />
      </Field>

      <label className="mb-3 flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={form.needsSide}
          onChange={(e) => setForm({ ...form, needsSide: e.target.checked })}
          className="mt-0.5 h-4 w-4 accent-emerald-600"
        />
        <span>
          Ask for the side — &ldquo;towards which station&rdquo; — when this tag is selected
          during a log entry.
        </span>
      </label>

      <label className="mb-3 flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={form.remindEnabled}
          onChange={(e) => setForm({ ...form, remindEnabled: e.target.checked })}
          className="h-4 w-4 accent-emerald-600"
        />
        Remind me about this tag’s next due date
      </label>

      {form.remindEnabled && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Periodicity (days)">
            <input
              type="number"
              min={1}
              className={inputClass}
              placeholder="e.g. 15"
              value={form.remindIntervalDays}
              onChange={(e) => setForm({ ...form, remindIntervalDays: e.target.value })}
            />
            <span className="mt-1 block text-xs text-slate-400">
              How many days between each occurrence.
            </span>
          </Field>
          <Field label="Warn before due (days)">
            <input
              type="number"
              min={0}
              className={inputClass}
              placeholder="e.g. 5"
              value={form.remindBeforeDays}
              onChange={(e) => setForm({ ...form, remindBeforeDays: e.target.value })}
            />
            <span className="mt-1 block text-xs text-slate-400">
              Start warning this many days before the due date.
            </span>
          </Field>
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <PrimaryButton onClick={save}>{saving ? "Saving…" : "Save"}</PrimaryButton>
      </div>
    </Modal>
  );
}

function DriveSyncSection() {
  const { refresh, autoDriveSync, setAutoDriveSync, doDriveSync, clearDirty, driveProgress } = useData();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [totalOnDrive, setTotalOnDrive] = useState<{ bytes: number; files: number } | null>(null);
  const [lastUploadBytes, setLastUploadBytes] = useState<number | null>(null);
  const [busy, setBusy] = useState<"signin" | "signout" | "sync" | "import" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [importProgress, setImportProgress] = useState<DriveProgress | null>(null);

  function applyStatus() {
    const st = driveStatus();
    setEmail(st.email);
    setLastSynced(st.lastSynced);
    setTotalOnDrive(st.totalOnDrive);
    setLastUploadBytes(typeof st.lastSync?.bytes === "number" ? st.lastSync.bytes : null);
    return st;
  }

  useEffect(() => {
    let live = true;
    (async () => {
      const c = await driveIsConfigured();
      if (!live) return;
      setConfigured(c);
      const st = applyStatus();
      if (st.lastSync) setMsg({ ok: st.lastSync.ok, text: st.lastSync.message });
      if (st.email) {
        const total = await refreshDriveTotal();
        if (live && total) setTotalOnDrive(total);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  function report(r: DriveResult) {
    setMsg({ ok: r.ok, text: r.message });
    applyStatus();
  }

  async function doSignIn() {
    setBusy("signin");
    setMsg(null);
    try {
      const auth = await signInToDrive();
      setEmail(auth.email);
      const r = await doDriveSync();
      report(r.ok ? { ...r, message: `Signed in as ${auth.email}. ${r.message}` } : r);
      const total = await refreshDriveTotal();
      if (total) setTotalOnDrive(total);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Sign-in failed" });
    }
    setBusy(null);
  }

  async function doSignOut() {
    setBusy("signout");
    setMsg(null);
    report(await signOutFromDrive());
    setBusy(null);
  }

  async function doSync() {
    setBusy("sync");
    setMsg(null);
    const r = await doDriveSync();
    report(r);
    setBusy(null);
  }

  async function doImport() {
    setBusy("import");
    setMsg(null);
    setImportProgress(null);
    const r = await pullFromDrive(undefined, setImportProgress);
    report(r);
    if (r.ok) {
      clearDirty();
      if (r.imported) await refresh();
    }
    setImportProgress(null);
    setBusy(null);
  }

  const status = driveStatus();
  const activeProgress = importProgress ?? driveProgress;

  return (
    <Section title="Google Drive Sync" accent="#0ea5e9">
      {!status.available && (
        <p className="text-sm text-slate-500">Drive sync is available in the Android app.</p>
      )}
      {status.available && configured === false && (
        <p className="text-sm text-slate-500">
          Not configured — this build needs a Google OAuth client ID before Drive sync can work.
        </p>
      )}
      {status.available && configured && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            {email ? `Signed in as ${email}` : "Not signed in yet"}
            {lastSynced && ` · Last sync ${new Date(lastSynced).toLocaleString()}`}
          </p>
          {email && (
            <p className="text-sm text-slate-700">
              {totalOnDrive
                ? `Backup on Drive: ${formatBytes(totalOnDrive.bytes)}${
                    totalOnDrive.files > 0
                      ? ` · ${totalOnDrive.files} file${totalOnDrive.files !== 1 ? "s" : ""}`
                      : ""
                  }`
                : "Backup on Drive: sync once to see the total"}
              {lastUploadBytes != null && lastUploadBytes > 0
                ? ` · last upload ${formatBytes(lastUploadBytes)}`
                : ""}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!email ? (
              <PrimaryButton onClick={doSignIn} disabled={busy !== null}>
                {busy === "signin" ? "Signing in…" : "Sign in with Google"}
              </PrimaryButton>
            ) : (
              <button
                onClick={doSignOut}
                disabled={busy !== null}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                Sign out
              </button>
            )}
            <PrimaryButton onClick={doSync} disabled={busy !== null} className="bg-emerald-700 hover:bg-emerald-800">
              {busy === "sync" ? "Syncing…" : "Sync to Drive"}
            </PrimaryButton>
            <button
              onClick={() => setConfirming(true)}
              disabled={busy !== null}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98]"
            >
              Import from Drive
            </button>
          </div>
          {activeProgress && (
            <DriveProgressBar progress={activeProgress} />
          )}
          {msg && (
            <p className={`text-xs ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>
          )}
          <label className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-700">Automatic cloud backup</span>
              <span className="block text-xs text-slate-400">
                Backs up new or changed days to Drive when you save an entry, and once on the first
                app open of the day. Two-way sync (and restore) is Sign in or Sync to Drive.
              </span>
            </span>
            <input
              type="checkbox"
              checked={autoDriveSync}
              onChange={(e) => setAutoDriveSync(e.target.checked)}
              className="h-4 w-4 flex-shrink-0 accent-emerald-600"
            />
          </label>
          {confirming && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm text-amber-800">
                Import replaces the data on this device with the Drive backup.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => {
                    setConfirming(false);
                    void doImport();
                  }}
                  className="rounded-xl bg-amber-600 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-amber-700 active:scale-[0.98]"
                >
                  Import
                </button>
                <button
                  onClick={() => setConfirming(false)}
                  className="rounded-xl border border-slate-200 px-4 py-1.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

function Section({ title, children, accent = "#1e3a8a" }: { title: string; children: React.ReactNode; accent?: string }) {
  return (
    <div className="card-rise relative overflow-hidden rounded-2xl border border-slate-200/80 bg-surface p-4 shadow-sm">
      <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: accent }} aria-hidden />
      <h3 className="mb-3 pl-1 text-[11px] font-bold uppercase tracking-wider text-blue-900">{title}</h3>
      <div className="pl-1">{children}</div>
    </div>
  );
}

/** Upload / preview / remove one profile signature image. Stores the encoded
 *  blob (base64 data URL + pixel size) so the PDF renderer can lay it out. */
function SignatureField({
  label,
  hint,
  value,
  onSet,
}: {
  label: string;
  hint: string;
  value: string;
  onSet: (encoded: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const img = parseSignature(value);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setNote("");
    if (!f || !f.type.startsWith("image/")) {
      setNote("Choose an image file (PNG or JPEG).");
      return;
    }
    if (f.size > 3_000_000) {
      setNote("Image is over 3 MB — use a smaller file.");
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error("Could not read the file."));
        r.readAsDataURL(f);
      });
      const dims = await new Promise<{ w: number; h: number }>((res) => {
        const im = new Image();
        im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res({ w: 0, h: 0 });
        im.src = dataUrl;
      });
      onSet(encodeSignature({ dataUrl, w: dims.w, h: dims.h }));
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not load the image.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1.5">
        <p className="text-xs font-semibold text-slate-700">{label}</p>
        <p className="text-[11px] text-slate-400">{hint}</p>
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex h-16 w-40 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white">
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.dataUrl} alt={label} className="max-h-16 max-w-40 object-contain" />
          ) : (
            <span className="text-[11px] text-slate-400">No signature</span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <div className="flex gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="rounded-lg bg-gradient-to-b from-violet-600 to-violet-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-violet-500 hover:to-violet-600 active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? "Saving…" : img ? "Replace" : "Upload"}
            </button>
            {img && (
              <button
                onClick={() => onSet(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 active:scale-[0.98]"
              >
                Remove
              </button>
            )}
          </div>
          {note && <p className="text-[11px] text-red-600">{note}</p>}
        </div>
      </div>
    </div>
  );
}

/** Live percentage of a Drive backup (upload) or restore (download). */
function DriveProgressBar({ progress }: { progress: DriveProgress }) {
  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  const left = Math.max(0, progress.total - progress.done);
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
        <span className="font-medium">
          {progress.phase === "restore" ? "Restoring from Drive…" : "Backing up to Drive…"}
        </span>
        <span className="font-semibold text-blue-800">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        {left} of {progress.total} file{progress.total !== 1 ? "s" : ""} left
      </p>
    </div>
  );
}
