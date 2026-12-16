import { ReactNode } from "react";
import { useParams } from "react-router-dom";
import type { Kpi } from "@/api/hooks";
import { guideFor } from "@/config/guides";
import { useDrawer } from "./Drawer";

export const TC: Record<string, string> = { Degraded: "var(--D)", Restoring: "var(--R)", Intact: "var(--I)" };

const TONE: Record<string, string> = {
  Approved: "ok", Passed: "ok", Done: "ok", Delivered: "ok", Active: "ok", Signed: "ok", Complete: "ok", Paid: "ok",
  Resolved: "ok", "QA passed": "ok", Analysed: "ok", Eligible: "ok", Synced: "ok", Anonymised: "ok", OK: "ok", Intact: "ok",
  Submitted: "warn", "In progress": "warn", Pending: "warn", Queued: "warn", Running: "warn", Open: "warn", Due: "warn",
  Review: "warn", Watch: "warn", "Pending sync": "warn", Generalised: "warn", Restoring: "warn", Medium: "warn",
  "Waiting for external run": "warn",
  Draft: "mut", Planned: "mut", Removed: "mut", Low: "mut",
  Rejected: "bad", Flagged: "bad", Failed: "bad", Overdue: "bad", "Not additional": "bad", "Not eligible": "bad",
  Offline: "bad", Alert: "bad", "Leakage risk": "bad", "More plots needed": "bad", Degraded: "bad", High: "bad",
};

export function Badge({ v }: { v: unknown }) {
  if (v === null || v === undefined || v === "") return <>—</>;
  if (typeof v === "boolean") return <span className={`b ${v ? "ok" : "mut"}`}>{v ? "Yes" : "No"}</span>;
  const s = String(v);
  return <span className={`b ${TONE[s] || ""}`}>{s}</span>;
}

export function fmt(v: unknown, d = 0): string {
  if (typeof v === "number" && isFinite(v)) return v.toLocaleString("en-ZA", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
}

export type Mode = "Explore" | "Analytical map" | "Story" | "Workspace";

/** Guide button: opens the page's "how to read" text in the drawer. */
export function GuideButton({ title }: { title: string }) {
  const { mod = "", sub = "" } = useParams();
  const open = useDrawer((s) => s.open);
  const g = guideFor(`${mod}/${sub}`, title);
  return (
    <button className="btn s" onClick={() => open(g.title, <div className="guide">{g.body.map((b, i) => <p key={i}>{b}</p>)}</div>)}>
      Guide
    </button>
  );
}

export function Page({ title, intro, children, finding, mode = "Workspace" }: { title: string; intro?: string; finding?: string; mode?: Mode; children: ReactNode }) {
  return (
    <>
      <div className="ph">
        <div>
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
        </div>
        <div className="phr">
          <span className="chip">{mode}</span>
          <GuideButton title={title} />
        </div>
      </div>
      {finding && <p className="find">{finding}</p>}
      {children}
    </>
  );
}

export function Card({ title, sub, children, span2 }: { title?: ReactNode; sub?: ReactNode; children: ReactNode; span2?: boolean }) {
  return (
    <section className={`card${span2 ? " span2" : ""}`}>
      {title && <h3>{title}</h3>}
      {sub && <p className="sub">{sub}</p>}
      {children}
    </section>
  );
}

export function Kpis({ items }: { items: Kpi[] | undefined }) {
  if (!items?.length) return null;
  return (
    <div className="kpis">
      {items.map((k) => (
        <div key={k.label} className={`kpi${k.bad && Number(k.value) > 0 ? " bad" : ""}`}>
          <b>{typeof k.value === "number" ? fmt(k.value, Number.isInteger(k.value) ? 0 : 1) : k.value}</b>
          <span>{k.label}</span>
          {k.note && <i>{k.note}</i>}
        </div>
      ))}
    </div>
  );
}

export function KV({ obj }: { obj: Record<string, any> }) {
  const skip = new Set(["geometry", "geom", "location", "centroid", "boundary", "ring", "custody", "payload", "result"]);
  return (
    <dl className="kv">
      {Object.entries(obj)
        .filter(([k, v]) => !skip.has(k) && (typeof v !== "object" || v === null))
        .map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt>{k.replace(/_/g, " ")}</dt>
            <dd>{typeof v === "boolean" ? (v ? "Yes" : "No") : fmt(v, typeof v === "number" && !Number.isInteger(v) ? 2 : 0)}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Loading({ q }: { q: { isLoading: boolean; error: unknown } }) {
  if (q.isLoading) return <p className="empty">Loading…</p>;
  if (q.error) return <p className="err">Could not load this data.</p>;
  return null;
}
