"""Explore layer: themes, per-unit values at any admin level, and a unit summary
(KPIs, scenarios, ranking) for the analytical map.

Indicators come from three places:
* plot measures (mean over plots in the unit),
* ward attributes (potential_score, degraded_pct: mean over wards in the unit),
* counts and sums from other tables (jobs_fte from ward survey summaries,
  fire_alerts from fire hotspots).

Scenario multipliers are placeholders until SWAT+, RothC and LDN scenario
runs are wired into ModelRun outputs; they are returned with the theme so the
frontend never hard-codes them.
"""
import json

from django.db.models import Avg, Count, Q, Sum
from rest_framework.response import Response

from apps.common.viewsets import module_api
from apps.geo.models import District, LocalMunicipality, Province, Ward
from apps.governance.models import SystemConfig
from apps.monitoring.models import FireHotspot
from apps.people.models import WardSurveySummary
from apps.sites.models import Plot

LEVELS = {
    "prov": (Province, "code"),
    "dist": (District, "name"),
    "lm": (LocalMunicipality, "name"),
    "ward": (Ward, "code"),
}
# Path from a model holding SpatialTagged FKs to the unit at each level.
TAG_FK = {"prov": "province_id", "dist": "district_id", "lm": "local_municipality_id", "ward": "ward_id"}
# Path from Ward to the unit at each level.
WARD_FK = {"prov": "local_municipality__district__province_id", "dist": "local_municipality__district_id",
           "lm": "local_municipality_id", "ward": "id"}
WARD_PREFIX = {"prov": "local_municipality__district__province", "dist": "local_municipality__district",
               "lm": "local_municipality", "ward": ""}

PLOT_MEASURES = {"tco2_ha", "soc_t_ha", "agb_t_ha", "bare_pct", "richness", "aci", "infiltration_mm_h", "canopy_pct"}

THEMES = [
    {"id": "carbon", "title": "Carbon and soil", "colour": "#2e7d4f", "indicator": "tco2_ha", "label": "Mean carbon stock",
     "unit": "tCO₂e/ha", "question": "How much carbon do restored landscapes hold, and how sure are we?",
     "bullets": ["See carbon stock by province, district and ward", "Compare restoring, degraded and intact plots",
                 "Check the uncertainty behind every number"],
     "scenarios": [["Today", 1], ["2046, no action", 0.96], ["2046, restoration", 1.18], ["2046, restoration + biochar", 1.24]],
     "tools": [["sites/pairs", "Fence-line pairs"], ["lims/results", "LIMS results"], ["models/mc", "Monte Carlo engine"],
               ["models/buffer", "Buffer pool"]]},
    {"id": "degradation", "title": "Degradation and potential", "colour": "#c2562d", "indicator": "degraded_pct",
     "label": "Degraded land", "unit": "%", "higher_is_worse": True,
     "question": "Where is land degraded, and where would restoration pay off most?",
     "bullets": ["Locate degraded and high-potential areas", "Rank areas by restorable gap",
                 "Match restoration options to landform"],
     "scenarios": [["Today", 1], ["After planned restoration", 0.68]],
     "tools": [["sites/potential", "Site potential"], ["interventions/catalog", "Restoration options"],
               ["people/invest", "Investment planning"]]},
    {"id": "water", "title": "Water and catchments", "colour": "#2f7fb0", "indicator": "infiltration_mm_h",
     "label": "Infiltration rate", "unit": "mm/h",
     "question": "How much more water soaks in where land is restored?",
     "bullets": ["Compare infiltration across treatments", "See SWAT+ baseline and restored scenarios",
                 "Link catchments to restoration sites"],
     "scenarios": [["Baseline land cover", 1], ["Restored land cover", 1.35]],
     "tools": [["sites/catch", "Catchments and HRUs"], ["monitoring/hydro", "Hydrology"], ["models/swat", "SWAT scenarios"]]},
    {"id": "biodiversity", "title": "Biodiversity and sound", "colour": "#7a4fd0", "indicator": "richness",
     "label": "Native species per plot", "unit": "species", "question": "Is wildlife returning where land is restored?",
     "bullets": ["Compare species richness across treatments", "Hear recovery in acoustic indices",
                 "Track threatened species safely"],
     "scenarios": [["Today", 1], ["2036, restoring sites", 1.25]],
     "tools": [["monitoring/bio", "Biodiversity"], ["monitoring/acoustics", "Acoustics"]]},
    {"id": "livelihoods", "title": "People and livelihoods", "colour": "#d49a17", "indicator": "jobs_fte",
     "label": "Green jobs", "unit": "FTE", "question": "Who benefits, and how is the money shared?",
     "bullets": ["See jobs and payments by ward", "Check consent and carbon rights",
                 "Model each party's share of revenue"],
     "scenarios": [["Current", 1], ["Full programme", 2.4]],
     "tools": [["people/hh", "Households and wards"], ["people/rights", "Carbon rights"], ["people/bsc", "Benefit-sharing"]]},
    {"id": "risk", "title": "Fire, drought and reversals", "colour": "#e4572e", "indicator": "fire_alerts",
     "label": "Fire alerts near sites", "unit": "alerts", "higher_is_worse": True,
     "question": "Where could restored carbon be lost, and is the buffer enough?",
     "bullets": ["Watch fire hotspots near treated land", "Follow drought by province", "See how the buffer covers losses"],
     "scenarios": [["Normal year", 1], ["Drought year", 1.6]],
     "tools": [["monitoring/fire", "Fire and drought"], ["monitoring/leakage", "Leakage belts"], ["models/buffer", "Buffer pool"]]},
]
THEME = {t["id"]: t for t in THEMES}
INDICATORS = PLOT_MEASURES | {"potential_score", "degraded_pct", "jobs_fte", "fire_alerts"}


def unit_values(level, indicator, plots=None, snapshot=None):
    """{unit pk: value} for every unit at the level that has data."""
    if indicator in PLOT_MEASURES:
        qs = plots if plots is not None else Plot.objects.all()
        fk = TAG_FK[level]
        return {r[fk]: r["v"] for r in qs.values(fk).annotate(v=Avg(indicator)) if r[fk] and r["v"] is not None}
    fk = WARD_FK[level]
    if indicator in ("potential_score", "degraded_pct"):
        return {r[fk]: r["v"] for r in Ward.objects.values(fk).annotate(v=Avg(indicator)) if r["v"] is not None}
    if indicator == "jobs_fte":
        qs = WardSurveySummary.objects.all()
        if snapshot:
            qs = qs.filter(snapshot=snapshot)
        key = "ward__" + fk if fk != "id" else "ward_id"
        return {r[key]: r["v"] for r in qs.values(key).annotate(v=Sum("jobs_fte"))}
    if indicator == "fire_alerts":
        fk = TAG_FK[level]
        return {r[fk]: r["v"] for r in FireHotspot.objects.filter(status="Alert").values(fk).annotate(v=Count("id")) if r[fk]}
    raise KeyError(indicator)


def _unit(level, key):
    model, field = LEVELS[level]
    return model.objects.filter(**{field: key}).first()


def _names(level):
    model, field = LEVELS[level]
    return {pk: (k, n) for pk, k, n in model.objects.values_list("id", field, "name")}


def _kpis(theme, level, unit):
    """Three headline numbers for the selected unit."""
    plots = Plot.objects.filter(**{TAG_FK[level]: unit.pk})
    if level == "ward":
        wards = Ward.objects.filter(pk=unit.pk)
    else:
        wards = Ward.objects.filter(**{WARD_PREFIX[level]: unit})
    cfg = SystemConfig.get()
    tid = theme["id"]

    def by_tr(field):
        rows = dict(plots.values_list("treatment").annotate(v=Avg(field)))
        return rows.get("Degraded"), rows.get("Restoring"), rows.get("Intact")

    if tid == "carbon":
        d, r, _ = by_tr("tco2_ha")
        return [{"label": "Mean carbon stock", "value": plots.aggregate(v=Avg("tco2_ha"))["v"], "unit": "tCO₂e/ha"},
                {"label": "Plots measured", "value": plots.count()},
                {"label": "Restoring vs degraded", "value": (r / d - 1) * 100 if d and r else None, "unit": "%"}]
    if tid == "degradation":
        a = wards.aggregate(d=Avg("degraded_pct"), p=Avg("potential_score"))
        return [{"label": "Degraded land", "value": a["d"], "unit": "%"},
                {"label": "Potential score", "value": a["p"], "unit": "0–100"},
                {"label": "Plots measured", "value": plots.count()}]
    if tid == "water":
        d, _, i = by_tr("infiltration_mm_h")
        return [{"label": "Infiltration", "value": plots.aggregate(v=Avg("infiltration_mm_h"))["v"], "unit": "mm/h"},
                {"label": "Intact vs degraded", "value": i / d if d and i else None, "unit": "×"},
                {"label": "Plots measured", "value": plots.count()}]
    if tid == "biodiversity":
        a = plots.aggregate(r=Avg("richness"), c=Avg("aci"))
        return [{"label": "Species per plot", "value": a["r"]}, {"label": "Acoustic complexity", "value": a["c"], "unit": "ACI"},
                {"label": "Plots measured", "value": plots.count()}]
    if tid == "livelihoods":
        s = WardSurveySummary.objects.filter(ward__in=wards)
        a = s.aggregate(j=Sum("jobs_fte"), h=Sum("households"))
        ok = s.filter(households__gte=cfg.min_group_size).aggregate(v=Avg("support_pct"))["v"]
        hh = a["h"] or 0
        small = hh < cfg.min_group_size
        return [{"label": "Green jobs", "value": a["j"] or 0, "unit": "FTE"},
                {"label": "Households surveyed", "value": None if small else hh, "suppressed": small},
                {"label": "Community support", "value": None if small else ok, "unit": "%", "suppressed": small}]
    if tid == "risk":
        f = FireHotspot.objects.filter(**{TAG_FK[level]: unit.pk})
        return [{"label": "Fire alerts", "value": f.filter(status="Alert").count()},
                {"label": "Unacknowledged", "value": f.filter(status="Alert", acknowledged=False).count()},
                {"label": "Watch (within 4 km)", "value": f.filter(status="Watch").count()}]
    return []


@module_api("explore")
def themes(request):
    """Themes plus headline counts for the portal."""
    from apps.interventions.models import Intervention
    from apps.sites.models import Site
    stats = {"provinces": Province.objects.count(), "sites": Site.objects.count(), "plots": Plot.objects.count(),
             "hectares": round(Intervention.objects.aggregate(h=Sum("area_ha"))["h"] or 0)}
    return Response({"themes": THEMES, "stats": stats})


@module_api("explore")
def story(request):
    """Everything the story map draws, in one call, readable by every signed-in role."""
    return Response(story_data())


def story_data():
    from apps.modelling.models import ModelRun

    def by_tr(field):
        rows = dict(Plot.objects.values_list("treatment").annotate(v=Avg(field)))
        return [{"label": t, "value": round(rows.get(t) or 0, 1)} for t in ("Degraded", "Restoring", "Intact")]

    pairs = {}
    for code, tr, v in Plot.objects.filter(pair__isnull=False).values_list("pair__code", "treatment", "tco2_ha"):
        pairs.setdefault(code, {"id": code})[tr] = v
    prov = [{"label": n, "value": round(v or 0)} for n, v in
            Plot.objects.values_list("province__name").annotate(v=Avg("tco2_ha")).order_by("-v") if n]
    jobs = [{"label": n, "value": round(v or 0)} for n, v in
            WardSurveySummary.objects.values_list("ward__local_municipality__district__province__name")
            .annotate(v=Sum("jobs_fte")).order_by("-v") if n]
    mc = ModelRun.objects.filter(model="montecarlo", status="Complete").first()
    r = mc.result if mc else None
    return {
        "stats": {"sites": Plot.objects.values("site").distinct().count(), "plots": Plot.objects.count(),
                  "pairs": len(pairs), "provinces": Province.objects.count()},
        "carbon_by_treatment": by_tr("tco2_ha"),
        "infiltration_by_treatment": by_tr("infiltration_mm_h"),
        "pairs": list(pairs.values()),
        "carbon_by_province": prov,
        "jobs_by_province": jobs,
        "montecarlo": None if not r else {k: r.get(k) for k in ("histogram", "p5", "p50", "p95", "conservative", "mean")},
    }


@module_api("explore")
def units_list(request):
    """?level= → [{key, name}] for the unit selector."""
    level = request.query_params.get("level", "prov")
    if level not in LEVELS:
        return Response({"detail": "Unknown level"}, status=400)
    model, field = LEVELS[level]
    return Response([{"key": k, "name": n} for k, n in model.objects.order_by("name").values_list(field, "name")])


@module_api("explore")
def unit_summary(request):
    """?theme=&level=&key=&scenario= → selected unit, KPIs, scenario values and ranking."""
    tid = request.query_params.get("theme", "carbon")
    level = request.query_params.get("level", "prov")
    key = request.query_params.get("key")
    if tid not in THEME or level not in LEVELS:
        return Response({"detail": "Unknown theme or level"}, status=400)
    theme = THEME[tid]
    try:
        sc = int(request.query_params.get("scenario", 0))
    except ValueError:
        sc = 0
    sc = max(0, min(sc, len(theme["scenarios"]) - 1))
    unit = _unit(level, key) if key else None
    if unit is None:
        return Response({"detail": "Unit not found"}, status=404)
    vals = unit_values(level, theme["indicator"], snapshot=request.query_params.get("snap"))
    names = _names(level)
    rows = sorted(((names[pk][0], names[pk][1], v) for pk, v in vals.items() if pk in names), key=lambda r: -r[2])
    rank = next((i + 1 for i, r in enumerate(rows) if r[0] == key), None)
    base = vals.get(unit.pk)
    mult = theme["scenarios"][sc][1]
    return Response({
        "theme": theme,
        "level": level,
        "scenario": sc,
        "unit": {"key": key, "name": unit.name},
        "value": None if base is None else base * mult,
        "rank": rank,
        "of": len(rows),
        "kpis": _kpis(theme, level, unit),
        "scenarios": [{"label": l, "value": None if base is None else base * m} for l, m in theme["scenarios"]],
        "ranking": [{"key": k, "name": n, "value": v * mult, "rank": i + 1} for i, (k, n, v) in enumerate(rows)],
    })


@module_api("explore")
def explore_choropleth(request):
    """Same as /analytics/choropleth/ but readable by every signed-in role (Explore layer)."""
    from .views import _choropleth
    return _choropleth(request)



# ---------- Public site (no sign-in): province totals only ----------

PUBLIC_KPI = {"carbon", "degradation", "water", "biodiversity", "livelihoods", "risk"}


@module_api("public")
def public_site(request):
    """Landing-page data: headline counts, themes, province values per theme and the story. Province level only."""
    from apps.interventions.models import Intervention
    from apps.sites.models import Site
    provs = list(Province.objects.order_by("name").values_list("id", "code", "name"))
    values = {}
    for t in THEMES:
        vals = unit_values("prov", t["indicator"])
        values[t["id"]] = {code: (round(vals[pk], 2) if vals.get(pk) is not None else None) for pk, code, _ in provs}
    return Response({
        "stats": {"provinces": len(provs), "sites": Site.objects.count(), "plots": Plot.objects.count(),
                  "hectares": round(Intervention.objects.aggregate(h=Sum("area_ha"))["h"] or 0)},
        "themes": THEMES,
        "provinces": [{"key": code, "name": name} for _, code, name in provs],
        "values": values,
        "story": story_data(),
        "min_group": SystemConfig.get().min_group_size,
    })


@module_api("public")
def public_province(request):
    """?theme=&key=&scenario= → one province's public summary (the theme's KPIs and scenarios)."""
    tid = request.query_params.get("theme", "carbon")
    theme = THEME.get(tid)
    unit = Province.objects.filter(code=request.query_params.get("key", "")).first()
    if not theme or not unit:
        return Response({"detail": "Unknown theme or province"}, status=404)
    vals = unit_values("prov", theme["indicator"])
    names = _names("prov")
    rows = sorted(((names[pk][0], names[pk][1], v) for pk, v in vals.items() if pk in names), key=lambda r: -r[2])
    base = vals.get(unit.pk)
    return Response({
        "unit": {"key": unit.code, "name": unit.name},
        "rank": next((i + 1 for i, r in enumerate(rows) if r[0] == unit.code), None), "of": len(rows),
        "kpis": _kpis(theme, "prov", unit),
        "scenarios": [{"label": l, "value": None if base is None else base * m} for l, m in theme["scenarios"]],
        "ranking": [{"key": k, "name": n, "value": v, "rank": i + 1} for i, (k, n, v) in enumerate(rows)],
    })


@module_api("public")
def public_map(request):
    """Province polygons with one theme's value. Simplified geometry; no plots or sites."""
    theme = THEME.get(request.query_params.get("theme", "carbon"), THEMES[0])
    vals = unit_values("prov", theme["indicator"])
    feats = []
    for p in Province.objects.exclude(geom__isnull=True):
        g = p.geom.simplify(0.01, preserve_topology=True)
        v = vals.get(p.pk)
        feats.append({"type": "Feature", "geometry": json.loads(g.geojson),
                      "properties": {"key": p.code, "name": p.name, "value": None if v is None else round(v, 2)}})
    vs = [f["properties"]["value"] for f in feats if f["properties"]["value"] is not None]
    return Response({"type": "FeatureCollection", "features": feats, "min": min(vs) if vs else None, "max": max(vs) if vs else None,
                     "label": theme["label"]})
