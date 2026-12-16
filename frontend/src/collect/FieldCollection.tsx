/** Field collection: surveys kept on this device (Drafts, Pending, Synced, Errors), the survey form, and sync. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/api/hooks";
import { Card, Page } from "@/components/ui";
import { allSurveys, deleteSurvey, LocalSurvey, putSurvey, Status, syncPending, SyncResult, useAutoSync, useOnline, useStoreVersion } from "./store";
import { stepProblems, SurveyForm } from "./SurveyForm";
import { deviceId, label, newInstanceId, Problem, recalc, STEPS, validate } from "./xform";

const TABS: { id: "all" | Status; label: string }[] = [
  { id: "all", label: "All" }, { id: "draft", label: "Drafts" }, { id: "pending", label: "Pending" }, { id: "synced", label: "Synced" }, { id: "error", label: "Errors" },
];
const BADGE: Record<Status, string> = { draft: "warn", pending: "info", synced: "ok", error: "bad" };
const NAME: Record<Status, string> = { draft: "Draft", pending: "Ready to sync", synced: "Synced", error: "Error" };
const when = (t?: number) => (t ? new Date(t).toLocaleString() : "never");

export function FieldCollection() {
  const v = useStoreVersion();
  const online = useOnline();
  const me = useMe();
  const [list, setList] = useState<LocalSurvey[]>([]);
  const [tab, setTab] = useState<"all" | Status>("all");
  const [open, setOpen] = useState<LocalSurvey | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { allSurveys().then(setList).catch((e) => setMsg({ ok: false, text: `This browser cannot store surveys: ${e?.message || e}` })); }, [v]);
  const report = useCallback((r: SyncResult) => setMsg({ ok: !r.failed, text: `${r.synced} survey(s) synced${r.failed ? `, ${r.failed} failed: ${r.errors.join("; ")}` : "."}` }), []);
  useAutoSync(report);

  const sync = async () => {
    setBusy(true);
    setMsg(null);
    const r = await syncPending();
    setBusy(false);
    if (r.errors[0] === "Cannot sync while offline") setMsg({ ok: false, text: "Cannot sync while offline. Surveys stay on this device and sync when the connection is back." });
    else report(r);
  };

  const start = () => {
    const now = new Date();
    const s: LocalSurvey = {
      id: newInstanceId(), status: "draft", createdAt: now.getTime(), updatedAt: now.getTime(),
      data: { start: now.toISOString(), today: now.toISOString().slice(0, 10), device_id: deviceId(),
              enumerator: [me.data?.first_name, (me.data as any)?.last_name].filter(Boolean).join(" ") || me.data?.username || "" },
    };
    putSurvey(s);
    setMsg(null);
    setOpen(s);
  };

  if (open) return <Editor survey={open} close={(m) => { setOpen(null); if (m) setMsg(m); }} online={online} />;

  const counts = (s: "all" | Status) => (s === "all" ? list.length : list.filter((x) => x.status === s).length);
  const rows = tab === "all" ? list : list.filter((x) => x.status === tab);
  const lastSync = Number(localStorage.getItem("relisa-last-sync") || 0);
  return (
    <Page title="Field collection" intro="The EC Carbon & Biodiversity Survey, the same form as ReLISA Collect. Surveys are kept on this device, so you can work without signal: drafts stay here, and submitted surveys sync when there is a connection.">
      <div className="syncbar">
        <span className={`b ${online ? "ok" : "bad"}`}>{online ? "Online" : "Offline"}</span>
        <span className="sub">Last sync {when(lastSync)}</span>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={busy || !counts("pending") && !counts("error")} onClick={sync}>
          {busy ? "Syncing…" : `Sync now (${counts("pending") + counts("error")})`}
        </button>
        <button className="btn p" onClick={start}>+ New Survey</button>
      </div>
      {msg && <p className={`msg ${msg.ok ? "ok" : "err"}`}>{msg.text}</p>}
      <div className="tabs">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label} ({counts(t.id)})</button>)}
      </div>
      <Card>
        {!rows.length ? <p className="empty">{list.length ? "No surveys with this status." : "No surveys yet. Tap “New Survey” to start."}</p> : (
          <ul className="slist">
            {rows.map((s) => {
              const d = s.data;
              const mods = ["module_biomass", "module_biodiversity", "module_soil", "module_water", "module_socioeconomic"].filter((m) => d[m] === "yes").length;
              return (
                <li key={s.id}>
                  <div>
                    <b>{d.plot_id || "Untitled"}</b> <span className={`b ${BADGE[s.status]}`}>{NAME[s.status]}</span>
                    <div className="sub">{d.site_name || "—"} · {label("province", d.province)} · {mods} module(s) · updated {when(s.updatedAt)}</div>
                    {s.error && <div className="errtxt">{s.error}</div>}
                  </div>
                  <span className="acts">
                    <button className="btn" onClick={() => { setMsg(null); setOpen(s); }}>{s.status === "synced" ? "View / edit" : "Open"}</button>
                    <button className="btn" onClick={() => {
                      const warn = s.status === "synced" ? "Remove this survey from this device? The copy on the server stays." :
                        s.status === "draft" ? "Delete this draft? It has not been sent and cannot be recovered." : "Delete this survey from this device? It has NOT reached the server and cannot be recovered.";
                      if (window.confirm(warn)) deleteSurvey(s.id);
                    }}>Delete</button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}

function Editor({ survey, close, online }: { survey: LocalSurvey; close: (m?: { ok: boolean; text: string }) => void; online: boolean }) {
  const [s, setS] = useState(survey);
  const [step, setStep] = useState(0);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const timer = useRef<number>();
  const edited = useRef(false);

  // keep a copy on the device as you type (a survey that was sent becomes a draft again once changed)
  const change = (data: typeof s.data) => {
    edited.current = true;
    const next: LocalSurvey = { ...s, data, updatedAt: Date.now(), status: "draft", error: undefined };
    if (s.status !== "draft") setNote("Changed after it was sent: submit again to send the changes.");
    setS(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => putSurvey(next), 600);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const go = (n: number) => { setStep(Math.max(0, Math.min(STEPS.length - 1, n))); window.scrollTo(0, 0); };
  const next = () => {
    const p = stepProblems(s.data, STEPS[step]);
    setProblems(p);
    if (!p.length) go(step + 1);
  };

  const saveDraft = async () => {
    setSaving(true);
    await putSurvey({ ...s, data: { ...s.data, end: new Date().toISOString() }, status: "draft", updatedAt: Date.now() });
    setSaving(false);
    close({ ok: true, text: `Draft ${s.data.plot_id || ""} saved on this device.` });
  };

  const submit = async () => {
    const p = validate(recalc(s.data));
    setProblems(p);
    if (p.length) {
      const first = STEPS.findIndex((x) => x.title === p[0].step);
      go(first >= 0 ? first : 0);
      return;
    }
    setSaving(true);
    const out: LocalSurvey = { ...s, data: { ...s.data, end: new Date().toISOString() }, status: "pending", submittedAt: Date.now(), updatedAt: Date.now(), error: undefined };
    await putSurvey(out);
    if (!online) {
      setSaving(false);
      return close({ ok: true, text: "Survey saved on this device. It will sync automatically when the connection is back." });
    }
    const r = await syncPending();
    setSaving(false);
    close(r.failed ? { ok: false, text: `Saved on this device, but the sync failed: ${r.errors.join("; ")}. It will retry.` }
      : { ok: true, text: `Survey ${s.data.plot_id || ""} submitted and synced. It is now in the review queue.` });
  };

  return (
    <Page title="Field collection" intro="EC Carbon & Biodiversity Survey · ReLISA Collect form">
      <div className="syncbar">
        <button className="btn" onClick={() => { if (edited.current) putSurvey(s); close(); }}>← Surveys</button>
        <span className={`b ${online ? "ok" : "bad"}`}>{online ? "Online" : "Offline"}</span>
        <span className="sub">Plot {s.data.plot_id || "—"} · {s.data.site_name || "—"}</span>
      </div>
      {note && <p className="msg">{note}</p>}
      <Card>
        <SurveyForm instanceId={s.id} data={s.data} onChange={change} problems={problems} step={step} setStep={(n) => { setProblems([]); go(n); }} />
        <div className="formbar sticky">
          <button className="btn" disabled={!step} onClick={() => go(step - 1)}>Back</button>
          {step < STEPS.length - 1 && <button className="btn" onClick={next}>Next</button>}
          <span style={{ flex: 1 }} />
          <button className="btn" disabled={saving} onClick={saveDraft}>Save Draft</button>
          <button className="btn p" disabled={saving} onClick={submit}>{saving ? "Saving..." : "Submit Survey"}</button>
        </div>
      </Card>
    </Page>
  );
}
