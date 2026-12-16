/**
 * Collect map, as in the field app's Map tab: base maps, data layers by theme (platform layers and your uploads),
 * survey points by sample category, swipe compare, live GPS tracking, plot search and a survey overview.
 */
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { api, errorText } from "@/api/client";
import { useApi, useMe } from "@/api/hooks";
import { useDrawer } from "@/components/Drawer";
import { Page } from "@/components/ui";
import { BASEMAPS } from "@/components/map/basemaps";
import { PlotPanel } from "./PlotPanel";

export const CATEGORY: Record<string, { label: string; color: string }> = {
  plot_centre: { label: "Plot centre", color: "#1d5a37" },
  transect_start: { label: "Transect start", color: "#7a4fd0" },
  transect_end: { label: "Transect end", color: "#b088c4" },
  grass_sample: { label: "Grass biomass sample", color: "#d49a17" },
  soil_point: { label: "Soil sample point", color: "#8c3a26" },
  water_source: { label: "Water source", color: "#2f7fb8" },
};

const BASE: Record<string, { label: string; url: string; attr: string; max?: number }> = Object.fromEntries(
  Object.entries(BASEMAPS).map(([id, b]) => [id, { label: b.label, url: b.url, attr: b.attribution, max: b.maxZoom }]),
);

export const THEMES = ["Admin / Governance", "Land Use / Land Cover", "Topography / Terrain", "Hydrology", "Soil / Edaphic", "Climate", "Biodiversity",
  "Fire Regime", "Biomass / Carbon", "Infrastructure", "Socio-economic", "Threats / Pressures", "Restoration Sites", "Monitoring Data", "Other"];
const GROUPS: { title: string; themes: string[] }[] = [
  { title: "Biophysical", themes: ["Land Use / Land Cover", "Topography / Terrain", "Hydrology", "Soil / Edaphic", "Climate", "Biodiversity", "Fire Regime", "Biomass / Carbon"] },
  { title: "Human & Management", themes: ["Admin / Governance", "Infrastructure", "Socio-economic", "Threats / Pressures"] },
  { title: "Project Data", themes: ["Restoration Sites", "Monitoring Data", "Other"] },
];

type LayerDef = { id: string; name: string; theme: string; color: string; url: string; params?: Record<string, any>; kind: "units" | "points" | "geojson" | "fires" | "upload" | "transects";
  category?: string; uploadId?: number; owner?: boolean; count?: number; fmt?: string };

const BUILTIN: LayerDef[] = [
  { id: "prov", name: "Provinces", theme: "Admin / Governance", color: "#4b5b52", url: "/geo/units/", params: { level: "prov", tolerance: 0.02 }, kind: "units" },
  { id: "dist", name: "Districts", theme: "Admin / Governance", color: "#6c7a71", url: "/geo/units/", params: { level: "dist", tolerance: 0.01 }, kind: "units" },
  { id: "lm", name: "Local municipalities", theme: "Admin / Governance", color: "#8a978e", url: "/geo/units/", params: { level: "lm", tolerance: 0.005 }, kind: "units" },
  { id: "ward", name: "Wards", theme: "Admin / Governance", color: "#a5b0a8", url: "/geo/units/", params: { level: "ward", tolerance: 0.002 }, kind: "units" },
  { id: "catch", name: "Catchments", theme: "Hydrology", color: "#2f7fb8", url: "/geo/units/", params: { level: "catch", tolerance: 0.005 }, kind: "units" },
  { id: "water", name: "Water sources (surveys)", theme: "Hydrology", color: CATEGORY.water_source.color, url: "/collect/points/geojson/", params: { category: "water_source" }, kind: "points", category: "water_source" },
  { id: "soil", name: "Soil sample points", theme: "Soil / Edaphic", color: CATEGORY.soil_point.color, url: "/collect/points/geojson/", params: { category: "soil_point" }, kind: "points", category: "soil_point" },
  { id: "biome", name: "Biomes", theme: "Biodiversity", color: "#5aa070", url: "/geo/units/", params: { level: "biome", tolerance: 0.01 }, kind: "units" },
  { id: "transects", name: "Diagonal transects", theme: "Biodiversity", color: CATEGORY.transect_start.color, url: "/collect/points/geojson/", params: {}, kind: "transects" },
  { id: "fires", name: "Fire hotspots", theme: "Fire Regime", color: "#e4002b", url: "/monitoring/fires/", params: { page_size: 5000 }, kind: "fires" },
  { id: "grass", name: "Grass biomass samples", theme: "Biomass / Carbon", color: CATEGORY.grass_sample.color, url: "/collect/points/geojson/", params: { category: "grass_sample" }, kind: "points", category: "grass_sample" },
  { id: "sites", name: "Restoration sites", theme: "Restoration Sites", color: "#123b25", url: "/sites/sites/geojson/", params: { page_size: 5000 }, kind: "geojson" },
  { id: "interventions", name: "Interventions", theme: "Restoration Sites", color: "#7a4fd0", url: "/interventions/interventions/geojson/", params: { page_size: 5000 }, kind: "geojson" },
  { id: "plots", name: "Survey plots (plot centres)", theme: "Monitoring Data", color: CATEGORY.plot_centre.color, url: "/collect/points/geojson/", params: { category: "plot_centre" }, kind: "points", category: "plot_centre" },
  { id: "tstart", name: "Transect start / end points", theme: "Monitoring Data", color: CATEGORY.transect_start.color, url: "/collect/points/geojson/", params: {}, kind: "points", category: "transect" },
];

const esc = (v: any) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
function popup(props: Record<string, any>) {
  const rows = Object.entries(props || {}).filter(([k, v]) => v !== null && v !== "" && typeof v !== "object" && !["id", "survey"].includes(k)).slice(0, 14);
  return `<table class="pop">${rows.map(([k, v]) => `<tr><th>${esc(k.replace(/_/g, " "))}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
}

async function fetchLayer(d: LayerDef): Promise<any> {
  if (d.kind === "upload") return (await api.get(`/collect/layers/${d.uploadId}/geojson/`)).data;
  const data = (await api.get(d.url, { params: d.params })).data;
  if (d.kind === "fires")
    return { type: "FeatureCollection", features: (data.results ?? data).filter((f: any) => f.location).map((f: any) => ({
      type: "Feature", geometry: f.location, properties: { status: f.status, frp_mw: f.frp_mw, site: f.site_name, detected: f.detected_at } })) };
  if (d.kind === "transects") {
    const ends: Record<string, any> = {};
    for (const f of data.features) {
      if (f.properties.category !== "transect_start" && f.properties.category !== "transect_end") continue;
      const k = `${f.properties.survey}|${f.properties.seq}`;
      (ends[k] ||= { props: f.properties })[f.properties.category] = f.geometry.coordinates;
    }
    return { type: "FeatureCollection", features: Object.values(ends).filter((e: any) => e.transect_start && e.transect_end).map((e: any) => ({
      type: "Feature", geometry: { type: "LineString", coordinates: [e.transect_start, e.transect_end] },
      properties: { transect: e.props.ref, plot: e.props.plot_code } })) };
  }
  if (d.category === "transect") return { ...data, features: data.features.filter((f: any) => f.properties.category.startsWith("transect_")) };
  return data;
}

function makeLayer(d: LayerDef, fc: any, pane: string, onPlot: (id: number) => void) {
  return L.geoJSON(fc, {
    pane,
    style: (f: any) => ({ color: d.kind === "units" ? d.color : f?.properties?.colour || d.color, weight: d.kind === "units" ? 1.2 : 2, fillOpacity: d.kind === "units" ? 0.04 : 0.25, opacity: 0.9 }),
    pointToLayer: (f: any, ll) => L.circleMarker(ll, {
      pane, radius: d.category === "plot_centre" ? 6 : 4.5, color: "#fff", weight: 1,
      fillColor: d.kind === "fires" ? (f.properties.status === "Alert" ? "#e4002b" : "#ff8a1c") : CATEGORY[f.properties?.category]?.color || d.color, fillOpacity: 0.95,
    }),
    onEachFeature: (f: any, layer) => {
      const p = f.properties || {};
      if (d.category === "plot_centre" && p.survey) {
        layer.bindTooltip(`${esc(p.plot_code || p.ref)}`);
        layer.on("click", () => onPlot(p.survey));
      } else if (d.kind === "units") layer.bindTooltip(esc(p.name || p.key));
      else layer.bindPopup(`<b>${esc(p.label || p.name || p.code || d.name)}</b>${popup(p)}`);
    },
  });
}

export function CollectMap() {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const base = useRef<Record<string, L.TileLayer>>({});
  const live = useRef<Record<string, L.Layer>>({});
  const cacheRef = useRef<Record<string, any>>({});
  const fitted = useRef(false);
  const track = useRef<{ watch?: number; marker?: L.CircleMarker; circle?: L.Circle; line?: L.Polyline; follow: boolean }>({ follow: true });
  const [baseId, setBaseId] = useState("osm");
  const [on, setOn] = useState<string[]>(["plots", "soil", "grass", "water", "transects"]);
  const [panel, setPanel] = useState(true);
  const [compare, setCompare] = useState(false);
  const [left, setLeft] = useState("satellite");
  const [right, setRight] = useState("osm");
  const [split, setSplit] = useState(50);
  const [gps, setGps] = useState<{ on: boolean; acc?: number; err?: string }>({ on: false });
  const [q, setQ] = useState("");
  const [upload, setUpload] = useState(false);
  const [msg, setMsg] = useState("");
  const open = useDrawer((s) => s.open);
  const me = useMe();
  const uploads = useApi<any[]>("/collect/layers/", {}, { scoped: false });
  const stats = useApi<any>("/collect/stats/");
  const points = useApi<any>("/collect/points/geojson/", { category: "plot_centre" });

  const defs: LayerDef[] = useMemo(() => [
    ...BUILTIN,
    ...(uploads.data ?? []).map((u: any) => ({ id: `u${u.id}`, name: u.name, theme: u.theme, color: u.colour, url: "", kind: "upload" as const, uploadId: u.id,
      owner: u.uploaded_by === (me.data as any)?.id || me.data?.role === "ADMIN", count: u.feature_count, fmt: u.source_format })),
  ], [uploads.data, me.data]);

  const onPlot = (id: number) => open("Plot", <PlotPanel id={id} />);

  // map
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { center: [-31.5, 26.5], zoom: 6, zoomControl: true, preferCanvas: false });
    m.createPane("left").style.zIndex = "390";
    m.createPane("right").style.zIndex = "391";
    m.createPane("data").style.zIndex = "420";
    map.current = m;
    return () => { m.remove(); map.current = undefined; };
  }, []);

  // base map(s)
  const tile = (id: string, pane: string) => {
    const key = `${id}@${pane}`;
    if (!base.current[key]) base.current[key] = L.tileLayer(BASE[id]?.url || BASE.osm.url, { attribution: BASE[id]?.attr, maxZoom: BASE[id]?.max ?? 18, pane, crossOrigin: true });
    return base.current[key];
  };
  const leftRight = (id: string, pane: "left" | "right") => (BASE[id] ? tile(id, pane) : null);

  // draw: base + data layers (+ compare panes)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let stale = false;
    Object.values(base.current).forEach((t) => m.hasLayer(t) && m.removeLayer(t));
    Object.values(live.current).forEach((l) => m.removeLayer(l));
    live.current = {};
    if (compare) {
      leftRight(left, "left")?.addTo(m);
      leftRight(right, "right")?.addTo(m);
    } else tile(baseId, "tilePane").addTo(m);
    const wanted = compare ? [...new Set([...on, ...(BASE[left] ? [] : [left]), ...(BASE[right] ? [] : [right])])] : on;
    (async () => {
      for (const id of wanted) {
        const d = defs.find((x) => x.id === id);
        if (!d) continue;
        try {
          cacheRef.current[id] ??= await fetchLayer(d);
        } catch (e) {
          setMsg(`${d.name}: ${errorText(e)}`);
          continue;
        }
        if (stale) return;
        const pane = compare && id === left ? "left" : compare && id === right ? "right" : "data";
        const lyr = makeLayer(d, cacheRef.current[id], pane, onPlot);
        lyr.addTo(m);
        live.current[id] = lyr;
        if (id === "plots" && !fitted.current) {
          const bb = (lyr as L.GeoJSON).getBounds();
          if (bb.isValid()) { m.fitBounds(bb, { padding: [30, 30], maxZoom: 12 }); fitted.current = true; }
        }
      }
    })();
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, baseId, compare, left, right, defs]);

  // swipe: clip the two panes at the divider
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const clip = () => {
      const lp = m.getPane("left")!, rp = m.getPane("right")!;
      if (!compare) { lp.style.clip = rp.style.clip = ""; return; }
      const size = m.getSize();
      const nw = m.containerPointToLayerPoint([0, 0]);
      const se = m.containerPointToLayerPoint(size);
      const x = m.containerPointToLayerPoint([size.x * split / 100, 0]).x;
      lp.style.clip = `rect(${nw.y}px, ${x}px, ${se.y}px, ${nw.x}px)`;
      rp.style.clip = `rect(${nw.y}px, ${se.x}px, ${se.y}px, ${x}px)`;
    };
    clip();
    m.on("move zoom resize", clip);
    return () => { m.off("move zoom resize", clip); };
  }, [compare, split]);

  // live GPS tracking
  const toggleGps = () => {
    const m = map.current!;
    const t = track.current;
    if (gps.on) {
      if (t.watch != null) navigator.geolocation.clearWatch(t.watch);
      [t.marker, t.circle, t.line].forEach((x) => x && m.removeLayer(x));
      track.current = { follow: true };
      setGps({ on: false });
      return;
    }
    if (!("geolocation" in navigator) || !window.isSecureContext) return setGps({ on: false, err: "GPS needs the page on https:// or localhost." });
    setGps({ on: true });
    t.line = L.polyline([], { color: "#e4002b", weight: 3, pane: "data" }).addTo(m);
    t.watch = navigator.geolocation.watchPosition((p) => {
      const ll = L.latLng(p.coords.latitude, p.coords.longitude);
      t.marker ??= L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2, fillColor: "#1a73e8", fillOpacity: 1, pane: "data" }).addTo(m).bindTooltip("You are here");
      t.circle ??= L.circle(ll, { radius: p.coords.accuracy, color: "#1a73e8", weight: 1, fillOpacity: 0.1, pane: "data" }).addTo(m);
      t.marker.setLatLng(ll);
      t.circle.setLatLng(ll).setRadius(p.coords.accuracy);
      t.line!.addLatLng(ll);
      if (t.follow) { m.setView(ll, Math.max(m.getZoom(), 16)); t.follow = false; }
      setGps({ on: true, acc: p.coords.accuracy });
    }, (e) => setGps({ on: true, err: e.code === 1 ? "Location permission was refused." : e.message }), { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  };
  useEffect(() => () => { if (track.current.watch != null) navigator.geolocation.clearWatch(track.current.watch); }, []);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s || !points.data) return [];
    return points.data.features.filter((f: any) => `${f.properties.plot_code} ${f.properties.ref} ${f.properties.survey_uid}`.toLowerCase().includes(s)).slice(0, 8);
  }, [q, points.data]);
  const goTo = (f: any) => {
    const [x, y] = f.geometry.coordinates;
    map.current?.setView([y, x], 17);
    setQ("");
    onPlot(f.properties.survey);
  };

  const k = (label: string) => stats.data?.kpis?.find((x: any) => x.label === label)?.value;
  const toggle = (id: string) => setOn((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const del = async (d: LayerDef) => {
    if (!window.confirm(`Delete the layer “${d.name}”? This cannot be undone.`)) return;
    try {
      await api.delete(`/collect/layers/${d.uploadId}/`);
      setOn((o) => o.filter((x) => x !== d.id));
      uploads.refetch();
    } catch (e) { setMsg(errorText(e)); }
  };
  const allLayerOpts = [...Object.entries(BASE).map(([id, b]) => ({ id, name: `Base: ${b.label}` })), ...defs.map((d) => ({ id: d.id, name: d.name }))];

  return (
    <Page title="Collect map" intro="Survey points by sample category, platform layers and your own uploaded layers. Click a plot centre for its details.">
      <div className="cmap">
        <div ref={el} className="cmapc" />
        <div className="cmtools">
          <div className="csearch">
            <input type="search" placeholder="Search plots by name or ID..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search plots" />
            {matches.length > 0 && <ul>{matches.map((f: any) => <li key={f.id}><button onClick={() => goTo(f)}>{f.properties.plot_code} · {f.properties.survey_uid}</button></li>)}</ul>}
          </div>
          <button className={`btn ${panel ? "p" : ""}`} onClick={() => setPanel(!panel)} aria-label="Open layers panel">Layers</button>
          <button className={`btn ${gps.on ? "p" : ""}`} onClick={toggleGps}>{gps.on ? "Disable GPS tracking" : "Enable GPS tracking"}</button>
          <button className={`btn ${compare ? "p" : ""}`} onClick={() => setCompare(!compare)}>{compare ? "Exit Compare Mode" : "Enable Swipe Compare"}</button>
          <button className="btn" onClick={() => {
            const bb = (live.current.plots as L.GeoJSON | undefined)?.getBounds();
            if (bb?.isValid()) map.current?.fitBounds(bb, { padding: [30, 30], maxZoom: 12 }); else map.current?.setView([-31.5, 26.5], 6);
          }}>Reset view</button>
          <button className="btn" onClick={() => setUpload(true)}>Upload layers</button>
        </div>
        {gps.on && <div className="gpsbadge">GPS Active{gps.acc != null ? ` · ± ${gps.acc.toFixed(0)} m` : ""}{gps.err ? ` · ${gps.err}` : ""}</div>}
        {!gps.on && gps.err && <div className="gpsbadge bad">{gps.err}</div>}
        {compare && (
          <>
            <div className="swipe" style={{ left: `${split}%` }} />
            <input className="swipein" type="range" min={2} max={98} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Swipe divider" />
            <div className="cmpsel">
              <label>Left <select value={left} onChange={(e) => setLeft(e.target.value)}>{allLayerOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
              <label>Right <select value={right} onChange={(e) => setRight(e.target.value)}>{allLayerOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
              <small>Select Left + Right layers, then drag the divider on the map</small>
            </div>
          </>
        )}
        <div className="overview">
          <b>Survey Overview</b>
          <dl><dt>Total Plots</dt><dd>{k("Total plots") ?? "—"}</dd><dt>Avg Canopy Cover</dt><dd>{stats.data?.avg_canopy ?? "—"}{stats.data?.avg_canopy != null ? " %" : ""}</dd>
            <dt>Avg DBH</dt><dd>{k("Avg tree DBH (cm)") ?? "—"} cm</dd><dt>Total Waypoints</dt><dd>{stats.data?.waypoints ?? "—"}</dd></dl>
        </div>
        <div className="legend">{Object.entries(CATEGORY).map(([c, v]) => <span key={c}><i style={{ background: v.color }} />{v.label}</span>)}</div>
        {panel && (
          <aside className="lpanel">
            <h4>Base Maps</h4>
            {Object.entries(BASE).map(([id, b]) => (
              <label key={id} className="chk"><input type="radio" name="base" checked={baseId === id} disabled={compare} onChange={() => setBaseId(id)} /> {b.label}</label>
            ))}
            <h4>Data Layers</h4>
            {GROUPS.map((g) => (
              <details key={g.title} open>
                <summary>{g.title}</summary>
                {g.themes.map((t) => {
                  const ls = defs.filter((d) => d.theme === t);
                  return (
                    <div key={t} className="theme">
                      <div className="tname">{t}</div>
                      {!ls.length ? <small className="sub">No layers yet{t === "Other" ? " (no uncategorized layers)" : ""}</small> : ls.map((d) => (
                        <div key={d.id} className="lrow">
                          <label className="chk"><input type="checkbox" checked={on.includes(d.id)} onChange={() => toggle(d.id)} aria-label="Toggle layer" />
                            <i className="sw" style={{ background: d.color }} />{d.name}{d.kind === "upload" && <small className="sub"> · {d.fmt}, {d.count} features</small>}</label>
                          {d.kind === "upload" && d.owner && <button className="btn xs" onClick={() => del(d)} aria-label={`Delete ${d.name}`}>Delete</button>}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </details>
            ))}
          </aside>
        )}
      </div>
      {msg && <p className="msg err">{msg}</p>}
      {upload && <UploadDialog close={(ok) => { setUpload(false); if (ok) uploads.refetch(); }} />}
    </Page>
  );
}

function UploadDialog({ close }: { close: (ok?: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [theme, setTheme] = useState("Other");
  const [colour, setColour] = useState("#2e7d4f");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async () => {
    if (!file) return setErr("Choose a file.");
    setBusy(true);
    setErr("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("name", name || file.name.replace(/\.[^.]+$/, ""));
    fd.append("theme", theme);
    fd.append("colour", colour);
    try {
      await api.post("/collect/layers/upload/", fd);
      close(true);
    } catch (e) {
      setErr(`Upload Failed: ${errorText(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="camwrap" role="dialog" aria-label="Upload Layer">
      <div className="cam">
        <h3 style={{ marginTop: 0 }}>Upload Layer</h3>
        <p className="sub">Upload GeoJSON, Shapefile (.shp/.zip), GPX, KML, or CSV. Shapefiles go in a .zip with the .shp, .shx, .dbf and .prj. CSV needs latitude and longitude columns.</p>
        <div className="f">
          <label>File<input type="file" accept=".geojson,.json,.zip,.kml,.kmz,.gpx,.csv" onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] || null)} /></label>
          <label>Layer name<input value={name} placeholder={file?.name.replace(/\.[^.]+$/, "") || ""} onChange={(e) => setName(e.target.value)} /></label>
          <label>Thematic Category<select value={theme} onChange={(e) => setTheme(e.target.value)}>{THEMES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Colour<input type="color" value={colour} onChange={(e) => setColour(e.target.value)} /></label>
        </div>
        {err && <p className="msg err">{err}</p>}
        <div className="formbar">
          <button className="btn p" disabled={busy} onClick={send}>{busy ? "Uploading..." : "Upload Layer"}</button>
          <button className="btn" onClick={() => close()}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
