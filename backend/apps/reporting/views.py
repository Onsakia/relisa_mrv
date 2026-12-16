"""Reports, compliance mapping, national exports and the public ward summaries.

Exports never contain personal data: households only leave as ward aggregates,
and groups under the minimum size are suppressed.
"""
import csv
import io
import json

from django.db.models import Avg, Sum
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import module_api
from apps.field.models import SoilSample
from apps.governance.models import SystemConfig
from apps.interventions.models import Intervention
from apps.modelling.models import GHGCategory, ModelRun
from apps.people.models import WardSurveySummary
from apps.sites.models import Plot, Site

from .models import ComplianceItem, Report


class ComplianceItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ComplianceItem
        fields = "__all__"


class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = "__all__"
        read_only_fields = ["content", "generated_by", "generated_at"]


class ComplianceItemViewSet(viewsets.ModelViewSet):
    module = "reporting"
    queryset = ComplianceItem.objects.all()
    serializer_class = ComplianceItemSerializer
    pagination_class = None


def _latest_mc():
    run = ModelRun.objects.filter(model="montecarlo", status="Complete").first()
    return run.result if run else {}


def build_report(report: Report):
    mc = _latest_mc()
    by = list(Plot.objects.values("treatment").annotate(v=Avg("tco2_ha")).order_by("treatment"))
    prov = list(Plot.objects.values("province__name").annotate(v=Avg("tco2_ha")).order_by("province__name"))
    ghg = list(GHGCategory.objects.filter(snapshot__label=report.snapshot).values("code", "name", "tco2e_yr", "uncertainty_pct"))
    return {
        "summary": {
            "plots": Plot.objects.count(), "sites": Site.objects.count(),
            "provinces": Site.objects.values("province").distinct().count(),
            "samples_analysed": SoilSample.objects.exclude(soc_pct__isnull=True).count(),
            "intervention_ha": round(Intervention.objects.aggregate(h=Sum("area_ha"))["h"] or 0),
            "net_removals_p50": round(mc.get("p50", 0)), "ci90": [round(mc.get("p5", 0)), round(mc.get("p95", 0))],
            "conservative": round(mc.get("conservative", 0)),
        },
        "by_treatment": [{"label": r["treatment"], "value": round(r["v"] or 0)} for r in by],
        "by_province": [{"label": r["province__name"], "value": round(r["v"] or 0)} for r in prov],
        "ghg": ghg,
    }


class ReportViewSet(viewsets.ModelViewSet):
    module = "reporting"
    queryset = Report.objects.all()
    serializer_class = ReportSerializer
    filterset_fields = ["kind", "status"]

    @action(detail=True, methods=["post"])
    def generate(self, request, pk=None):
        r = self.get_object()
        r.content = build_report(r)
        r.generated_by, r.generated_at = request.user, timezone.now()
        r.save()
        return Response(ReportSerializer(r).data)


def _csv(rows, header, name):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    resp = HttpResponse(buf.getvalue(), content_type="text/csv")
    resp["Content-Disposition"] = f'attachment; filename="{name}"'
    return resp


@module_api("reporting")
def export(request, name):
    """CSV / JSON / GeoJSON exports for the national inventory, NCCRD and partners."""
    prov = request.query_params.get("prov")
    plots = Plot.objects.select_related("province", "site")
    if prov:
        plots = plots.filter(province__code=prov)
    if name == "plots.csv":
        return _csv([[p.code, p.province.code if p.province else "", p.site.code, p.treatment, p.tco2_ha] for p in plots],
                    ["code", "province", "site", "treatment", "tco2e_ha"], name)
    if name == "soil.csv":
        qs = SoilSample.objects.exclude(soc_pct__isnull=True).select_related("plot")
        return _csv([[s.barcode, s.plot.code, s.depth, s.soc_pct, s.bulk_density, s.stock_tc_ha] for s in qs],
                    ["barcode", "plot", "depth", "soc_pct", "bulk_density", "stock_tc_ha"], name)
    if name == "montecarlo.csv":
        mc = _latest_mc()
        keys = ["p2_5", "p5", "p25", "p50", "p75", "p95", "p97_5", "mean", "conservative"]
        return _csv([[k, round(mc.get(k, 0))] for k in keys], ["statistic", "tco2e_yr"], name)
    if name == "activity-data.csv":
        rows = (Intervention.objects.values("province__code", "option__name", "biome__name")
                .annotate(ha=Sum("area_ha")).order_by("province__code"))
        if prov:
            rows = rows.filter(province__code=prov)
        return _csv([[r["province__code"], r["biome__name"], r["option__name"], round(r["ha"] or 0, 1)] for r in rows],
                    ["province", "biome", "activity", "area_ha"], name)
    if name == "nccrd.json":
        mc = _latest_mc()
        cfg = SystemConfig.get()
        body = {
            "action": "Landscape restoration MRV",
            "scope": prov or "National",
            "sites": Site.objects.filter(province__code=prov).count() if prov else Site.objects.count(),
            "mitigation": {"net_removals_p50_tco2e_yr": round(mc.get("p50", 0)), "ci90": [round(mc.get("p5", 0)), round(mc.get("p95", 0))],
                           "uncertainty_approach": f"IPCC Approach 2 (Monte Carlo, {mc.get('n', 0)} iterations)"},
            "jobs_fte": round(WardSurveySummary.objects.aggregate(j=Sum("jobs_fte"))["j"] or 0),
            "personal_data": f"none; ward aggregates with n ≥ {cfg.min_group_size}",
            "generated": timezone.now().isoformat(),
        }
        resp = HttpResponse(json.dumps(body, indent=2), content_type="application/json")
        resp["Content-Disposition"] = f'attachment; filename="{name}"'
        return resp
    if name == "plots.geojson":
        feats = [{"type": "Feature", "geometry": json.loads(p.location.geojson),
                  "properties": {"code": p.code, "treatment": p.treatment, "tco2e_ha": p.tco2_ha}} for p in plots]
        resp = HttpResponse(json.dumps({"type": "FeatureCollection", "features": feats}), content_type="application/geo+json")
        resp["Content-Disposition"] = f'attachment; filename="{name}"'
        return resp
    return Response({"detail": "Unknown export"}, status=404)


EXPORTS = [
    {"id": "activity-data.csv", "name": "Activity data by province, biome and activity", "format": "CSV"},
    {"id": "nccrd.json", "name": "NCCRD project record", "format": "JSON"},
    {"id": "montecarlo.csv", "name": "Monte Carlo percentiles", "format": "CSV"},
    {"id": "plots.csv", "name": "Plot register", "format": "CSV"},
    {"id": "soil.csv", "name": "Soil results", "format": "CSV"},
    {"id": "plots.geojson", "name": "Plots", "format": "GeoJSON"},
]


@module_api("reporting")
def exports_list(request):
    return Response(EXPORTS)


@module_api("public")
def public_wards(request):
    """Public ward summaries: wards with a site, small groups suppressed. No login needed."""
    cfg = SystemConfig.get()
    out = []
    for s in Site.objects.select_related("ward", "local_municipality", "province", "biome").exclude(ward__isnull=True):
        summ = WardSurveySummary.objects.filter(ward=s.ward).first()
        sup = not summ or summ.households < cfg.min_group_size
        out.append({
            "id": s.ward.code, "ward": s.ward.name, "municipality": s.local_municipality.name if s.local_municipality else "",
            "province": s.province.name if s.province else "", "biome": s.biome.name if s.biome else "",
            "jobs_fte": round(summ.jobs_fte) if summ else 0,
            "hectares": round(Intervention.objects.filter(site=s).aggregate(h=Sum("area_ha"))["h"] or 0),
            "support_pct": None if sup else summ.support_pct, "suppressed": sup,
        })
    return Response(out)
