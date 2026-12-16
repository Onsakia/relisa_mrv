/**
 * Surveys kept on this device (IndexedDB), as in the field app: drafts stay here; submitted surveys wait as
 * "pending" until there is a connection, then go to the server (survey first, then each photo).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, errorText } from "@/api/client";
import { Answers, deviceId, FORM_ID, photoPaths, prune, recalc } from "./xform";

export type Status = "draft" | "pending" | "synced" | "error";
export type LocalSurvey = {
  id: string; // instance id
  status: Status;
  data: Answers;
  createdAt: number;
  updatedAt: number;
  submittedAt?: number;
  syncedAt?: number;
  error?: string;
  attempts?: number;
};
export type LocalPhoto = { key: string; instanceId: string; blob: Blob; lat?: number | null; lng?: number | null; acc?: number | null; takenAt: string; uploaded?: boolean };

const DB = "relisa-collect";
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains("surveys")) d.createObjectStore("surveys", { keyPath: "id" });
        if (!d.objectStoreNames.contains("photos")) d.createObjectStore("photos", { keyPath: "key" }).createIndex("instanceId", "instanceId");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function store(name: "surveys" | "photos", mode: IDBTransactionMode = "readonly") {
  return (await db()).transaction(name, mode).objectStore(name);
}

/* --- change notifications so every list on the page stays current --- */
const listeners = new Set<() => void>();
let version = 0;
function changed() { version++; listeners.forEach((l) => l()); }
export function useStoreVersion() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);
}

export async function allSurveys(): Promise<LocalSurvey[]> {
  return ((await req((await store("surveys")).getAll())) as LocalSurvey[]).sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getSurvey(id: string) {
  return (await req((await store("surveys")).get(id))) as LocalSurvey | undefined;
}
export async function putSurvey(s: LocalSurvey) {
  await req((await store("surveys", "readwrite")).put(s));
  changed();
}
export async function deleteSurvey(id: string) {
  await req((await store("surveys", "readwrite")).delete(id));
  const ps = await photosOf(id);
  const st = await store("photos", "readwrite");
  await Promise.all(ps.map((p) => req(st.delete(p.key))));
  changed();
}

export async function putPhoto(p: LocalPhoto) {
  await req((await store("photos", "readwrite")).put(p));
}
export async function getPhoto(key: string) {
  return (await req((await store("photos")).get(key))) as LocalPhoto | undefined;
}
export async function photosOf(instanceId: string): Promise<LocalPhoto[]> {
  return (await req((await store("photos")).index("instanceId").getAll(instanceId))) as LocalPhoto[];
}

/* --- online state --- */
export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener("online", a);
    window.addEventListener("offline", b);
    return () => { window.removeEventListener("online", a); window.removeEventListener("offline", b); };
  }, []);
  return on;
}

/* --- sync --- */
let syncing = false;
export type SyncResult = { synced: number; failed: number; errors: string[] };

/** The survey as the field app sends it: wrapper + answers, with calculations run and irrelevant answers removed. */
export function payload(s: LocalSurvey) {
  const data = recalc(prune(recalc(s.data)));
  return {
    instance_id: s.id, form_id: FORM_ID, status: "submitted", device_id: data.device_id || deviceId(), enumerator: data.enumerator,
    created_at: new Date(s.createdAt).toISOString(), submitted_at: new Date(s.submittedAt || Date.now()).toISOString(), data,
  };
}

async function syncOne(s: LocalSurvey): Promise<string | null> {
  const r = (await api.post("/collect/import/", [payload(s)])).data;
  if (r.skipped) return "Already approved on the server; it can no longer change.";
  if (r.errors) return r.message || "The server could not read this survey.";
  const want = new Map(photoPaths(s.data).map(([path, key]) => [key, path]));
  for (const p of await photosOf(s.id)) {
    const path = want.get(p.key);
    if (!path || p.uploaded) continue;
    const fd = new FormData();
    fd.append("survey_uid", s.id);
    fd.append("field", path);
    fd.append("label", path.split(".").pop() || path);
    fd.append("image", p.blob, `${path.replace(/[^A-Za-z0-9]+/g, "_")}.jpg`);
    if (p.lat != null && p.lng != null) { fd.append("lat", String(p.lat)); fd.append("lng", String(p.lng)); }
    if (p.acc != null) fd.append("acc", String(p.acc));
    fd.append("taken_at", p.takenAt);
    await api.post("/collect/survey-photos/", fd);
    await putPhoto({ ...p, uploaded: true });
  }
  return null;
}

export async function syncPending(): Promise<SyncResult> {
  const res: SyncResult = { synced: 0, failed: 0, errors: [] };
  if (syncing) return res;
  if (!navigator.onLine) return { ...res, errors: ["Cannot sync while offline"] };
  syncing = true;
  try {
    for (const s of await allSurveys()) {
      if (s.status !== "pending" && s.status !== "error") continue;
      try {
        const err = await syncOne(s);
        if (err) {
          res.failed++; res.errors.push(`${s.data.plot_id || s.id}: ${err}`);
          await putSurvey({ ...s, status: "error", error: err, attempts: (s.attempts || 0) + 1 });
        } else {
          res.synced++;
          await putSurvey({ ...s, status: "synced", syncedAt: Date.now(), error: undefined });
        }
      } catch (e) {
        const err = errorText(e);
        res.failed++; res.errors.push(`${s.data.plot_id || s.id}: ${err}`);
        await putSurvey({ ...s, status: "error", error: err, attempts: (s.attempts || 0) + 1 });
      }
    }
    if (res.synced) localStorage.setItem("relisa-last-sync", String(Date.now()));
  } finally {
    syncing = false;
  }
  return res;
}

/** Sync shortly after the connection comes back, and every 30 s while surveys are waiting. */
export function useAutoSync(onResult?: (r: SyncResult) => void) {
  useEffect(() => {
    const go = async () => {
      const pend = (await allSurveys()).some((s) => s.status === "pending");
      if (pend && navigator.onLine) {
        const r = await syncPending();
        if (r.synced || r.failed) onResult?.(r);
      }
    };
    const onOnline = () => setTimeout(go, 2000);
    window.addEventListener("online", onOnline);
    const t = setInterval(go, 30000);
    return () => { window.removeEventListener("online", onOnline); clearInterval(t); };
  }, [onResult]);
}
