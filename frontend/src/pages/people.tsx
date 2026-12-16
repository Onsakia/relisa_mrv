import { useState } from "react";
import { useAction, useApi, useList } from "@/api/hooks";
import { ActionButton, ListTable, n } from "@/components/blocks";
import { Bars, Histogram, Lines, Macc, Stack } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { FormBuilder } from "@/components/FormBuilder";
import { Card, fmt, Kpis, Page } from "@/components/ui";

export function Wards() {
  const cfg = useApi<any>("/governance/config/", {}, { scoped: false });
  const q = useList("/people/ward-summaries/");
  const shown = q.rows.filter((r) => !r.suppressed);
  return (
    <Page title="Households and wards" intro={`Household survey results summarised by ward. Wards with fewer than ${cfg.data?.min_group_size ?? 5} households are suppressed.`}>
      <Kpis items={[{ label: "Households surveyed", value: q.rows.reduce((s, r) => s + r.households, 0) },
        { label: "Wards covered", value: q.rows.filter((r) => r.households > 0).length }, { label: "Suppressed wards", value: q.rows.length - shown.length }]} />
      <div className="grid">
        <Card title="Support for restoration (%)"><Bars data={shown.slice(0, 15).map((r) => ({ label: r.ward_name, value: r.support_pct }))} unit="%" /></Card>
        <Card title="Willing to take part (%)"><Bars data={shown.slice(0, 15).map((r) => ({ label: r.ward_name, value: r.willing_pct }))} unit="%" /></Card>
        <Card title="By ward" span2>
          <DataTable rows={q.rows} columns={[{ key: "ward_name", label: "Ward" }, { key: "province_code", label: "Province" }, { key: "households", label: "Households", ...n() },
            { key: "mean_size", label: "Mean size", ...n(1) }, { key: "main_income", label: "Main income" }, { key: "support_pct", label: "Support %", ...n() },
            { key: "willing_pct", label: "Willing %", ...n() }, { key: "suppressed", label: "", render: (v) => (v ? <span className="b mut">Suppressed</span> : "") }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Jobs() {
  const q = useApi<any>("/people/jobs/monthly/");
  return (
    <Page title="Jobs and labour" intro="Restoration workers by month, gender and youth.">
      <Card title="Workers per month">
        <Lines labels={q.data?.labels ?? []} series={(q.data?.series ?? []).map((s: any, i: number) => ({ ...s, color: ["var(--I)", "var(--R)", "#4a90b8"][i], dashed: i === 2 }))} />
      </Card>
    </Page>
  );
}

export function Safeguards() {
  const sites = useList("/sites/sites/");
  return (
    <Page title="Safeguards and grievances" intro="Grievance log by site.">
      <div className="grid">
        <Card title="Grievances" span2>
          <ListTable url="/people/grievances/" columns={[{ key: "site_code", label: "Site" }, { key: "date", label: "Date" }, { key: "topic", label: "Topic" }, { key: "status", label: "Status", badge: true }]}
            actions={(r) => (r.status === "Resolved" ? <>—</> : <ActionButton label="Resolve" url={`/people/grievances/${r.id}/resolve/`} />)} />
        </Card>
        <Card title="Log a grievance" span2>
          <FormBuilder url="/people/grievances/" submitLabel="Log grievance" fields={[
            { name: "site", label: "Site", type: "select", required: true, options: sites.rows.map((s) => ({ value: s.id, label: `${s.code} ${s.name}` })) },
            { name: "topic", label: "Topic", required: true, full: true }]} transform={(v) => ({ ...v, site: Number(v.site) })} />
        </Card>
      </div>
    </Page>
  );
}

export function Rights() {
  const q = useList("/people/rights/");
  return (
    <Page title="Tenure and carbon rights" intro="Who holds the rights to carbon, water and biodiversity outcomes on each site. Credits are not issued for a site until both the rights agreement and FPIC are signed.">
      <Kpis items={[{ label: "Rights agreements signed", value: `${q.rows.filter((r) => r.status === "Signed").length} / ${q.rows.length}` },
        { label: "Blocked from issuance", value: q.rows.filter((r) => r.issuance_blocked).length, bad: true }]} />
      <Card>
        <DataTable rows={q.rows} detail columns={[{ key: "site_code", label: "Site" }, { key: "site_name", label: "Name" }, { key: "tenure", label: "Tenure" },
          { key: "rights_holder", label: "Rights holder" }, { key: "status", label: "Carbon rights", badge: true }, { key: "fpic_status", label: "FPIC", badge: true },
          { key: "issuance_blocked", label: "Issuance", render: (v) => <span className={`b ${v ? "bad" : "ok"}`}>{v ? "Blocked" : "Allowed"}</span> }]} />
      </Card>
    </Page>
  );
}

export function Contracts() {
  const q = useList("/people/contracts/");
  const [sel, setSel] = useState<number | null>(null);
  const [credits, setCredits] = useState(1000);
  const id = sel ?? q.rows[0]?.id;
  const d = useApi<any>(id ? `/people/contracts/${id}/disburse/` : null, { credits }, { scoped: false });
  return (
    <Page title="Benefit-sharing contracts" intro="How revenue from each site is split, and what each party would receive after the buffer.">
      <div className="grid">
        <Card title="Splits by contract (%)">
          <Stack data={q.rows.map((r) => ({ label: r.site_name, com: r.community_pct, land: r.landholder_pct, impl: r.implementer_pct, adm: r.admin_pct }))}
            keys={[{ key: "com", name: "Community", color: "var(--I)" }, { key: "land", name: "Landholder", color: "var(--R)" }, { key: "impl", name: "Implementer", color: "#4a90b8" }, { key: "adm", name: "Admin and reserve", color: "#9aa79c" }]} />
        </Card>
        <Card title="Disbursement calculator">
          <div className="cols">
            <label>Contract<select value={id ?? ""} onChange={(e) => setSel(Number(e.target.value))}>{q.rows.map((r) => <option key={r.id} value={r.id}>{r.site_name}</option>)}</select></label>
            <label>Credits sold (tCO₂e)<input type="number" min={0} value={credits} onChange={(e) => setCredits(Math.max(0, Number(e.target.value) || 0))} /></label>
          </div>
          {d.data && (
            <>
              <p className="sub">At R{fmt(d.data.price)}/tCO₂e after the {d.data.buffer_pct}% buffer: net R {fmt(d.data.net_revenue)}</p>
              <Bars data={[{ label: "Community", value: d.data.community, color: "var(--I)" }, { label: "Landholder", value: d.data.landholder, color: "var(--R)" },
                { label: "Implementer", value: d.data.implementer, color: "#4a90b8" }, { label: "Admin and reserve", value: d.data.admin_reserve, color: "#9aa79c" }]} unit="ZAR" />
            </>
          )}
        </Card>
        <Card title="Payments" span2>
          <ListTable url="/people/payments/" columns={[{ key: "date", label: "Date" }, { key: "ward_name", label: "Ward" }, { key: "recipient", label: "Recipient" },
            { key: "type", label: "Type" }, { key: "amount_zar", label: "ZAR", ...n() }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Privacy() {
  const pii = useList("/people/pii/", {}, { scoped: false });
  const act = useAction();
  const [res, setRes] = useState<any>(null);
  return (
    <Page title="POPIA privacy layer" intro="Personal information is classified, minimised and anonymised before any record leaves the project tier.">
      <div className="grid">
        <Card title="Access tiers">
          <div className="lst">
            {[["Project tier", "Admins and analysts: identifiable records in their scope; every write logged"], ["Partner tier", "Viewers: aggregates and hashed identifiers only"],
              ["National tier", "Exports aggregated to ward and above; small groups suppressed"], ["Public tier", "Ward summaries only; threatened species locations withheld"]]
              .map(([a, b]) => <div key={a} className="li"><div><b>{a}</b><p>{b}</p></div></div>)}
          </div>
        </Card>
        <Card title="Anonymisation check" sub="Checks every ward group against the minimum size before export.">
          <button className="btn p" disabled={act.isPending} onClick={async () => setRes(await act.mutateAsync({ url: "/people/privacy-check/", data: {} }))}>Run check</button>
          {res && <p className={res.suppressed ? "err" : "ok"}>{res.checked} ward groups checked. {res.suppressed ? `${res.suppressed} below ${res.min_n} households will be suppressed: ${res.wards.slice(0, 6).join(", ")}${res.wards.length > 6 ? "…" : ""}` : "All groups pass."}</p>}
        </Card>
        <Card title="Personal information register" span2>
          <DataTable rows={pii.rows} search={false} columns={[{ key: "field", label: "Field" }, { key: "form", label: "Form" }, { key: "classification", label: "Classification" },
            { key: "treatment", label: "Treatment" }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Livestock() {
  const q = useList("/people/livestock/");
  return (
    <Page title="Livestock" intro="Stocking against carrying capacity by ward. Above 1.0 means overstocked.">
      <div className="grid">
        <Card title="Stocking ratio"><Bars data={q.rows.slice(0, 18).map((r) => ({ label: r.ward_name, value: r.stocking_ratio, color: r.stocking_ratio > 1 ? "var(--D)" : "var(--I)" }))} /></Card>
        <Card title="By ward">
          <DataTable rows={q.rows} columns={[{ key: "ward_name", label: "Ward" }, { key: "province_code", label: "Province" }, { key: "lsu", label: "LSU", ...n() },
            { key: "capacity_lsu", label: "Capacity", ...n() }, { key: "stocking_ratio", label: "Ratio", ...n(2) }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Invest() {
  const cfg = useApi<any>("/governance/config/", {}, { scoped: false });
  const [p, setP] = useState<{ price?: number; water?: number; discount?: number; option?: string }>({});
  const params = { price: p.price ?? cfg.data?.carbon_price_zar, water: p.water ?? cfg.data?.water_value_zar_m3, discount: p.discount ?? cfg.data?.discount_rate_pct, option: p.option };
  const e = useApi<any>(cfg.data ? "/modelling/economics/" : null, params, { scoped: false });
  const v = e.data?.var;
  return (
    <Page title="Investment planning" intro="Per-hectare economics over 20 years. Change prices and the discount rate; NPV, IRR, the cost curve and value-at-risk update. Unit costs are placeholders.">
      <Card title="Assumptions">
        <div className="cols">
          <label>Carbon price (ZAR/tCO₂e)<input type="number" min={0} value={params.price ?? ""} onChange={(x) => setP({ ...p, price: Number(x.target.value) })} /></label>
          <label>Water value (ZAR/m³)<input type="number" min={0} step={0.1} value={params.water ?? ""} onChange={(x) => setP({ ...p, water: Number(x.target.value) })} /></label>
          <label>Discount rate (%)<input type="number" min={0} max={30} step={0.5} value={params.discount ?? ""} onChange={(x) => setP({ ...p, discount: Number(x.target.value) })} /></label>
          <label>Value-at-risk option<select value={p.option ?? v?.option ?? ""} onChange={(x) => setP({ ...p, option: x.target.value })}>
            {(e.data?.options ?? []).map((o: any) => <option key={o.code} value={o.code}>{o.name}</option>)}</select></label>
        </div>
      </Card>
      <div className="grid" style={{ marginTop: 16 }}>
        <Card title="Marginal abatement cost curve"><Macc rows={e.data?.macc ?? []} /></Card>
        <Card title="Value at risk" sub="2,000 draws: carbon price lognormal (±35%), costs triangular (−15% to +40%)">
          {v && <Kpis items={[{ label: "Chance NPV > 0", value: `${fmt(v.p_npv_positive_pct)}%` }, { label: "NPV P5", value: `R ${fmt(v.npv_p5)}` }, { label: "NPV P50", value: `R ${fmt(v.npv_p50)}` }]} />}
          {v && <Histogram counts={v.histogram.counts} edges={v.histogram.edges} color="#4a90b8" marks={[{ x: 0, label: "break-even", color: "var(--D)" }]} height={200} />}
        </Card>
        <Card title="Option economics per hectare" span2>
          <DataTable rows={(e.data?.options ?? []).map((o: any) => ({ ...o, id: o.code }))} search={false} columns={[{ key: "code", label: "Code" }, { key: "name", label: "Option" },
            { key: "pv_cost", label: "PV cost ZAR", ...n() }, { key: "npv", label: "NPV ZAR", ...n(), render: (x) => <span style={{ color: x < 0 ? "var(--bad)" : "var(--I)" }}>{fmt(x)}</span> },
            { key: "irr_pct", label: "IRR %", ...n(1) }, { key: "cost_per_tco2e", label: "ZAR/tCO₂e", ...n() }, { key: "potential_tco2e_yr", label: "Potential tCO₂e/yr", ...n() }]} />
        </Card>
      </div>
    </Page>
  );
}
