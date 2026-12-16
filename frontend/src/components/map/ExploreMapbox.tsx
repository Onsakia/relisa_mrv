import "mapbox-gl/dist/mapbox-gl.css";
import mapboxgl from "mapbox-gl";
import { useEffect, useRef } from "react";
import { TREAT } from "./layers";
import { ExploreMapProps, noData, themeRamp } from "./explore";

const STYLES = {
  osm: { light: "mapbox://styles/mapbox/streets-v12", dark: "mapbox://styles/mapbox/dark-v11" },
  satellite: { light: "mapbox://styles/mapbox/satellite-streets-v12", dark: "mapbox://styles/mapbox/satellite-streets-v12" },
};
const EMPTY = { type: "FeatureCollection", features: [] } as any;
const SA: [[number, number], [number, number]] = [[16.3, -35], [33, -22.1]];

/** Mapbox GL engine for the Explore analytical map. Needs VITE_MAPBOX_TOKEN. */
export default function ExploreMapbox({ fc, plots, selectedKey, colour, basemap, theme, cmd, onUnit, onPlot, height, token }: ExploreMapProps & { token: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const latest = useRef({ fc, plots, selectedKey, colour, theme, basemap, onUnit, onPlot });
  latest.current = { fc, plots, selectedKey, colour, theme, basemap, onUnit, onPlot };

  const paint = () => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const { fc, plots, selectedKey, colour, theme, basemap } = latest.current;
    const dark = theme === "dark";
    const fill = fc?.min != null && fc?.max != null
      ? ["case", ["==", ["get", "value"], null], noData(dark),
          ["interpolate", ["linear"], ["get", "value"], fc.min, themeRamp(0, colour, dark), fc.max === fc.min ? fc.min + 1 : fc.max, themeRamp(1, colour, dark)]]
      : noData(dark);
    ([["u", fc], ["p", plots]] as [string, any][]).forEach(([id, d]) => {
      const s = m.getSource(id) as mapboxgl.GeoJSONSource | undefined;
      if (s) s.setData(d || EMPTY);
      else m.addSource(id, { type: "geojson", data: d || EMPTY, promoteId: id === "u" ? "key" : undefined });
    });
    const add = (layer: mapboxgl.AnyLayer) => { if (!m.getLayer(layer.id)) m.addLayer(layer); };
    add({ id: "u-fill", type: "fill", source: "u", paint: { "fill-color": fill as any, "fill-opacity": basemap === "satellite" ? 0.68 : 0.75 } });
    add({ id: "u-line", type: "line", source: "u", paint: { "line-color": dark ? "#0d1410" : "#ffffff", "line-width": 0.8 } });
    add({ id: "u-sel", type: "line", source: "u", paint: { "line-color": dark ? "#f4f6f1" : "#14201a", "line-width": 3 }, filter: ["==", ["get", "key"], selectedKey ?? ""] });
    add({ id: "p", type: "circle", source: "p", paint: { "circle-radius": 4, "circle-stroke-color": "#fff", "circle-stroke-width": 1,
      "circle-color": ["match", ["get", "treatment"], "Degraded", TREAT.Degraded, "Restoring", TREAT.Restoring, "Intact", TREAT.Intact, "#888"] } });
    m.setPaintProperty("u-fill", "fill-color", fill as any);
    m.setFilter("u-sel", ["==", ["get", "key"], selectedKey ?? ""]);
  };

  useEffect(() => {
    if (!box.current) return;
    mapboxgl.accessToken = token;
    const m = new mapboxgl.Map({ container: box.current, style: STYLES[basemap][theme], bounds: SA });
    map.current = m;
    m.on("style.load", paint);
    m.on("click", "u-fill", (e) => {
      if (m.queryRenderedFeatures(e.point, { layers: ["p"] }).length) return;
      const k = e.features?.[0]?.properties?.key;
      if (k != null) latest.current.onUnit(String(k));
    });
    m.on("click", "p", (e) => {
      const f = e.features?.[0];
      if (f) latest.current.onPlot?.(Number(f.id ?? f.properties?.id));
    });
    m.on("mousemove", "u-fill", (e) => {
      const p = e.features?.[0]?.properties;
      m.getCanvas().style.cursor = "pointer";
      m.getCanvas().title = p ? `${p.name}: ${p.value ?? "no data"}` : "";
    });
    m.on("mouseleave", "u-fill", () => (m.getCanvas().style.cursor = ""));
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { map.current?.setStyle(STYLES[basemap][theme]); }, [theme, basemap]);
  useEffect(paint, [fc, plots, selectedKey, colour]);

  useEffect(() => {
    const m = map.current;
    if (!m || cmd.n === 0) return;
    if (cmd.type === "in") m.zoomIn();
    else if (cmd.type === "out") m.zoomOut();
    else if (cmd.type === "country") m.fitBounds(SA, { padding: 20 });
    else {
      const f: any = fc?.features.find((x) => x.properties?.key === selectedKey);
      if (!f) return;
      const b = new mapboxgl.LngLatBounds();
      const walk = (c: any) => (typeof c[0] === "number" ? b.extend(c as [number, number]) : c.forEach(walk));
      walk(f.geometry.coordinates);
      m.fitBounds(b, { padding: 30 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd.n]);

  return <div ref={box} className="map" style={{ height }} />;
}
