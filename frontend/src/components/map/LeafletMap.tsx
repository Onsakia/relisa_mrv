import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import type { Feature } from "geojson";
import { BASEMAP_IDS, BASEMAPS, BasemapId } from "./basemaps";
import { DECREASING, MapData, ramp, TREAT } from "./layers";


function FitBounds({ data }: { data: MapData }) {
  const map = useMap();
  useEffect(() => {
    const src = data.choropleth?.features?.length ? data.choropleth : data.plots;
    if (!src?.features?.length) return;
    const b = L.geoJSON(src as any).getBounds();
    if (b.isValid()) map.fitBounds(b, { padding: [16, 16] });
  }, [data.choropleth, data.plots, map]);
  return null;
}

type Props = { data: MapData; theme: "light" | "dark"; indicator: string; onPlot?: (id: number) => void; height: number };

export default function LeafletMap({ data, theme, indicator, onPlot, height }: Props) {
  const ch = data.choropleth;
  const [base, setBase] = useState<BasemapId>("osm");
  const bad = DECREASING.has(indicator);
  const style = (f?: Feature) => {
    const v = f?.properties?.value as number | null;
    const t = v == null || ch?.min == null || ch?.max == null ? null : (v - ch.min) / ((ch.max - ch.min) || 1);
    return { color: theme === "dark" ? "#0d1410" : "#ffffff", weight: 1, fillOpacity: t == null ? 0.15 : 0.75, fillColor: t == null ? "#9aa79c" : ramp(t, bad) };
  };
  return (
    <div className="map" style={{ height }}>
      <MapContainer center={[-29, 25]} zoom={5} style={{ height: "100%", width: "100%" }} preferCanvas>
        <TileLayer key={base} url={BASEMAPS[base].url} attribution={BASEMAPS[base].attribution} maxZoom={BASEMAPS[base].maxZoom} />
        {ch && (
          <GeoJSON key={JSON.stringify([indicator, ch.features.length, ch.min, ch.max])} data={ch as any} style={style as any}
            onEachFeature={(f, layer) => layer.bindTooltip(`${f.properties?.name}: ${f.properties?.value ?? "no data"}`)} />
        )}
        {data.sites && <GeoJSON key={"s" + data.sites.features.length} data={data.sites as any} style={{ color: "#123b25", weight: 2, fillOpacity: 0.05 }}
          onEachFeature={(f, layer) => layer.bindTooltip(`${f.properties?.code} ${f.properties?.name}`)} />}
        {data.interventions && (
          <GeoJSON key={"i" + data.interventions.features.length} data={data.interventions as any} style={{ color: "#7a4fd0", weight: 1.5, fillOpacity: 0.35 }}
            onEachFeature={(f, layer) => layer.bindTooltip(`${f.properties?.code} ${f.properties?.option_code} (${f.properties?.area_ha} ha) · ${f.properties?.additionality}`)} />
        )}
        {data.plots?.features.map((f: any) => (
          <CircleMarker key={f.id ?? f.properties.code} center={[f.geometry.coordinates[1], f.geometry.coordinates[0]]} radius={5}
            pathOptions={{ color: "#fff", weight: 1, fillColor: TREAT[f.properties.treatment] || "#888", fillOpacity: 0.95 }}
            eventHandlers={{ click: () => onPlot?.(f.id ?? f.properties.id) }}>
            <Popup>{f.properties.code} · {f.properties.treatment} · {f.properties.tco2_ha} tCO₂e/ha</Popup>
          </CircleMarker>
        ))}
        {data.fires?.features.map((f: any, i) => (
          <CircleMarker key={"f" + i} center={[f.geometry.coordinates[1], f.geometry.coordinates[0]]} radius={6}
            pathOptions={{ color: "#fff", weight: 1, fillColor: f.properties.status === "Alert" ? "#e4002b" : "#ff8a1c", fillOpacity: 1 }}>
            <Popup>Fire {f.properties.status} · FRP {f.properties.frp} MW · {f.properties.site ?? ""}</Popup>
          </CircleMarker>
        ))}
        <FitBounds data={data} />
      </MapContainer>
      <div className="basesw" role="group" aria-label="Base map">
        {BASEMAP_IDS.map((b) => <button key={b} className={base === b ? "on" : ""} onClick={() => setBase(b)}>{b === "osm" ? "Map" : "Satellite"}</button>)}
      </div>
    </div>
  );
}
