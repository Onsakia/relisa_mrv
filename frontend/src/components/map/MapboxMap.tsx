import "mapbox-gl/dist/mapbox-gl.css";
import mapboxgl from "mapbox-gl";
import { useEffect, useRef } from "react";
import { DECREASING, MapData, ramp, TREAT } from "./layers";

const STYLES = { light: "mapbox://styles/mapbox/light-v11", dark: "mapbox://styles/mapbox/dark-v11" };
const EMPTY = { type: "FeatureCollection", features: [] } as any;

type Props = { data: MapData; theme: "light" | "dark"; indicator: string; onPlot?: (id: number) => void; height: number; token: string };

/** Mapbox GL map. Layers are re-added whenever the style changes (light/dark toggle). */
export default function MapboxMap({ data, theme, indicator, onPlot, height, token }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const latest = useRef({ data, indicator, onPlot });
  latest.current = { data, indicator, onPlot };

  const paint = () => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const { data, indicator } = latest.current;
    const ch = data.choropleth;
    const bad = DECREASING.has(indicator);
    const fill = ch?.min != null && ch?.max != null
      ? ["case", ["==", ["get", "value"], null], "#9aa79c",
          ["interpolate", ["linear"], ["get", "value"], ch.min, ramp(0, bad), (ch.min + ch.max) / 2, ramp(0.5, bad), ch.max === ch.min ? ch.min + 1 : ch.max, ramp(1, bad)]]
      : "#9aa79c";
    const src: [string, any][] = [["ch", ch], ["iv", data.interventions], ["pl", data.plots], ["fi", data.fires], ["si", data.sites]];
    src.forEach(([id, d]) => {
      const s = m.getSource(id) as mapboxgl.GeoJSONSource | undefined;
      if (s) s.setData(d || EMPTY);
      else m.addSource(id, { type: "geojson", data: d || EMPTY });
    });
    const add = (layer: mapboxgl.AnyLayer) => { if (!m.getLayer(layer.id)) m.addLayer(layer); };
    add({ id: "ch-fill", type: "fill", source: "ch", paint: { "fill-color": fill as any, "fill-opacity": 0.72 } });
    add({ id: "ch-line", type: "line", source: "ch", paint: { "line-color": theme === "dark" ? "#0d1410" : "#ffffff", "line-width": 0.8 } });
    add({ id: "si-line", type: "line", source: "si", paint: { "line-color": "#123b25", "line-width": 2 } });
    add({ id: "iv-fill", type: "fill", source: "iv", paint: { "fill-color": "#7a4fd0", "fill-opacity": 0.35, "fill-outline-color": "#7a4fd0" } });
    add({
      id: "pl", type: "circle", source: "pl",
      paint: { "circle-radius": 5, "circle-stroke-color": "#fff", "circle-stroke-width": 1,
        "circle-color": ["match", ["get", "treatment"], "Degraded", TREAT.Degraded, "Restoring", TREAT.Restoring, "Intact", TREAT.Intact, "#888"] },
    });
    add({ id: "fi", type: "circle", source: "fi",
      paint: { "circle-radius": 6, "circle-color": ["match", ["get", "status"], "Alert", "#e4002b", "#ff8a1c"], "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
    if (m.getLayer("ch-fill")) m.setPaintProperty("ch-fill", "fill-color", fill as any);
  };

  useEffect(() => {
    if (!box.current) return;
    mapboxgl.accessToken = token;
    const m = new mapboxgl.Map({ container: box.current, style: STYLES[theme], center: [25, -29], zoom: 4.3 });
    map.current = m;
    m.addControl(new mapboxgl.NavigationControl(), "top-right");
    m.on("style.load", paint);
    m.on("click", "pl", (e) => {
      const f = e.features?.[0];
      if (f) latest.current.onPlot?.(Number(f.id ?? f.properties?.id));
    });
    m.on("mousemove", "ch-fill", (e) => {
      const p = e.features?.[0]?.properties;
      m.getCanvas().title = p ? `${p.name}: ${p.value ?? "no data"}` : "";
    });
    ["pl", "iv-fill"].forEach((l) => {
      m.on("mouseenter", l, () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", l, () => (m.getCanvas().style.cursor = ""));
    });
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { map.current?.setStyle(STYLES[theme]); }, [theme]);
  useEffect(paint, [data, indicator]);

  useEffect(() => {
    const m = map.current;
    const src = data.choropleth?.features?.length ? data.choropleth : data.plots;
    if (!m || !src?.features?.length) return;
    const b = new mapboxgl.LngLatBounds();
    const walk = (c: any) => (typeof c[0] === "number" ? b.extend(c as [number, number]) : c.forEach(walk));
    src.features.forEach((f: any) => f.geometry && walk(f.geometry.coordinates));
    if (!b.isEmpty()) m.fitBounds(b, { padding: 24, duration: 0 });
  }, [data.choropleth, data.plots]);

  return <div ref={box} className="map" style={{ height }} />;
}
