/**
 * The EC Carbon & Biodiversity Survey exactly as it is in ReLISA Collect (relisacollect.geoenvis.org),
 * and the XLSForm logic it needs: relevance (skip logic), calculations, constraints and labels.
 *
 * Answers are one object keyed by question name. Groups do not nest answers; repeats are arrays of objects
 * (the same shape the field app syncs, and the shape the server reads in apps/field/xform.py).
 */
import FORM_JSON from "@/config/collect_form.json";

export type Q = {
  kind?: "group" | "repeat" | "question";
  type?: string;
  name: string;
  label: string;
  hint?: string;
  required?: boolean;
  relevant?: string;
  calculation?: string;
  constraint?: string;
  appearance?: string;
  list_name?: string;
  items?: Q[];
};
export type Answers = Record<string, any>;
export type Geo = { lat: number; lng: number; alt?: number | null; acc?: number | null; at?: string };

export const FORM = (FORM_JSON as any).form as Q[];
const RAW_CHOICES = (FORM_JSON as any).choices as Record<string, (string | [string, string])[]>;
export const CHOICES: Record<string, { value: string; label: string }[]> = Object.fromEntries(
  Object.entries(RAW_CHOICES).map(([k, v]) => [k, v.map((c) => (Array.isArray(c) ? { value: c[0], label: c[1] } : { value: c, label: c }))]),
);
export const FORM_ID = "ec_carbon_biodiversity";

export const isGroup = (q: Q) => q.kind === "group";
export const isRepeat = (q: Q) => q.kind === "repeat";
export const baseType = (q: Q) => (q.type || "").split(" ")[0];
export const listName = (q: Q) => q.list_name || (q.type || "").split(" ")[1] || "";
export const choicesOf = (q: Q) => CHOICES[listName(q)] || [];

/** Label of a choice code in a list, e.g. label("forest_type_other", "savanna") → "Savanna Woodland". */
export function label(list: string, code: any): string {
  if (code == null || code === "") return "—";
  return CHOICES[list]?.find((c) => c.value === String(code))?.label ?? String(code).replace(/_/g, " ");
}

/** The 8 steps of the field app. Module steps are shown only when their switch is "yes". */
export type Step = { id: string; title: string; module?: string; items: Q[] };
export const STEPS: Step[] = (() => {
  const top = FORM;
  const idx = (n: string) => top.findIndex((q) => q.name === n);
  const g = (n: string) => top[idx(n)];
  const photos = idx("grp_plot_photos");
  const modulesEnd = idx("module_warning");
  return [
    { id: "site", title: "Site Information", items: top.slice(0, photos) },
    { id: "photos", title: "Plot Photos", items: top.slice(photos, modulesEnd + 1) },
    { id: "biomass", title: "Biomass Inventory", module: "module_biomass", items: [g("grp_biomass")] },
    { id: "biodiversity", title: "Biodiversity", module: "module_biodiversity", items: [g("grp_biodiversity")] },
    { id: "soil", title: "Soil Samples", module: "module_soil", items: [g("grp_soil")] },
    { id: "water", title: "Water & Hydrology", module: "module_water", items: [g("grp_water")] },
    { id: "socio", title: "Socio-Economic", module: "module_socioeconomic", items: [g("grp_socioeconomic")] },
    { id: "standards", title: "Standards & Compliance", items: top.slice(idx("grp_standards")) },
  ];
})();
export const MODULE_SWITCHES = ["module_biomass", "module_biodiversity", "module_soil", "module_water", "module_socioeconomic"];

/* ------------------------------------------------------------------------------------------------------------
 * Expressions: the XPath subset XLSForm uses in this form.
 * ${name}, ".", "..", numbers, 'strings', = != < <= > >= + - * div mod and or, if(), selected(), count(),
 * position(..), not(), string-length(), concat(), round(), coalesce().
 * ---------------------------------------------------------------------------------------------------------- */

/** Where an expression is evaluated: the answer objects from the root down to the current repeat instance. */
export type Ctx = { scopes: Answers[]; positions: number[]; self?: any };

type Tok = { t: "num" | "str" | "ref" | "id" | "op" | "(" | ")" | "," | "dot" | "dotdot"; v?: any };

function lex(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (s.startsWith("${", i)) { const j = s.indexOf("}", i); out.push({ t: "ref", v: s.slice(i + 2, j) }); i = j + 1; continue; }
    if (c === '"' || c === "'") { const j = s.indexOf(c, i + 1); out.push({ t: "str", v: s.slice(i + 1, j) }); i = j + 1; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] || ""))) {
      const m = /^[0-9]*\.?[0-9]+/.exec(s.slice(i))!; out.push({ t: "num", v: parseFloat(m[0]) }); i += m[0].length; continue;
    }
    if (s.startsWith("..", i)) { out.push({ t: "dotdot" }); i += 2; continue; }
    if (c === ".") { out.push({ t: "dot" }); i++; continue; }
    if (s.startsWith("!=", i) || s.startsWith("<=", i) || s.startsWith(">=", i)) { out.push({ t: "op", v: s.slice(i, i + 2) }); i += 2; continue; }
    if ("=<>+-*".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(" || c === ")" || c === ",") { out.push({ t: c as any }); i++; continue; }
    const m = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(s.slice(i));
    if (m) {
      const w = m[0];
      out.push(["and", "or", "div", "mod"].includes(w) ? { t: "op", v: w } : { t: "id", v: w });
      i += w.length; continue;
    }
    throw new Error(`Cannot read expression at "${s.slice(i)}"`);
  }
  return out;
}

const PREC: Record<string, number> = { or: 1, and: 2, "=": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, div: 6, mod: 6 };
type Node = { k: "lit"; v: any } | { k: "ref"; n: string } | { k: "dot" } | { k: "dotdot" } | { k: "bin"; op: string; a: Node; b: Node } | { k: "fn"; n: string; args: Node[] } | { k: "neg"; a: Node };

function parse(toks: Tok[]): Node {
  let p = 0;
  const peek = () => toks[p];
  const primary = (): Node => {
    const t = toks[p++];
    if (!t) throw new Error("Unexpected end of expression");
    if (t.t === "num" || t.t === "str") return { k: "lit", v: t.v };
    if (t.t === "ref") return { k: "ref", n: t.v };
    if (t.t === "dot") return { k: "dot" };
    if (t.t === "dotdot") return { k: "dotdot" };
    if (t.t === "op" && t.v === "-") return { k: "neg", a: primary() };
    if (t.t === "(") { const e = expr(0); p++; return e; }
    if (t.t === "id") {
      if (peek()?.t === "(") {
        p++;
        const args: Node[] = [];
        while (peek() && peek().t !== ")") { args.push(expr(0)); if (peek()?.t === ",") p++; }
        p++;
        return { k: "fn", n: t.v, args };
      }
      if (t.v === "true" || t.v === "false") return { k: "lit", v: t.v === "true" };
    }
    throw new Error("Cannot read expression");
  };
  const expr = (min: number): Node => {
    let a = primary();
    while (peek()?.t === "op" && PREC[peek().v] > min) {
      const op = toks[p++].v as string;
      a = { k: "bin", op, a, b: expr(PREC[op]) };
    }
    return a;
  };
  return expr(0);
}

const cache = new Map<string, Node>();
function compile(s: string): Node {
  let n = cache.get(s);
  if (!n) { n = parse(lex(s)); cache.set(s, n); }
  return n;
}

const empty = (v: any) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const asNum = (v: any) => (typeof v === "number" ? v : v === "" || v == null || typeof v === "object" ? NaN : Number(v));
const truthy = (v: any) => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 && !isNaN(v) : !empty(v));
/** Scalar form of an answer, as XPath sees it (geopoints and photos are non-empty strings, multi-selects space-joined). */
function scalar(v: any): any {
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? v.join(" ") : v;
  if (v && typeof v === "object") return "x";
  return v ?? "";
}

export function lookup(ctx: Ctx, name: string): any {
  for (let i = ctx.scopes.length - 1; i >= 0; i--) if (name in ctx.scopes[i]) return ctx.scopes[i][name];
  return "";
}

function ev(n: Node, ctx: Ctx): any {
  switch (n.k) {
    case "lit": return n.v;
    case "ref": return lookup(ctx, n.n);
    case "dot": return ctx.self ?? "";
    case "dotdot": return "";
    case "neg": return -asNum(ev(n.a, ctx));
    case "bin": {
      if (n.op === "and") return truthy(ev(n.a, ctx)) && truthy(ev(n.b, ctx));
      if (n.op === "or") return truthy(ev(n.a, ctx)) || truthy(ev(n.b, ctx));
      const a = scalar(ev(n.a, ctx)), b = scalar(ev(n.b, ctx));
      const na = asNum(a), nb = asNum(b);
      const numeric = !isNaN(na) && !isNaN(nb) && a !== "" && b !== "";
      switch (n.op) {
        case "=": return numeric ? na === nb : String(a) === String(b);
        case "!=": return numeric ? na !== nb : String(a) !== String(b);
        case "<": return numeric && na < nb;
        case "<=": return numeric && na <= nb;
        case ">": return numeric && na > nb;
        case ">=": return numeric && na >= nb;
        case "+": return na + nb;
        case "-": return na - nb;
        case "*": return na * nb;
        case "div": return na / nb;
        case "mod": return na % nb;
      }
      return "";
    }
    case "fn": {
      const A = n.args;
      switch (n.n) {
        case "if": return truthy(ev(A[0], ctx)) ? ev(A[1], ctx) : ev(A[2], ctx);
        case "selected": {
          const v = ev(A[0], ctx);
          const list = Array.isArray(v) ? v.map(String) : String(v ?? "").split(" ");
          return list.includes(String(ev(A[1], ctx)));
        }
        case "count": { const v = ev(A[0], ctx); return Array.isArray(v) ? v.length : empty(v) ? 0 : 1; }
        case "position": return ctx.positions[ctx.positions.length - 1] ?? 1;
        case "not": return !truthy(ev(A[0], ctx));
        case "string-length": return String(scalar(ev(A[0], ctx))).length;
        case "concat": return A.map((x) => String(scalar(ev(x, ctx)))).join("");
        case "round": { const v = asNum(ev(A[0], ctx)); const d = A[1] ? asNum(ev(A[1], ctx)) : 0; return Math.round(v * 10 ** d) / 10 ** d; }
        case "coalesce": { const a = ev(A[0], ctx); return empty(a) ? ev(A[1], ctx) : a; }
        case "true": return true;
        case "false": return false;
      }
      throw new Error(`Function ${n.n}() is not supported`);
    }
  }
}

export function evaluate(expr: string, ctx: Ctx): any {
  try {
    return ev(compile(expr), ctx);
  } catch {
    return "";
  }
}
export const isRelevant = (q: Q, ctx: Ctx) => !q.relevant || truthy(evaluate(q.relevant, ctx));

/** "Trees measured: ${total_trees}" → "Trees measured: 3" (choice codes shown as labels). */
export function interpolate(text: string, ctx: Ctx): string {
  return text.replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, n) => {
    const v = lookup(ctx, n);
    const q = findQuestion(n);
    if (q && listName(q) && !empty(v)) return Array.isArray(v) ? v.map((x) => label(listName(q), x)).join(", ") : label(listName(q), v);
    if (typeof v === "number") return String(Math.round(v * 100) / 100);
    return empty(v) ? "—" : String(scalar(v));
  });
}

const index = new Map<string, Q>();
(function walk(qs: Q[]) { qs.forEach((q) => { index.set(q.name, q); if (q.items) walk(q.items); }); })(FORM);
export const findQuestion = (name: string) => index.get(name);

/** Run every calculation (repeats included) so stored answers carry totals, counts and summaries. */
export function recalc(data: Answers): Answers {
  const out = structuredClone(data);
  const run = (qs: Q[], scopes: Answers[], positions: number[]) => {
    for (const q of qs) {
      if (isRepeat(q)) {
        const arr: Answers[] = Array.isArray(scopes[scopes.length - 1][q.name]) ? scopes[scopes.length - 1][q.name] : [];
        arr.forEach((inst, i) => run(q.items || [], [...scopes, inst], [...positions, i + 1]));
      } else if (isGroup(q)) run(q.items || [], scopes, positions);
      else if (baseType(q) === "calculate" || (q.calculation && empty(scopes[scopes.length - 1][q.name]))) {
        const v = evaluate(q.calculation!, { scopes, positions });
        scopes[scopes.length - 1][q.name] = typeof v === "number" && !isFinite(v) ? "" : v;
      }
    }
  };
  // twice: a later calculation may feed an earlier one (e.g. total_trees → biomass_vol)
  run(FORM, [out], []);
  run(FORM, [out], []);
  return out;
}

/** Remove answers to questions that are not relevant (as ODK does on submit). */
export function prune(data: Answers): Answers {
  const out = structuredClone(data);
  const run = (qs: Q[], scopes: Answers[], positions: number[]) => {
    const here = scopes[scopes.length - 1];
    for (const q of qs) {
      const ctx = { scopes, positions };
      if (!isRelevant(q, ctx)) {
        const drop = (x: Q) => { delete here[x.name]; if (isGroup(x)) (x.items || []).forEach(drop); };
        drop(q);
        continue;
      }
      if (isRepeat(q)) (Array.isArray(here[q.name]) ? here[q.name] : []).forEach((inst: Answers, i: number) => run(q.items || [], [...scopes, inst], [...positions, i + 1]));
      else if (isGroup(q)) run(q.items || [], scopes, positions);
    }
  };
  run(FORM, [out], []);
  for (const st of STEPS) if (st.module && out[st.module] !== "yes") st.items.forEach(function drop(x: Q) { delete out[x.name]; (x.items || []).forEach(drop); });
  return out;
}

/** ". >= 4 and . <= 10" → "must be from 4 to 10"; ". > 0" → "must be more than 0". */
function ruleText(c: string): string {
  const between = /^\.\s*>=\s*(-?[\d.]+)\s+and\s+\.\s*<=\s*(-?[\d.]+)$/.exec(c.trim());
  if (between) return `must be from ${between[1]} to ${between[2]}`;
  const one = /^\.\s*(>=|<=|>|<)\s*(-?[\d.]+)$/.exec(c.trim());
  if (one) return `must be ${{ ">=": "at least", "<=": "at most", ">": "more than", "<": "less than" }[one[1]]} ${one[2]}`;
  return `does not meet the rule ${c}`;
}

export type Problem = { step: string; path: string; label: string; text: string };
export const BARCODE = /^RS-\d{3,8}$/;

/** Required answers, constraints and the platform's own checks, for one step or the whole survey. */
export function validate(data: Answers, only?: Step): Problem[] {
  const probs: Problem[] = [];
  const steps = (only ? [only] : STEPS).filter((s) => !s.module || data[s.module] === "yes");
  for (const st of steps) {
    const run = (qs: Q[], scopes: Answers[], positions: number[], path: string) => {
      const here = scopes[scopes.length - 1];
      for (const q of qs) {
        const ctx: Ctx = { scopes, positions };
        if (!isRelevant(q, ctx)) continue;
        if (isRepeat(q)) {
          (Array.isArray(here[q.name]) ? here[q.name] : []).forEach((inst: Answers, i: number) =>
            run(q.items || [], [...scopes, inst], [...positions, i + 1], `${path}${q.label} ${i + 1} › `));
          continue;
        }
        if (isGroup(q)) { run(q.items || [], scopes, positions, path); continue; }
        const v = here[q.name];
        const bt = baseType(q);
        if (["note", "calculate", "start", "end", "today", "deviceid", "username"].includes(bt)) continue;
        const add = (text: string) => probs.push({ step: st.title, path: `${path}${q.name}`, label: `${path}${q.label}`, text });
        if (q.required && empty(v)) { add("is required"); continue; }
        if (!empty(v) && q.constraint && !truthy(evaluate(q.constraint, { ...ctx, self: v }))) add(ruleText(q.constraint));
        if (q.name === "lab_id" && !empty(v) && !BARCODE.test(String(v).toUpperCase())) add("must be RS- followed by 3–8 digits, e.g. RS-2026 (it becomes the bag barcode in the LIMS)");
        if (q.name === "dbh" && !empty(v) && !(Number(v) >= 5 && Number(v) <= 300)) add("must be between 5 and 300 cm");
        if (q.name === "canopy_cover" && !empty(v) && !(Number(v) >= 0 && Number(v) <= 100)) add("must be 0–100 %");
      }
    };
    run(st.items, [data], [], "");
  }
  if (!only && !MODULE_SWITCHES.some((m) => data[m] === "yes")) probs.push({ step: "Plot Photos", path: "module_biomass", label: "Modules", text: "select at least one data collection module" });
  if (!only || only.id === "site") {
    if (empty(data.plot_id)) probs.push({ step: "Site Information", path: "plot_id", label: "Plot ID", text: "is needed to match the survey to its plot" });
  }
  return probs;
}

/** Every photo value in the answers with its path: [["tree_measurement[2].tree_photo_1", "local:abc"], …]. */
export function photoPaths(data: Answers, prefix = ""): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(data)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string" && v.startsWith("local:")) out.push([p, v]);
    else if (Array.isArray(v)) v.forEach((r, i) => r && typeof r === "object" && out.push(...photoPaths(r, `${p}[${i + 1}]`)));
  }
  return out;
}

export function deviceId(): string {
  try {
    let id = localStorage.getItem("relisa-device-id");
    if (!id) {
      id = "web-" + Math.random().toString(36).slice(2, 8);
      localStorage.setItem("relisa-device-id", id);
    }
    return id;
  } catch {
    return "web";
  }
}

export function newInstanceId() {
  return "uuid:" + (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
}
