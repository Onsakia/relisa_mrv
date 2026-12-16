/**
 * Survey statistics, as in the field app's Statistics tab: summary tiles and 8 charts.
 * Each chart downloads as PNG or prints at landscape A4 (80 % width); "Export all (PDF)" prints every chart, one per page.
 */
import { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useApi } from "@/api/hooks";
import { Card, Kpis, Loading, Page } from "@/components/ui";
import { label } from "./xform";

type KV = { key: string; value: number };
type Pal = { ink: string; mut: string; grid: string; bg: string; series: string[] };
const SCREEN: Pal = { ink: "var(--ink)", mut: "var(--mut)", grid: "var(--ln)", bg: "transparent", series: ["#2e7d4f", "#d49a17", "#c2562d", "#4a90b8", "#7a4fd0", "#8c3a26", "#5aa070", "#e0a96d", "#3f6f8f", "#a34d7a"] };
const PRINT: Pal = { ...SCREEN, ink: "#14201a", mut: "#4d5b52", grid: "#d5ddd7", bg: "#ffffff" };
const W = 620;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function HBars({ data, pal, unit }: { data: { label: string; value: number }[]; pal: Pal; unit?: string }) {
  const lw = 190, row = 28, h = Math.max(60, data.length * row + 30), max = Math.max(1, ...data.map((d) => d.value));
  const x = (v: number) => lw + (v / max) * (W - lw - 60);
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" fontFamily={FONT} style={{ background: pal.bg }}>
      {data.map((d, i) => (
        <g key={d.label} transform={`translate(0 ${10 + i * row})`}>
          <text x={lw - 8} y={row / 2 + 4} textAnchor="end" fontSize="12" fill={pal.ink}>{d.label.length > 28 ? d.label.slice(0, 27) + "…" : d.label}</text>
          <rect x={lw} y={4} width={Math.max(1, x(d.value) - lw)} height={row - 8} rx="3" fill={pal.series[i % pal.series.length]} />
          <text x={x(d.value) + 6} y={row / 2 + 4} fontSize="12" fill={pal.mut}>{d.value}{unit ?? ""}</text>
        </g>
      ))}
    </svg>
  );
}

function VBars({ data, pal, xTitle, yTitle }: { data: { label: string; value: number }[]; pal: Pal; xTitle: string; yTitle: string }) {
  const h = 280, l = 48, b = 50, t = 14, max = Math.max(1, ...data.map((d) => d.value));
  const bw = (W - l - 16) / Math.max(1, data.length);
  const y = (v: number) => h - b - (v / max) * (h - b - t);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * max));
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" fontFamily={FONT} style={{ background: pal.bg }}>
      {[...new Set(ticks)].map((v) => <g key={v}><line x1={l} x2={W - 10} y1={y(v)} y2={y(v)} stroke={pal.grid} /><text x={l - 6} y={y(v) + 4} fontSize="11" textAnchor="end" fill={pal.mut}>{v}</text></g>)}
      {data.map((d, i) => (
        <g key={d.label}>
          <rect x={l + i * bw + 3} y={y(d.value)} width={bw - 6} height={h - b - y(d.value)} rx="2" fill={pal.series[0]} />
          <text x={l + i * bw + bw / 2} y={h - b + 16} fontSize="11" textAnchor="middle" fill={pal.ink}>{d.label}</text>
        </g>
      ))}
      <text x={(W + l) / 2} y={h - 8} fontSize="12" textAnchor="middle" fill={pal.mut}>{xTitle}</text>
      <text x={14} y={(h - b) / 2} fontSize="12" textAnchor="middle" fill={pal.mut} transform={`rotate(-90 14 ${(h - b) / 2})`}>{yTitle}</text>
    </svg>
  );
}

function Scatter({ data, pal }: { data: { x: number; y: number; label: string }[]; pal: Pal }) {
  const h = 300, l = 52, b = 46, t = 14, r = 16;
  const xs = data.map((d) => d.x), ys = data.map((d) => d.y);
  const x0 = 0, x1 = 100, y0 = Math.floor(Math.min(4, ...ys)), y1 = Math.ceil(Math.max(8, ...ys));
  const X = (v: number) => l + ((v - x0) / (x1 - x0)) * (W - l - r);
  const Y = (v: number) => h - b - ((v - y0) / (y1 - y0)) * (h - b - t);
  const n = data.length, mx = xs.reduce((a, c) => a + c, 0) / (n || 1), my = ys.reduce((a, c) => a + c, 0) / (n || 1);
  const sxx = xs.reduce((a, c) => a + (c - mx) ** 2, 0), sxy = data.reduce((a, d) => a + (d.x - mx) * (d.y - my), 0);
  const slope = sxx ? sxy / sxx : 0, icpt = my - slope * mx;
  const syy = ys.reduce((a, c) => a + (c - my) ** 2, 0);
  const rr = sxx && syy ? (sxy * sxy) / (sxx * syy) : null;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" fontFamily={FONT} style={{ background: pal.bg }}>
      {[0, 20, 40, 60, 80, 100].map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={t} y2={h - b} stroke={pal.grid} /><text x={X(v)} y={h - b + 16} fontSize="11" textAnchor="middle" fill={pal.mut}>{v}</text></g>)}
      {Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((v) => <g key={v}><line x1={l} x2={W - r} y1={Y(v)} y2={Y(v)} stroke={pal.grid} /><text x={l - 6} y={Y(v) + 4} fontSize="11" textAnchor="end" fill={pal.mut}>{v}</text></g>)}
      {n > 2 && <line x1={X(x0)} y1={Y(icpt + slope * x0)} x2={X(x1)} y2={Y(icpt + slope * x1)} stroke={pal.series[2]} strokeDasharray="5 4" strokeWidth="1.5" />}
      {data.map((d, i) => <circle key={i} cx={X(d.x)} cy={Y(d.y)} r="4.5" fill={pal.series[0]} fillOpacity="0.75"><title>{`${d.label}: canopy ${d.x}%, pH ${d.y}`}</title></circle>)}
      <text x={(W + l) / 2} y={h - 8} fontSize="12" textAnchor="middle" fill={pal.mut}>Canopy cover (%)</text>
      <text x={14} y={(h - b) / 2} fontSize="12" textAnchor="middle" fill={pal.mut} transform={`rotate(-90 14 ${(h - b) / 2})`}>Mean soil pH</text>
      {rr != null && <text x={W - r} y={t + 12} fontSize="12" textAnchor="end" fill={pal.mut}>{`n = ${n} plots · R² = ${rr.toFixed(2)}`}</text>}
    </svg>
  );
}

function Line({ data, pal }: { data: { label: string; value: number }[]; pal: Pal }) {
  const h = 260, l = 44, b = 46, t = 14, r = 16, max = Math.max(1, ...data.map((d) => d.value));
  const X = (i: number) => l + (data.length > 1 ? (i / (data.length - 1)) * (W - l - r) : (W - l - r) / 2);
  const Y = (v: number) => h - b - (v / max) * (h - b - t);
  const step = Math.max(1, Math.ceil(data.length / 10));
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" fontFamily={FONT} style={{ background: pal.bg }}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={l} x2={W - r} y1={Y(f * max)} y2={Y(f * max)} stroke={pal.grid} /><text x={l - 6} y={Y(f * max) + 4} fontSize="11" textAnchor="end" fill={pal.mut}>{Math.round(f * max)}</text></g>)}
      <polyline fill="none" stroke={pal.series[0]} strokeWidth="2.5" points={data.map((d, i) => `${X(i)},${Y(d.value)}`).join(" ")} />
      {data.map((d, i) => <circle key={d.label} cx={X(i)} cy={Y(d.value)} r="3.5" fill={pal.series[0]}><title>{`${d.label}: ${d.value}`}</title></circle>)}
      {data.map((d, i) => (i % step === 0 ? <text key={"t" + d.label} x={X(i)} y={h - b + 16} fontSize="11" textAnchor="middle" fill={pal.ink}>{d.label.slice(5)}</text> : null))}
      <text x={(W + l) / 2} y={h - 8} fontSize="12" textAnchor="middle" fill={pal.mut}>Date (month-day) · surveys per day</text>
    </svg>
  );
}

type Chart = { id: string; title: string; note?: string; draw: (p: Pal) => ReactElement; empty: boolean };

function charts(d: any): Chart[] {
  const lab = (list: string, xs: KV[]) => xs.map((x) => ({ label: label(list, x.key), value: x.value }));
  return [
    { id: "forest", title: "Forest Type Distribution", draw: (p) => <HBars pal={p} data={lab("forest_type_other", d.forest_type)} />, empty: !d.forest_type.length },
    { id: "dbh", title: "DBH Distribution", note: "Trees per 10 cm DBH class", draw: (p) => <VBars pal={p} data={d.dbh.map((x: KV) => ({ label: x.key, value: x.value }))} xTitle="DBH class (cm)" yTitle="Trees" />, empty: !d.dbh.some((x: KV) => x.value) },
    { id: "species", title: "Top Species Composition", note: "10 most measured tree species", draw: (p) => <HBars pal={p} data={lab("species_list_other", d.species)} />, empty: !d.species.length },
    { id: "canopy", title: "Canopy Cover vs Soil pH", note: "One point per plot; dashed line is the least-squares fit", draw: (p) => <Scatter pal={p} data={d.canopy_ph} />, empty: !d.canopy_ph.length },
    { id: "water", title: "Water Source Types", draw: (p) => <HBars pal={p} data={lab("water_source_type", d.water_source)} />, empty: !d.water_source.length },
    { id: "support", title: "Community Restoration Support", draw: (p) => <HBars pal={p} data={lab("support_level", d.support)} />, empty: !d.support.length },
    { id: "province", title: "Plots by Province", draw: (p) => <HBars pal={p} data={lab("province", d.province)} />, empty: !d.province.length },
    { id: "timeline", title: "Data Collection Timeline", draw: (p) => <Line pal={p} data={d.timeline.map((x: KV) => ({ label: x.key, value: x.value }))} />, empty: !d.timeline.length },
  ];
}

/* --- export: landscape A4 at 80 % width --- */
const A4 = { w: 297, h: 210 }; // mm
function svgFor(c: Chart) {
  return renderToStaticMarkup(c.draw(PRINT)).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
}
async function downloadPng(c: Chart) {
  const svg = svgFor(c);
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)!;
  const pxW = 2000, scale = pxW / (A4.w * 0.8), chartW = pxW, chartH = Math.round((Number(vb[2]) / Number(vb[1])) * chartW);
  const head = Math.round(10 * scale);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const cv = document.createElement("canvas");
  cv.width = chartW;
  cv.height = chartH + head + Math.round(6 * scale);
  const g = cv.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = "#14201a";
  g.font = `600 ${Math.round(5 * scale)}px system-ui, sans-serif`;
  g.fillText(c.title, 0, Math.round(6 * scale));
  g.drawImage(img, 0, head, chartW, chartH);
  g.fillStyle = "#4d5b52";
  g.font = `${Math.round(2.6 * scale)}px system-ui, sans-serif`;
  g.fillText(`ReLISA Collect · EC Carbon & Biodiversity Survey · ${new Date().toISOString().slice(0, 10)}`, 0, cv.height - Math.round(1.5 * scale));
  URL.revokeObjectURL(url);
  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png");
  a.download = `${c.title.replace(/[^A-Za-z0-9]+/g, "_")}.png`;
  a.click();
}
function printPages(pages: { title: string; note?: string; svg: string }[], heading: string, kpis?: any[]) {
  const w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups for this site to print or export.");
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
  const kp = kpis ? `<section><h1>${esc(heading)}</h1><table>${kpis.map((k) => `<tr><th>${esc(k.label)}</th><td>${k.value ?? "—"} ${esc(k.unit || "")}</td></tr>`).join("")}</table></section>` : "";
  w.document.write(`<!doctype html><html><head><title>${esc(heading)}</title><style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: system-ui, sans-serif; color: #14201a; margin: 0; }
    section { page-break-after: always; width: 80%; margin: 0 auto; padding-top: 6mm; }
    section:last-child { page-break-after: auto; }
    h1 { font-size: 18pt; margin: 0 0 6mm; } h2 { font-size: 15pt; margin: 0 0 2mm; } p { color: #4d5b52; margin: 0 0 4mm; font-size: 10pt; }
    svg { width: 100%; height: auto; } table { border-collapse: collapse; font-size: 11pt; } th { text-align: left; padding: 2mm 8mm 2mm 0; font-weight: 500; } td { font-weight: 600; }
    footer { font-size: 8pt; color: #4d5b52; margin-top: 3mm; }
  </style></head><body>${kp}${pages.map((p) => `<section><h2>${esc(p.title)}</h2>${p.note ? `<p>${esc(p.note)}</p>` : ""}${p.svg}<footer>ReLISA Collect · EC Carbon &amp; Biodiversity Survey · ${new Date().toISOString().slice(0, 10)}</footer></section>`).join("")}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}

export function Stats() {
  const q = useApi<any>("/collect/stats/");
  const d = q.data;
  const list = d ? charts(d) : [];
  return (
    <Page title="Survey statistics" intro="Survey Analytics · Eastern Cape Carbon & Biodiversity Assessment, from every synced survey in the current filter (drafts excluded). Total carbon is a quick estimate from the measured live trees (Chave et al. 2014 allometry with one wood density for all species); use the Models module for reported figures.">
      <Loading q={q} />
      {d && (
        <>
          <div className="formbar" style={{ justifyContent: "flex-end" }}>
            <button className="btn p" title="Opens the print dialog: choose “Save as PDF”" onClick={() => printPages(list.filter((c) => !c.empty).map((c) => ({ title: c.title, note: c.note, svg: svgFor(c) })), "Survey Analytics · Eastern Cape Carbon & Biodiversity Assessment", d.kpis)}>
              Export All (PDF)
            </button>
          </div>
          <Kpis items={d.kpis} />
          <div className="grid">
            {list.map((c) => (
              <Card key={c.id} title={c.title} sub={c.note}>
                {c.empty ? <p className="empty">No data yet.</p> : (
                  <>
                    {c.draw(SCREEN)}
                    <div className="formbar">
                      <button className="btn xs" onClick={() => downloadPng(c)}>Download PNG (landscape A4, 80%)</button>
                      <button className="btn xs" onClick={() => printPages([{ title: c.title, note: c.note, svg: svgFor(c) }], c.title)}>Print chart (landscape A4, 80%)</button>
                    </div>
                  </>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
