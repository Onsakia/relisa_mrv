import { lazy, ReactNode, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useApi, useMe } from "@/api/hooks";
import { Bars, Histogram, PairSlopes } from "@/components/Charts";
import { useDrawer } from "@/components/Drawer";
import { Basemap, MapCmd, themeRamp } from "@/components/map/explore";
import { LEVELS, Level, TREAT } from "@/components/map/layers";
import { PlotDetail } from "@/components/PlotDetail";
import { Card, fmt, GuideButton, Loading } from "@/components/ui";
import { canRead } from "@/config/nav";
import { resolvedTheme, useUI } from "@/store/ui";

const ExploreLeaflet = lazy(() => import("@/components/map/ExploreLeaflet"));
const ExploreMapbox = lazy(() => import("@/components/map/ExploreMapbox"));
const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || "";

export type Theme = {
  id: string; title: string; colour: string; indicator: string; label: string; unit: string; question: string;
  bullets: string[]; scenarios: [string, number][]; tools: [string, string][]; higher_is_worse?: boolean;
};
type ThemesResp = { themes: Theme[]; stats: { provinces: number; sites: number; plots: number; hectares: number } };

const ICON: Record<string, ReactNode> = {
  carbon: <path d="M12 3c-5 5-6 10-1 18 6-7 6-12 1-18z" />,
  degradation: <path d="M3 18h18M5 15l4-5 3 3 4-6 3 4" />,
  water: <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" />,
  biodiversity: <g><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M5 19c1-4 13-4 14 0" /></g>,
  livelihoods: <g><circle cx="12" cy="7" r="3" /><path d="M5 20c1-5 13-5 14 0" /></g>,
  risk: <path d="M12 3c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 0 3 1 4 3 4-1-3 0-6 0-8z" />,
};
export function ThemeIcon({ id, colour = "currentColor", size = 22 }: { id: string; colour?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colour} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON[id]}
    </svg>
  );
}

export function useThemes() {
  return useApi<ThemesResp>("/analytics/themes/", {}, { scoped: false });
}

/* ---------- Portal ---------- */
export function Portal() {
  const q = useThemes();
  const s = q.data?.stats;
  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow light">Landscape restoration platform</p>
          <h1>Restoring landscapes, <span>measured</span></h1>
          <p>One evidence base for South Africa's restoration: carbon, land, water, biodiversity and people, from field plot to national report.</p>
          <div className="heroact">
            <Link className="btn p" to="/explore/map">Open analytical map</Link>
            <Link className="btn ghost" to="/explore/story">Read the story</Link>
          </div>
        </div>
        {s && (
          <div className="herokpi">
            {[["Provinces", s.provinces], ["Sites", s.sites], ["Plots", s.plots], ["Hectares treated", s.hectares]].map(([l, v]) => (
              <div key={l}><b>{fmt(v)}</b><span>{l}</span></div>
            ))}
          </div>
        )}
      </section>
      <Loading q={q} />
      <div className="tgrid">
        {q.data?.themes.map((t) => (
          <Link key={t.id} className="tcard" to={`/explore/${t.id}`} style={{ ["--tc" as any]: t.colour }}>
            <span className="tic"><ThemeIcon id={t.id} colour={t.colour} /></span>
            <b>{t.title}</b>
            <span>{t.question}</span>
            <i aria-hidden="true">→</i>
          </Link>
        ))}
      </div>
    </>
  );
}

/* ---------- Theme page ---------- */
export function ThemePage() {
  const { sub = "" } = useParams();
  const q = useThemes();
  const t = q.data?.themes.find((x) => x.id === sub);
  if (!t) return <Loading q={q} />;
  return (
    <>
      <div className="thead" style={{ ["--tc" as any]: t.colour }}>
        <span className="tic big"><ThemeIcon id={t.id} colour="#fff" size={30} /></span>
        <div><p className="eyebrow">Theme</p><h1>{t.title}</h1></div>
        <div className="phr"><span className="chip">Explore</span><GuideButton title={t.title} /></div>
      </div>
      <div className="g2">
        <p className="lede">{t.question} This theme brings together the field, lab, satellite and model data behind that question, at any level from a single ward to the whole country.</p>
        <ul className="ticks">{t.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
      </div>
      <div className="g2">
        <Card title="Analytical map" sub="Pick a province, district, municipality or ward and see its numbers, scenarios and ranking beside the map.">
          <Link className="btn p" to={`/explore/map?theme=${t.id}`}>Show map and data</Link>
        </Card>
        <Card title="Story" sub="A guided read through what the restoration evidence shows, chapter by chapter.">
          <Link className="btn" to="/explore/story">Start with the story</Link>
        </Card>
      </div>
      <Card title="Tools in this theme">
        <div className="tools-list">
          {t.tools.map(([to, label]) => (
            <Link key={to} className="tool" to={`/${to}`}>
              <span className="tic" style={{ ["--tc" as any]: t.colour }}><ThemeIcon id={t.id} colour={t.colour} /></span>
              <b>{label}</b><span aria-hidden="true">›</span>
            </Link>
          ))}
        </div>
      </Card>
    </>
  );
}

/* ---------- Analytical map ---------- */
type Summary = {
  theme: Theme; level: Level; scenario: number; unit: { key: string; name: string }; value: number | null;
  rank: number | null; of: number; kpis: { label: string; value: number | null; unit?: string; suppressed?: boolean }[];
  scenarios: { label: string; value: number | null }[]; ranking: { key: string; name: string; value: number; rank: number }[];
};

function RankBars({ rows, selected, colour, onPick }: { rows: Summary["ranking"]; selected: string; colour: string; onPick: (k: string) => void }) {
  const sel = rows.find((r) => r.key === selected);
  const shown = rows.slice(0, 10);
  if (sel && sel.rank > 10) shown.push(sel);
  const max = Math.max(...rows.map((r) => r.value), 1e-9);
  if (!rows.length) return <p className="empty">No data at this level yet.</p>;
  return (
    <div className="rkb">
      {shown.map((r) => (
        <button key={r.key} className={`rkr${r.key === selected ? " on" : ""}`} onClick={() => onPick(r.key)}>
          <span className="rkl">#{r.rank} {r.name}</span>
          <span className="rkt"><i style={{ width: `${(r.value / max) * 100}%`, background: r.key === selected ? colour : "var(--grey, #9aa79c)" }} /></span>
          <span className="rkv">{fmt(r.value, 1)}</span>
        </button>
      ))}
      {rows.length > shown.length && <p className="sub">Showing the top 10{sel && sel.rank > 10 ? " and the selected area" : ""} of {rows.length}.</p>}
    </div>
  );
}

function ScenarioBars({ rows, active, colour, unit }: { rows: Summary["scenarios"]; active: number; colour: string; unit: string }) {
  const max = Math.max(...rows.map((r) => r.value ?? 0), 1e-9);
  return (
    <div className="rkb">
      {rows.map((r, i) => (
        <div key={r.label} className="rkr static">
          <span className="rkl">{r.label}</span>
          <span className="rkt"><i style={{ width: `${((r.value ?? 0) / max) * 100}%`, background: i === active ? colour : "var(--grey, #9aa79c)" }} /></span>
          <span className="rkv">{r.value == null ? "—" : `${fmt(r.value, 1)} ${unit}`}</span>
        </div>
      ))}
    </div>
  );
}

export function AnalyticalMap() {
  const [sp, setSp] = useSearchParams();
  const { mapEngine, theme: uiTheme } = useUI();
  const me = useMe();
  const open = useDrawer((s) => s.open);
  const themes = useThemes();
  const tid = sp.get("theme") || "carbon";
  const level = (sp.get("level") as Level) || "prov";
  const scen = Number(sp.get("scen") || 0);
  const t = themes.data?.themes.find((x) => x.id === tid) ?? themes.data?.themes[0];
  const units = useApi<{ key: string; name: string }[]>("/analytics/units/", { level }, { scoped: false });
  const key = sp.get("unit") || units.data?.[0]?.key || "";
  const fc = useApi<any>(t ? "/analytics/explore-map/" : null, { level, theme: t?.id, scenario: scen }, { scoped: false });
  const sum = useApi<Summary>(key && t ? "/analytics/unit-summary/" : null, { theme: t?.id, level, key, scenario: scen }, { scoped: false });
  const [showPlots, setShowPlots] = useState(true);
  const plotsAllowed = canRead(me.data?.can_read, "sites");
  const plots = useApi<any>(showPlots && plotsAllowed ? "/sites/plots/geojson/" : null, { page_size: 5000 }, { scoped: false });
  const [basemap, setBasemap] = useState<Basemap>("osm");
  const [cmd, setCmd] = useState<MapCmd>({ type: "country", n: 0 });
  const run = (type: MapCmd["type"]) => setCmd((c) => ({ type, n: c.n + 1 }));
  const dark = resolvedTheme(uiTheme) === "dark";

  const set = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v == null || v === "" ? n.delete(k) : n.set(k, v)));
    setSp(n, { replace: true });
  };
  useEffect(() => {
    if (!sp.get("unit") && units.data?.[0]) set({ unit: units.data[0].key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [units.data]);

  if (!t) return <Loading q={themes} />;
  const s = sum.data;
  const props = {
    fc: fc.data, plots: showPlots && plotsAllowed ? plots.data : undefined, selectedKey: key, colour: t.colour, basemap,
    theme: (dark ? "dark" : "light") as "dark" | "light", cmd, height: 560,
    onUnit: (k: string) => set({ unit: k }), onPlot: (id: number) => open("Plot", <PlotDetail id={id} />),
  };

  return (
    <>
      <div className="amtop">
        <div className="tabs">
          {themes.data?.themes.map((x) => (
            <button key={x.id} className={x.id === t.id ? "on" : ""} style={{ ["--tc" as any]: x.colour }} onClick={() => set({ theme: x.id, scen: null })}>
              {x.title}
            </button>
          ))}
        </div>
        <div className="phr"><span className="chip">Analytical map</span><GuideButton title="Analytical map" /></div>
      </div>
      <div className="amsel">
        <label>Level
          <select value={level} onChange={(e) => set({ level: e.target.value, unit: null })}>
            {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Area
          <select value={key} onChange={(e) => set({ unit: e.target.value })}>
            {units.data?.map((u) => <option key={u.key} value={u.key}>{u.name}</option>)}
          </select>
        </label>
        <span className="sub">Click the map or a ranking bar to pick an area.</span>
      </div>
      <div className="amgrid">
        <div className="ampanel">
          <section className="card sumcard" style={{ ["--tc" as any]: t.colour }}>
            <p className="eyebrow">{t.title} summary</p>
            <h2>{s?.unit.name ?? "…"}</h2>
            <p className="sub">{LEVELS[level]}{s ? (s.rank ? ` · ranked ${s.rank} of ${s.of} for ${t.label.toLowerCase()}` : " · no data yet") : ""}</p>
            {s && (
              <div className="kpis k3">
                {s.kpis.map((k) => (
                  <div key={k.label} className="kpi">
                    <b>{k.suppressed ? "Suppressed" : k.value == null ? "—" : fmt(k.value, Number.isInteger(k.value) ? 0 : 1)}</b>
                    <span>{k.label}</span>
                    {k.unit && !k.suppressed && <i>{k.unit}</i>}
                  </div>
                ))}
              </div>
            )}
          </section>
          <Card title="Scenarios" sub={`${t.label} for ${s?.unit.name ?? "the selected area"} under each scenario.`}>
            {s ? <ScenarioBars rows={s.scenarios} active={scen} colour={t.colour} unit={t.unit} /> : <Loading q={sum} />}
          </Card>
          <Card title={`How ${s?.unit.name ?? "it"} compares`} sub={`${t.label} by ${LEVELS[level].toLowerCase()}. The selected area keeps the theme colour; the others stay grey.`}>
            {s && <RankBars rows={s.ranking} selected={key} colour={t.colour} onPick={(k) => set({ unit: k })} />}
          </Card>
        </div>
        <div className="ammap">
          <div className="amapbox">
            <Suspense fallback={<div className="map" style={{ height: 560 }} />}>
              {mapEngine === "mapbox" && TOKEN ? <ExploreMapbox {...props} token={TOKEN} /> : <ExploreLeaflet {...props} />}
            </Suspense>
            <div className="ov tl">
              <b>{t.label}</b>
              {fc.data?.min != null && (
                <div className="rampx">
                  {fmt(fc.data.min, 0)}
                  <i style={{ background: `linear-gradient(90deg, ${themeRamp(0, t.colour, dark)}, ${themeRamp(1, t.colour, dark)})` }} />
                  {fmt(fc.data.max, 0)} {t.unit}
                </div>
              )}
              {t.scenarios.map(([label], i) => (
                <label key={label} className="sw">
                  <input type="radio" name="scen" checked={scen === i} onChange={() => set({ scen: i ? String(i) : null })} />{label}
                </label>
              ))}
              {plotsAllowed && (
                <>
                  <hr />
                  <label className="sw"><input type="checkbox" checked={showPlots} onChange={(e) => setShowPlots(e.target.checked)} />Plots</label>
                  {showPlots && <span className="key">{Object.entries(TREAT).map(([k, c]) => <span key={k} style={{ ["--c" as any]: c }}>{k}</span>)}</span>}
                </>
              )}
            </div>
            <div className="ov br">
              <button onClick={() => run("in")} aria-label="Zoom in">+</button>
              <button onClick={() => run("out")} aria-label="Zoom out">−</button>
              <button onClick={() => run("fit")} aria-label="Fit to selected area" title="Fit to selected area">⤢</button>
              <button onClick={() => run("country")} aria-label="Whole country" title="Whole country">ZA</button>
            </div>
            <div className="ov bl">
              {(["osm", "satellite"] as Basemap[]).map((b) => (
                <button key={b} className={basemap === b ? "on" : ""} onClick={() => setBasemap(b)}>{b === "osm" ? "OpenStreetMap" : "Satellite"}</button>
              ))}
            </div>
          </div>
          {mapEngine === "mapbox" && !TOKEN && <p className="notice">Mapbox GL needs VITE_MAPBOX_TOKEN; showing Leaflet.</p>}
        </div>
      </div>
    </>
  );
}

/* ---------- Story map ---------- */
export type StoryResp = {
  stats: { sites: number; plots: number; pairs: number; provinces: number };
  carbon_by_treatment: { label: string; value: number }[];
  infiltration_by_treatment: { label: string; value: number }[];
  pairs: Record<string, any>[];
  carbon_by_province: { label: string; value: number }[];
  jobs_by_province: { label: string; value: number }[];
  montecarlo: null | { histogram: { counts: number[]; edges: number[] }; p5: number; p50: number; p95: number; conservative: number };
};

export function Story() {
  const q = useApi<StoryResp>("/analytics/story/", {}, { scoped: false });
  const nav = useNavigate();
  if (!q.data) return <Loading q={q} />;
  return (
    <>
      <div className="amtop">
        <h1 className="storyh">What the fence-lines tell us</h1>
        <div className="phr"><span className="chip">Story</span><GuideButton title="Story" /></div>
      </div>
      <StoryView d={q.data} cta={<button className="btn" onClick={() => nav("/explore/map")}>Explore the analytical data</button>} />
    </>
  );
}

/** The seven chapters; used in Explore and on the public site. */
export function StoryView({ d, cta }: { d: StoryResp; cta?: ReactNode }) {
  const [ch, setCh] = useState(0);
  const chapters = useMemo(() => !d ? [] : [
    { t: "Why restoration needs evidence",
      n: `Restoration is moving from pilot sites to a national programme across ${d.stats.provinces} provinces. Funders, communities and the national inventory now ask the same question: what did the work actually change? This story walks through what the data shows, from a single fence-line to the national total.`,
      v: <div className="hero2"><p className="eyebrow light">Story map</p><h2>What the fence-lines tell us</h2>
        <div className="herokpi">{[["Sites", d.stats.sites], ["Plots", d.stats.plots], ["Fence-line pairs", d.stats.pairs], ["Provinces", d.stats.provinces]].map(([l, v]) =>
          <div key={l}><b>{v}</b><span>{l}</span></div>)}</div></div> },
    { t: "Same soil, same rain, different management",
      n: "A fence-line pair puts a degraded, a restoring and an intact plot on the same soil and slope. Rainfall is shared, so differences come from how the land is managed. Each line is one pair.",
      v: <Card title="Carbon across each fence-line pair (tCO₂e/ha)"><PairSlopes pairs={d.pairs} /></Card> },
    { t: "Restoring plots are catching up",
      n: "Across all pairs, restoring plots already hold more carbon than their degraded neighbours. The intact side shows the ceiling, which restoration rarely reaches in full.",
      v: <Card title="Mean carbon stock by treatment"><Bars data={d.carbon_by_treatment} unit="tCO₂e/ha" /></Card> },
    { t: "Provinces differ",
      n: "Biomes set the ceiling: thicket and forest hold far more carbon than grassland or Karoo. Compare gains within biomes, not across them.",
      v: <Card title="Mean carbon stock by province"><Bars data={d.carbon_by_province} unit="tCO₂e/ha" /></Card> },
    { t: "Water follows the vegetation",
      n: "Where cover returns, water soaks in instead of running off. SWAT+ turns the higher infiltration into baseflow and sediment gains.",
      v: <Card title="Infiltration rate by treatment"><Bars data={d.infiltration_by_treatment} unit="mm/h" /></Card> },
    { t: "How sure are we?",
      n: "Every number carries uncertainty. The Monte Carlo engine draws all inputs together; the conservative figure after deduction is what would be reported or credited.",
      v: d.montecarlo ? (
        <Card title="Net removals, Monte Carlo (tCO₂e/yr)" sub={`Conservative estimate ${fmt(d.montecarlo.conservative)} tCO₂e/yr`}>
          <Histogram counts={d.montecarlo.histogram.counts} edges={d.montecarlo.histogram.edges}
            marks={[{ x: d.montecarlo.p5, label: "P5", color: "var(--D)" }, { x: d.montecarlo.p50, label: "P50", color: "var(--ink)" }, { x: d.montecarlo.p95, label: "P95", color: "var(--D)" }]} />
        </Card>) : <p className="empty">No Monte Carlo run yet.</p> },
    { t: "People and benefits",
      n: "Restoration is also work and income. Jobs, payments and consent are tracked by ward, with small groups suppressed to protect households.",
      v: <Card title="Green jobs by province (FTE)"><Bars data={d.jobs_by_province} unit="FTE" /></Card> },
  ], [d]);
  const c = chapters[ch];
  return (
      <div className="story">
        <nav className="srail" aria-label="Chapters">
          {chapters.map((x, i) => (
            <button key={x.t} className={i === ch ? "on" : ""} onClick={() => setCh(i)} title={x.t} aria-label={`Chapter ${i}: ${x.t}`}>{i || "⌂"}</button>
          ))}
        </nav>
        <article className="snar">
          <p className="eyebrow">{ch ? `Chapter ${ch}` : "Introduction"}</p>
          <h2>{c.t}</h2>
          <p>{c.n}</p>
          <div className="cols">
            <button className="btn" disabled={!ch} onClick={() => setCh(ch - 1)}>Previous</button>
            <button className="btn p" disabled={ch === chapters.length - 1} onClick={() => setCh(ch + 1)}>Next chapter</button>
          </div>
          {cta}
        </article>
        <div className="svis">{c.v}</div>
      </div>
  );
}
