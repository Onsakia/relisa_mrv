from collections import defaultdict

from django.db.models import Avg, Sum
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import ScopedViewSet, scope

from . import serializers as s
from .models import (AcousticDeployment, DroughtIndex, FireHotspot, LeakageBelt, NDVIObservation, SpeciesDetection,
                     SpeciesRecord, WaterPoint)

SITE_SCOPE = scope(prov="site__province__code", dist="site__district__name", lm="site__local_municipality__name",
                   ward="site__ward__code", biome="site__biome__name", catch="site__catchment__code", site="site__code")
PLOT_SCOPE = scope(prov="plot__province__code", dist="plot__district__name", lm="plot__local_municipality__name",
                   ward="plot__ward__code", biome="plot__biome__name", catch="plot__catchment__code", site="plot__site__code")


class FireHotspotViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = FireHotspot.objects.select_related("nearest_site", "intervention", "province")
    serializer_class = s.FireHotspotSerializer
    scope_fields = scope(site="nearest_site__code")
    filterset_fields = ["status", "acknowledged"]

    @action(detail=True, methods=["post"])
    def acknowledge(self, request, pk=None):
        f = self.get_object()
        f.acknowledged = True
        f.acknowledged_by = request.user
        f.save(classify=False, skip_tagging=True)
        return Response(s.FireHotspotSerializer(f).data)

    @action(detail=False)
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response([
            {"label": "Hotspots", "value": qs.count()},
            {"label": "Alerts (≤1.5 km or inside a polygon)", "value": qs.filter(status="Alert").count(), "bad": True},
            {"label": "Acknowledged", "value": qs.filter(acknowledged=True).count()},
        ])


class DroughtIndexViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = DroughtIndex.objects.select_related("province")
    serializer_class = s.DroughtIndexSerializer
    scope_fields = {"prov": "province__code"}
    pagination_class = None

    @action(detail=False)
    def series(self, request):
        """{months:[...], series:[{name, values}]} for the line chart."""
        qs = self.filter_queryset(self.get_queryset()).order_by("month")
        by = defaultdict(dict)
        months = sorted({r.month for r in qs})
        for r in qs:
            by[r.province.code][r.month] = r.spei3
        return Response({
            "labels": [m.strftime("%b %y") for m in months],
            "series": [{"name": k, "values": [v.get(m) for m in months]} for k, v in sorted(by.items())],
        })


class LeakageBeltViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = LeakageBelt.objects.select_related("site__province")
    serializer_class = s.LeakageBeltSerializer
    scope_fields = SITE_SCOPE


class NDVIViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = NDVIObservation.objects.select_related("plot")
    serializer_class = s.NDVISerializer
    scope_fields = PLOT_SCOPE
    pagination_class = None
    filterset_fields = ["plot"]

    @action(detail=False)
    def by_treatment(self, request):
        qs = self.filter_queryset(self.get_queryset()).values("month", "plot__treatment").annotate(v=Avg("ndvi"), r=Avg("rainfall_mm")).order_by("month")
        months, by, rain = [], defaultdict(dict), {}
        for r in qs:
            if r["month"] not in months:
                months.append(r["month"])
            by[r["plot__treatment"]][r["month"]] = round(r["v"], 3)
            rain[r["month"]] = r["r"]
        order = ["Degraded", "Restoring", "Intact"]
        return Response({
            "labels": [m.strftime("%b %y") for m in months],
            "rainfall": [round(rain.get(m) or 0, 1) for m in months],
            "series": [{"name": t, "values": [by[t].get(m) for m in months]} for t in order if t in by],
        })


class AcousticDeploymentViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = AcousticDeployment.objects.select_related("plot__pair")
    serializer_class = s.AcousticDeploymentSerializer
    scope_fields = PLOT_SCOPE

    @action(detail=False)
    def by_treatment(self, request):
        qs = self.filter_queryset(self.get_queryset()).values("plot__treatment").annotate(sp=Avg("species"), aci=Avg("aci"))
        return Response([{"label": r["plot__treatment"], "species": round(r["sp"] or 0, 1), "aci": round(r["aci"] or 0, 1)} for r in qs])

    @action(detail=False)
    def top_species(self, request):
        rows = SpeciesDetection.objects.values("species").annotate(n=Sum("count")).order_by("-n")[:15]
        return Response([{"label": r["species"], "value": r["n"]} for r in rows])


class WaterPointViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = WaterPoint.objects.select_related("site")
    serializer_class = s.WaterPointSerializer
    scope_fields = scope(site="site__code")


class SpeciesRecordViewSet(ScopedViewSet):
    module = "monitoring"
    queryset = SpeciesRecord.objects.select_related("plot")
    serializer_class = s.SpeciesRecordSerializer
    scope_fields = PLOT_SCOPE
    search_fields = ["species", "group", "iucn"]
    filterset_fields = ["iucn", "group"]
