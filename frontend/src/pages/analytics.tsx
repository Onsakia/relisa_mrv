import { useState } from "react";
import { useApi } from "@/api/hooks";
import { ListTable, n } from "@/components/blocks";
import { Bars, Lines, PairSlopes } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { MapView } from "@/components/map/MapView";
import { PlotDetail } from "@/components/PlotDetail";
import { Card, Kpis, Page } from "@/components/ui";
import { useUI } from "@/store/ui";

export function Explorer() {
  return (
    <Page title="Map explorer" intro="Pick an indicator, an aggregation level and layers. Click a plot for its record. Switch Leaflet / Mapbox GL and light / dark in the top bar.">
      <Card><MapView height={620} /></Card>
    </Page>
  );
}

export function Provinces() {
  const q = useApi<any[]>("/analytics/provinces/", {}, { scoped: false });
  const setFilter = useUI((s) => s.setFilter);
  const rows = q.data ?? [];
  return (
    <Page title="Province comparison" intro="The same indicators side by side for every province.">
      <div className="grid">
        <Card title="Mean carbon stock (tCO₂e/ha)"><Bars data={rows.map((r) => ({ label: r.province, value: r.mean_tco2_ha }))} /></Card>
        <Card title="Gain of restoring over degraded plots (%)"><Bars data={rows.map((r) => ({ label: r.province, value: r.restoring_gain_pct ?? 0, color: "var(--R)" }))} unit="%" /></Card>
        <Card title="Provinces" span2>
          <DataTable rows={rows} search={false} columns={[{ key: "province", label: "Province" }, { key: "sites", label: "Sites", ...n() }, { key: "plots", label: "Plots", ...n() },
            { key: "intervention_ha", label: "Intervention ha", ...n() }, { key: "mean_tco2_ha", label: "Mean tCO₂e/ha", ...n() }, { key: "restoring_gain_pct", label: "Restoring gain %", ...n() },
            { key: "jobs_fte", label: "Jobs FTE", ...n() }, { key: "fire_alerts", label: "Fire alerts", ...n() }]}
            actions={(r) => <button className="btn s" onClick={() => setFilter("prov", r.id)}>Filter</button>} />
        </Card>
      </div>
    </Page>
  );
}

const MEASURES: Record<string, string> = { tco2_ha: "Carbon stock (tCO₂e/ha)", soc_t_ha: "SOC (tC/ha)", bare_pct: "Bare ground (%)", richness: "Species richness", aci: "Acoustic complexity", infiltration_mm_h: "Infiltration (mm/h)" };

export function Fence() {
  const [ind, setInd] = useState("tco2_ha");
  const q = useApi<any>("/analytics/fence/", { indicator: ind });
  return (
    <Page title="Fence-line contrasts" intro="Paired differences with confidence intervals, so management effects are separated from rainfall.">
      <div className="cols"><label>Indicator<select value={ind} onChange={(e) => setInd(e.target.value)}>{Object.entries(MEASURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <div className="grid">
        <Card title={`${MEASURES[ind]} across pairs`}><PairSlopes pairs={q.data?.pairs ?? []} /></Card>
        <Card title={`Paired differences (${q.data?.ci ?? 90}% CI)`}>
          <DataTable rows={q.data?.contrasts ?? []} search={false} columns={[{ key: "contrast", label: "Contrast" }, { key: "pairs", label: "Pairs", ...n() },
            { key: "mean_diff", label: "Mean diff.", ...n(1) }, { key: "ci_low", label: "CI low", ...n(1) }, { key: "ci_high", label: "CI high", ...n(1) }, { key: "pct_change", label: "% change", ...n(1) }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Trends() {
  const q = useApi<any>("/analytics/trends/");
  return (
    <Page title="Change and trends" intro="Annual NDVI anomaly with the rainfall signal removed by regression. What is left is mostly management.">
      <Card title="Rainfall-adjusted NDVI anomaly"><Lines labels={q.data?.labels ?? []} series={q.data?.series ?? []} zero height={300} /></Card>
    </Page>
  );
}

export function Indicators() {
  return (
    <Page title="Indicator registry" intro="One definition per indicator; every chart and export reads from here.">
      <Card>
        <ListTable url="/analytics/indicators/" detail columns={[{ key: "code", label: "ID" }, { key: "name", label: "Indicator" }, { key: "formula", label: "Formula" },
          { key: "unit", label: "Unit" }, { key: "aggregation", label: "Aggregation" }, { key: "reports_to", label: "Reports to" }]} />
      </Card>
    </Page>
  );
}

export function DataQuality() {
  const q = useApi<any>("/analytics/data-quality/");
  return (
    <Page title="Data quality" intro="Completeness, GPS accuracy and records that fail a rule.">
      <div className="grid">
        <Card title="Completeness by field group (%)"><Bars data={(q.data?.completeness ?? []).map((c: any) => ({ ...c, color: c.value < 70 ? "var(--D)" : undefined }))} unit="%" /></Card>
        <Card title="Outliers and failures">
          <DataTable rows={q.data?.outliers ?? []} detail={(r) => <PlotDetail id={r.plot_id} />} columns={[{ key: "code", label: "Plot" }, { key: "province", label: "Province" },
            { key: "gps", label: "GPS ± m", ...n(1) }, { key: "bare", label: "Bare %", ...n() }, { key: "issue", label: "Issue", render: (v) => <span className="b bad">{v}</span> }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Query() {
  const [m, setM] = useState("tco2_ha");
  const [g, setG] = useState("province__name");
  const [s, setS] = useState("mean");
  const q = useApi<any>("/analytics/query/", { measure: m, group: g, stat: s });
  const measures: Record<string, string> = q.data?.measures ?? { tco2_ha: "Carbon" };
  const groups: Record<string, string> = q.data?.groups ?? { province__name: "Province" };
  return (
    <Page title="Query builder" intro="Choose a measure, a grouping and a statistic. Only whitelisted fields can be queried.">
      <Card>
        <div className="cols">
          <label>Measure<select value={m} onChange={(e) => setM(e.target.value)}>{Object.entries(measures).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Group by<select value={g} onChange={(e) => setG(e.target.value)}>{Object.entries(groups).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Statistic<select value={s} onChange={(e) => setS(e.target.value)}>{["mean", "sum", "max", "count"].map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
        <pre>{q.data?.sql}</pre>
      </Card>
      <div className="grid" style={{ marginTop: 16 }}>
        <Card title="Result">
          <Kpis items={[{ label: "Groups", value: q.data?.rows?.length ?? 0 }]} />
          <DataTable rows={q.data?.rows ?? []} search={false} columns={[{ key: "group", label: groups[g] ?? "Group" }, { key: "n", label: "n", ...n() },
            { key: "value", label: `${s} of ${measures[m] ?? m}`, ...n(2) }, { key: "sd", label: "SD", ...n(2) }]} />
        </Card>
        <Card title="Chart"><Bars data={(q.data?.rows ?? []).map((r: any) => ({ label: String(r.group), value: r.value }))} /></Card>
      </div>
    </Page>
  );
}
