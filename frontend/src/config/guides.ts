/** "How to read this page" text for the Guide button. Keys are `${module}/${sub}`; others fall back to a generic guide. */
export const GUIDES: Record<string, { title: string; body: string[] }> = {
  "collect/new": {
    title: "How to collect a survey",
    body: [
      "This is the field app's own form (EC Carbon & Biodiversity Survey): the same 8 steps, questions, choice lists, skip logic and calculations.",
      "Tap New Survey. Capture GPS Location takes a fresh, high-accuracy fix (up to 15 s); stand still in the open. For the plot centre it also fills GPS Accuracy and Altitude. Accuracy must be below 10 m for the survey to be approved.",
      "Take photo opens the rear camera on a phone or tablet and the webcam on a computer; Choose file picks an existing picture. Photos are shrunk to 1600 px and stamped with position and time.",
      "Switch modules on in Plot Photos. Add trees, transects, grass samples, species and soil points with the + Add buttons; each gets its own GPS point. A soil point's Laboratory ID becomes the bag barcode in the LIMS (RS- followed by 3–8 digits).",
      "Everything is kept on this device as you type. Save Draft keeps it here; Submit Survey sends it, or keeps it as Pending until there is a connection. Sync now sends pending surveys by hand; they also go automatically when the connection returns.",
      "GPS and the camera only work when the system is opened on https:// or on localhost.",
    ],
  },
  "collect/map": {
    title: "How to use the Collect map",
    body: [
      "Points are coloured by sample category: plot centre, transect start and end, grass samples, soil points and water sources. Click a plot centre for the plot's details.",
      "Layers opens the panel: pick a base map and switch data layers on by theme. Your uploaded layers appear under the theme you chose.",
      "Upload layers accepts GeoJSON, Shapefile (.zip with .shp, .shx, .dbf, .prj), KML, GPX or CSV with latitude and longitude columns. You, or an admin, can delete a layer you uploaded.",
      "Enable Swipe Compare, pick a Left and a Right layer, then drag the slider at the bottom to move the divider.",
      "Enable GPS tracking follows your position and draws your track; the badge shows the current accuracy.",
    ],
  },
  "collect/stats": {
    title: "How to read the survey statistics",
    body: [
      "Figures cover every synced survey inside the filter bar's selection; drafts are left out.",
      "Total carbon is a quick estimate from measured live trees (Chave et al. 2014, one wood density for every species, a fixed root:shoot ratio). Use the Models module for reported carbon.",
      "Each chart downloads as a PNG or prints at landscape A4, 80 % width. Export All (PDF) opens the print dialog with every chart on its own page: choose Save as PDF.",
    ],
  },
  "collect/records": {
    title: "How to use plot records",
    body: [
      "One row per synced survey. Status is Complete when every module switched on has its data (five soil points for soil carbon), otherwise Partial. Review shows the reviewer's decision.",
      "Search and the forest-type filter narrow the list; Export CSV downloads the same rows. Click a row for the plot's details.",
    ],
  },
  "explore/map": {
    title: "How to use the analytical map",
    body: [
      "Pick a theme along the top, then a level (province to ward) and an area. You can also click the map.",
      "The left panel shows the area's headline numbers, its value under each scenario and how it ranks against every other area at the same level. The selected area keeps the theme colour; the others are grey.",
      "Scenario buttons on the map recolour it. + and − zoom, the frame button fits the selected area and ZA returns to the whole country. Switch between the terrain and plain basemaps at the bottom left.",
      "Use Share in the top bar to copy a link that opens exactly this view.",
    ],
  },
  "explore/story": {
    title: "Reading the story",
    body: ["Each chapter makes one point with one chart. Use the numbered rail or Next chapter to move on, and Explore the analytical data to check any number on the map."],
  },
  "collect/dashboard": {
    title: "Reading the collection dashboard",
    body: ["Every survey from ReLISA Collect, by sync status, enumerator, province and module. “Pending sync” is still on a device; “Sync error” needs the enumerator to re-send.", "The province and site filters at the top apply here too."],
  },
  "collect/link": {
    title: "How the field app connects",
    body: ["The platform pulls surveys from ReLISA Collect on a schedule (manage.py pull_collect) or when you press Pull now. You can also import a JSON export from the app.", "The API token lives only in the server's .env as RELISA_COLLECT_TOKEN. An approved survey is never overwritten by a later pull."],
  },
  "lims/reception": {
    title: "Scanning samples",
    body: ["Scan or type a barcode to move the sample one stage: collected → in transit → received → prepared → analysed → QA passed. Each scan adds a custody event with who and where."],
  },
  "lims/batches": {
    title: "Batches",
    body: ["A new batch takes the oldest prepared samples. Each batch needs a CRM, duplicates and a blank; it passes with CRM recovery 90–110 % and duplicate RPD of 10 % or less. Only passed batches get a certificate."],
  },
  "models/mc": {
    title: "Reading the Monte Carlo",
    body: [
      "Every input has a distribution (see Input distributions). The histogram shows the spread of possible totals.",
      "P5 and P95 bracket the 90% interval. The deduction is the uncertainty above the threshold in System configuration; the conservative estimate is what would be reported or credited.",
    ],
  },
  "sites/pairs": {
    title: "Reading fence-line pairs",
    body: ["Each line joins the degraded, restoring and intact plot of one pair, on the same soil and slope. Plots within 20 m of the fence are flagged because of edge effects."],
  },
  "monitoring/fire": {
    title: "Fire and drought alerts",
    body: ["A hotspot within 1.5 km of a site, or inside a treated polygon, raises an alert. Acknowledge it once checked; confirmed losses go to the buffer ledger as reversals. SPEI below −1 is moderate drought."],
  },
  "models/buffer": {
    title: "Buffer pool",
    body: ["Each risk rating adds 2, 5 or 9% to the share of credits held back. Reversals are paid from the pool, not cancelled from the project."],
  },
};

export function guideFor(key: string, pageTitle: string) {
  return GUIDES[key] ?? {
    title: `About: ${pageTitle}`,
    body: [
      "The filters at the top apply to this page. Click a row, plot or polygon to see its full record.",
      "Definitions and units for every indicator are in Analytics › Indicator registry.",
    ],
  };
}
