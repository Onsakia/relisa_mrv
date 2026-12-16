"""Analytics: overview KPIs, choropleths at any admin level, province comparison,
fence-line contrasts with confidence intervals, rainfall-adjusted trends, a
whitelisted query builder and data-quality checks."""
import json
import math
from collections import defaultdict

import numpy as np
from django.db.models import Avg, Count, Max, StdDev, Sum
from rest_framework import serializers, viewsets
from rest_framework.response import Response

from apps.common.viewsets import DEFAULT_SCOPE, apply_scope, module_api
from apps.geo.models import District, LocalMunicipality, Province, Ward
from apps.governance.models import SystemConfig
from apps.interventions.models import Intervention
from apps.monitoring.models import FireHotspot, NDVIObservation
from apps.people.models import WardSurveySummary
from apps.sites.models import Plot, Site

from .models import Indicator

MEASURES = {"tco2_ha": "Carbon stock tCO₂e/ha", "soc_t_ha": "SOC tC/ha", "agb_t_ha": "AGB t/ha", "bare_pct": "Bare ground %",
            "richness": "Species richness", "aci": "Acoustic complexity", "infiltration_mm_h": "Infiltration mm/h",
            "canopy_pct": "Canopy %"}
GROUPS = {"province__name": "Province", "district__name": "District", "local_municipality__name": "Local municipality",
          "treatment": "Treatment", "biome__name": "Biome", "site__name": "Site", "landform": "Landform",
          "degradation_class": "Degradation class", "catchment__code": "Catchment"}
STATS = {"mean": Avg, "sum": Sum, "max": Max, "count": Count}
LEVELS = {"prov": (Province, "province_id", "code"), "dist": (District, "district_id", "name"),
          "lm": (LocalMunicipality, "local_municipality_id", "name"), "ward": (Ward, "ward_id", "code")}


class IndicatorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Indicator
        fields = "__all__"


class IndicatorViewSet(viewsets.ModelViewSet):
    module = "analytics"
    queryset = Indicator.objects.all()
    serializer_class = IndicatorSerializer
    search_fields = ["code", "name", "reports_to"]
    pagination_class = None


def plots(request):
    return apply_scope(Plot.objects.all(), request.query_params, DEFAULT_SCOPE, request.user)


@module_api("analytics")
def overview(request):
    from apps.modelling.models import ModelRun
    from apps.modelling.views import RISK_PCT

    ps = plots(request)
    by = {r["treatment"]: r["v"] or 0 for r in ps.values("treatment").annotate(v=Avg("tco2_ha"))}
    gain = (by.get("Restoring", 0) / by["Degraded"] - 1) * 100 if by.get("Degraded") else None
    iv = apply_scope(Intervention.objects.all(), request.query_params, {**DEFAULT_SCOPE, "site": "site__code"}, request.user)
    mc = ModelRun.objects.filter(model="montecarlo", status="Complete").first()
    r = mc.result if mc else {}
    cfg = SystemConfig.get()
    fires = apply_scope(FireHotspot.objects.filter(status="Alert", acknowledged=False), request.query_params,
                        {**DEFAULT_SCOPE, "site": "nearest_site__code"}, request.user).count()
    finding = (f"Restoring plots hold {gain:.0f}% more carbon than degraded plots; the conservative removals estimate "
               f"after uncertainty deduction is {r.get('conservative', 0):,.0f} tCO₂e/yr.") if gain is not None and r else ""
    return Response({
        "finding": finding,
        "kpis": [
            {"label": "Plots approved", "value": f"{ps.filter(status='Approved').count()} / {ps.count()}"},
            {"label": "Hectares under intervention", "value": round(iv.aggregate(h=Sum("area_ha"))["h"] or 0)},
            {"label": "Net removals P50 tCO₂e/yr", "value": round(r.get("p50", 0)),
             "note": f"90% CI {r.get('p5', 0):,.0f}–{r.get('p95', 0):,.0f}" if r else "run the Monte Carlo"},
            {"label": "Buffer pool %", "value": sum(RISK_PCT.get(v, 5) for v in cfg.buffer_risk.values())},
            {"label": "Open fire alerts", "value": fires, "bad": True},
        ],
        "by_treatment": [{"label": k, "value": round(by.get(k, 0))} for k in ("Degraded", "Restoring", "Intact")],
    })


@module_api("analytics")
def choropleth(request):
    return _choropleth(request)


def _choropleth(request):
    """GeoJSON of units at ?level=prov|dist|lm|ward with the mean of ?indicator over plots."""
    level = request.query_params.get("level", "prov")
    ind = request.query_params.get("indicator", "tco2_ha")
    if level not in LEVELS:
        return Response({"detail": "Unknown level"}, status=400)
    model, fk, key = LEVELS[level]
    from .explore import INDICATORS, THEME, unit_values
    theme = THEME.get(request.query_params.get("theme", ""))
    if theme and ind == "tco2_ha" and "indicator" not in request.query_params:
        ind = theme["indicator"]
    if ind not in INDICATORS:
        return Response({"detail": "Unknown indicator"}, status=400)
    vals = unit_values(level, ind, plots=plots(request) if ind in MEASURES else None,
                       snapshot=request.query_params.get("snap"))
    if theme:
        try:
            mult = theme["scenarios"][int(request.query_params.get("scenario", 0))][1]
        except (ValueError, IndexError):
            mult = 1
        vals = {k: v * mult for k, v in vals.items()}
    tol = {"prov": 0.02, "dist": 0.01, "lm": 0.005, "ward": 0.002}[level]
    units = model.objects.exclude(geom__isnull=True)
    prov = request.query_params.get("prov")
    if prov:
        units = units.filter(**{"prov": {"code": prov}, "dist": {"province__code": prov},
                                "lm": {"district__province__code": prov},
                                "ward": {"local_municipality__district__province__code": prov}}[level])
    feats = [{"type": "Feature", "id": u.pk,
              "properties": {"key": getattr(u, key), "name": u.name, "value": None if vals.get(u.pk) is None else round(vals[u.pk], 1)},
              "geometry": json.loads(u.geom.simplify(tol, preserve_topology=True).geojson)} for u in units]
    present = [f["properties"]["value"] for f in feats if f["properties"]["value"] is not None]
    return Response({"type": "FeatureCollection", "features": feats, "indicator": ind, "label": (theme or {}).get("label") or MEASURES.get(ind, ind),
                     "min": min(present) if present else None, "max": max(present) if present else None})


@module_api("analytics")
def provinces(request):
    rows = []
    for p in Province.objects.all():
        ps = Plot.objects.filter(province=p)
        by = {r["treatment"]: r["v"] or 0 for r in ps.values("treatment").annotate(v=Avg("tco2_ha"))}
        jobs = WardSurveySummary.objects.filter(ward__local_municipality__district__province=p).aggregate(j=Sum("jobs_fte"))["j"] or 0
        rows.append({
            "id": p.code, "province": p.name, "sites": Site.objects.filter(province=p).count(), "plots": ps.count(),
            "intervention_ha": round(Intervention.objects.filter(province=p).aggregate(h=Sum("area_ha"))["h"] or 0),
            "mean_tco2_ha": round(ps.aggregate(v=Avg("tco2_ha"))["v"] or 0),
            "restoring_gain_pct": round((by.get("Restoring", 0) / by["Degraded"] - 1) * 100) if by.get("Degraded") else None,
            "jobs_fte": round(jobs),
            "fire_alerts": FireHotspot.objects.filter(province=p, status="Alert").count(),
        })
    return Response(rows)


@module_api("analytics")
def fence(request):
    """Paired differences between treatments within fence-line pairs, with CIs."""
    ind = request.query_params.get("indicator", "tco2_ha")
    if ind not in MEASURES:
        return Response({"detail": "Unknown indicator"}, status=400)
    ci = SystemConfig.get().ci_level
    t = 2.0 if ci == 95 else 1.67
    pairs = defaultdict(dict)
    for code, tr, v in plots(request).filter(pair__isnull=False).values_list("pair__code", "treatment", ind):
        if v is not None:
            pairs[code][tr] = v
    out = []
    for label, a, b in (("Degraded → Restoring", "Degraded", "Restoring"), ("Degraded → Intact", "Degraded", "Intact"),
                        ("Restoring → Intact", "Restoring", "Intact")):
        d = np.array([p[b] - p[a] for p in pairs.values() if a in p and b in p])
        pct = [(p[b] / p[a] - 1) * 100 for p in pairs.values() if a in p and b in p and p[a]]
        if len(d) == 0:
            out.append({"id": label, "contrast": label, "pairs": 0})
            continue
        se = d.std(ddof=1) / math.sqrt(len(d)) if len(d) > 1 else 0
        out.append({"id": label, "contrast": label, "pairs": int(len(d)), "mean_diff": round(float(d.mean()), 2),
                    "ci_low": round(float(d.mean() - t * se), 2), "ci_high": round(float(d.mean() + t * se), 2),
                    "pct_change": round(float(np.mean(pct)), 1) if pct else None})
    return Response({"ci": ci, "indicator": ind, "contrasts": out,
                     "pairs": [{"id": k, **v} for k, v in sorted(pairs.items())]})


@module_api("analytics")
def trends(request):
    """Annual NDVI anomaly by treatment after removing the rainfall signal (OLS on rainfall)."""
    ps = plots(request).values_list("id", flat=True)
    rows = list(NDVIObservation.objects.filter(plot_id__in=ps, rainfall_mm__isnull=False)
                .values("month", "plot__treatment").annotate(v=Avg("ndvi"), r=Avg("rainfall_mm")).order_by("month"))
    out = {}
    for tr in ("Degraded", "Restoring", "Intact"):
        sub = [r for r in rows if r["plot__treatment"] == tr]
        if len(sub) < 3:
            continue
        y = np.array([r["v"] for r in sub])
        x = np.array([r["r"] for r in sub])
        beta = np.polyfit(x, y, 1)[0]
        resid = y - y.mean() - beta * (x - x.mean())
        years = defaultdict(list)
        for r, e in zip(sub, resid):
            years[r["month"].year].append(e)
        out[tr] = {yr: round(float(np.mean(v)), 4) for yr, v in sorted(years.items())}
    labels = sorted({y for d in out.values() for y in d})
    return Response({"labels": labels, "series": [{"name": k, "values": [v.get(y) for y in labels]} for k, v in out.items()]})


@module_api("analytics")
def query(request):
    """Whitelisted aggregation: ?measure=tco2_ha&group=province__name&stat=mean plus scope filters."""
    m = request.query_params.get("measure", "tco2_ha")
    g = request.query_params.get("group", "province__name")
    st = request.query_params.get("stat", "mean")
    if m not in MEASURES or g not in GROUPS or st not in STATS:
        return Response({"detail": "Choose from the allowed measures, groups and statistics."}, status=400)
    agg = STATS[st]("id" if st == "count" else m)
    rows = plots(request).values(g).annotate(v=agg, n=Count("id"), sd=StdDev(m)).order_by("-v")
    where = " AND ".join(f"{k} = '{v}'" for k, v in request.query_params.items() if k in DEFAULT_SCOPE and v)
    sql = f"SELECT {g}, {'COUNT(*)' if st == 'count' else f'{st.upper()}({m})'} FROM plots{' WHERE ' + where if where else ''} GROUP BY {g};"
    return Response({"sql": sql, "measures": MEASURES, "groups": GROUPS, "rows": [
        {"id": str(r[g]), "group": r[g], "n": r["n"], "value": round(r["v"] or 0, 2), "sd": round(r["sd"] or 0, 2)} for r in rows]})


@module_api("analytics")
def data_quality(request):
    ps = plots(request)
    total = ps.count() or 1
    fields = {"Location": "location", "Biomass": "agb_t_ha", "Soil": "soc_t_ha", "Bare ground": "bare_pct",
              "Biodiversity": "richness", "Acoustics": "aci", "Infiltration": "infiltration_mm_h"}
    completeness = [{"label": k, "value": round(ps.exclude(**{f"{v}__isnull": True}).count() / total * 100)} for k, v in fields.items()]
    gps = list(ps.exclude(gps_accuracy_m__isnull=True).values_list("gps_accuracy_m", flat=True))
    counts, edges = np.histogram(gps or [0], bins=12)
    outliers = [{"id": p.code, "plot_id": p.id, "code": p.code, "province": p.province.code if p.province else None, "gps": p.gps_accuracy_m,
                 "bare": p.bare_pct, "issue": ", ".join(p.flags)} for p in ps.select_related("province") if p.flags]
    return Response({"completeness": completeness, "gps_histogram": {"counts": counts.tolist(), "edges": edges.tolist()},
                     "outliers": outliers})


# ---------- Scoping and feasibility results ----------
# Carbon-standard readiness (% of each requirement with evidence in place). Placeholder values until
# the compliance checklist in Reporting › Compliance mapping is scored per standard.
STANDARDS_READINESS = {
    "requirements": ["Additionality", "Baseline", "Leakage", "Permanence & buffer", "Monitoring plan", "Uncertainty",
                     "Community & safeguards", "Biodiversity co-benefits", "Tenure & carbon rights"],
    "standards": [
        {"key": "CCB", "name": "Climate, Community & Biodiversity", "colour": "#17a2b8", "values": [70, 78, 64, 72, 80, 66, 92, 90, 74]},
        {"key": "VCS", "name": "Verra VCS (VM0047)", "colour": "#2f7fb0", "values": [84, 88, 76, 82, 86, 80, 70, 58, 74]},
        {"key": "Gold Standard", "name": "Gold Standard A/R", "colour": "#f2a516", "values": [78, 80, 70, 76, 82, 74, 86, 72, 70]},
        {"key": "Plan Vivo", "name": "Plan Vivo", "colour": "#7a4fd0", "values": [66, 72, 60, 64, 78, 58, 94, 80, 68]},
    ],
}


@module_api("analytics")
def scoping(request):
    """Everything the Scoping and feasibility page draws, filtered by the global scope."""
    from apps.field.models import SoilSample, Submission
    ps = plots(request).select_related("site", "province", "biome")
    ids = [p.id for p in ps]
    subs = Submission.objects.filter(plot_id__in=ids)
    samples = SoilSample.objects.filter(plot_id__in=ids, stock_tc_ha__isnull=False).values("barcode", "plot__code", "depth", "soc_pct", "bulk_density", "stock_tc_ha")
    iv = Intervention.objects.filter(site__in={p.site_id for p in ps}).values("site__code").annotate(ha=Sum("area_ha"))
    # validation rules: share of surveys passing each server check
    n = subs.count() or 1
    def share(q):
        return round(subs.filter(q).count() / n, 3)
    from django.db.models import Q
    rules = [
        ["GPS accuracy < 10 m", share(Q(gps_accuracy_m__lt=10))],
        ["Four cardinal photos", share(Q(photos_count__gte=4))],
        ["Plot ID matches register", share(Q(plot__isnull=False))],
        ["Synced without error", share(~Q(sync_status="Sync error"))],
        ["No validation flags", round(sum(1 for f in subs.values_list("flags", flat=True) if not f) / n, 3)],
    ]
    return Response({
        "plots": [{"id": p.code, "site": p.site.code, "prov": p.province.code if p.province else "", "biome": p.biome.name if p.biome else "",
                   "tr": p.treatment, "agb": p.agb_t_ha, "soc": p.soc_t_ha, "tco2": p.tco2_ha, "rich": p.richness, "aci": p.aci,
                   "gps": p.gps_accuracy_m, "status": p.status} for p in ps],
        "samples": [{"id": s["barcode"], "plot": s["plot__code"], "depth": s["depth"], "socp": s["soc_pct"], "bd": s["bulk_density"], "stock": s["stock_tc_ha"]} for s in samples],
        "sites": [{"id": s.code, "name": s.name, "biome": s.biome.name if s.biome else ""} for s in Site.objects.filter(id__in={p.site_id for p in ps}).select_related("biome")],
        "interventions": {r["site__code"]: r["ha"] for r in iv},
        "provinces": [{"id": p.code, "n": p.name} for p in Province.objects.filter(id__in={p.province_id for p in ps})],
        "surveys": subs.count(),
        "rules": rules,
        "standards": STANDARDS_READINESS,
    })
