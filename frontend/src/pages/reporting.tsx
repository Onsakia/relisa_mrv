import { useNavigate } from "react-router-dom";
import { downloadFile } from "@/api/client";
import { useApi, useList } from "@/api/hooks";
import { ActionButton } from "@/components/blocks";
import { Bars } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { useDrawer } from "@/components/Drawer";
import { Badge, Card, fmt, Kpis, Page } from "@/components/ui";
import { scopeParams, useUI } from "@/store/ui";

function ReportView({ r }: { r: any }) {
  const c = r.content || {};
  const s = c.summary || {};
  if (!c.summary) return <p className="empty">Generate the report first.</p>;
  return (
    <div>
      <p className="sub">Generated {String(r.generated_at).slice(0, 16).replace("T", " ")} from snapshot {r.snapshot}</p>
      <p>{s.plots} plots across {s.sites} sites in {s.provinces} provinces; {s.samples_analysed} soil samples analysed; {fmt(s.intervention_ha)} ha under intervention.
        Net removals P50 {fmt(s.net_removals_p50)} tCO₂e/yr (90% CI {fmt(s.ci90?.[0])}–{fmt(s.ci90?.[1])}); conservative {fmt(s.conservative)}.</p>
      <h3>Carbon stock by treatment</h3><Bars data={c.by_treatment} unit="tCO₂e/ha" />
      <h3>By province</h3><Bars data={c.by_province} unit="tCO₂e/ha" />
      <h3>IPCC categories</h3>
      <DataTable rows={c.ghg.map((g: any) => ({ ...g, id: g.code }))} search={false} columns={[{ key: "code", label: "Code" }, { key: "name", label: "Category" },
        { key: "tco2e_yr", label: "tCO₂e/yr", num: true }, { key: "uncertainty_pct", label: "±%", num: true }]} />
      <button className="btn" onClick={() => window.print()} style={{ marginTop: 12 }}>Print</button>
    </div>
  );
}

export function Reports() {
  const q = useList("/reporting/reports/", {}, { scoped: false });
  const open = useDrawer((s) => s.open);
  return (
    <Page title="Reports" intro="Report packs built from the locked snapshot. Generate, then open to read or print.">
      <div className="lst">
        {q.rows.map((r) => (
          <div key={r.id} className="li">
            <div><b>{r.title}</b><p>{r.kind} · snapshot {r.snapshot}{r.generated_at ? ` · generated ${String(r.generated_at).slice(0, 10)}` : ""}</p></div>
            <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <Badge v={r.status} />
              <ActionButton label="Generate" primary url={`/reporting/reports/${r.id}/generate/`} />
              <button className="btn s" disabled={!r.generated_at} onClick={() => open(r.title, <ReportView r={r} />)}>Open</button>
            </span>
          </div>
        ))}
      </div>
    </Page>
  );
}

export function Exports() {
  const q = useList("/reporting/exports/", {}, { scoped: false });
  const f = useUI((s) => s.filters);
  return (
    <Page title="National exports" intro="Activity data for the national GHG inventory, the NCCRD project record and partner files. No personal data leaves in any of them. The province filter applies.">
      <Card>
        <DataTable rows={q.rows} search={false} columns={[{ key: "name", label: "Export" }, { key: "format", label: "Format" }]}
          actions={(r) => <button className="btn s p" onClick={() => downloadFile(`/reporting/exports/${r.id}`, r.id, scopeParams(f))}>Download</button>} />
      </Card>
    </Page>
  );
}

export function Compliance() {
  const q = useList("/reporting/compliance/", {}, { scoped: false });
  const nav = useNavigate();
  return (
    <Page title="Compliance mapping" intro="Which part of the platform supplies each reporting obligation.">
      <Card>
        <DataTable rows={q.rows} search={false} columns={[{ key: "framework", label: "Framework" }, { key: "instrument", label: "Instrument" }, { key: "contribution", label: "Platform contribution" }]}
          actions={(r) => (r.page_route ? <button className="btn s" onClick={() => nav("/" + r.page_route)}>Open</button> : <>—</>)} />
      </Card>
    </Page>
  );
}

export function PublicWards({ standalone }: { standalone?: boolean }) {
  const q = useApi<any[]>("/reporting/public/wards/", {}, { scoped: false });
  return (
    <Page title="Public ward summaries" intro="What restoration has done in each ward with a site. Small groups are suppressed. No sign-in needed for this page.">
      {standalone && <p className="sub">Public view · <a href="/login">Sign in</a> for the full platform</p>}
      <div className="grid">
        {(q.data ?? []).map((w) => (
          <Card key={w.id} title={w.ward} sub={`${w.municipality} · ${w.province} · ${w.biome}`}>
            <Kpis items={[{ label: "Jobs created (FTE)", value: w.jobs_fte }, { label: "Hectares restored", value: w.hectares },
              { label: "Community support", value: w.suppressed ? "Suppressed" : `${w.support_pct}%` }]} />
          </Card>
        ))}
      </div>
    </Page>
  );
}
