import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useParams, useSearchParams } from "react-router-dom";
import { logout } from "@/api/client";
import { useList, useMe } from "@/api/hooks";
import { canRead, NAV } from "@/config/nav";
import { EMPTY_FILTERS, Filters, resolvedTheme, scopeParams, useUI } from "@/store/ui";
import { Drawer } from "./Drawer";

function ThemeToggle() {
  const { theme, cycleTheme } = useUI();
  const label = { light: "Light", dark: "Dark", system: "System" }[theme];
  return (
    <button className="tbtn" onClick={cycleTheme} title="Switch light / dark / system theme" aria-label={`Theme: ${label}. Click to change.`}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        {resolvedTheme(theme) === "dark" ? (
          <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" fill="currentColor" />
        ) : (
          <g fill="currentColor"><circle cx="12" cy="12" r="5" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) =>
            <rect key={a} x="11" y="1" width="2" height="4" rx="1" transform={`rotate(${a} 12 12)`} />)}</g>
        )}
      </svg>
      {label}
    </button>
  );
}

function EngineToggle() {
  const { mapEngine, setMapEngine } = useUI();
  return (
    <button className="tbtn" onClick={() => setMapEngine(mapEngine === "leaflet" ? "mapbox" : "leaflet")} title="Switch map engine">
      {mapEngine === "leaflet" ? "Leaflet" : "Mapbox GL"}
    </button>
  );
}

/** Keep the global filters in the address bar so any view can be shared or bookmarked. */
function useUrlFilters() {
  const [sp, setSp] = useSearchParams();
  const { filters, setFilters } = useUI();
  const ready = useRef(false);
  const keys = Object.keys(EMPTY_FILTERS) as (keyof Filters)[];
  useEffect(() => {
    // On first load a link's filters win over the saved ones.
    if (keys.some((k) => sp.has(k))) {
      const f = { ...EMPTY_FILTERS };
      keys.forEach((k) => { const v = sp.get(k); if (v) f[k] = v; });
      setFilters(f);
    }
    ready.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ready.current) return;
    const n = new URLSearchParams(sp);
    keys.forEach((k) => (filters[k] && filters[k] !== EMPTY_FILTERS[k] ? n.set(k, filters[k]) : n.delete(k)));
    if (n.toString() !== sp.toString()) setSp(n, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, sp]);
}

function ShareButton() {
  const [done, setDone] = useState("");
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setDone("Link copied");
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
    setTimeout(() => setDone(""), 1800);
  };
  return (
    <button className="tbtn" onClick={share} title="Copy a link to this exact view (page, filters and map selection)">
      {done || "Share"}
    </button>
  );
}

function FilterBar() {
  const { filters: f, setFilter, clearFilters } = useUI();
  const provs = useList("/geo/provinces/", {}, { scoped: false });
  const dists = useList("/geo/districts/", f.prov ? { province__code: f.prov } : {}, { scoped: false });
  const lms = useList("/geo/municipalities/", f.dist ? { district__name: f.dist } : f.prov ? { district__province__code: f.prov } : {}, { scoped: false });
  const wards = useList(f.lm ? "/geo/wards/" : null, { local_municipality__name: f.lm }, { scoped: false });
  const biomes = useList("/geo/biomes/", {}, { scoped: false });
  const catches = useList("/geo/catchments/", {}, { scoped: false });
  const sites = useList("/sites/sites/", f.prov ? { prov: f.prov } : {}, { scoped: false });
  const sel = (k: keyof typeof f, label: string, opts: [string, string][], all: string | null) => (
    <label>
      {label}
      <select value={f[k]} onChange={(e) => setFilter(k, e.target.value)}>
        {all !== null && <option value="">{all}</option>}
        {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  const crumb = ["South Africa", provs.rows.find((p) => p.code === f.prov)?.name, f.dist, f.lm, wards.rows.find((w) => w.code === f.ward)?.name].filter(Boolean);
  return (
    <div className="flt">
      {sel("prov", "Province", provs.rows.map((p) => [p.code, p.name]), "All provinces")}
      {sel("dist", "District", dists.rows.map((d) => [d.name, d.name]), "All districts")}
      {sel("lm", "Local municipality", lms.rows.map((l) => [l.name, l.name]), "All")}
      {sel("ward", "Ward", wards.rows.map((w) => [w.code, w.name]), f.lm ? "All" : "Pick a municipality")}
      {sel("biome", "Biome", biomes.rows.map((b) => [b.name, b.name]), "All biomes")}
      {sel("catch", "Catchment", catches.rows.map((c) => [c.code, c.code]), "All")}
      {sel("site", "Site", sites.rows.map((s) => [s.code, `${s.code} ${s.name}`]), "All sites")}
      {sel("snap", "Snapshot", [["2026 v2", "2026 v2"], ["2026 v1", "2026 v1"]], null)}
      <button className="btn" onClick={clearFilters} disabled={!Object.keys(scopeParams(f)).length}>Clear</button>
      <span className="crumb">{crumb.join(" › ")}</span>
    </div>
  );
}

export function Layout() {
  const { mod = "home", sub } = useParams();
  const me = useMe();
  const { theme, sidebarOpen, toggleSidebar } = useUI();
  useUrlFilters();

  useEffect(() => {
    const apply = () => {
      if (theme === "system") delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = theme;
    };
    apply();
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", apply);
    return () => mq?.removeEventListener?.("change", apply);
  }, [theme]);

  const can = me.data?.can_read;
  const mods = NAV.filter((m) => canRead(can, m.api));
  const current = NAV.find((m) => m.id === mod) || NAV[0];

  return (
    <>
      <header className="top">
        <button className="tbtn" onClick={toggleSidebar} aria-label="Toggle sidebar">☰</button>
        <NavLink to="/home/overview" className="brand">
          <svg width="24" height="24" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 2C7 8 6 14 13 24 20 14 19 8 13 2Z" fill="#8fd6a8" /><path d="M13 7v17" stroke="#123b25" strokeWidth="2" /></svg>
          ReLISA MRV
        </NavLink>
        <nav className="nav" aria-label="Modules">
          {mods.filter((m) => m.id !== "admin").map((m) => (
            <NavLink key={m.id} to={`/${m.id}/${m.subs[0].id}`} className={m.id === mod ? "on" : ""}>{m.label}</NavLink>
          ))}
        </nav>
        <div className="tools">
          {canRead(can, "admin") && <NavLink to="/admin/users" className={`tbtn${mod === "admin" ? " on" : ""}`} style={{ textDecoration: "none" }}>Admin</NavLink>}
          <ShareButton />
          <NavLink className="tbtn" to="/site">Public site</NavLink>
          <EngineToggle />
          <ThemeToggle />
          <span className="who">{me.data?.username} · {me.data?.role}</span>
          <button className="tbtn" onClick={logout}>Sign out</button>
        </div>
      </header>
      <FilterBar />
      <div className={`wrap${sidebarOpen ? "" : " closed"}`}>
        <aside className="side" aria-label="Submodules">
          <h2>{current.label}</h2>
          {current.subs.map((s) => (
            <NavLink key={s.id} to={`/${current.id}/${s.id}`} className={s.id === sub ? "on" : ""}>{s.label}</NavLink>
          ))}
        </aside>
        <main>
          <Outlet />
        </main>
      </div>
      <Drawer />
    </>
  );
}
