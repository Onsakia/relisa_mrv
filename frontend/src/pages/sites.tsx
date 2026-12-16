import { useApi, useList } from "@/api/hooks";
import { BarsBlock, ListTable, n } from "@/components/blocks";
import { PairSlopes } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { FormBuilder } from "@/components/FormBuilder";
import { MapView } from "@/components/map/MapView";
import { PlotDetail } from "@/components/PlotDetail";
import { Badge, Card, Kpis, Page } from "@/components/ui";
import { useUI } from "@/store/ui";

export function Registry() {
  const wards = useList("/geo/wards/", { page_size: 2000 }, { scoped: false });
  return (
    <Page title="Site registry" intro="Province, district, ward, catchment and biome are filled automatically from each site boundary.">
      <Card title="Sites">
        <ListTable url="/sites/sites/" detail columns={[
          { key: "code", label: "ID" }, { key: "name", label: "Site" }, { key: "province_name", label: "Province" },
          { key: "district_name", label: "District" }, { key: "biome_name", label: "Biome" }, { key: "catchment_code", label: "Catchment" },
          { key: "area_ha", label: "Area ha", ...n(1) }, { key: "plots", label: "Plots", ...n() }, { key: "status", label: "Status", badge: true }]} />
      </Card>
      <div style={{ height: 16 }} />
      <Card title="Register a site" sub="Draw or upload the boundary in Django admin or QGIS; here you register the record. Tags fill from the boundary.">
        <FormBuilder url="/sites/sites/" submitLabel="Add site" fields={[
          { name: "code", label: "Site code", required: true, placeholder: "S20" },
          { name: "name", label: "Site name", required: true },
          { name: "tenure", label: "Tenure", type: "select", options: ["Communal (CPA)", "Communal (traditional council)", "Private freehold", "State land", "Land reform farm"] },
          { name: "status", label: "Status", type: "select", options: ["Planned", "Active"] },
          { name: "since", label: "Start date", type: "date" },
        ]} />
        <p className="sub">{wards.count} wards loaded for tagging.</p>
      </Card>
    </Page>
  );
}

export function AdminUnits() {
  const f = useUI((s) => s.filters);
  const provs = useList("/geo/provinces/", {}, { scoped: false });
  const dists = useList("/geo/districts/", {}, { scoped: false });
  const lms = useList("/geo/municipalities/", {}, { scoped: false });
  const wards = useList("/geo/wards/", { page_size: 3000 }, { scoped: false });
  return (
    <Page title="Administrative units" intro="National → province → district → local municipality → ward.">
      <Kpis items={[{ label: "Provinces", value: provs.count }, { label: "Districts", value: dists.count }, { label: "Local municipalities", value: lms.count }, { label: "Wards", value: wards.count }]} />
      <div className="grid">
        <Card title="Hierarchy">
          <div style={{ fontSize: 14 }}>
            {provs.rows.map((p) => (
              <details key={p.id} open={f.prov === p.code}>
                <summary><b>{p.name}</b></summary>
                {dists.rows.filter((d) => d.province === p.id).map((d) => (
                  <details key={d.id} style={{ marginLeft: 14 }}>
                    <summary>{d.name} District</summary>
                    {lms.rows.filter((l) => l.district === d.id).map((l) => (
                      <details key={l.id} style={{ marginLeft: 14 }}>
                        <summary>{l.name} Local Municipality</summary>
                        {wards.rows.filter((w) => w.local_municipality === l.id).map((w) => (
                          <div key={w.id} style={{ marginLeft: 16, color: "var(--mut)" }}>{w.name} · {w.code}</div>
                        ))}
                      </details>
                    ))}
                  </details>
                ))}
              </details>
            ))}
          </div>
        </Card>
        <Card title="Map by province"><MapView layers={["choropleth"]} controls={false} height={420} /></Card>
      </div>
    </Page>
  );
}

export function Strata() {
  const q = useApi<any[]>("/sites/strata/stats/", {}, { scoped: false });
  return (
    <Page title="Strata" intro="Biome × soil × aridity units used for sampling, comparison and Tier 2 factors.">
      <div className="grid">
        <Card title="Strata">
          <DataTable rows={q.data ?? []} columns={[{ key: "stratum", label: "Stratum" }, { key: "biome", label: "Biome" }, { key: "soil", label: "Soil" },
            { key: "plots", label: "Plots", ...n() }, { key: "pairs", label: "Pairs", ...n() }, { key: "mean_tco2_ha", label: "Mean tCO₂e/ha", ...n() }, { key: "cv_pct", label: "CV %", ...n() }]} />
        </Card>
        <Card title="Plots per stratum"><BarsBlock url="/sites/strata/stats/" scoped={false} map={(r: any[]) => r.map((x) => ({ label: x.stratum, value: x.plots }))} /></Card>
      </div>
    </Page>
  );
}

export function Plots() {
  return (
    <Page title="Plot register" intro="All permanent plots. Click a plot for its full record.">
      <Card>
        <ListTable url="/sites/plots/" detail={(r) => <PlotDetail id={r.id} />} columns={[
          { key: "code", label: "Plot" }, { key: "site_name", label: "Site" }, { key: "province_code", label: "Province" },
          { key: "treatment", label: "Treatment", badge: true }, { key: "biome_name", label: "Biome" }, { key: "degradation_class", label: "Degradation" },
          { key: "tco2_ha", label: "tCO₂e/ha", ...n() }, { key: "gps_accuracy_m", label: "GPS ± m", ...n(1) },
          { key: "flags", label: "Flags", render: (v) => (v?.length ? <span className="b bad">{v.join(", ")}</span> : "—") },
          { key: "status", label: "Status", badge: true }]} />
      </Card>
    </Page>
  );
}

export function Pairs() {
  const q = useList("/sites/pairs/");
  const rows = q.rows.map((p) => ({ ...p, ...p.values }));
  return (
    <Page title="Fence-line pairs" intro="Degraded, restoring and intact plots on the same soil and slope, sampled outside the fence buffer.">
      <Kpis items={[{ label: "Pairs", value: rows.length }, { label: "Buffer ≥ 20 m", value: rows.filter((r) => r.buffer_ok).length },
        { label: "Need re-siting", value: rows.filter((r) => r.buffer_ok === false).length, bad: true }]} />
      <div className="grid">
        <Card title="Carbon across each pair" sub="tCO₂e/ha; each grey line is one pair" span2><PairSlopes pairs={rows} /></Card>
        <Card title="Pairs" span2>
          <DataTable rows={rows} columns={[{ key: "code", label: "Pair" }, { key: "site_name", label: "Site" }, { key: "Degraded", label: "Degraded", ...n() },
            { key: "Restoring", label: "Restoring", ...n() }, { key: "Intact", label: "Intact", ...n() }, { key: "min_fence_distance_m", label: "Min. distance to fence m", ...n() },
            { key: "buffer_ok", label: "Buffer", render: (v) => <Badge v={v === null ? null : v ? "Passed" : "Failed"} /> },
            { key: "aspect_matched", label: "Aspect matched", render: (v) => <Badge v={v} /> }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Catchments() {
  return (
    <Page title="Catchments and HRUs" intro="Quaternary catchments and SWAT+ hydrological response units.">
      <div className="grid">
        <Card title="HRUs" span2>
          <ListTable url="/geo/hrus/" detail params={{ catchment__code: useUI.getState().filters.catch || undefined }} columns={[
            { key: "code", label: "HRU" }, { key: "subbasin", label: "Subbasin" }, { key: "catchment_code", label: "Catchment" }, { key: "land_use", label: "Land use" },
            { key: "soil", label: "Soil" }, { key: "slope_class", label: "Slope" }, { key: "area_ha", label: "ha", ...n() }, { key: "curve_number", label: "Curve no.", ...n() }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Potential() {
  return (
    <Page title="Site potential" intro="Potential score per ward from climate, soil, terrain and intact fence-line benchmarks.">
      <div className="grid">
        <Card title="Potential score by ward" span2><MapView indicator="potential_score" level="ward" layers={["choropleth", "plots"]} /></Card>
        <Card title="Wards by potential" span2>
          <ListTable url="/geo/wards/" params={{ page_size: 3000, ordering: "-potential_score" }} columns={[
            { key: "code", label: "Ward" }, { key: "name", label: "Name" }, { key: "municipality_name", label: "Municipality" }, { key: "province_code", label: "Province" },
            { key: "potential_score", label: "Potential", ...n() }, { key: "degraded_pct", label: "Degraded %", ...n() }]} />
        </Card>
      </div>
      <p className="sub">The intact ceiling is an upper bound; realised gains usually fall short of it.</p>
    </Page>
  );
}

export function Layers() {
  return (
    <Page title="Baseline layers" intro="National and project datasets the platform intersects with every plot and polygon.">
      <Card>
        <ListTable url="/geo/layers/" detail columns={[{ key: "name", label: "Dataset" }, { key: "source", label: "Source" }, { key: "theme", label: "Theme" },
          { key: "resolution", label: "Resolution" }, { key: "updated", label: "Updated" }]} />
      </Card>
    </Page>
  );
}
