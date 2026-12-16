import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "light" | "dark" | "system";
export type MapEngine = "leaflet" | "mapbox";
export type Filters = {
  prov: string;
  dist: string;
  lm: string;
  ward: string;
  biome: string;
  catch: string;
  site: string;
  snap: string;
};

export const EMPTY_FILTERS: Filters = { prov: "", dist: "", lm: "", ward: "", biome: "", catch: "", site: "", snap: "2026 v2" };

type UI = {
  theme: Theme;
  mapEngine: MapEngine;
  filters: Filters;
  sidebarOpen: boolean;
  setTheme: (t: Theme) => void;
  cycleTheme: () => void;
  setMapEngine: (e: MapEngine) => void;
  setFilter: (k: keyof Filters, v: string) => void;
  setFilters: (f: Filters) => void;
  clearFilters: () => void;
  toggleSidebar: () => void;
};

/** Reset the filters below the one that changed so the chain stays consistent. */
const CHILDREN: Partial<Record<keyof Filters, (keyof Filters)[]>> = {
  prov: ["dist", "lm", "ward", "site", "catch"],
  dist: ["lm", "ward"],
  lm: ["ward"],
};

export const useUI = create<UI>()(
  persist(
    (set, get) => ({
      theme: "system",
      mapEngine: "leaflet",
      filters: EMPTY_FILTERS,
      sidebarOpen: true,
      setTheme: (theme) => set({ theme }),
      cycleTheme: () => {
        const order: Theme[] = ["light", "dark", "system"];
        set({ theme: order[(order.indexOf(get().theme) + 1) % order.length] });
      },
      setMapEngine: (mapEngine) => set({ mapEngine }),
      setFilter: (k, v) =>
        set((s) => {
          const f = { ...s.filters, [k]: v };
          (CHILDREN[k] || []).forEach((c) => (f[c] = ""));
          return { filters: f };
        }),
      setFilters: (filters) => set({ filters }),
      clearFilters: () => set((s) => ({ filters: { ...EMPTY_FILTERS, snap: s.filters.snap } })),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
    }),
    { name: "relisa-ui", partialize: (s) => ({ theme: s.theme, mapEngine: s.mapEngine, filters: s.filters }) },
  ),
);

/** Resolved theme ("system" follows the operating system). */
export function resolvedTheme(t: Theme): "light" | "dark" {
  if (t !== "system") return t;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Query params for scope filtering (empty values dropped). */
export function scopeParams(f: Filters): Record<string, string> {
  const out: Record<string, string> = {};
  (Object.keys(f) as (keyof Filters)[]).forEach((k) => {
    if (f[k] && k !== "snap") out[k] = f[k];
  });
  return out;
}
