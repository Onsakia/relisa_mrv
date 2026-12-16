import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from "recharts";
import { fmt, TC } from "./ui";

const PAL = ["#2e7d4f", "#d49a17", "#c2562d", "#4a90b8", "#7a4fd0", "#8c3a26", "#5aa070", "#b9c7b4", "#e0a96d"];
const axis = { stroke: "var(--mut)", fontSize: 11 };
const tip = { contentStyle: { background: "var(--pn)", border: "1px solid var(--ln)", color: "var(--ink)" } };

export type Pt = { label: string; value: number; color?: string };

/** Horizontal bars, coloured by treatment when the label is a treatment. */
export function Bars({ data, unit, height }: { data: Pt[]; unit?: string; height?: number }) {
  if (!data?.length) return <p className="empty">No data for this filter.</p>;
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(140, data.length * 30 + 30)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <CartesianGrid horizontal={false} stroke="var(--ln)" />
        <XAxis type="number" tick={axis} tickFormatter={(v) => fmt(v)} />
        <YAxis type="category" dataKey="label" width={170} tick={axis} />
        <Tooltip {...tip} formatter={(v: number) => `${fmt(v, 1)}${unit ? " " + unit : ""}`} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false}
          fill="var(--pri)" shape={(p: any) => <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={3}
            fill={p.payload.color || TC[p.payload.label] || "var(--pri)"} />} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Stacked horizontal bars: rows have label plus one numeric key per series. */
export function Stack({ data, keys, height }: { data: any[]; keys: { key: string; name: string; color: string }[]; height?: number }) {
  if (!data?.length) return <p className="empty">No data.</p>;
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(160, data.length * 32 + 50)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <CartesianGrid horizontal={false} stroke="var(--ln)" />
        <XAxis type="number" tick={axis} />
        <YAxis type="category" dataKey="label" width={170} tick={axis} />
        <Tooltip {...tip} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {keys.map((k) => <Bar key={k.key} dataKey={k.key} name={k.name} stackId="a" fill={k.color} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export type Series = { name: string; values: (number | null)[]; color?: string; dashed?: boolean };

/** Line chart from {labels, series}; optional rainfall bars and a zero line. */
export function Lines({ labels, series, bars, height = 260, zero, yLabel }: {
  labels: (string | number)[]; series: Series[]; bars?: number[]; height?: number; zero?: boolean; yLabel?: string;
}) {
  if (!labels?.length) return <p className="empty">No data.</p>;
  const data = labels.map((l, i) => {
    const r: Record<string, any> = { label: l };
    series.forEach((s) => (r[s.name] = s.values[i]));
    if (bars) r.__bar = bars[i];
    return r;
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: 4, right: 16, top: 8 }}>
        <CartesianGrid stroke="var(--ln)" vertical={false} />
        <XAxis dataKey="label" tick={axis} minTickGap={24} />
        <YAxis yAxisId="a" tick={axis} label={yLabel ? { value: yLabel, angle: -90, position: "insideLeft", fill: "var(--mut)", fontSize: 11 } : undefined} />
        {bars && <YAxis yAxisId="b" orientation="right" hide />}
        <Tooltip {...tip} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {zero && <ReferenceLine yAxisId="a" y={0} stroke="var(--mut)" />}
        {bars && <Bar yAxisId="b" dataKey="__bar" name="Rainfall" fill="#5aa0c8" opacity={0.35} isAnimationActive={false} />}
        {series.map((s, i) => (
          <Line key={s.name} yAxisId="a" type="monotone" dataKey={s.name} dot={false} strokeWidth={2} connectNulls isAnimationActive={false}
            stroke={s.color || TC[s.name] || PAL[i % PAL.length]} strokeDasharray={s.dashed ? "5 4" : undefined} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Histogram from {counts, edges} with vertical markers. */
export function Histogram({ counts, edges, marks = [], color = "var(--pri)", height = 240 }: {
  counts: number[]; edges: number[]; marks?: { x: number; label: string; color: string }[]; color?: string; height?: number;
}) {
  if (!counts?.length) return <p className="empty">No data.</p>;
  const data = counts.map((c, i) => ({ x: (edges[i] + edges[i + 1]) / 2, c }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: 4, right: 16, top: 16 }}>
        <CartesianGrid stroke="var(--ln)" vertical={false} />
        <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} tick={axis} tickFormatter={(v) => fmt(v)} />
        <YAxis tick={axis} />
        <Tooltip {...tip} labelFormatter={(v) => fmt(Number(v))} />
        <Bar dataKey="c" name="Count" fill={color} opacity={0.85} isAnimationActive={false} />
        {marks.map((m, i) => (
          <ReferenceLine key={m.label} x={m.x} stroke={m.color} strokeDasharray="4 3"
            label={{ value: m.label, position: i % 2 ? "insideTopRight" : "insideTopLeft", fill: m.color, fontSize: 11, offset: 4 + (i % 2) * 14 }} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Lines with shaded uncertainty bands. */
export function Bands({ labels, series, height = 260 }: { labels: (string | number)[]; series: Series[]; height?: number }) {
  const data = labels.map((l, i) => {
    const r: Record<string, any> = { label: l };
    series.forEach((s) => {
      const v = s.values[i] ?? 0;
      r[s.name] = v;
      r[s.name + "__band"] = [v * (1 - 0.005 * i), v * (1 + 0.005 * i)];
    });
    return r;
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: 4, right: 16, top: 8 }}>
        <CartesianGrid stroke="var(--ln)" vertical={false} />
        <XAxis dataKey="label" tick={axis} minTickGap={24} />
        <YAxis tick={axis} />
        <Tooltip {...tip} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {series.map((s, i) => (
          <Area key={s.name + "b"} dataKey={s.name + "__band"} stroke="none" fill={s.color || PAL[i]} fillOpacity={0.12} legendType="none" isAnimationActive={false} />
        ))}
        {series.map((s, i) => (
          <Line key={s.name} dataKey={s.name} stroke={s.color || PAL[i]} dot={false} strokeWidth={2} isAnimationActive={false} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Marginal abatement cost curve: bar width = potential, height = cost per tCO2e. */
export function Macc({ rows }: { rows: { code: string; name: string; cost_per_tco2e: number; potential_tco2e_yr: number }[] }) {
  if (!rows?.length) return <p className="empty">No options.</p>;
  const W = 660, H = 280, p = { l: 56, r: 12, t: 16, b: 40 };
  const tot = rows.reduce((s, r) => s + r.potential_tco2e_yr, 0) || 1;
  const mx = Math.max(...rows.map((r) => r.cost_per_tco2e)), mn = Math.min(0, ...rows.map((r) => r.cost_per_tco2e));
  const Y = (v: number) => H - p.b - ((v - mn) / (mx - mn || 1)) * (H - p.t - p.b);
  let x = p.l;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Marginal abatement cost curve">
      {[0, 1, 2, 3, 4].map((k) => {
        const v = mn + ((mx - mn) * k) / 4;
        return (
          <g key={k}>
            <line x1={p.l} x2={W - p.r} y1={Y(v)} y2={Y(v)} stroke="var(--ln)" />
            <text x={p.l - 6} y={Y(v) + 4} fontSize="11" fill="var(--mut)" textAnchor="end">{fmt(v)}</text>
          </g>
        );
      })}
      {rows.map((r, i) => {
        const w = (r.potential_tco2e_yr / tot) * (W - p.l - p.r);
        const x0 = x;
        x += w;
        const y = Math.min(Y(r.cost_per_tco2e), Y(0));
        return (
          <g key={r.code}>
            <rect x={x0} y={y} width={Math.max(1, w - 1.5)} height={Math.abs(Y(r.cost_per_tco2e) - Y(0))} fill={PAL[i % PAL.length]}>
              <title>{`${r.name}: R${fmt(r.cost_per_tco2e)}/tCO₂e, ${fmt(r.potential_tco2e_yr)} tCO₂e/yr`}</title>
            </rect>
            {w > 34 && <text x={x0 + w / 2} y={y - 4} fontSize="11" fill="var(--mut)" textAnchor="middle">{r.code}</text>}
          </g>
        );
      })}
      <text x={p.l} y={H - 12} fontSize="11" fill="var(--mut)">Potential tCO₂e/yr (bar width), total {fmt(tot)}</text>
      <text x={4} y={10} fontSize="11" fill="var(--mut)">ZAR per tCO₂e</text>
    </svg>
  );
}

/** Slope chart for fence-line pairs. */
export function PairSlopes({ pairs }: { pairs: Record<string, any>[] }) {
  const cols = ["Degraded", "Restoring", "Intact"];
  const vals = pairs.flatMap((q) => cols.map((c) => q[c]).filter((v) => v != null)) as number[];
  if (!vals.length) return <p className="empty">No fence-line pairs for this filter.</p>;
  const W = 660, H = 260, p = { l: 50, r: 50, t: 16, b: 30 };
  const mx = Math.max(...vals) * 1.08 || 1;
  const X = (i: number) => p.l + (i * (W - p.l - p.r)) / 2;
  const Y = (v: number) => H - p.b - (v / mx) * (H - p.t - p.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Fence-line pairs">
      {[0, 1, 2, 3, 4].map((j) => (
        <g key={j}>
          <line x1={p.l} x2={W - p.r} y1={Y((mx * j) / 4)} y2={Y((mx * j) / 4)} stroke="var(--ln)" />
          <text x={p.l - 6} y={Y((mx * j) / 4) + 4} fontSize="11" fill="var(--mut)" textAnchor="end">{fmt((mx * j) / 4)}</text>
        </g>
      ))}
      {cols.map((c, i) => <text key={c} x={X(i)} y={H - 8} fontSize="12" fontWeight="600" textAnchor="middle" fill={TC[c]}>{c}</text>)}
      {pairs.map((q) => {
        const pts = cols.map((c, i) => (q[c] != null ? `${X(i)},${Y(q[c])}` : null)).filter(Boolean);
        return (
          <g key={q.id}>
            <path d={`M${pts.join("L")}`} fill="none" stroke="var(--mut)" strokeOpacity={0.4} strokeWidth={1.5} />
            {cols.map((c, i) => q[c] != null && <circle key={c} cx={X(i)} cy={Y(q[c])} r={4.5} fill={TC[c]}><title>{`${q.id} ${c}: ${fmt(q[c], 1)}`}</title></circle>)}
          </g>
        );
      })}
    </svg>
  );
}

export function SimpleLine({ labels, values, name }: { labels: string[]; values: number[]; name: string }) {
  const data = labels.map((l, i) => ({ label: l, v: values[i] }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data}>
        <XAxis dataKey="label" tick={axis} minTickGap={20} />
        <YAxis tick={axis} />
        <Tooltip {...tip} />
        <Line dataKey="v" name={name} stroke="var(--pri)" dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
