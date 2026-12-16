import { useState } from "react";
import { api, downloadFile, errorText } from "@/api/client";
import { useApi, useList } from "@/api/hooks";
import { BarsBlock, KpiBlock, ListTable, n } from "@/components/blocks";
import { Bars, Lines } from "@/components/Charts";
import { FormBuilder } from "@/components/FormBuilder";
import { Badge, Card, Kpis, Loading, Page } from "@/components/ui";
import { Link } from "react-router-dom";

/* LIMS: soil samples from barcode to certified result. */

const when = (v?: string | null) => (v ? String(v).slice(0, 16).replace("T", " ") : "—");

export function Dashboard() {
  const q = useApi<any>("/lims/dashboard/");
  const d = q.data;
  return (
    <Page title="Laboratory (LIMS)" intro="Soil samples from barcode to certified result: reception, chain of custody, batches, results, QA/QC and instruments.">
      <Loading q={q} />
      {d && (
        <>
          <Kpis items={d.kpis.map((k: any) => ({ ...k, value: k.value == null ? "—" : k.unit ? `${k.value} ${k.unit}` : k.value }))} />
          <div className="grid">
            <Card title="Pipeline"><Bars data={d.pipeline} /></Card>
            <Card title="Batches" sub="A batch passes when CRM recovery is 90–110 % and duplicate RPD is 10 % or less."><Bars data={d.batches} /></Card>
            <Card title="Backlog by site (not yet analysed)"><Bars data={d.backlog} /></Card>
            <Card title="Instruments needing attention">
              {d.instruments.length ? (
                <div className="lst">{d.instruments.map((i: any) => (
                  <div key={i.id} className="li"><span><b>{i.name}</b><small>Calibration due {i.next_due}</small></span><Badge v={i.status} /></div>
                ))}</div>
              ) : <p className="empty">All instruments are calibrated.</p>}
            </Card>
          </div>
          <div className="tools-list two">
            {[["reception", "Sample reception", "Scan barcodes as bags arrive"], ["batches", "Batches", "Group prepared samples for a run"],
              ["results", "Results", "Enter results"], ["qaqc", "QA/QC", "CRM, duplicates and blanks"],
              ["custody", "Chain of custody", "Who held each sample, when"], ["certs", "Result reports", "A certificate per passed batch"]].map(([to, t, s]) => (
              <Link key={to} className="tool" to={`/lims/${to}`}><span><b>{t}</b><small>{s}</small></span><span aria-hidden="true">›</span></Link>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}

export function Reception() {
  const [msg, setMsg] = useState("");
  return (
    <Page title="Sample reception and tracking" intro="Scanning a barcode moves the sample one stage along the pipeline and records who held it and where. Samples are registered when a survey from ReLISA Collect is approved.">
      <div className="grid">
        <Card title="Samples by stage"><BarsBlock url="/lims/samples/pipeline/" /></Card>
        <Card title="Scan barcode">
          <FormBuilder url="/lims/samples/scan/" submitLabel="Record scan" fields={[
            { name: "barcode", label: "Sample barcode", required: true, placeholder: "RS-10231" },
            { name: "location", label: "Location", placeholder: "Soil lab, reception bench" }]}
            onDone={(r) => { setMsg(r.detail); return r.detail; }} />
          {msg && <p className="sub">{msg}</p>}
        </Card>
        <Card title="Register a sample by hand" span2 sub="Only for bags that missed the field app; normally samples arrive with the survey.">
          <ManualSample />
        </Card>
        <Card title="All samples" span2>
          <ListTable url="/lims/samples/" detail columns={[{ key: "barcode", label: "Barcode" }, { key: "plot_code", label: "Plot" }, { key: "site_code", label: "Site" },
            { key: "depth", label: "Depth cm" }, { key: "status", label: "Stage", badge: true }, { key: "batch_code", label: "Batch" }]} />
        </Card>
      </div>
    </Page>
  );
}

function ManualSample() {
  const plots = useList("/sites/plots/", { page_size: 2000 });
  return (
    <FormBuilder url="/lims/samples/" submitLabel="Register sample" fields={[
      { name: "plot", label: "Plot", type: "select", options: plots.rows.map((p) => ({ value: p.id, label: p.code })), required: true },
      { name: "depth", label: "Depth increment (cm)", type: "select", options: ["0–10", "10–20", "20–30"], required: true },
      { name: "ring_volume_cm3", label: "Core ring volume (cm³)", type: "number", initial: 100 },
      { name: "fresh_weight_g", label: "Fresh weight (g)", type: "number" },
      { name: "barcode", label: "Bag barcode", required: true, placeholder: "RS-12001" }]}
      validate={(v) => (/^RS-\d{3,8}$/i.test(String(v.barcode).trim()) ? null : "Barcode must be RS- followed by 3–8 digits, e.g. RS-2026.")}
      transform={(v) => ({ ...v, plot: Number(v.plot), barcode: String(v.barcode).toUpperCase() })}
      onDone={(r) => `${r.barcode} registered as Collected.`} />
  );
}

export function Custody() {
  return (
    <Page title="Chain of custody" intro="Every hand-over of every sample, from the field bag to the QA officer. Events are added by scanning and cannot be edited or deleted.">
      <Card>
        <ListTable url="/lims/custody/" columns={[{ key: "barcode", label: "Barcode" }, { key: "stage", label: "Stage", badge: true },
          { key: "at", label: "Date and time", render: (v) => when(v) }, { key: "held_by", label: "Held by" }, { key: "by_name", label: "Scanned by" },
          { key: "location", label: "Location" }]} />
      </Card>
    </Page>
  );
}

export function Batches() {
  const ready = useList("/lims/samples/", { status: "Prepared", page_size: 1 }, { scoped: false });
  const inst = useList("/lims/instruments/", {}, { scoped: false });
  return (
    <Page title="Analytical batches" intro="Each batch carries a certified reference material, duplicates and a blank, so its results can be checked as a set.">
      <Card title="Batches">
        <ListTable url="/lims/batches/" detail columns={[{ key: "code", label: "Batch" }, { key: "date", label: "Date" }, { key: "method", label: "Method" },
          { key: "instrument_label", label: "Instrument" }, { key: "samples", label: "Samples", ...n() }, { key: "crm_recovery_pct", label: "CRM recovery %", ...n(1) },
          { key: "duplicate_rpd_pct", label: "Duplicate RPD %", ...n(1) }, { key: "blank_value", label: "Blank %C", ...n(3) }, { key: "analyst", label: "Analyst" },
          { key: "status", label: "Status", badge: true }]} />
      </Card>
      <Card title="Start a new batch" sub={`${ready.count} prepared samples are waiting. The oldest are taken first and move to “Analysed”.`}>
        <FormBuilder key={ready.count} url="/lims/batches/start/" submitLabel="Create batch" fields={[
          { name: "n", label: "Number of samples", type: "number", required: true, min: 1, initial: Math.min(40, ready.count || 1) },
          { name: "method", label: "Method", type: "select", options: ["Dry combustion", "Walkley-Black"], initial: "Dry combustion" },
          { name: "instrument", label: "Instrument", type: "select", options: inst.rows.filter((i) => i.status !== "Overdue").map((i) => ({ value: i.id, label: `${i.code} ${i.name}` })) }]}
          validate={(v) => (Number(v.n) >= 1 && Number(v.n) <= ready.count ? null : `Choose between 1 and ${ready.count}.`)}
          onDone={(r) => `Batch ${r.code} created with ${r.samples} samples.`} />
        <p className="sub">Instruments past their calibration date are not offered.</p>
      </Card>
    </Page>
  );
}

export function Results() {
  const batches = useList("/lims/batches/", {}, { scoped: false });
  return (
    <Page title="Results" intro="Stock = SOC % × bulk density × depth (cm) × (1 − gravel fraction), worked out on save.">
      <KpiBlock url="/lims/samples/summary/" />
      <div className="grid">
        <Card title="Results" span2>
          <ListTable url="/lims/samples/" params={{ soc_pct__isnull: "false" }} detail columns={[{ key: "barcode", label: "Sample" }, { key: "plot_code", label: "Plot" },
            { key: "depth", label: "Depth" }, { key: "soc_pct", label: "SOC %", ...n(2) }, { key: "bulk_density", label: "BD g/cm³", ...n(2) },
            { key: "gravel_fraction", label: "Gravel", ...n(2) }, { key: "clay_pct", label: "Clay %", ...n() }, { key: "stock_tc_ha", label: "Stock tC/ha", ...n(1) },
            { key: "batch_code", label: "Batch" }, { key: "status", label: "Stage", badge: true }]} />
        </Card>
        <Card title="Enter a result" span2><ResultForm batches={batches.rows} /></Card>
      </div>
    </Page>
  );
}

function ResultForm({ batches }: { batches: any[] }) {
  const samples = useList("/lims/samples/", { status: "Analysed", soc_pct__isnull: "true", page_size: 2000 });
  return (
    <FormBuilder url="/lims/samples/0/" method="patch" submitLabel="Save result"
      fields={[
        { name: "id", label: "Sample (analysed, no result yet)", type: "select", required: true, options: samples.rows.map((s) => ({ value: s.id, label: s.barcode })) },
        { name: "soc_pct", label: "SOC %", type: "number", step: "0.01", required: true },
        { name: "bulk_density", label: "Bulk density g/cm³", type: "number", step: "0.01", required: true },
        { name: "gravel_fraction", label: "Gravel fraction", type: "number", step: "0.01", initial: 0.05 },
        { name: "clay_pct", label: "Clay %", type: "number" },
        { name: "batch", label: "Batch", type: "select", options: batches.map((b) => ({ value: b.id, label: b.code })) },
      ]}
      validate={(v) => (Number(v.soc_pct) <= 0 || Number(v.soc_pct) >= 20 ? "SOC % must be between 0 and 20." :
        Number(v.bulk_density) < 0.5 || Number(v.bulk_density) > 2 ? "Bulk density must be 0.5–2.0 g/cm³." : null)}
      transform={(v) => {
        const { id, ...rest } = v;
        return { __url: `/lims/samples/${id}/`, ...rest, batch: v.batch ? Number(v.batch) : null };
      }}
      onDone={(r) => `Saved. Stock = ${r.stock_tc_ha} tC/ha.`} />
  );
}

export function QaQc() {
  const q = useList("/lims/batches/", {}, { scoped: false });
  const rows = [...q.rows].filter((b) => b.crm_recovery_pct != null).sort((a, b) => a.code.localeCompare(b.code));
  return (
    <Page title="QA/QC" intro="Certified reference material recovery (90–110 %), duplicate RPD (10 % or less) and blanks for each batch.">
      <div className="grid">
        <Card title="CRM recovery by batch">
          <Lines labels={rows.map((b) => b.code)} series={[
            { name: "Recovery %", values: rows.map((b) => b.crm_recovery_pct), color: "var(--pri)" },
            { name: "Upper 110%", values: rows.map(() => 110), color: "var(--D)", dashed: true },
            { name: "Lower 90%", values: rows.map(() => 90), color: "var(--D)", dashed: true }]} />
        </Card>
        <Card title="Duplicate RPD by batch">
          <Lines labels={rows.map((b) => b.code)} series={[{ name: "RPD %", values: rows.map((b) => b.duplicate_rpd_pct) }, { name: "Limit 10%", values: rows.map(() => 10), color: "var(--D)", dashed: true }]} />
        </Card>
        <Card title="Flagged samples" span2>
          <ListTable url="/lims/samples/" params={{ status: "Flagged" }} columns={[{ key: "barcode", label: "Sample" }, { key: "plot_code", label: "Plot" },
            { key: "batch_code", label: "Batch" }, { key: "soc_pct", label: "SOC %", ...n(2) }]} empty="No flagged samples." />
        </Card>
      </div>
    </Page>
  );
}

export function Instruments() {
  return (
    <Page title="Instruments and methods" intro="Calibration status of every instrument used for reported results. Instruments past their calibration date cannot be chosen for a new batch.">
      <Card title="Instruments">
        <ListTable url="/lims/instruments/" search={false} columns={[{ key: "code", label: "ID" }, { key: "name", label: "Instrument" }, { key: "used_for", label: "Used for" },
          { key: "last_calibrated", label: "Last calibrated" }, { key: "next_due", label: "Next due" }, { key: "status", label: "Status", badge: true }]} />
      </Card>
      <Card title="Record a calibration" sub="Pick the instrument and the new dates.">
        <Calibrate />
      </Card>
      <Card title="Methods">
        <ListTable url="/lims/methods/" search={false} columns={[{ key: "name", label: "Method" }, { key: "reference", label: "Reference" }, { key: "output", label: "Output" }]} />
      </Card>
    </Page>
  );
}

function Calibrate() {
  const inst = useList("/lims/instruments/", {}, { scoped: false });
  return (
    <FormBuilder url="/lims/instruments/0/" method="patch" submitLabel="Save calibration" fields={[
      { name: "id", label: "Instrument", type: "select", required: true, options: inst.rows.map((i) => ({ value: i.id, label: `${i.code} ${i.name}` })) },
      { name: "last_calibrated", label: "Calibrated on", type: "date", required: true },
      { name: "next_due", label: "Next due", type: "date", required: true }]}
      validate={(v) => (v.next_due > v.last_calibrated ? null : "The next due date must be after the calibration date.")}
      transform={(v) => { const { id, ...rest } = v; return { __url: `/lims/instruments/${id}/`, ...rest }; }}
      onDone={(r) => `${r.code} now ${r.status}.`} />
  );
}

export function Certificates() {
  const q = useList("/lims/batches/", {}, { scoped: false });
  const [cert, setCert] = useState<any>(null);
  const [err, setErr] = useState("");
  const open = async (id: number) => {
    setErr("");
    try {
      setCert((await api.get(`/lims/batches/${id}/certificate/`)).data);
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Page title="Result reports" intro="A certificate for each batch that has passed QA: the QA figures and every result in the batch.">
      <div className="grid">
        <Card title="Batches">
          <Loading q={q} />
          <div className="lst">{q.rows.map((b) => (
            <div key={b.id} className="li">
              <span><b>{b.code}</b><small>{b.date} · {b.method} · {b.samples} samples · CRM {b.crm_recovery_pct ?? "—"} %, RPD {b.duplicate_rpd_pct ?? "—"} %</small></span>
              {b.status === "Passed" ? (
                <span style={{ display: "flex", gap: 6 }}>
                  <button className="btn s" onClick={() => open(b.id)}>View</button>
                  <button className="btn s" onClick={() => downloadFile(`/lims/batches/${b.id}/certificate/`, `certificate_${b.code}.csv`, { fmt: "csv" })}>CSV</button>
                </span>
              ) : <Badge v={b.status} />}
            </div>
          ))}</div>
          {err && <p className="msg err">{err}</p>}
        </Card>
        <Card title={cert ? `Result certificate ${cert.batch.code}` : "Certificate"}>
          {cert ? (
            <>
              <p className="sub">{cert.batch.method} · {cert.batch.date} · analyst {cert.batch.analyst} · CRM {cert.batch.crm_recovery_pct} % · RPD {cert.batch.duplicate_rpd_pct} % · blank {cert.batch.blank_value} %C · issued by {cert.issued_by}</p>
              <div className="scroll"><table><thead><tr><th>Sample</th><th>Plot</th><th>Depth</th><th>SOC %</th><th>BD</th><th>Stock tC/ha</th></tr></thead>
                <tbody>{cert.results.map((r: any) => <tr key={r.barcode}><td>{r.barcode}</td><td>{r.plot}</td><td>{r.depth}</td><td>{r.soc_pct}</td><td>{r.bulk_density}</td><td>{r.stock_tc_ha}</td></tr>)}</tbody></table></div>
            </>
          ) : <p className="empty">Choose a passed batch.</p>}
        </Card>
      </div>
    </Page>
  );
}

