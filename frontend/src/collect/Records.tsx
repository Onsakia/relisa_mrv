/** Plot records, as in the field app's Data tab: one row per survey, search, forest-type filter, CSV export. */
import { useMemo, useState } from "react";
import { api, errorText } from "@/api/client";
import { useApi } from "@/api/hooks";
import { DataTable } from "@/components/DataTable";
import { Card, Loading, Page } from "@/components/ui";
import { scopeParams, useUI } from "@/store/ui";
import { PlotPanel } from "./PlotPanel";
import { CHOICES, label } from "./xform";

const f = (v: any, d = 1) => (v == null || v === "" ? "—" : Number(v).toFixed(d));

export function Records() {
  const [ft, setFt] = useState("");
  const [err, setErr] = useState("");
  const q = useApi<any>("/collect/records/");
  const filters = useUI((s) => s.filters);
  const rows = useMemo(() => (q.data?.results ?? []).filter((r: any) => !ft || r.forest_type === ft), [q.data, ft]);

  const csv = async () => {
    setErr("");
    try {
      const r = await api.get("/collect/records/", { params: { ...scopeParams(filters), forest_type: ft || undefined, fmt: "csv" }, responseType: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(r.data);
      a.download = `plot_records_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { setErr(errorText(e)); }
  };

  return (
    <Page title="Plot records" intro="One row per synced survey. Status is Complete when every module switched on has its data (5 soil points for soil). Carbon is a quick estimate from the measured live trees.">
      <Loading q={q} />
      <div className="mctl">
        <select aria-label="Forest type" value={ft} onChange={(e) => setFt(e.target.value)}>
          <option value="">All Forest Types</option>
          {CHOICES.forest_type_other.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button className="btn p" onClick={csv}>Export CSV</button>
      </div>
      {err && <p className="msg err">{err}</p>}
      <Card title={`Plot Records (${rows.length})`}>
        <DataTable rows={rows} pageSize={15} empty="No plots match your search criteria."
          detail={(r: any) => <PlotPanel id={r.id} />} detailTitle={(r: any) => `Plot ${r.plot_id || r.survey_uid}`}
          columns={[
            { key: "plot_id", label: "Plot ID" }, { key: "site_name", label: "Site Name" },
            { key: "forest_type", label: "Forest Type", render: (v: any) => label("forest_type_other", v) },
            { key: "trees", label: "Trees", num: true }, { key: "waypoints", label: "Waypoints", num: true },
            { key: "canopy_pct", label: "Canopy %", num: true, render: (v: any) => f(v, 0) }, { key: "soil_samples", label: "Soil", num: true },
            { key: "carbon_t_co2e", label: "Carbon (t CO2e)", num: true, render: (v: any) => f(v, 2) },
            { key: "latitude", label: "Latitude", render: (v: any) => f(v, 5) }, { key: "longitude", label: "Longitude", render: (v: any) => f(v, 5) },
            { key: "altitude_m", label: "Altitude", num: true, render: (v: any) => f(v, 0) }, { key: "enumerator", label: "Enumerator" },
            { key: "date", label: "Date" }, { key: "status", label: "Status", badge: true }, { key: "review", label: "Review", badge: true },
          ] as any} />
      </Card>
    </Page>
  );
}

