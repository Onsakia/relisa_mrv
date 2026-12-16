import { ChangeEvent, useState } from "react";
import { api, errorText } from "@/api/client";
import { useAction, useApi, useMe } from "@/api/hooks";
import { ActionButton, KpiBlock, ListTable, n } from "@/components/blocks";
import { Bars, Lines } from "@/components/Charts";
import { FormBuilder } from "@/components/FormBuilder";
import { MapView } from "@/components/map/MapView";
import { Card, Kpis, Loading, Page } from "@/components/ui";
import { FORM, isGroup, isRepeat, Q, STEPS } from "@/collect/xform";

/* ReLISA Collect: the field app (EC Carbon & Biodiversity Survey) and everything it sends to the platform. */

type Dash = {
  connection: { base_url: string; last_pull: string | null; last_status: string; last_message: string; token_set: boolean };
  kpis: any[]; by_sync: any[]; by_enumerator: any[]; by_province: any[]; by_module: any[]; daily: { label: string; value: number }[];
};
const when = (v?: string | null) => (v ? String(v).slice(0, 16).replace("T", " ") : "never");
const SYNC = ["Draft", "Pending sync", "Synced", "Sync error"];

const SURVEY_COLUMNS = [
  { key: "survey_uid", label: "Survey" }, { key: "plot_code", label: "Plot ID" }, { key: "site_name", label: "Site" },
  { key: "province_name", label: "Province" }, { key: "enumerator_name", label: "Enumerator" }, { key: "device_code", label: "Device" },
  { key: "submitted_at", label: "Date", render: (v: any) => when(v).slice(0, 10) }, { key: "gps_accuracy_m", label: "GPS ± m", ...n(1) },
  { key: "modules", label: "Modules", render: (v: any) => (v?.length ? v.join(", ") : "—") }, { key: "photos_count", label: "Photos", ...n() },
  { key: "sync_status", label: "Sync", badge: true }, { key: "status", label: "Review", badge: true },
  { key: "flags", label: "Flags", render: (v: any) => (v?.length ? <span className="b bad">{v.join("; ")}</span> : "—") },
];

export function Dashboard() {
  const q = useApi<Dash>("/collect/dashboard/");
  const d = q.data;
  return (
    <Page title="ReLISA Collect" intro="The field app (EC Carbon & Biodiversity Survey) and everything it sends to the platform: surveys, photos, soil-sample barcodes and device sync.">
      {d && (
        <p className="sub" style={{ marginTop: -6 }}>
          Field app: <b>{d.connection.base_url.replace(/^https?:\/\//, "")}</b> · last pull {when(d.connection.last_pull)}
          {d.connection.last_status && <> · <span className={`b ${d.connection.last_status === "OK" ? "ok" : "bad"}`}>{d.connection.last_status}</span></>}
        </p>
      )}
      <Loading q={q} />
      {d && (
        <>
          <Kpis items={d.kpis} />
          <div className="grid">
            <Card title="Surveys by sync status"><Bars data={d.by_sync} /></Card>
            <Card title="Surveys by enumerator"><Bars data={d.by_enumerator} /></Card>
            <Card title="Surveys by province"><Bars data={d.by_province} /></Card>
            <Card title="Modules collected"><Bars data={d.by_module} /></Card>
            <Card title="Surveys received, last 30 days" span2>
              {d.daily.length ? <Lines labels={d.daily.map((x) => x.label.slice(5))} series={[{ name: "Surveys", values: d.daily.map((x) => x.value) }]} />
                : <p className="empty">No surveys in the last 30 days.</p>}
            </Card>
            <Card title="Where surveys were taken" span2><MapView /></Card>
          </div>
        </>
      )}
    </Page>
  );
}

export function Surveys() {
  const [tab, setTab] = useState("All");
  const counts = useApi<any[]>("/collect/surveys/summary/", { by: "sync" });
  const total = (counts.data ?? []).reduce((a, b) => a + b.value, 0);
  return (
    <Page title="Surveys" intro="Every survey received from the field app, with its sync and review status. Same tabs as the app.">
      <div className="tabs">
        {["All", ...SYNC].map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t} ({t === "All" ? total : counts.data?.find((c) => c.label === t)?.value ?? 0})
          </button>
        ))}
      </div>
      <Card title={`${tab} surveys`}>
        <ListTable url="/collect/surveys/" params={tab === "All" ? {} : { sync_status: tab }} detail columns={SURVEY_COLUMNS as any} />
      </Card>
    </Page>
  );
}

/* ---------- New survey: the field app's 8-step form ---------- */
/* Field collection (the field app's form, offline drafts and sync), the Collect map, statistics and plot records. */
export { FieldCollection as NewSurvey } from "@/collect/FieldCollection";
export { CollectMap } from "@/collect/CollectMap";
export { Stats } from "@/collect/Stats";
export { Records } from "@/collect/Records";

export function Review() {
  return (
    <Page title="Review queue" intro="Approve or reject surveys. GPS accuracy of 10 m or worse cannot be approved, and the plot must be registered. Approving a survey registers its soil barcodes in the LIMS.">
      <KpiBlock url="/collect/surveys/summary/" />
      <Card>
        <ListTable url="/collect/surveys/" params={{ status: "Submitted" }} detail columns={SURVEY_COLUMNS as any}
          actions={(r) => r.status === "Submitted" ? (
            <span style={{ display: "flex", gap: 6 }}>
              <ActionButton label="Approve" primary url={`/collect/surveys/${r.id}/approve/`} />
              <ActionButton label="Reject" url={`/collect/surveys/${r.id}/reject/`} confirm="Reject this survey?" />
            </span>) : <>—</>} />
      </Card>
    </Page>
  );
}

export function Sync() {
  return (
    <Page title="Devices and sync" intro="Tablets keep surveys on the device and sync when they find signal. Devices offline for more than 7 days are flagged.">
      <KpiBlock url="/collect/devices/summary/" />
      <div className="grid">
        <Card title="Field devices" span2>
          <ListTable url="/collect/devices/" columns={[{ key: "code", label: "Device" }, { key: "user_name", label: "User" }, { key: "site_code", label: "Site" },
            { key: "province_code", label: "Province" }, { key: "last_sync", label: "Last sync", render: (v) => when(v) },
            { key: "pending_records", label: "Pending", ...n() }, { key: "storage_pct", label: "Storage %", ...n() }, { key: "app_version", label: "App version" },
            { key: "network", label: "Signal" }, { key: "status", label: "Status", badge: true }]}
            actions={(r) => (r.status === "Synced" ? <>—</> : <ActionButton label="Mark synced" url={`/collect/devices/${r.id}/sync/`} />)} />
        </Card>
        <Card title="Surveys with sync errors" span2>
          <ListTable url="/collect/surveys/" params={{ sync_status: "Sync error" }} columns={[{ key: "survey_uid", label: "Survey" }, { key: "plot_code", label: "Plot" },
            { key: "device_code", label: "Device" }, { key: "enumerator_name", label: "Enumerator" }, { key: "sync_error", label: "Error" }]} empty="No sync errors." />
        </Card>
      </div>
    </Page>
  );
}

export function Photos() {
  return (
    <Page title="Photo library" intro="Photos taken in surveys: cardinal plot photos, tree photos, species, soil profile and sample bag, water, community and land-use photos. Each keeps the question it answers and where it was taken.">
      <Card>
        <ListTable url="/collect/survey-photos/" columns={[
          { key: "image", label: "Photo", render: (v) => (v ? <a href={v} target="_blank" rel="noreferrer"><img className="thumb" src={v} alt="" loading="lazy" /></a> : "—") },
          { key: "plot_code", label: "Plot" }, { key: "label", label: "Question" }, { key: "field", label: "Path" },
          { key: "taken_at", label: "Taken", render: (v) => when(v) },
          { key: "lat", label: "Position", render: (v, r: any) => (v != null ? `${Number(v).toFixed(5)}, ${Number(r.lng).toFixed(5)}` : "—") }]}
          empty="No photos yet. Photos arrive with surveys from the field app and from Field collection." />
      </Card>
    </Page>
  );
}

export function Enumerators() {
  const q = useApi<Dash>("/collect/dashboard/");
  return (
    <Page title="Enumerators" intro="Surveys per enumerator and the devices they carry.">
      <div className="grid">
        <Card title="Surveys by enumerator">{q.data ? <Bars data={q.data.by_enumerator} /> : <Loading q={q} />}</Card>
        <Card title="Devices">
          <ListTable url="/collect/devices/" search={false} columns={[{ key: "user_name", label: "Enumerator" }, { key: "code", label: "Device" },
            { key: "site_code", label: "Site" }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

const countQ = (qs: Q[]): number => qs.reduce((n, q) => n + (isGroup(q) || isRepeat(q) ? countQ(q.items || []) : q.type === "calculate" || q.type === "note" ? 0 : 1), 0);

export function Forms() {
  return (
    <Page title="Form versions" intro="Published versions of the field forms. Surveys keep the form version they were collected with.">
      <Card>
        <ListTable url="/collect/forms/" search={false} columns={[{ key: "form_id", label: "Form" }, { key: "name", label: "Name" }, { key: "version", label: "Version" },
          { key: "fields_count", label: "Fields", ...n() }, { key: "published", label: "Published" }, { key: "notes", label: "Notes" },
          { key: "active", label: "Active", render: (v) => (v ? "Yes" : "No") }]} />
      </Card>
      <Card title="Sections of the EC Carbon & Biodiversity Survey">
        <ol className="ticks">{STEPS.map((s) => <li key={s.id}><b>{s.title}</b>{s.module ? " (when its module switch is Yes)" : ""}: {countQ(s.items)} questions</li>)}</ol>
        <p className="sub">The form is the field app's own definition (config/collect_form.json): {countQ(FORM)} questions, 6 repeat groups, skip logic and calculations.</p>
      </Card>
    </Page>
  );
}

export function Integration() {
  const q = useApi<any>("/collect/connection/", {}, { scoped: false });
  const me = useMe();
  const act = useAction();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const c = q.data?.connection;
  const pull = async () => {
    setMsg(null);
    try {
      const r = await act.mutateAsync({ url: "/collect/pull/" });
      setMsg({ ok: true, text: `${r.status}: ${r.created} new, ${r.updated} updated, ${r.skipped} already approved.` });
    } catch (e: any) {
      const m = e?.response?.data?.message;
      setMsg({ ok: false, text: m ? `Pull failed: ${m}` : errorText(e) });
      q.refetch();
    }
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = (await api.post("/collect/import/", fd)).data;
      setMsg({ ok: !r.errors, text: `${f.name}: ${r.created} new, ${r.updated} updated, ${r.skipped} already approved, ${r.errors} errors. ${r.message}` });
      q.refetch();
    } catch (err) {
      setMsg({ ok: false, text: errorText(err) });
    }
  };
  if (!c) return <Loading q={q} />;
  return (
    <Page title="Integration with the field app" intro="How surveys move from ReLISA Collect into the platform database. Nothing is overwritten once a survey is approved.">
      <div className="grid">
        <Card title="Connection">
          <dl className="kv">
            <dt>Field app</dt><dd>{c.base_url}</dd>
            <dt>Surveys endpoint</dt><dd>{c.surveys_path}</dd>
            <dt>API token</dt><dd>{c.token_set ? "Set on the server" : <span className="b bad">Not set: add RELISA_COLLECT_TOKEN to .env</span>}</dd>
            <dt>Schedule</dt><dd>Every {c.schedule_minutes} minutes ({c.enabled ? "on" : "off"}), via <code>manage.py pull_collect</code></dd>
            <dt>Last pull</dt><dd>{when(c.last_pull)} {c.last_status && <span className={`b ${c.last_status === "OK" ? "ok" : "bad"}`}>{c.last_status}</span>}</dd>
            <dt>Result</dt><dd>{c.last_message || "—"}</dd>
          </dl>
          <div className="formbar">
            <button className="btn p" onClick={pull} disabled={act.isPending}>Pull now</button>
            <label className="btn">Import export file (.json)<input type="file" accept=".json,application/json" hidden onChange={upload} /></label>
          </div>
          {msg && <p className={`msg ${msg.ok ? "ok" : "err"}`}>{msg.text}</p>}
        </Card>
        <Card title="What happens to each survey">
          <ol className="ticks">
            <li>Pulled from the field app (or imported from an export file) with its device ID and photos. Every GPS point is stored by sample category: plot centre, transect start and end, grass samples, soil points and water source.</li>
            <li>Checked again on the server: GPS accuracy below 10 m, DBH 5–300 cm, soil Laboratory IDs RS- + 3–8 digits, 5 soil points, community consultation for socio-economic data.</li>
            <li>Matched to its plot by Plot ID, and tagged to province, district, municipality, ward, catchment and biome.</li>
            <li>Goes to the review queue. On approval each soil point's Laboratory ID is registered in the LIMS as a bag barcode (“Collected”) and custody starts.</li>
          </ol>
        </Card>
        {me.data?.role === "ADMIN" && (
          <Card title="Change connection" span2 sub="The API token is never stored here; it is read from RELISA_COLLECT_TOKEN on the server.">
            <FormBuilder url="/collect/connection/" method="patch" submitLabel="Save connection" fields={[
              { name: "base_url", label: "Field app address", initial: c.base_url, required: true },
              { name: "surveys_path", label: "Surveys endpoint", initial: c.surveys_path, required: true, help: "Confirm with the field app developer" },
              { name: "schedule_minutes", label: "Pull every (minutes)", type: "number", initial: c.schedule_minutes, min: 5 },
              { name: "enabled", label: "Scheduled pulls on", type: "checkbox", initial: c.enabled }]}
              onDone={() => "Saved."} />
          </Card>
        )}
        <Card title="Field mapping: app section → platform table" span2>
          <table className="tbl"><thead><tr><th>Field app section</th><th>Platform table</th><th>Key fields</th><th>Server checks</th></tr></thead>
            <tbody>{q.data.mapping.map((m: any) => <tr key={m.section}><td>{m.section}</td><td>{m.table}</td><td>{m.fields}</td><td>{m.checks}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Pull history" span2>
          <table className="tbl"><thead><tr><th>Started</th><th>Trigger</th><th>Source</th><th>Received</th><th>New</th><th>Updated</th><th>Skipped</th><th>Errors</th><th>Status</th><th>Message</th></tr></thead>
            <tbody>{q.data.pulls.map((p: any) => <tr key={p.id}><td>{when(p.started)}</td><td>{p.trigger}</td><td>{p.source}</td><td>{p.received}</td><td>{p.created}</td>
              <td>{p.updated}</td><td>{p.skipped}</td><td>{p.errors}</td><td><span className={`b ${p.status === "OK" ? "ok" : "bad"}`}>{p.status}</span></td><td>{p.message}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </Page>
  );
}
