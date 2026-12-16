import type { FeatureCollection } from "geojson";
import { useApi } from "@/api/hooks";

export type LayerKey = "choropleth" | "plots" | "interventions" | "fires" | "sites";
export type Level = "prov" | "dist" | "lm" | "ward";

export const INDICATORS: Record<string, string> = {
  tco2_ha: "Carbon stock (tCO₂e/ha)",
  soc_t_ha: "SOC (tC/ha)",
  bare_pct: "Bare ground (%)",
  richness: "Species richness",
  potential_score: "Site potential score (wards)",
  degraded_pct: "Degraded land % (wards)",
};
export const LEVELS: Record<Level, string> = { prov: "Province", dist: "District", lm: "Local municipality", ward: "Ward" };
export const DECREASING = new Set(["bare_pct", "degraded_pct"]);
export const TREAT: Record<string, string> = { Degraded: "#c2562d", Restoring: "#d49a17", Intact: "#2e7d4f" };

export function ramp(t: number, bad = false) {
  t = Math.max(0, Math.min(1, t));
  const a = bad ? [247, 226, 205] : [226, 240, 222];
  const b = bad ? [166, 62, 30] : [22, 92, 52];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}

export type MapData = {
  choropleth?: FeatureCollection & { min?: number; max?: number; label?: string };
  plots?: FeatureCollection;
  interventions?: FeatureCollection;
  fires?: FeatureCollection;
  sites?: FeatureCollection;
};

/** Fetch every layer the map needs, already filtered by the global scope. */
export function useMapData(layers: LayerKey[], level: Level, indicator: string) {
  const ch = useApi<any>(layers.includes("choropleth") ? "/analytics/choropleth/" : null, { level, indicator });
  const pl = useApi<any>(layers.includes("plots") ? "/sites/plots/geojson/" : null, { page_size: 5000 });
  const iv = useApi<any>(layers.includes("interventions") ? "/interventions/interventions/geojson/" : null, { page_size: 5000 });
  const fi = useApi<any>(layers.includes("fires") ? "/monitoring/fires/" : null, { page_size: 5000 });
  const st = useApi<any>(layers.includes("sites") ? "/sites/sites/geojson/" : null, { page_size: 5000 });
  const fires: FeatureCollection | undefined = fi.data
    ? {
        type: "FeatureCollection",
        features: (fi.data.results ?? fi.data).map((f: any) => ({
          type: "Feature",
          geometry: f.location,
          properties: { id: f.id, status: f.status, frp: f.frp_mw, site: f.site_name, ack: f.acknowledged },
        })),
      }
    : undefined;
  const data: MapData = { choropleth: ch.data, plots: pl.data, interventions: iv.data, fires, sites: st.data };
  return { data, loading: ch.isLoading || pl.isLoading || iv.isLoading || fi.isLoading || st.isLoading };
}
