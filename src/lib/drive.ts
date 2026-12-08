import { registerPlugin } from "@capacitor/core";
import { api } from "./api";
import * as ldb from "./localdb";
import { isNative } from "./native";
import { summarizeBackup, formatBytes, type BackupPayload } from "./backup";
import {
  INDEX_NAME,
  DATA_NAME,
  LEGACY_NAME,
  dayFileName,
  dateFromDayFile,
  isSeededSharded,
  markShardedSeeded,
  readDirtyDays,
  readDataDirty,
  clearDirty,
  markAllDirty,
  buildDataPayload,
  groupLogsByDate,
  fingerprintPayload,
  payloadsMatch,
  totalListedBytes,
  applyListedSizes,
  hasLocalChanges,
  shouldPullRemote,
  backupIndexDays,
  countDivergentDirtyDays,
  shouldAskDirtyDayConflict,
  DIRTY_DAY_ASK_THRESHOLD,
  type BackupFingerprint,
} from "./drivebackup";
import {
  deltaFileName,
  isDeltaFile,
  newSyncId,
  type DeltaFile,
  type DeltaOp,
} from "./driveDelta";

/**
 * Google Drive sync. Works only inside the Android app (native Google
 * Sign-In); the web preview reports "Android app only". The database is kept
 * on Drive as a per-day sharded backup (see drivebackup.ts): one small file
 * per log date, one data file for the non-log tables, and a tiny index. A
 * sync uploads only the touched day(s), never the whole database, so it stays
 * fast and small even with months of photos. Restore pulls the index, the
 * data file and every day file and imports them all at once.
 *
 * Conflict rule: last-write-wins using the backup's exportedAt stamp stored
 * locally as the sync version — but only on an explicit two-way sync (the
 * Sync button, or sign-in). Saving a log and the daily auto-run are
 * backup-only: they upload the touched day(s) and never pull Drive over the
 * device. Local dirty flags always win over a remote stamp, so a log just
 * entered is never replaced by an older Drive copy. The version is kept per
 * Google account, so switching the signed-in account never compares stamps
 * written by a different account's backup.
 *
 * First contact with an account (signed in after switching accounts, a fresh
 * install, or after the app data was cleared) is never silent: the device
 * data and the account's Drive backup are fingerprinted and compared. When
 * the account has no backup the app simply backs up; when the two datasets
 * are identical it syncs normally; and when they differ the sync stops and
 * asks the user whether to overwrite the account with the device or restore
 * the account's backup onto the device. This is what prevents the old
 * behaviour, where switching the signed-in Google account silently pushed the
 * current app data over a different account's backup (or pulled a foreign
 * backup over the device) and lost data on one side.
 *
 * Sessions persist across app restarts. The native plugin remembers the last
 * signed-in Google account, so a silent token refresh (getAccessToken) hands
 * back a valid token without showing any UI. The interactive sign-in picker is
 * only used for the explicit "Sign in" action in Settings — auto-sync and the
 * header sync button never interrupt the user with a login prompt.
 */

const AUTH_KEY = "snt.drive.auth";
const VERSION_KEY = "snt.drive.version";
const EMAIL_KEY = "snt.drive.email";
const LAST_SYNC_KEY = "snt.drive.lastSync";
const TOTAL_KEY = "snt.drive.totalOnDrive";
const DEVICE_ID_KEY = "snt.drive.deviceId";
const APPLIED_DELTAS_KEY = "snt.drive.appliedDeltas";

function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = newSyncId().replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "device";
  }
}

function getAppliedDeltas(email?: string): Set<string> {
  try {
    const raw = localStorage.getItem(APPLIED_DELTAS_KEY);
    if (!raw) return new Set();
    const map = JSON.parse(raw) as Record<string, string[]>;
    const key = email ?? getStoredEmail() ?? "_";
    return new Set(Array.isArray(map[key]) ? map[key] : []);
  } catch {
    return new Set();
  }
}

function markDeltasApplied(names: string[], email?: string) {
  if (names.length === 0) return;
  try {
    const raw = localStorage.getItem(APPLIED_DELTAS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    const key = email ?? getStoredEmail() ?? "_";
    const set = new Set(Array.isArray(map[key]) ? map[key] : []);
    for (const n of names) set.add(n);
    map[key] = [...set];
    localStorage.setItem(APPLIED_DELTAS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable */
  }
}

function clearAppliedDeltas(email?: string) {
  try {
    const raw = localStorage.getItem(APPLIED_DELTAS_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, string[]>;
    const key = email ?? getStoredEmail() ?? "_";
    delete map[key];
    localStorage.setItem(APPLIED_DELTAS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable */
  }
}

export type DriveAuth = { accessToken: string; email: string; displayName: string };

export type DriveResult = {
  ok: boolean;
  message: string;
  imported?: boolean;
  /** Set when the sync stopped because the device data and the account's
   *  Drive backup differ — the caller must ask which one to keep. */
  conflict?: DriveConflictInfo;
};

/** What the app knows about the two datasets when a sync hits a conflict. */
export type DriveConflictInfo = {
  remoteEmail: string;
  localRecords: number;
  localDays: number;
  remoteRecords: number;
  remoteDays: number;
  kind?: "first-contact" | "dirty-days";
  divergentDays?: number;
};

export type DriveProgress = {
  done: number;
  total: number;
  phase: "backup" | "restore";
};

export type DriveProgressFn = (p: DriveProgress) => void;

export type LastSyncInfo = {
  at: string;
  ok: boolean;
  message: string;
  days?: number;
  /** Bytes uploaded in this sync (changed files only). */
  bytes?: number;
  records?: number;
  /** Whole backup currently stored on Drive (all day + data + index files). */
  totalBytes?: number;
  files?: number;
};

export type DriveStatus = {
  available: boolean;
  email: string | null;
  lastSynced: string | null;
  lastSync: LastSyncInfo | null;
  /** Last known size of the whole Drive backup (all files). */
  totalOnDrive: { bytes: number; files: number } | null;
};

type GoogleDriveNative = {
  isConfigured: () => Promise<{ configured: boolean }>;
  signIn: () => Promise<DriveAuth>;
  getAccessToken: (opts?: { email?: string }) => Promise<DriveAuth>;
  signOut: () => Promise<void>;
};

const GoogleDrive = registerPlugin<GoogleDriveNative>("GoogleDrive");

let authState: DriveAuth | null = null;

function getStoredAuth(): DriveAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as DriveAuth) : null;
  } catch {
    return null;
  }
}

function storeAuth(auth: DriveAuth) {
  authState = auth;
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
    localStorage.setItem(EMAIL_KEY, auth.email);
  } catch {
    /* storage unavailable */
  }
}

function clearStoredAuth() {
  authState = null;
  try {
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(EMAIL_KEY);
    localStorage.removeItem(TOTAL_KEY);
  } catch {
    /* storage unavailable */
  }
}

function getVersion(email?: string): string | null {
  try {
    const raw = localStorage.getItem(VERSION_KEY);
    if (!raw) return null;
    if (raw.startsWith("{")) {
      const map = JSON.parse(raw) as Record<string, string>;
      const key = email ?? getStoredEmail();
      const v = key ? map[key] : undefined;
      return typeof v === "string" ? v : null;
    }
    return raw; // legacy single-account stamp
  } catch {
    return null;
  }
}

/**
 * Persist the sync version for one account. Versions are kept per email so
 * that switching the signed-in Google account never compares stamps written by
 * a different account's backup.
 */
function setVersion(v: string, email?: string) {
  try {
    const key = email ?? getStoredEmail();
    if (!key) {
      localStorage.setItem(VERSION_KEY, v);
      return;
    }
    const raw = localStorage.getItem(VERSION_KEY);
    let map: Record<string, string> = {};
    if (raw?.startsWith("{")) {
      try {
        map = JSON.parse(raw) as Record<string, string>;
      } catch {
        map = {};
      }
    } else if (raw) {
      // Legacy plain stamp: adopt it under the current account so the next
      // sync keeps comparing against the same clock.
      map = { [key]: raw };
    }
    map[key] = v;
    localStorage.setItem(VERSION_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable */
  }
}

/**
 * True when the local database holds any real (user-entered) data. The
 * first-run seed only fills the reference tables (tags, note categories,
 * equipment types) — a fresh install that has nothing but those must not be
 * treated as "holding data", or the first-contact comparison would ask the
 * user to choose between an account's backup and a handful of defaults.
 */
const REFERENCE_TABLES = new Set(["tags", "noteCategories", "equipmentTypes"]);
async function hasAnyLocalData(): Promise<boolean> {
  try {
    for (const t of ldb.TABLES) {
      if (REFERENCE_TABLES.has(t)) continue;
      if ((await ldb.readTable(t)).length > 0) return true;
    }
  } catch {
    /* treat unknown as no data so the restore path stays open */
  }
  return false;
}

function getLastSync(): LastSyncInfo | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw) as LastSyncInfo;
    return typeof rec?.at === "string" ? rec : null;
  } catch {
    return null;
  }
}

function getTotalOnDrive(): { bytes: number; files: number } | null {
  try {
    const raw = localStorage.getItem(TOTAL_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw) as { bytes?: number; files?: number };
    return typeof rec?.bytes === "number" && rec.bytes >= 0
      ? { bytes: rec.bytes, files: typeof rec.files === "number" ? rec.files : 0 }
      : null;
  } catch {
    return null;
  }
}

function storeTotalOnDrive(bytes: number, files: number) {
  try {
    localStorage.setItem(TOTAL_KEY, JSON.stringify({ bytes, files }));
  } catch {
    /* storage unavailable */
  }
}

/** Persist the outcome of the most recent Drive sync so the result of an
 * automatic sync (which the user never sees) is still visible in Settings. */
function recordSync(info: {
  ok: boolean;
  message: string;
  days?: number;
  bytes?: number;
  records?: number;
  totalBytes?: number;
  files?: number;
}) {
  try {
    const rec: LastSyncInfo = { at: new Date().toISOString(), ...info };
    localStorage.setItem(LAST_SYNC_KEY, JSON.stringify(rec));
  } catch {
    /* storage unavailable */
  }
}

function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return "Something went wrong";
}

/** True when the Google Drive plugin is configured with a client ID. */
export async function driveIsConfigured(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const r = await GoogleDrive.isConfigured();
    return r.configured;
  } catch {
    return false;
  }
}

export function driveStatus(): DriveStatus {
  const lastSync = getLastSync();
  return {
    available: isNative(),
    email: getStoredEmail(),
    lastSynced: getVersion(),
    lastSync,
    totalOnDrive:
      getTotalOnDrive() ??
      (typeof lastSync?.totalBytes === "number"
        ? { bytes: lastSync.totalBytes, files: lastSync.files ?? 0 }
        : null),
  };
}

/** Re-list the app-data folder so Settings can show the current backup size. */
export async function refreshDriveTotal(interactive = false): Promise<{ bytes: number; files: number } | null> {
  if (!isNative()) return getTotalOnDrive();
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return getTotalOnDrive();
    const files = await listAppDataFiles(interactive);
    return { bytes: totalListedBytes(files), files: files.length };
  } catch {
    return getTotalOnDrive();
  }
}

function getStoredEmail(): string | null {
  try {
    return localStorage.getItem(EMAIL_KEY);
  } catch {
    return null;
  }
}

/** Ask the user to pick a Google account and return the Drive auth. */
export async function signInToDrive(): Promise<DriveAuth> {
  if (!isNative()) throw new Error("Drive sync works only in the Android app.");
  return signInFresh();
}

async function signInFresh(): Promise<DriveAuth> {
  const auth = await GoogleDrive.signIn();
  storeAuth(auth);
  return auth;
}

/**
 * Silently ask the native layer for a fresh token, reusing the previously
 * signed-in account. No UI is ever shown. Returns null when there is no usable
 * session (not signed in, signed out, or offline without a cached token).
 */
async function trySilentRefresh(): Promise<DriveAuth | null> {
  if (!isNative()) return null;
  try {
    const fresh = await GoogleDrive.getAccessToken({ email: getStoredEmail() ?? undefined });
    if (fresh?.accessToken) {
      storeAuth(fresh);
      return fresh;
    }
  } catch {
    /* not signed in / offline / needs consent — fall through */
  }
  return null;
}

/**
 * Resolve a Drive auth for a request. Order: in-memory token, a silent native
 * refresh (keeps the user logged in across restarts), the stored token, and
 * only if `interactive` (and nothing above worked) the account picker. For
 * non-interactive flows (auto-sync) the picker is never shown.
 */
async function currentAuth(interactive: boolean): Promise<DriveAuth | null> {
  if (authState?.accessToken) return authState;
  const fresh = await trySilentRefresh();
  if (fresh) return fresh;
  const stored = getStoredAuth();
  if (stored?.accessToken) {
    authState = stored;
    return stored;
  }
  if (!interactive) return null;
  return signInFresh();
}

/** Drive REST call with a fresh bearer token; re-signs in once on 401. */
async function authorizedFetch(
  url: string,
  init?: RequestInit,
  interactive = true
): Promise<Response> {
  const auth = await currentAuth(interactive);
  if (!auth) throw new Error("Not signed in to Google Drive.");
  const call = (token: string) =>
    fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
    });
  let res = await call(auth.accessToken);
  if (res.status === 401) {
    // Token expired — refresh silently before bothering the user.
    const fresh = await trySilentRefresh();
    if (fresh) {
      res = await call(fresh.accessToken);
    }
    if (res.status === 401 && interactive) {
      const again = await signInFresh();
      res = await call(again.accessToken);
    }
  }
  return res;
}

type DriveFile = { id: string; name: string; size?: string };

async function listAppDataFiles(interactive: boolean): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const fields = encodeURIComponent("nextPageToken, files(id,name,size)");
    const url =
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=${fields}&pageSize=1000` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const res = await authorizedFetch(url, undefined, interactive);
    if (!res.ok) throw new Error(`Could not reach Google Drive (${res.status})`);
    const data = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
    out.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  storeTotalOnDrive(totalListedBytes(out), out.length);
  return out;
}

async function uploadFile(
  existingId: string | null,
  name: string,
  body: string,
  interactive: boolean
): Promise<void> {
  if (existingId) {
    const url = `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`;
    const res = await authorizedFetch(
      url,
      {
        method: "PATCH",
        body,
        headers: { "Content-Type": "application/json" },
      },
      interactive
    );
    if (!res.ok) throw new Error(`Upload to Drive failed (${res.status})`);
    return;
  }
  const boundary = `snt${Date.now().toString(36)}`;
  const metadata = JSON.stringify({ name, parents: ["appDataFolder"] });
  const multipart = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    "Content-Type: application/json",
    "",
    body,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
  const res = await authorizedFetch(
    url,
    {
      method: "POST",
      body: multipart,
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    },
    interactive
  );
  if (!res.ok) throw new Error(`Upload to Drive failed (${res.status})`);
}

async function downloadFile(id: string, interactive: boolean): Promise<string> {
  const url = `https://www.googleapis.com/drive/v3/files/${id}?alt=media`;
  const res = await authorizedFetch(url, undefined, interactive);
  if (!res.ok) throw new Error(`Could not download the Drive backup (${res.status})`);
  return res.text();
}

async function deleteFile(id: string, interactive: boolean): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${id}`;
  const res = await authorizedFetch(url, { method: "DELETE" }, interactive);
  if (!res.ok && res.status !== 404) throw new Error(`Could not remove a Drive file (${res.status})`);
}

/**
 * Push the local database to Drive as per-day files + a data file + an index.
 * Only touched days and changed tables are uploaded, so a normal sync never
 * re-sends the whole backup. The first push after an upgrade does a full pass
 * (splitting everything into day files) and then supersedes the old single
 * JSON backup, which is deleted only once the sharded copy is safe on Drive.
 *
 * `backupOnly` (saves / daily auto-run) uploads the touched days and never
 * deletes other day files on Drive — a local snapshot taken mid-save must
 * not wipe days that exist only in the cloud copy.
 */
export async function pushToDrive(
  interactive = true,
  onProgress?: DriveProgressFn,
  backupOnly = false
): Promise<DriveResult> {
  if (!isNative()) return { ok: false, message: "Drive sync works only in the Android app." };
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return { ok: false, message: "Not signed in to Google Drive." };
    const mutAtExport = ldb.mutationCount();
    const payload = (await api.backup.export()) as Record<string, unknown> & { exportedAt?: string };
    const logs = Array.isArray(payload.dailyLogs) ? payload.dailyLogs : [];
    const files = await listAppDataFiles(interactive);
    const byName = new Map(files.map((f) => [f.name, f.id]));

    const seeded = isSeededSharded();
    const dirtyDays = new Set(seeded ? readDirtyDays() : []);
    const dataDirty = !seeded || readDataDirty();
    const groups = groupLogsByDate(logs);
    const localDates = [...groups.keys()].sort();

    // Nothing changed and every expected file is already on Drive → no-op.
    if (seeded && dirtyDays.size === 0 && !dataDirty) {
      const allPresent = localDates.every((d) => byName.has(dayFileName(d)));
      const orphanDay = files.some((f) => {
        const d = dateFromDayFile(f.name);
        return d !== null && !groups.has(d);
      });
      if (allPresent && !orphanDay && byName.has(DATA_NAME) && byName.has(INDEX_NAME)) {
        const onDrive = applyListedSizes(files);
        storeTotalOnDrive(onDrive.bytes, onDrive.files);
        const message = `Already up to date (${localDates.length} days backed up).`;
        recordSync({ ok: true, message, totalBytes: onDrive.bytes, files: onDrive.files });
        return { ok: true, message };
      }
    }

    const exportedAt = payload.exportedAt ?? new Date().toISOString();
    let uploadedBytes = 0;
    let changed = false;
    const sizeUpdates: { name: string; bytes: number }[] = [];
    const sizeDeletes: string[] = [];

    // Count the work ahead of time so progress can be reported as a
    // percentage of the whole backup: touched/missing day uploads, orphan
    // day deletions, the data file, the index and the superseded legacy file.
    const dayUploads = [...groups].filter(
      ([date]) => !(seeded && !dirtyDays.has(date) && byName.has(dayFileName(date)))
    );
    const orphanDeletes = backupOnly
      ? []
      : files.filter((f) => {
          const d = dateFromDayFile(f.name);
          return d !== null && !groups.has(d);
        });
    const dataUpload = !seeded || dataDirty || !byName.has(DATA_NAME) ? 1 : 0;
    const total =
      dayUploads.length + orphanDeletes.length + dataUpload + (byName.has(LEGACY_NAME) ? 1 : 0) + 1;
    let done = 0;
    const tick = () => {
      done++;
      onProgress?.({ done, total, phase: "backup" });
    };

    // Upload every touched or missing day; drop day files whose date is gone.
    for (const [date, dayLogs] of dayUploads) {
      const body = JSON.stringify({ date, exportedAt, logs: dayLogs });
      const name = dayFileName(date);
      await uploadFile(byName.get(name) ?? null, name, body, interactive);
      uploadedBytes += body.length;
      sizeUpdates.push({ name, bytes: body.length });
      changed = true;
      tick();
    }
    for (const f of orphanDeletes) {
      await deleteFile(f.id, interactive);
      sizeDeletes.push(f.name);
      changed = true;
      tick();
    }

    // Non-log tables: re-upload only when they changed or are missing.
    const dataBody = JSON.stringify(buildDataPayload(payload));
    if (dataUpload) {
      await uploadFile(byName.get(DATA_NAME) ?? null, DATA_NAME, dataBody, interactive);
      uploadedBytes += dataBody.length;
      sizeUpdates.push({ name: DATA_NAME, bytes: dataBody.length });
      changed = true;
      tick();
    }

    if (!changed) {
      if (ldb.mutationCount() === mutAtExport) clearDirty();
      const onDrive = applyListedSizes(files);
      storeTotalOnDrive(onDrive.bytes, onDrive.files);
      const message = `Already up to date (${localDates.length} days backed up).`;
      recordSync({ ok: true, message, totalBytes: onDrive.bytes, files: onDrive.files });
      return { ok: true, message };
    }

    // Tiny index — rewritten whenever anything changed so the exportedAt stamp
    // advances (this is what last-write-wins compares against). A backup-only
    // push keeps Drive-only days in the index so they are not dropped.
    const indexDays = backupIndexDays(
      localDates,
      files.map((f) => f.name),
      backupOnly
    );
    const indexBody = JSON.stringify({ version: 2, exportedAt, days: indexDays });
    await uploadFile(byName.get(INDEX_NAME) ?? null, INDEX_NAME, indexBody, interactive);
    sizeUpdates.push({ name: INDEX_NAME, bytes: indexBody.length });
    tick();

    // The old single-file backup is superseded once the sharded copy is safe.
    const legacyId = byName.get(LEGACY_NAME);
    if (legacyId) {
      await deleteFile(legacyId, interactive);
      sizeDeletes.push(LEGACY_NAME);
      tick();
    }

    setVersion(exportedAt, auth.email);
    markShardedSeeded();
    if (ldb.mutationCount() === mutAtExport) {
      clearDirty();
      const pending = await ldb.readPendingSyncOps();
      await ldb.clearUploadedSyncOps(pending);
    }
    const onDrive = applyListedSizes(files, sizeUpdates, sizeDeletes);
    storeTotalOnDrive(onDrive.bytes, onDrive.files);
    const dayLabel = groups.size === 1 ? "1 day" : `${groups.size} days`;
    const message = `Synced to Drive (${dayLabel}, ${formatBytes(uploadedBytes)}).`;
    recordSync({
      ok: true,
      message,
      days: groups.size,
      bytes: uploadedBytes,
      totalBytes: onDrive.bytes,
      files: onDrive.files,
    });
    return { ok: true, message };
  } catch (e) {
    const message = errorMessage(e);
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
}

/** Overwrite the signed-in account's Drive backup entirely with the data on
 *  this device — every day file, the data file and the index. This is the
 *  "use this device's data" answer to a sync conflict: it guarantees nothing
 *  of the old backup survives to mix with the pushed data. */
export async function replaceDriveBackup(
  interactive = true,
  onProgress?: DriveProgressFn
): Promise<DriveResult> {
  if (!isNative()) return { ok: false, message: "Drive sync works only in the Android app." };
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return { ok: false, message: "Not signed in to Google Drive." };
    const files = await listAppDataFiles(interactive);
    for (const f of files) {
      if (isDeltaFile(f.name)) await deleteFile(f.id, interactive);
    }
    clearAppliedDeltas(auth.email);
  } catch {
    /* best-effort cleanup of old deltas before full overwrite */
  }
  markAllDirty();
  return pushToDrive(interactive, onProgress);
}

/** Download everything sharded on Drive and import it in one go. */
async function pullSharded(
  interactive: boolean,
  byName: Map<string, string>,
  onProgress?: DriveProgressFn,
  email?: string
): Promise<DriveResult> {
  const mut = ldb.mutationCount();
  const indexId = byName.get(INDEX_NAME);
  if (!indexId) throw new Error("Drive backup looks invalid");
  const index = JSON.parse(await downloadFile(indexId, interactive)) as {
    version?: number;
    exportedAt?: string;
    days?: string[];
  };
  if (!Array.isArray(index.days)) throw new Error("Drive backup looks invalid");
  const remote = typeof index.exportedAt === "string" ? index.exportedAt : null;
  const local = getVersion(email);
  if (remote && local && remote <= local) {
    const message = "Already up to date with Drive.";
    recordSync({ ok: true, message });
    return { ok: true, message };
  }

  const dataId = byName.get(DATA_NAME);
  if (!dataId) throw new Error("Drive backup looks invalid");
  const total = index.days.length + 2; // index + data file + one per day
  let done = 1; // the index is already fetched
  const tick = () => {
    done++;
    onProgress?.({ done, total, phase: "restore" });
  };
  const data = JSON.parse(await downloadFile(dataId, interactive)) as Record<string, unknown>;
  tick();

  const allLogs: unknown[] = [];
  for (const date of index.days) {
    const id = byName.get(dayFileName(date));
    if (!id) throw new Error(`Drive backup is incomplete (missing ${date}).`);
    const day = JSON.parse(await downloadFile(id, interactive)) as { logs?: unknown[] };
    if (Array.isArray(day.logs)) allLogs.push(...day.logs);
    tick();
  }

  const payload: Record<string, unknown> = {
    ...data,
    dailyLogs: allLogs,
    exportedAt: remote ?? new Date().toISOString(),
    version: 2,
  };
  const summary = summarizeBackup(payload);
  if (!summary.valid) throw new Error("Drive backup looks invalid");
  const imported = await api.backup.import(
    payload as unknown as Record<string, unknown>,
    () => ldb.mutationCount() !== mut
  );
  if (!imported) {
    const message = "Local data changed while restoring from Drive — kept the device copy.";
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
  if (remote) setVersion(remote, email);
  markShardedSeeded();
  clearDirty();
  const message = `Imported ${summary.totalRecords} records from Drive.`;
  recordSync({ ok: true, message, records: summary.totalRecords });
  return { ok: true, imported: true, message };
}

/** Pull the (old single-file) Drive backup and restore it if it is newer. */
async function importLegacy(
  legacyId: string,
  interactive: boolean,
  email?: string
): Promise<DriveResult> {
  const mut = ldb.mutationCount();
  const text = await downloadFile(legacyId, interactive);
  const payload = JSON.parse(text) as BackupPayload;
  const remote = typeof payload.exportedAt === "string" ? payload.exportedAt : null;
  const local = getVersion(email);
  if (remote && local && remote <= local) {
    const message = "Already up to date with Drive.";
    recordSync({ ok: true, message });
    return { ok: true, message };
  }
  const summary = summarizeBackup(payload);
  if (!summary.valid) throw new Error("Drive backup looks invalid");
  const imported = await api.backup.import(
    payload as unknown as Record<string, unknown>,
    () => ldb.mutationCount() !== mut
  );
  if (!imported) {
    const message = "Local data changed while restoring from Drive — kept the device copy.";
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
  if (remote) setVersion(remote, email);
  clearDirty();
  const message = `Imported ${summary.totalRecords} records from Drive.`;
  recordSync({ ok: true, message, records: summary.totalRecords });
  return { ok: true, imported: true, message };
}

/** Pull the Drive backup (base + any delta files) and restore/merge it. */
export async function pullFromDrive(interactive = true, onProgress?: DriveProgressFn): Promise<DriveResult> {
  if (!isNative()) return { ok: false, message: "Drive sync works only in the Android app." };
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return { ok: false, message: "Not signed in to Google Drive." };
    const files = await listAppDataFiles(interactive);
    const byName = new Map(files.map((f) => [f.name, f.id]));

    let baseRes: DriveResult | null = null;
    const indexId = byName.get(INDEX_NAME);
    if (indexId) {
      baseRes = await pullSharded(interactive, byName, onProgress, auth.email);
    } else {
      const legacyId = byName.get(LEGACY_NAME);
      if (legacyId) baseRes = await importLegacy(legacyId, interactive, auth.email);
    }

    const deltaRes = await pullUnseenDeltas(files, auth, interactive, onProgress, true);
    if (baseRes) {
      if (deltaRes.pulledCount > 0) {
        const message = `Restored from Drive (+${deltaRes.pulledCount} delta updates).`;
        recordSync({ ok: true, message });
        return { ok: true, imported: true, message };
      }
      return baseRes;
    }
    if (deltaRes.pulledCount > 0) {
      const message = `Restored ${deltaRes.pulledCount} delta update(s) from Drive.`;
      recordSync({ ok: true, message });
      return { ok: true, imported: deltaRes.imported, message };
    }

    const message = "No backup found on Drive — sync once first.";
    recordSync({ ok: false, message });
    return { ok: false, message };
  } catch (e) {
    const message = errorMessage(e);
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
}

async function uploadDelta(
  ops: DeltaOp[],
  files: DriveFile[],
  auth: DriveAuth,
  interactive: boolean,
  onProgress?: DriveProgressFn
): Promise<{ name: string; bytes: number }> {
  const now = new Date().toISOString();
  const deviceId = getDeviceId();
  const name = deltaFileName(deviceId);
  const body = JSON.stringify({
    version: 3,
    deviceId,
    createdAt: now,
    ops,
  } satisfies DeltaFile);
  onProgress?.({ done: 0, total: 1, phase: "backup" });
  await uploadFile(null, name, body, interactive);
  onProgress?.({ done: 1, total: 1, phase: "backup" });
  markDeltasApplied([name], auth.email);
  await ldb.clearUploadedSyncOps(ops);
  clearDirty();
  setVersion(now, auth.email);
  const onDrive = applyListedSizes(files, [{ name, bytes: body.length }]);
  storeTotalOnDrive(onDrive.bytes, onDrive.files);
  return { name, bytes: body.length };
}

async function pullUnseenDeltas(
  files: DriveFile[],
  auth: DriveAuth,
  interactive: boolean,
  onProgress?: DriveProgressFn,
  allDeltas = false
): Promise<{ imported: boolean; pulledCount: number; bytes: number }> {
  const applied = allDeltas ? new Set<string>() : getAppliedDeltas(auth.email);
  const unseen = files
    .filter((f) => isDeltaFile(f.name) && !applied.has(f.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (unseen.length === 0) return { imported: false, pulledCount: 0, bytes: 0 };

  const allOps: DeltaOp[] = [];
  const newlyApplied: string[] = [];
  let bytes = 0;
  let done = 0;
  for (const f of unseen) {
    onProgress?.({ done, total: unseen.length, phase: "restore" });
    const raw = await downloadFile(f.id, interactive);
    bytes += raw.length;
    try {
      const parsed = JSON.parse(raw) as Partial<DeltaFile>;
      if (Array.isArray(parsed.ops)) {
        allOps.push(...parsed.ops);
      }
    } catch {
      /* ignore malformed delta file */
    }
    newlyApplied.push(f.name);
    done++;
    onProgress?.({ done, total: unseen.length, phase: "restore" });
  }

  const imported = await ldb.applyRemoteDeltaOps(allOps);
  markDeltasApplied(newlyApplied, auth.email);
  return { imported, pulledCount: unseen.length, bytes };
}

/**
 * Backup-only (used after a save). Uploads only local pending changes as a
 * small per-device delta file and never downloads from Drive.
 */
export async function backupToDrive(
  interactive = false,
  onProgress?: DriveProgressFn
): Promise<DriveResult> {
  if (!isNative()) return { ok: false, message: "Drive sync works only in the Android app." };
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return { ok: false, message: "Not signed in to Google Drive." };
    const files = await listAppDataFiles(interactive);
    const hasRemote = files.some(
      (f) => f.name === INDEX_NAME || f.name === LEGACY_NAME || isDeltaFile(f.name)
    );
    if (!hasRemote) {
      return pushToDrive(interactive, onProgress, true);
    }
    const pendingOps = await ldb.readPendingSyncOps();
    if (pendingOps.length === 0) {
      const onDrive = applyListedSizes(files);
      storeTotalOnDrive(onDrive.bytes, onDrive.files);
      const message = "Already up to date.";
      recordSync({ ok: true, message, totalBytes: onDrive.bytes, files: onDrive.files });
      return { ok: true, message };
    }
    const { bytes } = await uploadDelta(pendingOps, files, auth, interactive, onProgress);
    const label = pendingOps.length === 1 ? "1 change" : `${pendingOps.length} changes`;
    const message = `Backed up ${label} to Drive (${formatBytes(bytes)}).`;
    recordSync({ ok: true, message, bytes });
    return { ok: true, message };
  } catch (e) {
    const message = errorMessage(e);
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
}

/**
 * Two-way delta sync (App open/resume, Sync button, or sign-in).
 * Downloads only unseen delta files from other devices and merges them
 * record-by-record (last-write-wins via updatedAt + tombstones), then uploads
 * only this device's pending changes as a single small delta file.
 */
export async function syncWithDrive(interactive = true, onProgress?: DriveProgressFn): Promise<DriveResult> {
  if (!isNative()) return { ok: false, message: "Drive sync works only in the Android app." };
  try {
    const auth = await currentAuth(interactive);
    if (!auth) return { ok: false, message: "Not signed in to Google Drive." };
    const files = await listAppDataFiles(interactive);
    const byName = new Map(files.map((f) => [f.name, f.id]));
    const hasDeltas = files.some((f) => isDeltaFile(f.name));
    const indexId = byName.get(INDEX_NAME);
    const legacyId = byName.get(LEGACY_NAME);

    // No backup on Drive yet → seed initial sharded base once.
    if (!indexId && !legacyId && !hasDeltas) {
      return pushToDrive(interactive, onProgress, true);
    }

    const localVersion = getVersion(auth.email);
    let baseImported = false;

    // First contact with this account (fresh install / cleared data / account switch).
    if (localVersion === null) {
      if (await hasAnyLocalData()) {
        const remoteFp = indexId
          ? await fingerprintSharded(byName, interactive)
          : legacyId
            ? await fingerprintLegacy(legacyId, interactive)
            : null;
        if (remoteFp) {
          const guarded = await guardFirstContact(auth, remoteFp, interactive, onProgress);
          if (guarded) return guarded;
        }
      }
      if (indexId) {
        const r = await pullSharded(interactive, byName, onProgress, auth.email);
        if (!r.ok) return r;
        baseImported = !!r.imported;
      } else if (legacyId) {
        const r = await importLegacy(legacyId, interactive, auth.email);
        if (!r.ok) return r;
        baseImported = !!r.imported;
      }
    }

    // 1. Pull unseen delta files from other devices and merge per record.
    const pulled = await pullUnseenDeltas(files, auth, interactive, onProgress);

    // 2. Push any local pending changes as a single small delta file.
    const pendingOps = await ldb.readPendingSyncOps();
    let pushedBytes = 0;
    if (pendingOps.length > 0) {
      const res = await uploadDelta(pendingOps, files, auth, interactive, onProgress);
      pushedBytes = res.bytes;
    }

    const imported = baseImported || pulled.imported;
    const now = new Date().toISOString();
    setVersion(now, auth.email);

    const parts: string[] = [];
    if (pulled.pulledCount > 0) parts.push(`pulled ${pulled.pulledCount} update(s)`);
    if (pendingOps.length > 0) parts.push(`pushed ${pendingOps.length} change(s) (${formatBytes(pushedBytes)})`);
    const message = parts.length > 0 ? `Synced with Drive: ${parts.join(", ")}.` : "Already up to date.";
    recordSync({ ok: true, message, bytes: pushedBytes });
    return { ok: true, imported, message };
  } catch (e) {
    const message = errorMessage(e);
    recordSync({ ok: false, message });
    return { ok: false, message };
  }
}

/** Download a sharded Drive backup and fingerprint it, without importing. */
async function fingerprintSharded(
  byName: Map<string, string>,
  interactive: boolean
): Promise<BackupFingerprint> {
  const indexId = byName.get(INDEX_NAME);
  if (!indexId) throw new Error("Drive backup looks invalid");
  const index = JSON.parse(await downloadFile(indexId, interactive)) as { days?: string[] };
  const days = Array.isArray(index.days) ? index.days : [];
  const dataId = byName.get(DATA_NAME);
  const data = dataId ? (JSON.parse(await downloadFile(dataId, interactive)) as Record<string, unknown>) : {};
  const allLogs: unknown[] = [];
  for (const date of days) {
    const id = byName.get(dayFileName(date));
    if (!id) throw new Error(`Drive backup is incomplete (missing ${date}).`);
    const day = JSON.parse(await downloadFile(id, interactive)) as { logs?: unknown[] };
    if (Array.isArray(day.logs)) allLogs.push(...day.logs);
  }
  return fingerprintPayload({ ...data, dailyLogs: allLogs } as Record<string, unknown>);
}

/** Download the old single-file backup and fingerprint it, without importing. */
async function fingerprintLegacy(legacyId: string, interactive: boolean): Promise<BackupFingerprint> {
  const text = await downloadFile(legacyId, interactive);
  const payload = JSON.parse(text) as BackupPayload;
  return fingerprintPayload(payload as unknown as Record<string, unknown>);
}

/**
 * The first-contact guard. Returns a DriveResult that should end the sync:
 *   - account has no backup → back the device up (nothing to overwrite);
 *   - device and backup identical → null, let the normal sync proceed;
 *   - they differ → a conflict result the UI turns into a choose-a-side dialog.
 */
async function guardFirstContact(
  auth: DriveAuth,
  remote: BackupFingerprint,
  interactive: boolean,
  onProgress?: DriveProgressFn
): Promise<DriveResult | null> {
  if (remote.records === 0) {
    // The account has no data — backing up can lose nothing.
    return pushToDrive(interactive, onProgress);
  }
  const localPayload = (await api.backup.export()) as Record<string, unknown>;
  const local = fingerprintPayload(localPayload);
  if (payloadsMatch(local, remote)) return null; // same data → normal sync
  const message = "This device's data differs from the account's Drive backup — choose which to keep.";
  recordSync({ ok: false, message });
  return {
    ok: false,
    message,
    conflict: {
      kind: "first-contact",
      remoteEmail: auth.email,
      localRecords: local.records,
      localDays: local.days,
      remoteRecords: remote.records,
      remoteDays: remote.days,
    },
  };
}

async function askDirtyDayConflict(
  auth: DriveAuth,
  byName: Map<string, string>,
  interactive: boolean
): Promise<DriveResult | null> {
  const dirty = readDirtyDays();
  if (dirty.length <= DIRTY_DAY_ASK_THRESHOLD) return null;
  const localPayload = (await api.backup.export()) as Record<string, unknown>;
  const logs = Array.isArray(localPayload.dailyLogs) ? localPayload.dailyLogs : [];
  const localByDate = groupLogsByDate(logs);
  const remoteByDate = new Map<string, unknown[]>();
  let remoteRecords = 0;
  let localRecords = 0;
  for (const d of dirty) {
    const localLogs = localByDate.get(d) ?? [];
    localRecords += localLogs.length;
    const id = byName.get(dayFileName(d));
    if (!id) {
      remoteByDate.set(d, []);
      continue;
    }
    const day = JSON.parse(await downloadFile(id, interactive)) as { logs?: unknown[] };
    const remoteLogs = Array.isArray(day.logs) ? day.logs : [];
    remoteByDate.set(d, remoteLogs);
    remoteRecords += remoteLogs.length;
  }
  const divergent = countDivergentDirtyDays(dirty, localByDate, remoteByDate);
  if (!shouldAskDirtyDayConflict(divergent)) return null;
  const message = `More than ${DIRTY_DAY_ASK_THRESHOLD} days of local changes differ from Drive — choose which to keep.`;
  recordSync({ ok: false, message });
  return {
    ok: false,
    message,
    conflict: {
      kind: "dirty-days",
      remoteEmail: auth.email,
      localRecords,
      localDays: dirty.length,
      remoteRecords,
      remoteDays: dirty.length,
      divergentDays: divergent,
    },
  };
}

export async function signOutFromDrive(): Promise<DriveResult> {
  try {
    await GoogleDrive.signOut();
  } catch {
    /* already signed out */
  }
  clearStoredAuth();
  return { ok: true, message: "Signed out of Google Drive." };
}
