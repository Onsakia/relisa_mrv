/** Renders the field app's form (collect_form.json): 8 steps, skip logic, repeats, calculations, GPS and photos. */
import { Fragment, useMemo } from "react";
import { GeoInput, GPS_LIMIT, PhotoInput } from "./media";
import {
  Answers, baseType, choicesOf, Ctx, Geo, interpolate, isGroup, isRelevant, isRepeat, listName, MODULE_SWITCHES, Problem, Q, recalc, Step, STEPS, validate,
} from "./xform";

type Path = (string | number)[];

function getAt(obj: any, path: Path) {
  return path.reduce((o, k) => (o == null ? undefined : o[k as any]), obj);
}
function setAt(obj: Answers, path: Path, value: any): Answers {
  const out = structuredClone(obj);
  let o: any = out;
  path.slice(0, -1).forEach((k, i) => {
    if (o[k] == null) o[k] = typeof path[i + 1] === "number" ? [] : {};
    o = o[k];
  });
  const last = path[path.length - 1];
  if (value === null || value === undefined || value === "") delete o[last];
  else o[last] = value;
  return out;
}

const AUTO = ["start", "end", "today", "deviceid", "username"];
const fmtTime = (v: any) => (v ? new Date(v).toLocaleString() : "—");

type Props = { instanceId: string; data: Answers; onChange: (d: Answers) => void; problems: Problem[]; step: number; setStep: (n: number) => void };

export function SurveyForm({ instanceId, data, onChange, problems, step, setStep }: Props) {
  const calc = useMemo(() => recalc(data), [data]);
  const steps = STEPS;
  const st = steps[step];
  const off = st.module && calc[st.module] !== "yes";
  const set = (path: Path, v: any) => onChange(setAt(data, path, v));
  const stepProblems = problems.filter((p) => p.step === st.title);

  const render = (qs: Q[], scopes: Answers[], positions: number[], path: Path): JSX.Element[] =>
    qs.map((q) => {
      const ctx: Ctx = { scopes, positions };
      if (!isRelevant(q, ctx)) return <Fragment key={q.name} />;
      if (isGroup(q))
        return (
          <fieldset key={q.name} className="xgroup">
            <legend>{q.label}</legend>
            {render(q.items || [], scopes, positions, path)}
          </fieldset>
        );
      if (isRepeat(q)) {
        const arr: Answers[] = Array.isArray(getAt(calc, [...path, q.name])) ? getAt(calc, [...path, q.name]) : [];
        const noun = q.label.replace(/s$/, "");
        return (
          <section key={q.name} className="xrepeat">
            <h4>{q.label} <span className="b">{arr.length}</span></h4>
            {arr.map((inst, i) => (
              <div key={i} className="xinst">
                <div className="xinsthead">
                  <b>{noun} {i + 1}</b>
                  <button type="button" className="btn" onClick={() => {
                    if (!window.confirm(`Remove ${noun} ${i + 1}?`)) return;
                    const next = arr.filter((_, j) => j !== i);
                    set([...path, q.name], next.length ? next : null);
                  }}>Remove</button>
                </div>
                {render(q.items || [], [...scopes, inst], [...positions, i + 1], [...path, q.name, i])}
              </div>
            ))}
            <button type="button" className="btn p" onClick={() => set([...path, q.name], [...arr, {}])}>+ Add {noun}</button>
          </section>
        );
      }
      return <Field key={q.name} q={q} ctx={ctx} value={getAt(data, [...path, q.name])} calcValue={getAt(calc, [...path, q.name])}
        set={(v) => set([...path, q.name], v)} instanceId={instanceId}
        onFix={q.name === "plot_gps" ? (g) => {
          let d = setAt(data, ["plot_gps"], g);
          if (g.acc != null) d = setAt(d, ["plot_gps_accuracy"], Math.round(g.acc * 10) / 10);
          if (g.alt != null && (data.altitude_manual == null || data.altitude_manual === "")) d = setAt(d, ["altitude_manual"], Math.round(g.alt * 10) / 10);
          onChange(d);
        } : undefined} />;
    });

  return (
    <div>
      <div className="stepper">
        {steps.map((s, i) => {
          const disabled = s.module && calc[s.module] !== "yes";
          const bad = problems.some((p) => p.step === s.title);
          return (
            <button key={s.id} className={`${i === step ? "on" : ""} ${i < step ? "done" : ""} ${disabled ? "off" : ""} ${bad ? "warn" : ""}`}
              onClick={() => setStep(i)} title={disabled ? "Module switched off in Plot Photos" : undefined}>
              <span>{i + 1}</span>{s.title}
            </button>
          );
        })}
      </div>
      <p className="eyebrow">Step {step + 1} of {steps.length}</p>
      <h3 style={{ margin: "0 0 12px" }}>{st.title}</h3>
      {stepProblems.length > 0 && (
        <div className="msg err"><b>Please check:</b><ul>{stepProblems.map((p) => <li key={p.path + p.text}>{p.label} {p.text}</li>)}</ul></div>
      )}
      {off ? (
        <p className="note">This module is switched off. Turn on “{STEPS[1].items.find((q) => q.name === st.module)?.label}” in Plot Photos to fill this section.</p>
      ) : (
        <div className="f cform xform">{render(st.items, [calc], [], [])}</div>
      )}
      {st.id === "photos" && !MODULE_SWITCHES.some((m) => calc[m] === "yes") && <p className="msg err">Please select at least one data collection module.</p>}
    </div>
  );
}

function Field({ q, ctx, value, calcValue, set, instanceId, onFix }: {
  q: Q; ctx: Ctx; value: any; calcValue: any; set: (v: any) => void; instanceId: string; onFix?: (g: Geo) => void;
}) {
  const bt = baseType(q);
  const req = q.required ? " *" : "";
  const hint = q.hint ? <small>{q.hint}</small> : null;
  if (bt === "calculate") return <></>;
  if (bt === "note") {
    const txt = interpolate(q.label, ctx);
    return <p className={`note ${/^WARNING/.test(txt) ? "warn" : ""} ${/SUMMARY/.test(txt) ? "summary" : ""}`}>{txt}</p>;
  }
  if (AUTO.includes(bt))
    return (
      <label>{q.label}
        <output className="auto">{bt === "start" || bt === "end" ? fmtTime(calcValue) : calcValue || "—"}</output>
        <small>Filled in automatically</small>
      </label>
    );
  if (bt === "geopoint")
    return <div className="wide"><span className="lab">{q.label}{req}</span>{hint}<GeoInput value={value} onChange={set} onFix={onFix} /></div>;
  if (bt === "image")
    return <div className="wide"><span className="lab">{q.label}{req}</span>{hint}<PhotoInput value={value} onChange={set} instanceId={instanceId} label={q.label} /></div>;
  if (q.calculation && (bt === "integer" || bt === "decimal"))
    return <label>{q.label}<output className="auto">{calcValue ?? "—"}</output>{hint}</label>;
  if (bt === "select_one") {
    const opts = choicesOf(q);
    if (listName(q) === "yes_no" || listName(q) === "yes_no_unsure")
      return (
        <div><span className="lab">{q.label}{req}</span>
          <div className="seg" role="radiogroup" aria-label={q.label}>
            {opts.map((o) => <button type="button" key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""}
              onClick={() => set(value === o.value ? null : o.value)}>{o.label}</button>)}
          </div>{hint}</div>
      );
    return (
      <label>{q.label}{req}
        <select value={value ?? ""} onChange={(e) => set(e.target.value || null)}>
          <option value="">Select...</option>
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>{hint}
      </label>
    );
  }
  if (bt === "select_multiple") {
    const cur: string[] = Array.isArray(value) ? value : value ? String(value).split(" ") : [];
    return (
      <div className="wide"><span className="lab">{q.label}{req}</span>{hint}
        <div className="multi">
          {choicesOf(q).map((o) => (
            <label key={o.value} className="chk">
              <input type="checkbox" checked={cur.includes(o.value)}
                onChange={(e) => { const nx = e.target.checked ? [...cur, o.value] : cur.filter((x) => x !== o.value); set(nx.length ? nx : null); }} /> {o.label}
            </label>
          ))}
        </div>
      </div>
    );
  }
  if (bt === "integer" || bt === "decimal")
    return (
      <label>{q.label}{req}
        <input type="number" inputMode={bt === "integer" ? "numeric" : "decimal"} step={bt === "integer" ? 1 : "any"} value={value ?? ""}
          onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} />
        {q.name === "plot_gps_accuracy" && value != null && Number(value) >= GPS_LIMIT && <small className="errtxt">Must be below {GPS_LIMIT} m to be approved.</small>}
        {hint}
      </label>
    );
  const long = /notes|knowledge/.test(q.name);
  return (
    <label className={long ? "wide" : ""}>{q.label}{req}
      {long ? <textarea rows={3} value={value ?? ""} onChange={(e) => set(e.target.value)} />
        : <input type="text" value={value ?? ""} onChange={(e) => set(e.target.value)} />}
      {hint}
    </label>
  );
}

export function stepProblems(data: Answers, st: Step) {
  return validate(recalc(data), st);
}
