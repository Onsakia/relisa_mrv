import { useState } from "react";
import { errorText } from "@/api/client";
import { useAction, useApi, useList } from "@/api/hooks";
import { ActionButton, BarsBlock, ListTable, n } from "@/components/blocks";
import { Bands, Bars, Histogram, Lines } from "@/components/Charts";
import { DataTable } from "@/components/DataTable";
import { FormBuilder } from "@/components/FormBuilder";
import { PlotDetail } from "@/components/PlotDetail";
import { Badge, Card, fmt, Kpis, Loading, Page } from "@/components/ui";

export function Biomass() {
  return (
    <Page title="Biomass" intro="Above-ground biomass by treatment and plot. Allometry per biome: thicket canopy volume, forest DBH + wood density, savanna DBH + height, grassland clip-harvest.">
      <div className="grid">
        <Card title="Mean AGB by treatment (t DM/ha)"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "agb_t_ha" }} unit="t/ha" /></Card>
        <Card title="Mean canopy cover by treatment (%)"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "canopy_pct" }} unit="%" /></Card>
        <Card title="Plots" span2>
          <ListTable url="/sites/plots/" detail={(r) => <PlotDetail id={r.id} />} columns={[{ key: "code", label: "Plot" }, { key: "province_code", label: "Province" },
            { key: "biome_name", label: "Biome" }, { key: "treatment", label: "Treatment", badge: true }, { key: "agb_t_ha", label: "AGB t/ha", ...n(1) },
            { key: "canopy_pct", label: "Canopy %", ...n() }, { key: "tco2_ha", label: "Total tCO₂e/ha", ...n() }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Soc() {
  const [clay, setClay] = useState(25);
  const [soc, setSoc] = useState(48);
  const r = useApi<any>("/modelling/rothc/", { clay, soc }, { scoped: false });
  return (
    <Page title="Soil carbon and RothC" intro="Measured stocks on an equivalent soil mass basis, and RothC-26.3 projections under three scenarios. Validate the module against the official RothC code before reporting.">
      <div className="grid">
        <Card title="SOC 0–30 cm by treatment (tC/ha)"><BarsBlock url="/sites/plots/by_treatment/" params={{ field: "soc_t_ha" }} unit="tC/ha" /></Card>
        <Card title="Inputs">
          <div className="cols">
            <label>Clay %<input type="number" value={clay} min={1} max={80} onChange={(e) => setClay(Number(e.target.value) || 25)} /></label>
            <label>Starting SOC tC/ha<input type="number" value={soc} min={5} max={300} onChange={(e) => setSoc(Number(e.target.value) || 48)} /></label>
          </div>
          <p className="sub">Climate: generic Eastern Cape monthly means. Plant input 1.6 tC/ha/yr, rising to 2.4 under grazing management; biochar 8 tC/ha at Fperm 0.8.</p>
        </Card>
        <Card title="RothC projection (tC/ha)" span2>
          {r.data ? <Bands labels={r.data.years} series={r.data.series.map((s: any, i: number) => ({ ...s, color: ["var(--D)", "var(--R)", "var(--I)"][i] }))} /> : <Loading q={r} />}
        </Card>
      </div>
    </Page>
  );
}

export function Ghg() {
  const mc = useApi<any>("/modelling/montecarlo/", {}, { scoped: false });
  const g = useList("/modelling/ghg/", { snapshot__label: "2026 v2" }, { scoped: false });
  const r = mc.data?.result;
  return (
    <Page title="GHG accounting" intro="Removals by IPCC AFOLU category with Approach 2 (Monte Carlo) uncertainty for the national inventory.">
      {r && <Kpis items={[{ label: "P50 net removals tCO₂e/yr", value: Math.round(r.p50) }, { label: "95% interval", value: `${fmt(r.p2_5)}–${fmt(r.p97_5)}` },
        { label: "Uncertainty (95% CI half-width)", value: `±${fmt(r.halfwidth95_pct, 1)}%` }]} />}
      <div className="grid">
        <Card title="Net removals by category (tCO₂e/yr)"><Bars data={g.rows.map((x) => ({ label: `${x.code} ${x.name}`, value: -x.tco2e_yr, color: "var(--I)" }))} /></Card>
        <Card title="By IPCC category">
          <DataTable rows={g.rows.map((x) => ({ ...x, lo: x.tco2e_yr * (1 + x.uncertainty_pct / 100), hi: x.tco2e_yr * (1 - x.uncertainty_pct / 100) }))} search={false}
            columns={[{ key: "code", label: "Category" }, { key: "name", label: "Description" }, { key: "area_ha", label: "Area ha", ...n() },
              { key: "tco2e_yr", label: "tCO₂e/yr", ...n() }, { key: "lo", label: "Lower", ...n() }, { key: "hi", label: "Upper", ...n() }, { key: "uncertainty_pct", label: "±%", ...n() }]} />
        </Card>
      </div>
    </Page>
  );
}

export function MonteCarlo() {
  const cfg = useApi<any>("/governance/config/", {}, { scoped: false });
  const mc = useApi<any>("/modelling/montecarlo/", {}, { scoped: false });
  const act = useAction();
  const [nIter, setN] = useState<number | null>(null);
  const [method, setMethod] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const r = mc.data?.result;
  const ci = cfg.data?.ci_level ?? 90;
  const run = async () => {
    setErr("");
    try {
      await act.mutateAsync({ url: "/modelling/montecarlo/", data: { n: nIter ?? cfg.data?.mc_iterations, method: method ?? cfg.data?.mc_method } });
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Page title="Monte Carlo engine" intro="Every input carries a probability distribution. The engine draws them together, computes net removals each time and reports the spread, a conservative deduction and the drivers.">
      <Card title="Run settings">
        <div className="cols">
          <label>Iterations<select value={nIter ?? cfg.data?.mc_iterations ?? 10000} onChange={(e) => setN(Number(e.target.value))}>
            {[1000, 5000, 10000, 20000, 50000].map((x) => <option key={x} value={x}>{fmt(x)}</option>)}</select></label>
          <label>Sampling<select value={method ?? cfg.data?.mc_method ?? "LHS"} onChange={(e) => setMethod(e.target.value)}>
            <option value="LHS">Latin Hypercube</option><option value="random">Simple random</option></select></label>
          <button className="btn p" onClick={run} disabled={act.isPending}>{act.isPending ? "Running…" : "Run simulation"}</button>
        </div>
        {mc.data?.run && <p className="sub">Last run #{mc.data.run.id}: {fmt(r?.n)} iterations, {r?.method}, {r?.seconds}s, {String(mc.data.run.started).slice(0, 16).replace("T", " ")}.</p>}
        {err && <p className="err">{err}</p>}
      </Card>
      <div style={{ height: 16 }} />
      {!r ? <Loading q={mc} /> : (
        <>
          <Kpis items={[
            { label: "Mean tCO₂e/yr", value: Math.round(r.mean) }, { label: "P50 (median)", value: Math.round(r.p50) },
            { label: `${ci}% interval`, value: ci === 95 ? `${fmt(r.p2_5)}–${fmt(r.p97_5)}` : `${fmt(r.p5)}–${fmt(r.p95)}` },
            { label: `Uncertainty (half-width of ${ci}% CI)`, value: `±${fmt(r.uncertainty_pct, 1)}%` },
            { label: `Deduction above ${r.threshold_pct}% threshold`, value: `${fmt(r.deduction_pct, 1)}%`, bad: r.deduction_pct > 0 },
            { label: "Conservative estimate", value: Math.round(r.conservative) }]} />
          <div className="grid">
            <Card title="Distribution of net removals (tCO₂e/yr)">
              <Histogram counts={r.histogram.counts} edges={r.histogram.edges} marks={[
                { x: ci === 95 ? r.p2_5 : r.p5, label: ci === 95 ? "P2.5" : "P5", color: "var(--D)" }, { x: r.p50, label: "P50", color: "var(--ink)" },
                { x: ci === 95 ? r.p97_5 : r.p95, label: ci === 95 ? "P97.5" : "P95", color: "var(--D)" }, { x: r.deterministic, label: "Single value", color: "#4a90b8" }]} />
            </Card>
            <Card title="Percentiles">
              <table><tbody>
                {[["P2.5", r.p2_5], ["P5", r.p5], ["P25", r.p25], ["P50", r.p50], ["P75", r.p75], ["P95", r.p95], ["P97.5", r.p97_5], ["Mean", r.mean], ["SD", r.sd], ["Single-value estimate", r.deterministic]]
                  .map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{fmt(v as number)}</td></tr>)}
              </tbody></table>
            </Card>
          </div>
        </>
      )}
    </Page>
  );
}

export function Sensitivity() {
  const mc = useApi<any>("/modelling/montecarlo/", {}, { scoped: false });
  const ss = useApi<any[]>("/modelling/sample-size/", {}, { scoped: false });
  const s = mc.data?.result?.sensitivity ?? [];
  return (
    <Page title="Sensitivity and sampling" intro="Which inputs drive the uncertainty (squared rank correlation, a first-order approximation of Sobol indices), and how many plots each stratum needs for ±10% at 90% confidence.">
      <div className="grid">
        <Card title="Share of output variance (%)" sub="Red: raising this input lowers removals">
          <Bars data={s.map((x: any) => ({ label: x.label, value: x.share_pct, color: x.rho < 0 ? "var(--D)" : "var(--pri)" }))} unit="%" />
        </Card>
        <Card title="What this means">
          {s.length > 1 && <p style={{ margin: 0 }}>{s[0].label} accounts for {fmt(s[0].share_pct)}% of the spread and {s[1].label} for {fmt(s[1].share_pct)}%. More plots or lab replicates in the strata that feed these inputs will cut the uncertainty fastest.</p>}
        </Card>
        <Card title="Sample size targets" span2 sub="n = (1.645 × CV ÷ 10)²">
          <DataTable rows={ss.data ?? []} search={false} columns={[{ key: "stratum", label: "Stratum (restoring plots)" }, { key: "plots", label: "Plots now", ...n() },
            { key: "mean", label: "Mean tCO₂e/ha", ...n() }, { key: "cv_pct", label: "CV %", ...n() }, { key: "needed", label: "Plots needed", ...n() }, { key: "status", label: "Status", badge: true }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Buffer() {
  const b = useApi<any>("/modelling/buffer/", {}, { scoped: false });
  const act = useAction();
  const risk = b.data?.risk ?? {};
  const ledger = b.data?.ledger ?? [];
  return (
    <Page title="Buffer pool and reversals" intro="A share of every issuance goes into a reserve. Fires, droughts and fence breaches are reconciled against it rather than cancelling the project.">
      <Card title="Risk rating" sub={`Low = 2%, Medium = 5%, High = 9% each. Current buffer contribution: ${b.data?.buffer_pct ?? "…"}%`}>
        <div className="cols">
          {Object.entries(risk).map(([k, v]) => (
            <label key={k}>{k.charAt(0).toUpperCase() + k.slice(1)}
              <select value={String(v)} onChange={(e) => act.mutate({ url: "/modelling/buffer/", data: { risk: { [k]: e.target.value } } })}>
                {["Low", "Medium", "High"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          ))}
        </div>
      </Card>
      <div className="grid" style={{ marginTop: 16 }}>
        <Card title="Buffer balance (tCO₂e)">
          <Lines labels={ledger.map((r: any) => r.year)} series={[{ name: "Balance", values: ledger.map((r: any) => r.balance), color: "var(--pri)" },
            { name: "Reversals", values: ledger.map((r: any) => r.reversals), color: "var(--D)", dashed: true }]} />
        </Card>
        <Card title="Record a reversal or issuance">
          <FormBuilder url="/modelling/buffer-events/" submitLabel="Save event" fields={[
            { name: "year", label: "Year", type: "number", required: true, initial: 2026 },
            { name: "kind", label: "Kind", type: "select", options: ["Reversal", "Issuance"], required: true },
            { name: "tco2e", label: "tCO₂e", type: "number", required: true },
            { name: "cause", label: "Cause", placeholder: "e.g. wildfire inside IV-312" }]} />
        </Card>
        <Card title="Ledger" span2>
          <DataTable rows={ledger} search={false} columns={[{ key: "year", label: "Year" }, { key: "issuable", label: "Issuable (conservative)", ...n() },
            { key: "to_buffer", label: "To buffer", ...n() }, { key: "reversals", label: "Reversals", ...n() }, { key: "net_to_market", label: "Net to market", ...n() },
            { key: "balance", label: "Balance", ...n() }]} />
        </Card>
      </div>
    </Page>
  );
}

export function Params() {
  const q = useList("/modelling/parameters/", {}, { scoped: false });
  return (
    <Page title="Input distributions" intro="Distributions used by the Monte Carlo engine. Edit a row, then rerun the simulation.">
      <Card>
        <DataTable rows={q.rows} columns={[{ key: "key", label: "Key" }, { key: "label", label: "Parameter" }, { key: "module", label: "Source" },
          { key: "dist_label", label: "Distribution" }, { key: "a", label: "a", ...n(3) }, { key: "b", label: "b", ...n(3) }, { key: "c", label: "c", ...n(3) },
          { key: "active", label: "Active", render: (v) => <Badge v={v} /> }]}
          detail={(r) => (
            <FormBuilder url={`/modelling/parameters/${r.id}/`} method="patch" submitLabel="Save parameter" fields={[
              { name: "dist", label: "Distribution", type: "select", initial: r.dist, options: [{ value: "N", label: "Normal" }, { value: "LN", label: "Lognormal" }, { value: "T", label: "Triangular" }, { value: "U", label: "Uniform" }] },
              { name: "a", label: "a", type: "number", step: "any", initial: r.a }, { name: "b", label: "b", type: "number", step: "any", initial: r.b },
              { name: "c", label: "c (triangular max)", type: "number", step: "any", initial: r.c ?? "" }, { name: "active", label: "Active", type: "checkbox", initial: r.active }]} />
          )} detailTitle={(r) => r.label} />
      </Card>
    </Page>
  );
}

export function Runs() {
  return (
    <Page title="Model runs" intro="Runs on locked snapshots. SWAT+ and Trends.Earth run on the model server; their outputs are uploaded back.">
      <Card title="Start a run">
        <div className="cols">
          {[["biomass", "Biomass allometry"], ["rothc", "RothC"], ["montecarlo", "Monte Carlo"], ["swat", "SWAT+"], ["ldn", "Trends.Earth LDN"]].map(([k, l]) => (
            <ActionButton key={k} label={`Run ${l}`} url="/modelling/runs/start/" data={{ model: k, snapshot: "2026 v2" }} />
          ))}
        </div>
      </Card>
      <div style={{ height: 16 }} />
      <Card title="Run history">
        <ListTable url="/modelling/runs/" detail columns={[{ key: "id", label: "Run" }, { key: "model_label", label: "Model" }, { key: "snapshot_label", label: "Snapshot" },
          { key: "started", label: "Started", render: (v) => String(v).slice(0, 16).replace("T", " ") }, { key: "duration", label: "Seconds", ...n(1) },
          { key: "run_by_name", label: "By" }, { key: "status", label: "Status", badge: true }]} />
      </Card>
    </Page>
  );
}
