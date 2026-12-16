import { lazy, Suspense, useState } from "react";
import { resolvedTheme, useUI } from "@/store/ui";
import { useDrawer } from "../Drawer";
import { PlotDetail } from "../PlotDetail";
import { INDICATORS, LayerKey, Level, LEVELS, TREAT, useMapData } from "./layers";
import { ramp, DECREASING } from "./layers";
import { fmt } from "../ui";

const LeafletMap = lazy(() => import("./LeafletMap"));
const MapboxMap = lazy(() => import("./MapboxMap"));
const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || "";

type Props = {
  layers?: LayerKey[];
  indicator?: string;
  level?: Level;
  controls?: boolean;
  height?: number;
};

/** One map component for every page; switch engine (Leaflet / Mapbox GL) from the top bar. */
export function MapView({ layers: initial = ["choropleth", "plots"], indicator: ind0 = "tco2_ha", level: lvl0 = "prov", controls = true, height = 520 }: Props) {
  const { mapEngine, theme } = useUI();
  const [layers, setLayers] = useState<LayerKey[]>(initial);
  const [indicator, setIndicator] = useState(ind0);
  const [level, setLevel] = useState<Level>(ind0 === "potential_score" || ind0 === "degraded_pct" ? "ward" : lvl0);
  const { data, loading } = useMapData(layers, level, indicator);
  const open = useDrawer((s) => s.open);
  const t = resolvedTheme(theme);
  const onPlot = (id: number) => open("Plot", <PlotDetail id={id} />);
  const toggle = (k: LayerKey) => setLayers((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
  const useMapbox = mapEngine === "mapbox" && TOKEN;
  const ch = data.choropleth;

  return (
    <div>
      {controls && (
        <div className="mctl">
          <select aria-label="Indicator" value={indicator} onChange={(e) => {
            setIndicator(e.target.value);
            if (e.target.value === "potential_score" || e.target.value === "degraded_pct") setLevel("ward");
          }}>
            {Object.entries(INDICATORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="Aggregate by" value={level} onChange={(e) => setLevel(e.target.value as Level)}>
            {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>By {v.toLowerCase()}</option>)}
          </select>
          {(["choropleth", "plots", "interventions", "fires", "sites"] as LayerKey[]).map((k) => (
            <label key={k}>
              <input type="checkbox" checked={layers.includes(k)} onChange={() => toggle(k)} />
              {{ choropleth: "Indicator colours", plots: "Plots", interventions: "Interventions", fires: "Fire alerts", sites: "Site boundaries" }[k]}
            </label>
          ))}
          <span className="key">
            {Object.entries(TREAT).map(([k, c]) => <span key={k} style={{ ["--c" as any]: c }}>{k}</span>)}
          </span>
        </div>
      )}
      {mapEngine === "mapbox" && !TOKEN && (
        <p className="notice">Mapbox GL needs a token: set VITE_MAPBOX_TOKEN in frontend/.env. Showing Leaflet instead.</p>
      )}
      <Suspense fallback={<div className="map" style={{ height }} />}>
        {useMapbox ? (
          <MapboxMap data={data} theme={t} indicator={indicator} onPlot={onPlot} height={height} token={TOKEN} />
        ) : (
          <LeafletMap data={data} theme={t} indicator={indicator} onPlot={onPlot} height={height} />
        )}
      </Suspense>
      {layers.includes("choropleth") && ch?.min != null && (
        <div className="legend">
          {fmt(ch.min, 0)}
          <i style={{ background: `linear-gradient(90deg, ${ramp(0, DECREASING.has(indicator))}, ${ramp(1, DECREASING.has(indicator))})` }} />
          {fmt(ch.max, 0)} · {INDICATORS[indicator]} by {LEVELS[level].toLowerCase()}
          {loading && " · loading…"}
        </div>
      )}
    </div>
  );
}
