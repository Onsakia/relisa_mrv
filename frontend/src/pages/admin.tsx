import { useState } from "react";
import { errorText } from "@/api/client";
import { useAction, useApi, useList } from "@/api/hooks";
import { ListTable, n } from "@/components/blocks";
import { Bars } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { FormBuilder } from "@/components/FormBuilder";
import { Badge, Card, fmt, Kpis, Page } from "@/components/ui";

const ROLES = ["ADMIN", "ANALYST", "ENUMERATOR", "LAB", "VIEWER", "PUBLIC"];

function RoleSelect({ row }: { row: any }) {
  const act = useAction();
  return (
    <select aria-label={`Role for ${row.username}`} value={row.role} disabled={act.isPending}
      onChange={(e) => act.mutate({ url: `/accounts/users/${row.id}/`, method: "patch", data: { role: e.target.value } })}>
      {ROLES.map((r) => <option key={r}>{r}</option>)}
    </select>
  );
}

export function Users() {
  const provs = useList("/geo/provinces/", {}, { scoped: false });
  return (
    <Page title="Users and roles" intro="Who can see and change what. A province scope limits every list to that province.">
      <div className="grid">
        <Card title="Users" span2>
          <ListTable url="/accounts/users/" columns={[{ key: "username", label: "User" }, { key: "first_name", label: "First name" }, { key: "organisation", label: "Organisation" },
            { key: "scope_province_code", label: "Scope", render: (v) => v || "National" }, { key: "is_active", label: "Active", render: (v) => <Badge v={v} /> }]}
            actions={(r) => <RoleSelect row={r} />} />
        </Card>
        <Card title="Add a user" span2>
          <FormBuilder url="/accounts/users/" submitLabel="Add user" fields={[
            { name: "username", label: "Username", required: true }, { name: "first_name", label: "First name" }, { name: "email", label: "Email" },
            { name: "role", label: "Role", type: "select", required: true, options: ROLES },
            { name: "scope_province", label: "Province scope", type: "select", options: provs.rows.map((p) => ({ value: p.id, label: p.name })) },
            { name: "password", label: "Temporary password", required: true, help: "At least 8 characters; ask them to change it" }]}
            transform={(v) => ({ ...v, scope_province: v.scope_province ? Number(v.scope_province) : null })} />
        </Card>
      </div>
    </Page>
  );
}

export function Config() {
  const q = useApi<any>("/governance/config/", {}, { scoped: false });
  const act = useAction();
  const [msg, setMsg] = useState("");
  if (!q.data) return null;
  const c = q.data;
  const save = async (patch: Record<string, any>) => {
    try {
      await act.mutateAsync({ url: "/governance/config/", method: "patch", data: patch });
      setMsg("Saved.");
    } catch (e) {
      setMsg(errorText(e));
    }
  };
  const num = (k: string, label: string, step = 1) => (
    <label key={k}>{label}<input type="number" step={step} defaultValue={c[k]} onBlur={(e) => Number(e.target.value) !== c[k] && save({ [k]: Number(e.target.value) })} /></label>
  );
  return (
    <Page title="System configuration" intro="Settings used across analytics, models, public views and exports. Only admins can change them.">
      <Card>
        <div className="cols">
          <label>Confidence interval<select value={c.ci_level} onChange={(e) => save({ ci_level: Number(e.target.value) })}><option value={90}>90%</option><option value={95}>95%</option></select></label>
          {num("min_group_size", "Minimum group size")}
          {num("uncertainty_threshold_pct", "Deduction threshold %", 0.5)}
          {num("mc_iterations", "Monte Carlo iterations", 1000)}
          <label>Sampling<select value={c.mc_method} onChange={(e) => save({ mc_method: e.target.value })}><option value="LHS">Latin Hypercube</option><option value="random">Simple random</option></select></label>
          {num("carbon_price_zar", "Carbon price ZAR/t")}
          {num("water_value_zar_m3", "Water value ZAR/m³", 0.1)}
          {num("discount_rate_pct", "Discount rate %", 0.5)}
          {num("labour_zar_per_day", "Labour ZAR/day")}
          {num("equipment_zar_per_hour", "Equipment ZAR/hour")}
          <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={c.blur_threatened} onChange={(e) => save({ blur_threatened: e.target.checked })} style={{ width: 20, height: 20, minHeight: 0 }} />
            Withhold threatened species locations
          </label>
        </div>
        {msg && <p className="sub">{msg}</p>}
      </Card>
    </Page>
  );
}

export function Codes() {
  const q = useList("/governance/codelists/", {}, { scoped: false });
  const [sel, setSel] = useState<number | null>(null);
  const list = q.rows.find((l) => l.id === sel) ?? q.rows[0];
  return (
    <Page title="Code lists" intro="Choice lists shared by forms, analytics and exports.">
      <div className="tabs">{q.rows.map((l) => <button key={l.id} className={l.id === list?.id ? "on" : ""} onClick={() => setSel(l.id)}>{l.name}</button>)}</div>
      {list && (
        <div className="grid">
          <Card title={list.name}><div className="lst">{list.values.map((v: any) => <div key={v.id} className="li"><b>{v.value}</b><Badge v={v.active ? "Active" : "Removed"} /></div>)}</div></Card>
          <Card title="Add a value">
            <FormBuilder url="/governance/codevalues/" submitLabel="Add value" fields={[{ name: "value", label: `New value for ${list.name}`, required: true }]}
              transform={(v) => ({ ...v, code_list: list.id, order: list.values.length })} />
          </Card>
        </div>
      )}
    </Page>
  );
}

export function Dsa() {
  return (
    <Page title="Data sharing" intro="Agreements that control what leaves the platform.">
      <Card>
        <ListTable url="/governance/dsa/" search={false} columns={[{ key: "party", label: "Party" }, { key: "scope", label: "Scope" }, { key: "starts", label: "From" },
          { key: "ends", label: "To" }, { key: "status", label: "Status", badge: true }]} />
      </Card>
    </Page>
  );
}

export function Handover() {
  const q = useList("/governance/handover/", {}, { scoped: false });
  return (
    <Page title="Institutional handover" intro="Who will own, host and maintain each part once project funding ends. Everything is open source, so it can move without licence costs.">
      <Kpis items={[{ label: "Components", value: q.rows.length }, { label: "Hosting and upkeep per year", value: `R ${fmt(q.rows.reduce((s, r) => s + r.annual_cost_zar, 0))}`, note: "placeholder" },
        { label: "Owners confirmed", value: `${q.rows.filter((r) => !String(r.owner).includes("confirm")).length} / ${q.rows.length}` }]} />
      <div className="grid">
        <Card title="Annual cost by component"><Bars data={q.rows.map((r) => ({ label: r.component, value: r.annual_cost_zar }))} unit="ZAR" /></Card>
        <Card title="Components">
          <DataTable rows={q.rows} search={false} columns={[{ key: "component", label: "Component" }, { key: "owner", label: "Owner" }, { key: "stack", label: "Stack" },
            { key: "service_level", label: "Service level" }, { key: "annual_cost_zar", label: "ZAR/yr", ...n() }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Audit() {
  return (
    <Page title="Audit log" intro="Every change made through the API, with who made it and when.">
      <Card>
        <ListTable url="/governance/audit/" pageSize={20} columns={[{ key: "at", label: "Time", render: (v) => String(v).slice(0, 19).replace("T", " ") },
          { key: "username", label: "User" }, { key: "method", label: "Method" }, { key: "path", label: "Path" }, { key: "status", label: "Status", ...n() }]} />
      </Card>
    </Page>
  );
}
