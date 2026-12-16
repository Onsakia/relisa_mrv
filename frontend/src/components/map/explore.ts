import type { FeatureCollection } from "geojson";

/** Shared types for the Explore analytical map (Leaflet and Mapbox engines). */
export type Basemap = "osm" | "satellite";
export type MapCmd = { type: "in" | "out" | "fit" | "country"; n: number };
export type UnitFC = FeatureCollection & { min?: number | null; max?: number | null; label?: string };

export type ExploreMapProps = {
  fc?: UnitFC;
  plots?: FeatureCollection;
  selectedKey?: string;
  colour: string;
  basemap: Basemap;
  theme: "light" | "dark";
  cmd: MapCmd;
  onUnit: (key: string) => void;
  onPlot?: (id: number) => void;
  height: number;
};

/** Grey-to-theme-colour ramp, so each theme has its own palette and "no data" stays neutral. */
export function themeRamp(t: number, colour: string, dark: boolean) {
  t = Math.max(0, Math.min(1, t));
  const hex = colour.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = dark ? [38, 52, 44] : [233, 237, 229];
  const s = 0.15 + 0.85 * t;
  return `rgb(${a.map((v, i) => Math.round(v + (c[i] - v) * s)).join(",")})`;
}

export const NO_DATA = "#9aa79c";
export const noData = (dark: boolean) => (dark ? "#33413a" : "#cfd6cc");

export function valueColour(v: number | null | undefined, fc: UnitFC | undefined, colour: string, dark: boolean) {
  if (v == null || fc?.min == null || fc?.max == null) return noData(dark);
  return themeRamp((v - fc.min) / ((fc.max - fc.min) || 1), colour, dark);
}
