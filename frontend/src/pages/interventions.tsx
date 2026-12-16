import { useAction, useApi, useList } from "@/api/hooks";
import { ActionButton, BarsBlock, KpiBlock, ListTable, n } from "@/components/blocks";
import { Stack } from "@/components/Charts";
import { FormBuilder } from "@/components/FormBuilder";
import { MapView } from "@/components/map/MapView";
import { Card, Page } from "@/components/ui";

export function InterventionMap() {
  return (
    <Page title="Intervention map" intro="Restoration actions by type, size and additionality status.">
      <div className="grid">
        <Card title="Interventions" span2><MapView layers={["interventions", "sites"]} /></Card>
        <Card title="Area by option"><BarsBlock url="/interventions/interventions/by_option/" unit="ha" /></Card>
        <Card title="Polygons">
          <ListTable url="/interventions/interventions/" detail pageSize={8} columns={[{ key: "code", label: "ID" }, { key: "option_code", label: "Option" },
            { key: "site_code", label: "Site" }, { key: "area_ha", label: "ha", ...n(1) }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Options() {
  return (
    <Page title="Restoration options" intro="Options by landform and degradation class, with unit costs and expected responses. Unit costs are placeholders until activity logs give local benchmarks.">
      <Card>
        <ListTable url="/interventions/options/" detail columns={[{ key: "code", label: "Code" }, { key: "name", label: "Option" }, { key: "landform", label: "Landform" },
          { key: "degradation", label: "Degradation" }, { key: "capex_per_ha", label: "Capex ZAR/ha", ...n() }, { key: "opex_per_ha_yr", label: "Opex ZAR/ha/yr", ...n() },
          { key: "tco2_per_ha_yr", label: "tCO₂e/ha/yr", ...n(1) }, { key: "water_m3_per_ha_yr", label: "Water m³/ha/yr", ...n() }, { key: "jobs_per_100ha", label: "Jobs /100 ha", ...n() }]} />
      </Card>
    </Page>
  );
}

export function Costs() {
  const iv = useList("/interventions/interventions/");
  return (
    <Page title="Activity and cost log" intro="Labour, equipment and materials per activity, split by gender and youth. Totals use the rates in System configuration.">
      <KpiBlock url="/interventions/activities/summary/" />
      <div className="grid">
        <Card title="Entries" span2>
          <ListTable url="/interventions/activities/" detail columns={[{ key: "date", label: "Date" }, { key: "intervention_code", label: "Polygon" },
            { key: "option_name", label: "Option" }, { key: "person_days", label: "Person-days", ...n() }, { key: "women_pct", label: "Women %", ...n() },
            { key: "youth_pct", label: "Youth %", ...n() }, { key: "funding", label: "Funding" }, { key: "total_zar", label: "Total ZAR", ...n() }]} />
        </Card>
        <Card title="Log an activity" span2>
          <FormBuilder url="/interventions/activities/" submitLabel="Save activity" fields={[
            { name: "intervention", label: "Intervention polygon", type: "select", required: true, options: iv.rows.map((r) => ({ value: r.id, label: `${r.code} · ${r.option_name}` })) },
            { name: "date", label: "Date", type: "date", required: true },
            { name: "person_days", label: "Person-days", type: "number", min: 0, required: true },
            { name: "women_pct", label: "Women %", type: "number", min: 0, max: 100, initial: 50 },
            { name: "youth_pct", label: "Youth %", type: "number", min: 0, max: 100, initial: 40 },
            { name: "equipment_hours", label: "Equipment hours", type: "number", min: 0, initial: 0 },
            { name: "materials_zar", label: "Materials (ZAR)", type: "number", min: 0, initial: 0 },
          ]} transform={(v) => ({ ...v, intervention: Number(v.intervention) })} onDone={(r) => `Saved. Total R ${Math.round(r.total_zar).toLocaleString("en-ZA")}.`} />
        </Card>
      </div>
    </Page>
  );
}

const FUNDING = ["Public grant (EPWP / NRM)", "Private capex", "Carbon pre-finance", "Donor grant"];

function FundingSelect({ row }: { row: any }) {
  const act = useAction();
  return (
    <select aria-label={`Funding for ${row.code}`} value={row.funding} disabled={act.isPending}
      onChange={(e) => act.mutate({ url: `/interventions/interventions/${row.id}/`, method: "patch", data: { funding: e.target.value } })}>
      {FUNDING.map((f) => <option key={f}>{f}</option>)}
    </select>
  );
}

export function Additionality() {
  const sum = useApi<any[]>("/interventions/interventions/additionality_summary/");
  const act = (r: any) => <FundingSelect row={r} />;
  return (
    <Page title="Funding and additionality" intro="Work the law already requires (e.g. CARA Category 1b clearing) is not additional unless carbon finance pays for it; public-funded or overlapping work goes to review.">
      <div className="grid">
        <Card title="Area by funding source and status (ha)" span2>
          <Stack data={sum.data ?? []} keys={[{ key: "Eligible", name: "Eligible", color: "var(--I)" }, { key: "Review", name: "Review", color: "var(--R)" }, { key: "Not additional", name: "Not additional", color: "var(--D)" }]} />
        </Card>
        <Card title="Interventions" span2>
          <ListTable url="/interventions/interventions/" columns={[{ key: "code", label: "ID" }, { key: "option_name", label: "Option" }, { key: "province_code", label: "Province" },
            { key: "area_ha", label: "ha", ...n(1) }, { key: "funding", label: "Funding" }, { key: "legal_obligation", label: "Legal obligation", render: (v) => (v ? "Yes" : "No") },
            { key: "overlap_pct", label: "Overlap %", ...n() }, { key: "additionality", label: "Additionality", badge: true }]} actions={act} />
        </Card>
      </div>
    </Page>
  );
}

export function Biochar() {
  const sites = useList("/sites/sites/");
  return (
    <Page title="Biochar and life-cycle emissions" intro="Gross stable carbon minus transport and reactor emissions. Indigenous woodland feedstock is not eligible. Check Fperm and Fcp defaults against IPCC 2019 Refinement Vol. 4 Ch. 2 Appendix 4.">
      <KpiBlock url="/interventions/biochar/summary/" />
      <div className="grid">
        <Card title="Batches" span2>
          <ListTable url="/interventions/biochar/" detail columns={[{ key: "code", label: "Batch" }, { key: "feedstock", label: "Feedstock" },
            { key: "eligible", label: "Eligible", render: (v) => <span className={`b ${v ? "ok" : "bad"}`}>{v ? "Eligible" : "Not eligible"}</span> },
            { key: "pyrolysis_temp_c", label: "Temp °C", ...n() }, { key: "h_corg", label: "H:Corg", ...n(2) }, { key: "tonnes", label: "Tonnes", ...n(1) },
            { key: "gross_tco2e", label: "Gross", ...n(1) }, { key: "transport_tco2e", label: "Transport", ...n(2) }, { key: "reactor_tco2e", label: "Reactor", ...n(2) },
            { key: "net_tco2e", label: "Net tCO₂e", ...n(1) }]} />
        </Card>
        <Card title="Record a batch" span2>
          <FormBuilder url="/interventions/biochar/" submitLabel="Save batch" fields={[
            { name: "code", label: "Batch code", required: true },
            { name: "feedstock", label: "Feedstock", type: "select", required: true, options: ["Invasive alien clearing (wattle)", "Encroacher bush (Vachellia)", "Agricultural residue", "Indigenous woodland"] },
            { name: "pyrolysis_temp_c", label: "Pyrolysis temp °C", type: "number", required: true },
            { name: "h_corg", label: "H:Corg (lab)", type: "number", step: "0.01" },
            { name: "tonnes", label: "Tonnes", type: "number", step: "0.1", required: true },
            { name: "site", label: "Site", type: "select", required: true, options: sites.rows.map((s) => ({ value: s.id, label: `${s.code} ${s.name}` })) },
            { name: "transport_km", label: "Transport km", type: "number", initial: 0 },
            { name: "diesel_l", label: "Diesel litres", type: "number", initial: 0 },
            { name: "reactor_ch4_kg", label: "Reactor CH₄ kg", type: "number", initial: 0 },
          ]} transform={(v) => ({ ...v, site: Number(v.site) })} onDone={(r) => `Saved. Net ${r.net_tco2e} tCO₂e.`} />
        </Card>
      </div>
    </Page>
  );
}

export function Grazing() {
  return (
    <Page title="Grazing camps" intro="Stocking, rest periods and grass biomass.">
      <Card>
        <ListTable url="/interventions/camps/" columns={[{ key: "code", label: "Camp" }, { key: "site_code", label: "Site" }, { key: "area_ha", label: "ha", ...n() },
          { key: "lsu", label: "LSU", ...n() }, { key: "rest_days", label: "Rest days", ...n(), render: (v) => <span style={{ color: v < 60 ? "var(--bad)" : undefined }}>{v}</span> },
          { key: "grass_kg_dm_ha", label: "Grass kg DM/ha", ...n() }, { key: "last_grazed", label: "Last grazed" }]} />
      </Card>
    </Page>
  );
}

export function FollowUps() {
  return (
    <Page title="Follow-up schedule" intro="Repeat clearing and maintenance rounds.">
      <Card>
        <ListTable url="/interventions/followups/" columns={[{ key: "intervention_code", label: "Polygon" }, { key: "option_name", label: "Option" },
          { key: "site_code", label: "Site" }, { key: "round", label: "Round", ...n() }, { key: "due", label: "Due" }, { key: "status", label: "Status", badge: true }]}
          actions={(r) => (r.status === "Done" ? <>—</> : <ActionButton label="Mark done" url={`/interventions/followups/${r.id}/done/`} />)} />
      </Card>
    </Page>
  );
}
