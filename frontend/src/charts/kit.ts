// @ts-nocheck
/* SVG chart kit shared by the Scoping and Expected-outputs pages. Charts are built as SVG strings
   from numbers only (labels are escaped), then rendered with dangerouslySetInnerHTML. */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v.toLocaleString("en-ZA", { minimumFractionDigits: d, maximumFractionDigits: d }) : esc(v));
export const sum = (a) => a.reduce((s, x) => s + (x || 0), 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);
export const card = (t, body, sub = "") => `<section class="card"><h3>${t}</h3>${sub ? `<p class="sub">${sub}</p>` : ""}${body}</section>`;
