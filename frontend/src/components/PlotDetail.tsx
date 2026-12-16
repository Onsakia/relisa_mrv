import { useApi, useList } from "@/api/hooks";
import { SimpleLine } from "./Charts";
import { Badge, fmt, Kpis, KV, Loading } from "./ui";

export function PlotDetail({ id }: { id: number }) {
  const q = useApi<any>(`/sites/plots/${id}/`, {}, { scoped: false });
  const samples = useList(`/lims/samples/`, { plot: id }, { scoped: false });
  const ndvi = useList(`/monitoring/ndvi/`, { plot: id }, { scoped: false });
  if (!q.data) return <Loading q={q} />;
  const p = q.data;
  return (
    <div>
      <p>
        <Badge v={p.treatment} /> <Badge v={p.status} /> <span className="sub">{p.site_name} · {p.province_name} · {p.biome_name}</span>
      </p>
      <Kpis items={[{ label: "tCO₂e/ha", value: p.tco2_ha }, { label: "SOC tC/ha", value: p.soc_t_ha }, { label: "Bare %", value: p.bare_pct }]} />
      {p.flags?.length > 0 && <p className="err">Flags: {p.flags.join(", ")}</p>}
      <h3 style={{ margin: "12px 0 6px" }}>NDVI history</h3>
      <SimpleLine labels={ndvi.rows.map((r) => String(r.month).slice(0, 7))} values={ndvi.rows.map((r) => r.ndvi)} name="NDVI" />
      <h3 style={{ margin: "12px 0 6px" }}>Soil samples</h3>
      {samples.rows.map((s) => (
        <div key={s.id} style={{ fontSize: 13 }}>
          {s.barcode} · {s.depth} cm · <Badge v={s.status} /> {s.stock_tc_ha != null && `· ${fmt(s.stock_tc_ha, 1)} tC/ha`}
        </div>
      ))}
      <h3 style={{ margin: "12px 0 6px" }}>Record</h3>
      <KV obj={p} />
    </div>
  );
}
