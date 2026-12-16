/** Top-level modules (navigation bar) and their submodules (sidebar).
 *  `api` is the backend module name used for role access. */
export type Sub = { id: string; label: string };
export type Module = { id: string; label: string; api: string; subs: Sub[] };

export const NAV: Module[] = [
  { id: "home", label: "Home", api: "home", subs: [
    { id: "overview", label: "Overview" }, { id: "blueprint", label: "System blueprint" }, { id: "tasks", label: "My tasks" },
    { id: "milestones", label: "Milestones" }, { id: "alerts", label: "Alerts and flags" } ] },
  { id: "sites", label: "Sites", api: "sites", subs: [
    { id: "registry", label: "Site registry" }, { id: "admin", label: "Administrative units" }, { id: "strata", label: "Strata" },
    { id: "plots", label: "Plot register" }, { id: "pairs", label: "Fence-line pairs" }, { id: "catch", label: "Catchments and HRUs" },
    { id: "potential", label: "Site potential" }, { id: "layers", label: "Baseline layers" } ] },
  { id: "collect", label: "ReLISA Collect", api: "collect", subs: [
    { id: "dashboard", label: "Collection dashboard" }, { id: "new", label: "Field collection" }, { id: "map", label: "Collect map" },
    { id: "stats", label: "Survey statistics" }, { id: "records", label: "Plot records" }, { id: "surveys", label: "Surveys" },
    { id: "review", label: "Review queue" }, { id: "sync", label: "Devices and sync" }, { id: "photos", label: "Photo library" },
    { id: "enum", label: "Enumerators" }, { id: "forms", label: "Form versions" }, { id: "link", label: "Integration with field app" } ] },
  { id: "lims", label: "LIMS", api: "lims", subs: [
    { id: "dashboard", label: "Lab dashboard" }, { id: "reception", label: "Sample reception" }, { id: "custody", label: "Chain of custody" },
    { id: "batches", label: "Batches" }, { id: "results", label: "Results" }, { id: "qaqc", label: "QA/QC" },
    { id: "instruments", label: "Instruments and methods" }, { id: "certs", label: "Result reports" } ] },
  { id: "interventions", label: "Interventions", api: "interventions", subs: [
    { id: "map", label: "Intervention map" }, { id: "options", label: "Restoration options" }, { id: "costs", label: "Activity and cost log" },
    { id: "additionality", label: "Funding and additionality" }, { id: "biochar", label: "Biochar and LCA" },
    { id: "grazing", label: "Grazing camps" }, { id: "followup", label: "Follow-up schedule" } ] },
  { id: "monitoring", label: "Monitoring", api: "monitoring", subs: [
    { id: "eo", label: "Earth observation" }, { id: "fire", label: "Fire and drought alerts" }, { id: "leakage", label: "Leakage belts" },
    { id: "acoustics", label: "Acoustics" }, { id: "hydro", label: "Hydrology" }, { id: "bio", label: "Biodiversity" } ] },
  { id: "models", label: "Models", api: "modelling", subs: [
    { id: "biomass", label: "Biomass" }, { id: "soc", label: "Soil carbon and RothC" }, { id: "ghg", label: "GHG accounting" },
    { id: "mc", label: "Monte Carlo engine" }, { id: "sens", label: "Sensitivity and sampling" }, { id: "buffer", label: "Buffer pool and reversals" },
    { id: "params", label: "Input distributions" }, { id: "runs", label: "Model runs" } ] },
  { id: "people", label: "People", api: "people", subs: [
    { id: "wards", label: "Households and wards" }, { id: "jobs", label: "Jobs and labour" }, { id: "safeguards", label: "Safeguards and grievances" },
    { id: "rights", label: "Tenure and carbon rights" }, { id: "contracts", label: "Benefit-sharing contracts" },
    { id: "privacy", label: "POPIA privacy layer" }, { id: "livestock", label: "Livestock" }, { id: "invest", label: "Investment planning" } ] },
  { id: "analytics", label: "Analytics", api: "analytics", subs: [
    { id: "scoping", label: "Scoping and feasibility results" }, { id: "outputs", label: "Expected analytical outputs" },
    { id: "explorer", label: "Map explorer" }, { id: "provinces", label: "Province comparison" }, { id: "fence", label: "Fence-line contrasts" },
    { id: "trends", label: "Change and trends" }, { id: "indicators", label: "Indicator registry" }, { id: "dq", label: "Data quality" },
    { id: "query", label: "Query builder" } ] },
  { id: "explore", label: "Explore", api: "explore", subs: [
    { id: "portal", label: "Themes" }, { id: "carbon", label: "Carbon and soil" }, { id: "degradation", label: "Degradation and potential" },
    { id: "water", label: "Water and catchments" }, { id: "biodiversity", label: "Biodiversity and sound" },
    { id: "livelihoods", label: "People and livelihoods" }, { id: "risk", label: "Fire, drought and reversals" },
    { id: "map", label: "Analytical map" }, { id: "story", label: "Story" } ] },
  { id: "reporting", label: "Reporting", api: "reporting", subs: [
    { id: "reports", label: "Reports" }, { id: "exports", label: "National exports" }, { id: "compliance", label: "Compliance mapping" },
    { id: "public", label: "Public ward summaries" } ] },
  { id: "admin", label: "Admin", api: "admin", subs: [
    { id: "users", label: "Users and roles" }, { id: "config", label: "System configuration" }, { id: "codes", label: "Code lists" },
    { id: "dsa", label: "Data sharing" }, { id: "handover", label: "Institutional handover" }, { id: "audit", label: "Audit log" } ] },
];

export function canRead(can: string[] | undefined, api: string) {
  if (!can) return false;
  if (can.includes("*")) return true;
  if (api === "admin") return false;
  return can.includes(api);
}

export function canWrite(can: string[] | undefined, api: string) {
  return !!can && (can.includes("*") || can.includes(api));
}
