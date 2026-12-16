import { useNavigate } from "react-router-dom";
import { useApi, useList } from "@/api/hooks";
import { ActionButton } from "@/components/blocks";
import { Bars } from "@/components/Charts";
import { FormBuilder } from "@/components/FormBuilder";
import { MapView } from "@/components/map/MapView";
import { Badge, Card, Kpis, Page } from "@/components/ui";

export function Overview() {
  const o = useApi<any>("/analytics/overview/");
  const prov = useApi<any[]>("/analytics/provinces/", {}, { scoped: false });
  return (
    <Page title="Restoration MRV overview" intro="National view; use the filters to drill down to a province, district, municipality, ward or site." finding={o.data?.finding}>
      <Kpis items={o.data?.kpis} />
      <div className="grid">
        <Card title="National map" span2><MapView /></Card>
        <Card title="Carbon stock by treatment" sub="Mean tCO₂e/ha of plots in the current filter"><Bars data={o.data?.by_treatment ?? []} unit="tCO₂e/ha" /></Card>
        <Card title="Hectares under intervention by province"><Bars data={(prov.data ?? []).map((p) => ({ label: p.province, value: p.intervention_ha }))} unit="ha" /></Card>
      </div>
    </Page>
  );
}

const MODULES: [string, string, string, number, number][] = [
  ["1", "Spatial baseline and potential", "/sites/potential", 40, 70], ["2", "Investment planner", "/people/invest", 40, 170],
  ["3", "Activity, biochar LCA, additionality", "/interventions/additionality", 40, 270], ["4", "EO, fire, drought, leakage", "/monitoring/fire", 40, 370],
  ["5", "Field inventory and fence-line pairs", "/sites/pairs", 40, 470], ["6", "LIMS (laboratory)", "/lims/dashboard", 360, 470], ["10", "ReLISA Collect (field app)", "/collect/dashboard", 680, 470],
  ["7", "Models and Monte Carlo", "/models/mc", 360, 70], ["8", "Socio-economic, tenure, POPIA", "/people/privacy", 680, 370],
  ["9", "QA/QC, verification, national exports", "/reporting/exports", 680, 170],
];

export function Blueprint() {
  const nav = useNavigate();
  return (
    <Page title="System blueprint" intro="Nine modules on one PostGIS database. Click a module to open it.">
      <Card>
        <div className="scroll bp">
          <svg viewBox="0 0 960 560" style={{ width: "100%", minWidth: 640, height: "auto" }} role="img" aria-label="Architecture diagram">
            <rect x="300" y="200" width="320" height="200" rx="14" fill="var(--pri2)" stroke="var(--pri)" strokeWidth="2" />
            <text x="460" y="262" textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--ink)">PostgreSQL + PostGIS</text>
            <text x="460" y="288" textAnchor="middle" fontSize="12" fill="var(--mut)">Composite spatial ID: province · district · ward ·</text>
            <text x="460" y="304" textAnchor="middle" fontSize="12" fill="var(--mut)">catchment · biome · site · fence-line pair</text>
            <text x="460" y="334" textAnchor="middle" fontSize="12" fill="var(--mut)">Versioned yearly snapshots</text>
            <text x="460" y="372" textAnchor="middle" fontSize="12" fill="var(--mut)">Django REST · JWT roles · audit log</text>
            {MODULES.map(([, , , x, y]) => <line key={`${x}${y}`} x1={x + 120} y1={y + 30} x2="460" y2="300" stroke="var(--mut)" strokeOpacity=".5" strokeDasharray="4 3" />)}
            {MODULES.map(([n, t, r, x, y]) => (
              <g key={n} role="link" tabIndex={0} aria-label={`Module ${n}: ${t}`} onClick={() => nav(r)} onKeyDown={(e) => e.key === "Enter" && nav(r)}>
                <rect x={x} y={y} width="240" height="60" rx="10" fill="var(--pn)" stroke="var(--pri)" strokeWidth="1.5" />
                <circle cx={x + 22} cy={y + 30} r="13" fill="var(--pri)" />
                <text x={x + 22} y={y + 35} textAnchor="middle" fill="var(--pn)" fontWeight="800" fontSize="13">{n}</text>
                <text x={x + 44} y={y + 35} fontSize="13" fontWeight="600" fill="var(--ink)">{t}</text>
              </g>
            ))}
            {[["Inputs", 40], ["Processing", 360], ["Outputs", 680]].map(([l, x]) => <text key={l} x={x} y="40" fontSize="12" fontWeight="600" fill="var(--mut)">{l}</text>)}
          </svg>
        </div>
      </Card>
      <div className="grid" style={{ marginTop: 16 }}>
        <Card title="Technology stack">
          <div className="lst">
            {[["Backend", "Django 5, Django REST Framework, GeoDjango"], ["Database", "PostgreSQL 16 + PostGIS 3.4"],
              ["Frontend", "React 18, Vite, TypeScript, Leaflet, Mapbox GL, Recharts"], ["Models", "NumPy / SciPy Monte Carlo, RothC module, SWAT+ outputs"],
              ["Security", "JWT, role-based module access, POPIA hashing and suppression"]].map(([a, b]) => <div key={a} className="li"><div><b>{a}</b><p>{b}</p></div></div>)}
          </div>
        </Card>
        <Card title="Roll-out phases">
          <div className="steps">
            {[["Phase 1", "Months 1–4", "Spatial backbone, LIMS, offline forms"], ["Phase 2", "Months 5–8", "EO pipelines, fire, leakage, RothC, SWAT"],
              ["Phase 3", "Months 9–11", "Investment planner, Monte Carlo, sensitivity"], ["Phase 4", "Months 12–14", "POPIA controls, national exports, verifier test"]].map(([a, b, c], i) => (
              <div key={a} className={`st ${i === 0 ? "done" : i === 1 ? "now" : ""}`}><b>{a}</b>{c}<br /><small>{b}</small></div>
            ))}
          </div>
        </Card>
      </div>
    </Page>
  );
}

export function Tasks() {
  const q = useList("/governance/tasks/", {}, { scoped: false });
  return (
    <Page title="My tasks" intro="Tick tasks off or add new ones.">
      <div className="grid">
        <Card title="Tasks">
          <div className="lst">
            {q.rows.map((t) => (
              <div key={t.id} className="li">
                <div><b style={t.done ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{t.title}</b><p>Due {t.due}</p></div>
                {t.done ? <Badge v="Done" /> : <ActionButton label="Mark done" url={`/governance/tasks/${t.id}/`} method="patch" data={{ done: true }} />}
              </div>
            ))}
          </div>
        </Card>
        <Card title="Add a task">
          <FormBuilder url="/governance/tasks/" submitLabel="Add task"
            fields={[{ name: "title", label: "Task", required: true, full: true }, { name: "due", label: "Due date", type: "date", required: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Milestones() {
  const q = useList("/governance/milestones/", {}, { scoped: false });
  return (
    <Page title="Milestones" intro="Contract milestones and their status.">
      <Card title="Timeline">
        <div className="steps">
          {q.rows.map((m) => <div key={m.id} className={`st ${m.status === "Delivered" ? "done" : "now"}`}><b>{m.code}</b>{m.name}<br /><small>Due {m.due} · {m.status}</small></div>)}
        </div>
      </Card>
    </Page>
  );
}

export function Alerts() {
  const q = useList("/governance/alerts/", {}, { scoped: false });
  const nav = useNavigate();
  return (
    <Page title="Alerts and flags" intro="Open the page that deals with each alert, then resolve it.">
      <div className="lst">
        {q.rows.map((a) => (
          <div key={a.id} className="li" style={a.open ? undefined : { opacity: 0.55 }}>
            <div><b><Badge v={a.severity} /> {a.title}</b><p>{a.detail}</p></div>
            <span style={{ display: "flex", gap: 6 }}>
              {a.route && <button className="btn s" onClick={() => nav("/" + a.route)}>Open</button>}
              {a.open ? <ActionButton label="Resolve" url={`/governance/alerts/${a.id}/`} method="patch" data={{ open: false }} /> : <Badge v="Resolved" />}
            </span>
          </div>
        ))}
      </div>
    </Page>
  );
}
