import { useMemo } from "react";
import { useApi } from "@/api/hooks";
import { outputsHTML } from "@/charts/outputs";
import { scopingHTML } from "@/charts/scoping";
import { Loading, Page } from "@/components/ui";

/** Analytics › Scoping and feasibility results: capture quality, module results, standard readiness, feasibility. */
export function Scoping() {
  const q = useApi<any>("/analytics/scoping/");
  const html = useMemo(() => (q.data ? scopingHTML(q.data) : ""), [q.data]);
  return (
    <Page title="Scoping and feasibility results" intro="Expected analytical results for the scoping and feasibility assessments: digital capture quality, module results and carbon standard readiness. The filters at the top apply.">
      <p className="dummy">Plot, sample and survey figures come from the database; DBH lists, diversity indices, costs and standard readiness are placeholder values.</p>
      <Loading q={q} />
      {q.data && (q.data.plots.length ? <div className="charts" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="empty">No plots for this filter.</p>)}
    </Page>
  );
}

/** Analytics › Expected analytical outputs: the ReLISA submission deck as sketch charts. */
export function Outputs() {
  const html = useMemo(() => outputsHTML(), []);
  return (
    <Page title="Expected analytical outputs" intro="The analyses planned for the ReLISA submission: degradation gradients, landform effects, monitoring stability, uncertainty and investment suitability.">
      <div className="charts" dangerouslySetInnerHTML={{ __html: html }} />
    </Page>
  );
}
