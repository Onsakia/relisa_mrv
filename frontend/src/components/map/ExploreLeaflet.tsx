import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import type { Feature } from "geojson";
import { BASEMAPS } from "./basemaps";
import { TREAT } from "./layers";
import { ExploreMapProps, valueColour } from "./explore";

const SA: L.LatLngBoundsExpression = [[-35, 16.3], [-22.1, 33]];

function Commands({ cmd, fc, selectedKey }: Pick<ExploreMapProps, "cmd" | "fc" | "selectedKey">) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; map.fitBounds(SA); return; }
    if (cmd.type === "in") map.zoomIn();
    else if (cmd.type === "out") map.zoomOut();
    else if (cmd.type === "country") map.fitBounds(SA);
    else if (cmd.type === "fit") {
      const f = fc?.features.find((x) => x.properties?.key === selectedKey);
      if (f) map.fitBounds(L.geoJSON(f as any).getBounds(), { padding: [30, 30] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd.n]);
  return null;
}

/** Leaflet engine for the Explore analytical map: coloured units, selected-unit outline, click to select. */
export default function ExploreLeaflet({ fc, plots, selectedKey, colour, basemap, theme, cmd, onUnit, onPlot, height }: ExploreMapProps) {
  const dark = theme === "dark";
  const latest = useRef({ onUnit, selectedKey });
  latest.current = { onUnit, selectedKey };
  const selected = useMemo(() => fc?.features.filter((f) => f.properties?.key === selectedKey), [fc, selectedKey]);
  const style = (f?: Feature) => ({
    color: dark ? "#0d1410" : "#ffffff",
    weight: 0.8,
    fillOpacity: f?.properties?.value == null ? 0.45 : basemap === "satellite" ? 0.68 : 0.75,
    fillColor: valueColour(f?.properties?.value, fc, colour, dark),
  });
  return (
    <div className="map" style={{ height }}>
      <MapContainer bounds={SA} style={{ height: "100%", width: "100%" }} zoomControl={false} preferCanvas>
        <TileLayer key={basemap} url={BASEMAPS[basemap].url} attribution={BASEMAPS[basemap].attribution} maxZoom={BASEMAPS[basemap].maxZoom} />
        {fc && (
          <GeoJSON key={JSON.stringify([fc.features.length, fc.min, fc.max, colour, dark, basemap])} data={fc as any} style={style as any}
            onEachFeature={(f, layer) => {
              layer.bindTooltip(`${f.properties?.name}: ${f.properties?.value ?? "no data"}`, { sticky: true });
              layer.on("click", () => latest.current.onUnit(String(f.properties?.key)));
              layer.on("mouseover", () => (layer as L.Path).setStyle({ weight: 2.2 }));
              layer.on("mouseout", () => (layer as L.Path).setStyle({ weight: 0.8 }));
            }} />
        )}
        {selected?.length ? (
          <GeoJSON key={"sel" + selectedKey + dark} data={{ type: "FeatureCollection", features: selected } as any}
            style={{ color: dark ? "#f4f6f1" : "#14201a", weight: 3, fill: false }} interactive={false} />
        ) : null}
        {plots?.features.map((f: any) => (
          <CircleMarker key={f.id ?? f.properties.code} center={[f.geometry.coordinates[1], f.geometry.coordinates[0]]} radius={4}
            pathOptions={{ color: "#fff", weight: 1, fillColor: TREAT[f.properties.treatment] || "#888", fillOpacity: 0.95 }}
            eventHandlers={{ click: () => onPlot?.(f.id ?? f.properties.id) }}>
            <Popup>{f.properties.code} · {f.properties.treatment}</Popup>
          </CircleMarker>
        ))}
        <Commands cmd={cmd} fc={fc} selectedKey={selectedKey} />
      </MapContainer>
    </div>
  );
}
