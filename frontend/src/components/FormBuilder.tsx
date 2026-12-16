import { FormEvent, useState } from "react";
import { errorText } from "@/api/client";
import { useAction } from "@/api/hooks";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "select" | "checkbox" | "textarea";
  options?: (string | { value: string | number; label: string })[];
  required?: boolean;
  min?: number;
  max?: number;
  step?: string;
  placeholder?: string;
  help?: string;
  full?: boolean;
  initial?: any;
};

type Props = {
  fields: Field[];
  url: string;
  method?: "post" | "patch";
  submitLabel?: string;
  /** client-side rules; return a message to block the submit */
  validate?: (v: Record<string, any>) => string | null;
  /** reshape values before sending */
  transform?: (v: Record<string, any>) => any;
  onDone?: (res: any) => string | void;
};

export function FormBuilder({ fields, url, method = "post", submitLabel = "Save", validate, transform, onDone }: Props) {
  const init = () => Object.fromEntries(fields.map((f) => [f.name, f.initial ?? (f.type === "checkbox" ? false : "")]));
  const [v, setV] = useState<Record<string, any>>(init);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const act = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing = fields.filter((f) => f.required && f.type !== "checkbox" && String(v[f.name] ?? "").trim() === "");
    if (missing.length) return setMsg({ ok: false, text: "Please fill in: " + missing.map((f) => f.label).join(", ") });
    const problem = validate?.(v);
    if (problem) return setMsg({ ok: false, text: problem });
    const data = Object.fromEntries(
      Object.entries(v).map(([k, val]) => {
        const f = fields.find((x) => x.name === k);
        return [k, f?.type === "number" && val !== "" ? Number(val) : val === "" ? null : val];
      }),
    );
    try {
      let payload = transform ? transform(data) : data;
      let target = url;
      if (payload && typeof payload.__url === "string") {
        const { __url, ...rest } = payload;
        target = __url;
        payload = rest;
      }
      const res = await act.mutateAsync({ url: target, method, data: payload });
      setMsg({ ok: true, text: (onDone?.(res) as string) || "Saved." });
      setV(init());
    } catch (err) {
      setMsg({ ok: false, text: errorText(err) });
    }
  };

  return (
    <form className="f" onSubmit={submit} noValidate>
      {fields.map((f) => {
        const id = `f-${url}-${f.name}`.replace(/[^\w-]/g, "_");
        const common = { id, name: f.name, required: f.required };
        const val = v[f.name];
        const set = (x: any) => setV((s) => ({ ...s, [f.name]: x }));
        return (
          <label key={f.name} htmlFor={id} className={f.full ? "full" : ""}>
            {f.label}
            {f.required ? " *" : ""}
            {f.type === "select" ? (
              <select {...common} value={val} onChange={(e) => set(e.target.value)}>
                <option value="">Select…</option>
                {f.options?.map((o) => {
                  const [ov, ol] = typeof o === "string" ? [o, o] : [o.value, o.label];
                  return <option key={String(ov)} value={ov}>{ol}</option>;
                })}
              </select>
            ) : f.type === "checkbox" ? (
              <input {...common} type="checkbox" checked={!!val} onChange={(e) => set(e.target.checked)} style={{ width: 20, height: 20, minHeight: 0 }} />
            ) : f.type === "textarea" ? (
              <textarea {...common} rows={2} value={val} placeholder={f.placeholder} onChange={(e) => set(e.target.value)} />
            ) : (
              <input {...common} type={f.type || "text"} value={val} min={f.min} max={f.max} step={f.step}
                placeholder={f.placeholder} onChange={(e) => set(e.target.value)} />
            )}
            {f.help && <small>{f.help}</small>}
          </label>
        );
      })}
      <div className="full">
        <button className="btn p" type="submit" disabled={act.isPending}>{act.isPending ? "Saving…" : submitLabel}</button>
      </div>
      {msg && <p className={`full ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
    </form>
  );
}
