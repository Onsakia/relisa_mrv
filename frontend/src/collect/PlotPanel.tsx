/** Plot detail panel (as in the field app): trees, waypoints, transects with grass samples, species, water, community, photos. */
import { useState } from "react";
import { useApi } from "@/api/hooks";
import { Bars } from "@/components/Charts";
import { Loading } from "@/components/ui";
import { CATEGORY } from "./CollectMap";
import { label } from "./xform";

const rows = (v: any) => (Array.isArray(v) ? v.filter((r) => r && typeof r === "object") : []);
const multi = (v: any): string[] => (Array.isArray(v) ? v : v ? String(v).split(" ") : []);
const num = (v: any) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
const STATUS: Record<string, string> = { live: "Live", live_damaged: "Damaged", dead_standing: "Dead Standing", dead_down: "Dead Down", stump: "Stump", other: "Other" };

export function PlotPanel({ id }: { id: number }) {
  const sub = useApi<any>(`/collect/surveys/${id}/`, {}, { scoped: false });
  const pts = useApi<any>("/collect/points/", { submission: id, page_size: 500 }, { scoped: false });
  const photos = useApi<any>("/collect/survey-photos/", { submission: id, page_size: 200 }, { scoped: false });
  const [copied, setCopied] = useState(false);
  if (!sub.data) return <Loading q={sub} />;
  const s = sub.data;
  const d = s.payload || {};
  const g = d.plot_gps || {};
  const trees = rows(d.tree_measurement);
  const transects = rows(d.transect);
  const obs = transects.flatMap((t: any) => rows(t.species_obs));
  const points = pts.data?.results ?? pts.data ?? [];
  const byStatus = Object.entries(trees.reduce((a: any, t: any) => ({ ...a, [t.tree_status || "unknown"]: (a[t.tree_status || "unknown"] || 0) + 1 }), {}))
    .map(([k, v]) => ({ label: STATUS[k] || k, value: v as number }));
  const byType = Object.entries(obs.reduce((a: any, o: any) => ({ ...a, [o.bio_type || "unknown"]: (a[o.bio_type || "unknown"] || 0) + 1 }), {}))
    .map(([k, v]) => ({ label: label("biodiversity_type_other", k), value: v as number }));
  const dbh = trees.map((t: any) => num(t.dbh)).filter((x): x is number => x != null);
  const coords = g.lat != null ? `${Number(g.lat).toFixed(6)}, ${Number(g.lng).toFixed(6)}` : null;
  const copy = async () => {
    if (!coords) return;
    try { await navigator.clipboard.writeText(coords); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="ppanel">
      <p className="sub" style={{ marginTop: -6 }}>
        <b>{s.plot_code || "—"}</b> · {s.site_name || "—"} · {label("province", d.province)} · {String(s.submitted_at).slice(0, 10)} · {d.enumerator || s.enumerator_name || "—"}
        <br /><span className={`b ${s.status === "Approved" ? "ok" : s.status === "Rejected" ? "bad" : ""}`}>{s.status}</span> {s.flags?.length ? <span className="b bad">{s.flags.join("; ")}</span> : null}
      </p>
      {coords && (
        <p className="coords">
          <code>{coords}</code>{g.alt != null && <> · {Number(g.alt).toFixed(0)} m</>}{s.gps_accuracy_m != null && <> · ± {s.gps_accuracy_m} m</>}
          <button className="btn xs" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        </p>
      )}
      <div className="kpis">
        <div className="kpi"><b>{trees.length}</b><span>Trees</span></div>
        <div className="kpi"><b>{points.length}</b><span>Waypoints</span></div>
        <div className="kpi"><b>{d.canopy_cover ?? "—"}{d.canopy_cover != null ? "%" : ""}</b><span>Canopy</span></div>
        <div className="kpi"><b>{dbh.length ? (dbh.reduce((a, b) => a + b, 0) / dbh.length).toFixed(1) : "—"}</b><span>Mean DBH cm</span></div>
      </div>
      <p className="sub">{label("forest_type_other", d.forest_type)} · habitat {label("habitat_condition_other", d.habitat_condition)}</p>

      {trees.length > 0 && (<><h4>Trees by status</h4><Bars data={byStatus} height={Math.max(90, byStatus.length * 28 + 20)} />
        <details><summary>{trees.length} tree measurements</summary>
          <table className="tbl"><thead><tr><th>Tree</th><th>Species</th><th>Status</th><th>DBH cm</th><th>Height m</th></tr></thead>
            <tbody>{trees.map((t: any, i: number) => <tr key={i}><td>{t.tree_id || i + 1}</td><td>{label("species_list_other", t.species)}</td><td>{STATUS[t.tree_status] || t.tree_status}</td><td>{t.dbh ?? "—"}</td><td>{t.height ?? "—"}</td></tr>)}</tbody></table>
        </details></>)}

      {transects.map((t: any, i: number) => {
        const gs = rows(t.grass_biomass_sample);
        return (
          <div key={i}>
            <h4>{label("transect_id_other", t.transect_id)}</h4>
            <p className="sub">Start {t.transect_start?.lat ? `${Number(t.transect_start.lat).toFixed(5)}, ${Number(t.transect_start.lng).toFixed(5)}` : "—"} · End {t.transect_end_gps?.lat ? `${Number(t.transect_end_gps.lat).toFixed(5)}, ${Number(t.transect_end_gps.lng).toFixed(5)}` : "—"}</p>
            <table className="tbl"><thead><tr><th colSpan={4}>Grass Samples ({gs.length})</th></tr><tr><th>#</th><th>Species</th><th>kg/m²</th><th>Last burn</th></tr></thead>
              <tbody>{gs.map((x: any, j: number) => <tr key={j}><td>{j + 1}</td><td>{label("grass_species_list", x.grass_species)}</td><td>{x.grass_weight ?? "—"}</td><td>{label("burn_history", x.last_burned)}</td></tr>)}</tbody></table>
          </div>
        );
      })}

      {byType.length > 0 && <><h4>Species Observed by Type</h4><Bars data={byType} height={Math.max(90, byType.length * 28 + 20)} /></>}

      {rows(d.soil_sample).length > 0 && (<><h4>Soil sample points ({rows(d.soil_sample).length} of 5)</h4>
        <table className="tbl"><thead><tr><th>Point</th><th>Depth</th><th>Texture</th><th>pH</th><th>Lab ID</th></tr></thead>
          <tbody>{rows(d.soil_sample).map((x: any, j: number) => <tr key={j}><td>{label("soil_point_id_other", x.point_id)}</td><td>{label("depth_class_other", x.sample_depth)}</td>
            <td>{label("soil_type_other", x.soil_texture)}</td><td>{x.soil_ph ?? "—"}</td><td>{x.lab_id || "—"}</td></tr>)}</tbody></table></>)}

      {d.water_source_type && (<><h4>Water & Hydrology</h4>
        <dl className="kv"><dt>Source</dt><dd>{label("water_source_type", d.water_source_type)}{d.water_source_name ? ` · ${d.water_source_name}` : ""}</dd>
          <dt>Flow</dt><dd>{label("flow_regime", d.flow_regime)}</dd><dt>Availability</dt><dd>{label("seasonal_availability", d.seasonal_availability)}</dd>
          <dt>pH / EC</dt><dd>{d.water_ph ?? "—"} / {d.electrical_conductivity ?? "—"} μS/cm</dd><dt>Riparian</dt><dd>{label("riparian_condition", d.riparian_veg_condition)}</dd>
          <dt>Bank erosion</dt><dd>{label("stream_bank_erosion", d.stream_bank_erosion)}</dd></dl></>)}

      {d.community_type && (<><h4>Socio-Economic & Community</h4>
        <dl className="kv"><dt>Community</dt><dd>{label("community_type", d.community_type)} · {d.households_nearby ?? "—"} households</dd>
          <dt>Awareness:</dt><dd>{label("awareness_level", d.community_restoration_awareness)}</dd>
          <dt>Support:</dt><dd>{label("support_level", d.restoration_support)}</dd>
          <dt>Participate:</dt><dd>{label("yes_no_unsure", d.willingness_to_participate)}</dd>
          <dt>Challenges:</dt><dd>{multi(d.restoration_challenges).map((c) => label("restoration_challenges", c)).join(", ") || "—"}</dd></dl></>)}

      <h4>Waypoints ({points.length})</h4>
      <ul className="wpts">{points.map((p: any) => <li key={p.id}><i style={{ background: CATEGORY[p.category]?.color }} />{p.category_label}: {p.ref} <small>({p.lat}, {p.lng}{p.accuracy_m != null ? ` ± ${p.accuracy_m} m` : ""})</small></li>)}</ul>

      <h4>Photos ({photos.data?.results?.length ?? photos.data?.length ?? 0})</h4>
      <div className="thumbs">{(photos.data?.results ?? photos.data ?? []).map((p: any) => (
        <a key={p.id} href={p.image} target="_blank" rel="noreferrer" title={p.field}><img src={p.image} alt={p.label || p.field} loading="lazy" /><span>{p.label || p.field}</span></a>
      ))}</div>
    </div>
  );
}
