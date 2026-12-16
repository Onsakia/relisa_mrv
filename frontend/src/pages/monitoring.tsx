import { useApi } from "@/api/hooks";
import { ActionButton, BarsBlock, KpiBlock, ListTable, n } from "@/components/blocks";
import { Lines } from "@/components/Charts";
import { MapView } from "@/components/map/MapView";
import { Card, Page } from "@/components/ui";

export function EO() {
  const q = useApi<any>("/monitoring/ndvi/by_treatment/");
  return (
    <Page title="Earth observation" intro="NDVI time series by treatment with rainfall behind, from Sentinel-2 / Landsat composites loaded by the EO pipeline.">
      <Card title="NDVI by treatment">
        <Lines labels={q.data?.labels ?? []} series={q.data?.series ?? []} bars={q.data?.rainfall} height={300} />
      </Card>
    </Page>
  );
}

export function Fire() {
  const sp = useApi<any>("/monitoring/drought/series/");
  return (
    <Page title="Fire and drought alerts" intro="Active-fire hotspots within 1.5 km of a site or inside a polygon raise an alert that feeds the reversal check and buffer pool. SPEI below −1 is moderate drought.">
      <KpiBlock url="/monitoring/fires/summary/" />
      <div className="grid">
        <Card title="Hotspots"><MapView layers={["fires", "interventions", "sites"]} height={420} /></Card>
        <Card title="SPEI-3 by province"><Lines labels={sp.data?.labels ?? []} series={sp.data?.series ?? []} zero height={420} /></Card>
        <Card title="Hotspot alerts" span2>
          <ListTable url="/monitoring/fires/" columns={[{ key: "source_id", label: "Hotspot" }, { key: "detected_at", label: "Detected", render: (v) => String(v).slice(0, 10) },
            { key: "site_name", label: "Nearest site" }, { key: "province_code", label: "Province" }, { key: "frp_mw", label: "FRP MW", ...n() },
            { key: "distance_km", label: "Distance km", ...n(1) }, { key: "intervention_code", label: "Polygon hit" },
            { key: "status", label: "Status", render: (v, r) => <span className={`b ${r.acknowledged ? "ok" : v === "Alert" ? "bad" : v === "Watch" ? "warn" : ""}`}>{r.acknowledged ? "Acknowledged" : v}</span> }]}
            actions={(r) => (r.acknowledged || r.status === "OK" ? <>—</> : <ActionButton label="Acknowledge" url={`/monitoring/fires/${r.id}/acknowledge/`} />)} />
        </Card>
      </div>
    </Page>
  );
}

export function Leakage() {
  return (
    <Page title="Leakage belts" intro="A 2–5 km belt around each site is watched for degradation pushed next door: falling NDVI or more livestock. The deduction feeds the Monte Carlo.">
      <Card>
        <ListTable url="/monitoring/leakage/" columns={[{ key: "site_code", label: "Site" }, { key: "site_name", label: "Name" }, { key: "province_code", label: "Province" },
          { key: "belt_km", label: "Belt km", ...n() }, { key: "project_ndvi_change", label: "Project ΔNDVI", ...n(3) }, { key: "belt_ndvi_change", label: "Belt ΔNDVI", ...n(3) },
          { key: "herd_baseline", label: "Herd baseline", ...n() }, { key: "herd_now", label: "Herd now", ...n() }, { key: "deduction_pct", label: "Deduction %", ...n(1) },
          { key: "status", label: "Status", badge: true }]} />
      </Card>
    </Page>
  );
}

export function Acoustics() {
  const bt = useApi<any[]>("/monitoring/acoustics/by_treatment/");
  return (
    <Page title="Acoustics" intro="Recorder deployments, acoustic indices and BirdNET detections by fence-line treatment.">
      <div className="grid">
        <Card title="Species per recorder by treatment"><BarsBlock url="/monitoring/acoustics/by_treatment/" map={(r: any[]) => r.map((x) => ({ label: x.label, value: x.species }))} /></Card>
        <Card title="Top detections"><BarsBlock url="/monitoring/acoustics/top_species/" scoped={false} /></Card>
        <Card title="Deployments" span2 sub={bt.data ? `Mean ACI: ${bt.data.map((b) => `${b.label} ${b.aci}`).join(" · ")}` : undefined}>
          <ListTable url="/monitoring/acoustics/" detail columns={[{ key: "code", label: "Recorder" }, { key: "plot_code", label: "Plot" }, { key: "pair_code", label: "Pair" },
            { key: "treatment", label: "Treatment", badge: true }, { key: "hours", label: "Hours", ...n() }, { key: "species", label: "Species", ...n() },
            { key: "aci", label: "ACI", ...n(1) }, { key: "adi", label: "ADI", ...n(2) }, { key: "status", label: "Status" }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Hydro() {
  return (
    <Page title="Hydrology" intro="Water points and field water quality; infiltration by treatment feeds SWAT+ calibration.">
      <div className="grid">
        <Card title="Infiltration by treatment (mm/h)"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "infiltration_mm_h" }} unit="mm/h" /></Card>
        <Card title="Bare ground by treatment (%)"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "bare_pct" }} unit="%" /></Card>
        <Card title="Water points" span2>
          <ListTable url="/monitoring/water/" detail columns={[{ key: "code", label: "ID" }, { key: "site_code", label: "Site" }, { key: "type", label: "Type" },
            { key: "ph", label: "pH", ...n(1) }, { key: "ec_us_cm", label: "EC µS/cm", ...n() }, { key: "turbidity_ntu", label: "NTU", ...n() },
            { key: "riparian_condition", label: "Riparian" }, { key: "bank_erosion", label: "Bank erosion" }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Bio() {
  return (
    <Page title="Biodiversity" intro="Species records and richness across treatments. Exact locations of threatened species are withheld outside the project tier.">
      <div className="grid">
        <Card title="Native species richness by treatment"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "richness" }} /></Card>
        <Card title="Acoustic complexity by treatment"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "aci" }} /></Card>
        <Card title="Species records" span2>
          <ListTable url="/monitoring/species/" columns={[{ key: "species", label: "Species" }, { key: "group", label: "Group" }, { key: "iucn", label: "Status" },
            { key: "plot_code", label: "Plot" }, { key: "treatment", label: "Treatment", badge: true }, { key: "count", label: "Count", ...n() }, { key: "date", label: "Date" }]} />
        </Card>
      </div>
    </Page>
  );
}
