import { ReactNode, useState } from "react";
import { errorText } from "@/api/client";
import { Kpi, Row, useAction, useApi, useList } from "@/api/hooks";
import { Bars, Pt } from "./Charts";
import { Column, DataTable } from "./DataTable";
import { Kpis, Loading } from "./ui";

/** Table fed by an API list endpoint (scope filters applied). */
export function ListTable({ url, columns, params, actions, detail, search, pageSize, empty }: {
  url: string; columns: Column[]; params?: Record<string, any>; actions?: (r: Row) => ReactNode;
  detail?: boolean | ((r: Row) => ReactNode); search?: boolean; pageSize?: number; empty?: string;
}) {
  const q = useList(url, params);
  if (q.isLoading || q.error) return <Loading q={q} />;
  return <DataTable rows={q.rows} columns={columns} actions={actions} detail={detail} search={search} pageSize={pageSize} empty={empty} />;
}

/** KPI row from an endpoint returning [{label, value, note?, bad?}]. */
export function KpiBlock({ url, params }: { url: string; params?: Record<string, any> }) {
  const q = useApi<Kpi[]>(url, params);
  return <Kpis items={q.data} />;
}

/** Bars from an endpoint returning [{label, value}] (or mapped with `map`). */
export function BarsBlock({ url, params, map, unit, scoped }: {
  url: string; params?: Record<string, any>; map?: (rows: any) => Pt[]; unit?: string; scoped?: boolean;
}) {
  const q = useApi<any>(url, params, { scoped });
  if (q.isLoading || q.error) return <Loading q={q} />;
  const raw = Array.isArray(q.data) ? q.data : q.data?.results ?? q.data;
  return <Bars data={map ? map(raw) : raw} unit={unit} />;
}

/** Button that POSTs to an action endpoint and refreshes data. */
export function ActionButton({ label, url, method = "post", data, primary, confirm }: {
  label: string; url: string; method?: "post" | "patch" | "delete"; data?: any; primary?: boolean; confirm?: string;
}) {
  const act = useAction();
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const run = async () => {
    setErr(null);
    try {
      await act.mutateAsync({ url, method, data });
      setAsk(false);
    } catch (e) {
      setErr(errorText(e));
    }
  };
  if (confirm && ask)
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: 12 }}>{confirm}</span>
        <button className="btn s p" onClick={run} disabled={act.isPending}>Yes</button>
        <button className="btn s" onClick={() => setAsk(false)}>No</button>
      </span>
    );
  return (
    <>
      <button className={`btn s${primary ? " p" : ""}`} disabled={act.isPending} onClick={() => (confirm ? setAsk(true) : run())}>
        {act.isPending ? "…" : label}
      </button>
      {err && <span className="err" style={{ fontSize: 12, marginLeft: 6 }}>{err}</span>}
    </>
  );
}

export const n = (dp = 0): Partial<Column> => ({ num: true, dp });
