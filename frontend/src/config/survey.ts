/**
 * The EC Carbon & Biodiversity Survey as it is in ReLISA Collect (relisacollect.geoenvis.org):
 * 8 sections; the module switches in "Plot photos" decide which of the module sections appear.
 * Keep this in step with the field app's form version.
 */
export type SurveyField = {
  label: string;
  type: "text" | "number" | "date" | "select" | "textarea" | "check" | "photo" | "gps" | "repeat";
  required?: boolean;
  options?: string[];
  help?: string;
};
export type SurveySection = { id: string; title: string; module?: string; fields: SurveyField[] };

const yn = ["Yes", "No"];

export const MODULE_SWITCHES: Record<string, string> = {
  "Collect biomass data?": "Biomass",
  "Collect biodiversity data?": "Biodiversity",
  "Collect soil carbon data?": "Soil carbon",
  "Collect water & hydrology data?": "Water & hydrology",
  "Collect socio-economic data?": "Socio-economic",
};

export const SURVEY: SurveySection[] = [
  { id: "site", title: "Site information", fields: [
    { label: "Date", type: "date", required: true },
    { label: "Device ID", type: "text", required: true },
    { label: "Enumerator name", type: "text", required: true },
    { label: "Province", type: "select", required: true, options: ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "North West", "Northern Cape", "Western Cape"] },
    { label: "Site/Project Name", type: "text", required: true },
    { label: "Plot ID", type: "text", required: true, help: "Unique identifier for this 50 × 50 m plot" },
    { label: "Plot Center GPS", type: "gps", required: true, help: "Stand at the exact centre of the plot" },
    { label: "GPS Point Number", type: "number" },
    { label: "Altitude (m)", type: "number" },
    { label: "GPS Accuracy (m)", type: "number", required: true, help: "Must be less than 10 m for VCS compliance" },
    { label: "Plot Radius (m)", type: "number", help: "25 m for a 50 × 50 m plot" },
    { label: "Distance from Water Point", type: "select", options: ["< 100 m", "100–500 m", "500 m–1 km", "> 1 km"] },
    { label: "Water Point Accessibility Notes", type: "textarea" },
    { label: "Distance from Settlements", type: "select", options: ["< 500 m", "500 m–2 km", "2–5 km", "> 5 km"] },
    { label: "Settlement Accessibility Notes", type: "textarea" },
  ] },
  { id: "photos", title: "Plot photos", fields: [
    { label: "PHOTO 1: NORTH", type: "photo", required: true }, { label: "PHOTO 2: EAST", type: "photo", required: true },
    { label: "PHOTO 3: SOUTH", type: "photo", required: true }, { label: "PHOTO 4: WEST", type: "photo", required: true },
    ...Object.keys(MODULE_SWITCHES).map((label) => ({ label, type: "check" as const })),
  ] },
  { id: "biomass", module: "Collect biomass data?", title: "Biomass inventory", fields: [
    { label: "Forest/Vegetation Type", type: "select", required: true, options: ["Albany thicket", "Grassland", "Savanna", "Forest", "Nama Karoo", "Fynbos"] },
    { label: "Estimated Total Trees >5cm DBH", type: "number" },
    { label: "Total Trees Counted", type: "number" },
    { label: "Tree DBH values (cm)", type: "repeat", help: "Comma separated; each must be 5–300 cm" },
  ] },
  { id: "bio", module: "Collect biodiversity data?", title: "Biodiversity", fields: [
    { label: "Transect Length (m)", type: "number" },
    { label: "Overall Habitat Condition", type: "select", options: ["Good", "Fair", "Poor", "Severely degraded"] },
    { label: "Habitat Health Notes", type: "textarea" },
    { label: "Canopy Cover (%)", type: "number" },
  ] },
  { id: "soil", module: "Collect soil carbon data?", title: "Soil samples", fields: [
    { label: "Total Samples", type: "number", required: true },
    { label: "Soil sample barcodes", type: "repeat", required: true, help: "One per depth (0–10, 10–20, 20–30 cm), e.g. RS-12001, RS-12002, RS-12003" },
  ] },
  { id: "water", module: "Collect water & hydrology data?", title: "Water & hydrology", fields: [
    { label: "Primary Water Source Type", type: "select", required: true, options: ["River", "Dam", "Wetland", "Spring", "Borehole"] },
    { label: "Water Source Name", type: "text" },
    { label: "Flow Regime", type: "select", required: true, options: ["Perennial", "Seasonal", "Ephemeral"] },
    { label: "Seasonal Water Availability", type: "select", required: true, options: ["All year", "Wet season only", "Rarely"] },
    { label: "Water pH", type: "number" }, { label: "Water Temperature (°C)", type: "number" },
    { label: "Turbidity (NTU)", type: "number" }, { label: "Electrical Conductivity (μS/cm)", type: "number" },
    { label: "Riparian Vegetation Condition", type: "select", required: true, options: ["Good", "Fair", "Poor"] },
    { label: "Stream Bank Erosion Level", type: "select", required: true, options: ["None", "Low", "Moderate", "Severe"] },
    { label: "Wetland Type (if applicable)", type: "text" }, { label: "Wetland Buffer Width (m)", type: "number" },
  ] },
  { id: "socio", module: "Collect socio-economic data?", title: "Socio-economic", fields: [
    { label: "Consent recorded (POPIA)", type: "check", required: true },
    { label: "Community Type", type: "select", required: true, options: ["Rural village", "Commercial farm", "Communal land", "Peri-urban"] },
    { label: "Estimated Households Within 5km", type: "number", required: true },
    { label: "Land Tenure Security", type: "select", required: true, options: ["Secure", "Insecure", "Contested"] },
    { label: "Current Primary Land Use", type: "select", required: true, options: ["Grazing", "Cropping", "Conservation", "Mixed"] },
    { label: "Primary Income Source", type: "select", required: true, options: ["Social grants", "Wage labour", "Livestock", "Remittances", "Crop farming"] },
    { label: "Community Support for Restoration", type: "select", required: true, options: ["High", "Medium", "Low"] },
    { label: "Willingness to Participate in Restoration", type: "select", required: true, options: ["Yes", "Maybe", "No"] },
    { label: "Traditional Leadership Involved?", type: "select", required: true, options: yn },
    { label: "Indigenous Land Management Practices Present?", type: "select", required: true, options: yn },
    { label: "Fire Risk Level", type: "select", required: true, options: ["Low", "Medium", "High"] },
  ] },
  { id: "std", title: "Standards & compliance", fields: [
    { label: "Carbon Standard(s)", type: "select", options: ["VCS / VM0047", "Gold Standard", "National (SA) only"] },
    { label: "Community Consultation Completed?", type: "select", options: yn },
    { label: "Community Name", type: "text" },
    { label: "Land Tenure Type", type: "select", options: ["Communal", "Private", "State", "Trust"] },
    { label: "Land Tenure Documentation", type: "photo" },
    { label: "Plot Overview Photo", type: "photo" },
  ] },
];
