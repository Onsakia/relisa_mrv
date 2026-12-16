import { ComponentType } from "react";
import * as A from "./analytics";
import * as Adm from "./admin";
import * as E from "./explore";
import * as C from "./collect";
import * as H from "./home";
import * as I from "./interventions";
import * as L from "./lims";
import * as M from "./models";
import * as Mo from "./monitoring";
import * as P from "./people";
import * as R from "./reporting";
import * as S from "./sites";
import * as Sc from "./scoping";

/** `${module}/${submodule}` → page component (keys match config/nav.ts). */
export const PAGES: Record<string, ComponentType> = {
  "explore/portal": E.Portal, "explore/map": E.AnalyticalMap, "explore/story": E.Story,
  ...Object.fromEntries(["carbon", "degradation", "water", "biodiversity", "livelihoods", "risk"].map((t) => [`explore/${t}`, E.ThemePage])),
  "home/overview": H.Overview, "home/blueprint": H.Blueprint, "home/tasks": H.Tasks, "home/milestones": H.Milestones, "home/alerts": H.Alerts,
  "sites/registry": S.Registry, "sites/admin": S.AdminUnits, "sites/strata": S.Strata, "sites/plots": S.Plots, "sites/pairs": S.Pairs,
  "sites/catch": S.Catchments, "sites/potential": S.Potential, "sites/layers": S.Layers,
  "collect/dashboard": C.Dashboard, "collect/surveys": C.Surveys, "collect/new": C.NewSurvey, "collect/review": C.Review, "collect/sync": C.Sync,
  "collect/photos": C.Photos, "collect/map": C.CollectMap, "collect/stats": C.Stats, "collect/records": C.Records, "collect/enum": C.Enumerators, "collect/forms": C.Forms, "collect/link": C.Integration,
  "lims/dashboard": L.Dashboard, "lims/reception": L.Reception, "lims/custody": L.Custody, "lims/batches": L.Batches, "lims/results": L.Results,
  "lims/qaqc": L.QaQc, "lims/instruments": L.Instruments, "lims/certs": L.Certificates,
  "interventions/map": I.InterventionMap, "interventions/options": I.Options, "interventions/costs": I.Costs, "interventions/additionality": I.Additionality,
  "interventions/biochar": I.Biochar, "interventions/grazing": I.Grazing, "interventions/followup": I.FollowUps,
  "monitoring/eo": Mo.EO, "monitoring/fire": Mo.Fire, "monitoring/leakage": Mo.Leakage, "monitoring/acoustics": Mo.Acoustics, "monitoring/hydro": Mo.Hydro, "monitoring/bio": Mo.Bio,
  "models/biomass": M.Biomass, "models/soc": M.Soc, "models/ghg": M.Ghg, "models/mc": M.MonteCarlo, "models/sens": M.Sensitivity,
  "models/buffer": M.Buffer, "models/params": M.Params, "models/runs": M.Runs,
  "people/wards": P.Wards, "people/jobs": P.Jobs, "people/safeguards": P.Safeguards, "people/rights": P.Rights, "people/contracts": P.Contracts,
  "people/privacy": P.Privacy, "people/livestock": P.Livestock, "people/invest": P.Invest,
  "analytics/scoping": Sc.Scoping, "analytics/outputs": Sc.Outputs,
  "analytics/explorer": A.Explorer, "analytics/provinces": A.Provinces, "analytics/fence": A.Fence, "analytics/trends": A.Trends,
  "analytics/indicators": A.Indicators, "analytics/dq": A.DataQuality, "analytics/query": A.Query,
  "reporting/reports": R.Reports, "reporting/exports": R.Exports, "reporting/compliance": R.Compliance, "reporting/public": () => <R.PublicWards />,
  "admin/users": Adm.Users, "admin/config": Adm.Config, "admin/codes": Adm.Codes, "admin/dsa": Adm.Dsa, "admin/handover": Adm.Handover, "admin/audit": Adm.Audit,
};
