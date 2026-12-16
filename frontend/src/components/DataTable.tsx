import { ReactNode, useMemo, useState } from "react";
import type { Row } from "@/api/hooks";
import { Badge, fmt, KV } from "./ui";
import { useDrawer } from "./Drawer";

export type Column = {
  key: string;
  label: string;
  num?: boolean;
  dp?: number;
  badge?: boolean;
  render?: (v: any, row: Row) => ReactNode;
};

type Props = {
  rows: Row[];
  columns: Column[];
  search?: boolean;
  pageSize?: number;
  detail?: boolean | ((row: Row) => ReactNode);
  detailTitle?: (row: Row) => string;
  actions?: (row: Row) => ReactNode;
  empty?: string;
};

export function DataTable({ rows, columns, search = true, pageSize = 12, detail, detailTitle, actions, empty }: Props) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const open = useDrawer((s) => s.open);

  const view = useMemo(() => {
    let r = rows;
    if (q) {
      const s = q.toLowerCase();
      r = r.filter((x) => columns.some((c) => String(x[c.key] ?? "").toLowerCase().includes(s)));
    }
    if (sort) {
      r = [...r].sort((a, b) => {
        const A = a[sort.k], B = b[sort.k];
        return (typeof A === "number" && typeof B === "number" ? A - B : String(A ?? "").localeCompare(String(B ?? ""))) * sort.d;
      });
    }
    return r;
  }, [rows, q, sort, columns]);

  const pages = Math.max(1, Math.ceil(view.length / pageSize));
  const p = Math.min(page, pages - 1);
  const slice = view.slice(p * pageSize, p * pageSize + pageSize);

  const onRow = (row: Row) => {
    if (!detail) return;
    const title = detailTitle ? detailTitle(row) : String(row.code ?? row.barcode ?? row.name ?? row.id ?? "Record");
    open(title, typeof detail === "function" ? detail(row) : <KV obj={row} />);
  };

  return (
    <div>
      {search && (
        <input className="ts" placeholder="Search" value={q} aria-label="Search table" onChange={(e) => { setQ(e.target.value); setPage(0); }} />
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""}
                  onClick={() => setSort((s) => ({ k: c.key, d: s?.k === c.key ? ((-s.d) as 1 | -1) : 1 }))}>
                  {c.label}
                  {sort?.k === c.key ? (sort.d > 0 ? " ↑" : " ↓") : ""}
                </th>
              ))}
              {actions && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {slice.map((row, i) => (
              <tr key={row.id ?? row.code ?? i} className={detail ? "click" : ""} tabIndex={detail ? 0 : undefined}
                onClick={() => onRow(row)} onKeyDown={(e) => e.key === "Enter" && onRow(row)}>
                {columns.map((c) => (
                  <td key={c.key} className={c.num ? "num" : ""}>
                    {c.render ? c.render(row[c.key], row) : c.badge ? <Badge v={row[c.key]} /> : fmt(row[c.key], c.dp ?? 0)}
                  </td>
                ))}
                {actions && <td onClick={(e) => e.stopPropagation()}>{actions(row)}</td>}
              </tr>
            ))}
            {!slice.length && (
              <tr>
                <td colSpan={columns.length + (actions ? 1 : 0)} className="empty">{empty || "No records match."}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pg">
        {view.length} records
        <button className="btn s" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</button>
        {p + 1} / {pages}
        <button className="btn s" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</button>
      </div>
    </div>
  );
}
