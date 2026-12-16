import { lazy, Suspense, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useNavigate, useParams } from "react-router-dom";
import { tokens } from "@/api/client";
import { useApi } from "@/api/hooks";
import { Bars } from "@/components/Charts";
import { MapCmd } from "@/components/map/explore";
import { Card, fmt, Loading } from "@/components/ui";
import { resolvedTheme, useUI } from "@/store/ui";
import { StoryResp, StoryView, Theme, ThemeIcon } from "./explore";
import { PublicWards } from "./reporting";

/* Public site: what anyone sees before signing in. Province figures only; no plots, sites or households. */

const ExploreLeaflet = lazy(() => import("@/components/map/ExploreLeaflet"));

type SiteData = {
  stats: { provinces: number; sites: number; plots: number; hectares: number };
  themes: Theme[]; provinces: { key: string; name: string }[];
  values: Record<string, Record<string, number | null>>; story: StoryResp; min_group: number;
};
const useSite = () => useApi<SiteData>("/analytics/public/site/", {}, { scoped: false });

const LINKS: [string, string][] = [["/site", "Home"], ["/site/themes", "Themes"], ["/site/story", "Story"], ["/site/wards", "Ward summaries"], ["/site/about", "About the data"]];

export function SiteLayout() {
  const signedIn = !!tokens.access;
  return (
    <div className="pub">
      <header className="pubhdr">
        <Link to="/site" className="pubbrand" aria-label="ReLISA home">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 2C7 8 6 14 13 24 20 14 19 8 13 2Z" fill="#8fd6a8" /><path d="M13 7v17" stroke="#123b25" strokeWidth="2" /></svg>
          ReLISA
        </Link>
        <nav aria-label="Site">{LINKS.map(([to, l]) => <NavLink key={to} to={to} end={to === "/site"}>{l}</NavLink>)}</nav>
        <Link className="btn p" to={signedIn ? "/home/overview" : "/login"}>{signedIn ? "Open the platform" : "Sign in"}</Link>
      </header>
      <main className="pubmain"><Outlet /></main>
      <footer className="pubfoot">
        <div className="partners"><p className="eyebrow">Partners</p><div>{[1, 2, 3, 4].map((i) => <span key={i}>Partner logo</span>)}</div></div>
        <p className="sub">Developed by Eng. Fredrick Ogoro Mokua - fmokua@geoenvis.org</p>
      </footer>
    </div>
  );
}

function SignCta({ title = "Working on the programme?" }: { title?: string }) {
  return (
    <div className="signcta">
      <div><b>{title}</b><p>Project staff, partners and reviewers sign in to the full platform: ReLISA Collect, the LIMS, models, uncertainty and reporting.</p></div>
      <Link className="btn p" to="/login">Sign in</Link>
    </div>
  );
}

function ThemeCards({ themes }: { themes: Theme[] }) {
  return (
    <div className="tgrid">
      {themes.map((t) => (
        <Link key={t.id} className="tcard" to={`/site/theme/${t.id}`} style={{ ["--tc" as any]: t.colour }}>
          <span className="tic"><ThemeIcon id={t.id} colour={t.colour} /></span><b>{t.title}</b><span>{t.question}</span><i aria-hidden="true">→</i>
        </Link>
      ))}
    </div>
  );
}

export function SiteHome() {
  const q = useSite();
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const s = d.stats;
  return (
    <>
      <section className="hero pubhero">
        <div>
          <p className="eyebrow light">Restoring Landscapes in South Africa</p>
          <h1>Restoring landscapes, <span>measured</span></h1>
          <p>Open evidence on what restoration changes: carbon in soils and plants, land condition, water, wildlife and the people who do the work. Measured in the field, checked in the lab and reported to national and international standards.</p>
          <div className="heroact"><Link className="btn p" to="/site/themes">Explore the themes</Link><Link className="btn ghost" to="/site/story">Read the story</Link></div>
        </div>
        <div className="herokpi">
          {[["Provinces", s.provinces], ["Restoration sites", s.sites], ["Field plots", s.plots], ["Hectares treated", s.hectares]].map(([l, v]) => <div key={l}><b>{fmt(v as number)}</b><span>{l}</span></div>)}
        </div>
      </section>
      <section className="pubsec">
        <p className="eyebrow">How it works</p><h2>From a field plot to a national report</h2>
        <div className="steps">
          {[["Measure", "Teams survey paired plots across fence-lines with the ReLISA Collect app: degraded, restoring and intact land on the same soil and slope."],
            ["Check", "Soil samples follow a barcode chain of custody to the lab; every record passes quality checks before it is used."],
            ["Model", "Satellite data, soil-carbon and water models scale plots to landscapes, with the uncertainty of every number."],
            ["Report", "Results feed national inventories and reports to the climate, land and biodiversity conventions."]].map(([t, x], i) => (
            <div key={t} className="step"><span>{i + 1}</span><b>{t}</b><p>{x}</p></div>
          ))}
        </div>
      </section>
      <section className="pubsec">
        <div className="secth"><div><p className="eyebrow">Themes</p><h2>Six questions the evidence answers</h2></div><Link className="btn" to="/site/themes">All themes</Link></div>
        <ThemeCards themes={d.themes} />
      </section>
      <section className="pubsec g2">
        <div><p className="eyebrow">Story</p><h2>What the fence-lines tell us</h2><p>Seven short chapters on what the evidence shows and how sure we are.</p><Link className="btn p" to="/site/story">Start reading</Link></div>
        <Card title="Mean carbon stock by treatment"><Bars data={d.story.carbon_by_treatment} unit="tCO₂e/ha" /></Card>
      </section>
      <section className="pubsec g2">
        <div><p className="eyebrow">Communities</p><h2>Ward summaries</h2><p>Jobs, hectares and community support in each ward with a site. Groups smaller than {d.min_group} households are never shown.</p><Link className="btn" to="/site/wards">See ward summaries</Link></div>
        <Card title="Green jobs by province (FTE)"><Bars data={d.story.jobs_by_province} unit="FTE" /></Card>
      </section>
      <SignCta />
    </>
  );
}

export function SiteThemes() {
  const q = useSite();
  if (!q.data) return <Loading q={q} />;
  return (
    <>
      <div className="pubph"><p className="eyebrow">Themes</p><h1>Explore the evidence by theme</h1><p>Each theme shows province figures on a map, how provinces compare and what the scenarios mean.</p></div>
      <ThemeCards themes={q.data.themes} />
    </>
  );
}

export function SiteTheme() {
  const { id = "carbon" } = useParams();
  const q = useSite();
  const { theme: ui } = useUI();
  const dark = resolvedTheme(ui) === "dark";
  const [key, setKey] = useState("EC");
  const [cmd, setCmd] = useState<MapCmd>({ type: "country", n: 0 });
  const t = q.data?.themes.find((x) => x.id === id);
  const fc = useApi<any>(t ? "/analytics/public/map/" : null, { theme: id }, { scoped: false });
  const p = useApi<any>(t ? "/analytics/public/province/" : null, { theme: id, key }, { scoped: false });
  if (!q.data) return <Loading q={q} />;
  if (!t) return <Navigate to="/site/themes" replace />;
  const max = Math.max(...(p.data?.ranking ?? []).map((r: any) => r.value), 1e-9);
  return (
    <>
      <div className="thead" style={{ ["--tc" as any]: t.colour }}>
        <span className="tic big"><ThemeIcon id={t.id} colour="#fff" size={30} /></span>
        <div><p className="eyebrow">Theme</p><h1>{t.title}</h1></div>
      </div>
      <div className="g2"><p className="lede">{t.question}</p><ul className="ticks">{t.bullets.map((b) => <li key={b}>{b}</li>)}</ul></div>
      <div className="amgrid">
        <div className="ampanel">
          <section className="card sumcard" style={{ ["--tc" as any]: t.colour }}>
            <p className="eyebrow">{t.title} summary</p>
            <label className="sub">Province <select value={key} onChange={(e) => setKey(e.target.value)}>{q.data.provinces.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
            <h2>{p.data?.unit.name ?? "…"}</h2>
            {p.data && <p className="sub">{p.data.rank ? `Ranked ${p.data.rank} of ${p.data.of} provinces for ${t.label.toLowerCase()}` : "No data yet"}</p>}
            {p.data && (
              <div className="kpis k3">{p.data.kpis.map((k: any) => (
                <div key={k.label} className="kpi"><b>{k.suppressed ? "Suppressed" : k.value == null ? "—" : fmt(k.value, Number.isInteger(k.value) ? 0 : 1)}</b><span>{k.label}</span>{k.unit && !k.suppressed && <i>{k.unit}</i>}</div>
              ))}</div>
            )}
          </section>
          {p.data && (
            <Card title="Scenarios"><Bars data={p.data.scenarios.map((s: any) => ({ label: s.label, value: s.value ?? 0 }))} unit={t.unit} /></Card>
          )}
          {p.data && (
            <Card title="How provinces compare">
              <div className="rkb">{p.data.ranking.map((r: any) => (
                <button key={r.key} className={`rkr${r.key === key ? " on" : ""}`} onClick={() => setKey(r.key)}>
                  <span className="rkl">#{r.rank} {r.name}</span>
                  <span className="rkt"><i style={{ width: `${(r.value / max) * 100}%`, background: r.key === key ? t.colour : "var(--grey, #9aa79c)" }} /></span>
                  <span className="rkv">{fmt(r.value, 1)}</span>
                </button>
              ))}</div>
            </Card>
          )}
        </div>
        <div className="ammap">
          <div className="amapbox">
            <Suspense fallback={<div className="map" style={{ height: 520 }} />}>
              <ExploreLeaflet fc={fc.data} selectedKey={key} colour={t.colour} basemap="osm" theme={dark ? "dark" : "light"} cmd={cmd} height={520} onUnit={setKey} />
            </Suspense>
            <div className="ov br">
              <button onClick={() => setCmd((c) => ({ type: "in", n: c.n + 1 }))} aria-label="Zoom in">+</button>
              <button onClick={() => setCmd((c) => ({ type: "out", n: c.n + 1 }))} aria-label="Zoom out">−</button>
              <button onClick={() => setCmd((c) => ({ type: "country", n: c.n + 1 }))} aria-label="Whole country">ZA</button>
            </div>
          </div>
          <p className="sub">Click a province to see its figures. District, municipality and ward detail needs sign-in.</p>
        </div>
      </div>
      <SignCta title="Need district or ward detail?" />
    </>
  );
}

export function SiteStory() {
  const q = useSite();
  const nav = useNavigate();
  if (!q.data) return <Loading q={q} />;
  return (
    <>
      <div className="pubph"><p className="eyebrow">Story</p><h1>What the fence-lines tell us</h1></div>
      <StoryView d={q.data.story} cta={<button className="btn" onClick={() => nav("/site/themes")}>Explore the themes</button>} />
    </>
  );
}

export function SiteWards() {
  return (
    <>
      <div className="pubph"><p className="eyebrow">Communities</p><h1>Ward summaries</h1><p>Figures for each ward with a restoration site. Household figures are suppressed where too few households took part.</p></div>
      <PublicWards standalone />
    </>
  );
}

export function SiteAbout() {
  const q = useSite();
  const n = q.data?.min_group ?? 5;
  return (
    <>
      <div className="pubph"><p className="eyebrow">About the data</p><h1>How the figures are made</h1></div>
      <div className="g2">
        <Card title="Methods">
          <ul className="ticks">
            <li>Paired fence-line plots: degraded, restoring and intact land on the same soil and slope, surveyed with the ReLISA Collect app.</li>
            <li>Soil organic carbon stock = SOC % × bulk density × depth × (1 − gravel), on an equivalent soil mass basis, from a barcoded laboratory chain of custody.</li>
            <li>Carbon accounting follows IPCC AFOLU guidance; uncertainty by Monte Carlo simulation, with a deduction above the threshold before any reporting.</li>
            <li>Water with SWAT+, soil carbon with RothC, land degradation with Trends.Earth indicators.</li>
          </ul>
        </Card>
        <Card title="Privacy and publication">
          <ul className="ticks">
            <li>Only province totals appear on this public site; finer detail needs sign-in.</li>
            <li>Groups smaller than {n} households are suppressed everywhere.</li>
            <li>Locations of threatened species are withheld.</li>
            <li>Personal information is handled under POPIA; contact details are stored hashed.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
