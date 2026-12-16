from django.db.models import Avg, Count, StdDev
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import ScopedViewSet, scope

from . import serializers as s
from .models import FencePair, Plot, Site, Stratum


class SiteViewSet(ScopedViewSet):
    module = "sites"
    queryset = Site.objects.select_related("province", "district", "local_municipality", "ward", "catchment", "biome")
    serializer_class = s.SiteSerializer
    scope_fields = scope(site="code")
    search_fields = ["code", "name"]
    filterset_fields = ["status", "tenure"]

    @action(detail=False)
    def geojson(self, request):
        qs = self.filter_queryset(self.get_queryset()).exclude(boundary__isnull=True)
        return Response(s.SiteGeoSerializer(qs, many=True).data)


class StratumViewSet(ScopedViewSet):
    module = "sites"
    queryset = Stratum.objects.select_related("biome")
    serializer_class = s.StratumSerializer
    scope_fields = {"biome": "biome__name"}
    search_fields = ["code", "soil_class"]

    @action(detail=False)
    def stats(self, request):
        rows = (
            Plot.objects.filter(stratum__isnull=False)
            .values("stratum__code", "stratum__biome__name", "stratum__soil_class")
            .annotate(n=Count("id"), pairs=Count("pair", distinct=True), mean=Avg("tco2_ha"), sd=StdDev("tco2_ha"))
            .order_by("stratum__code")
        )
        out = [{
            "id": r["stratum__code"], "stratum": r["stratum__code"], "biome": r["stratum__biome__name"],
            "soil": r["stratum__soil_class"], "plots": r["n"], "pairs": r["pairs"],
            "mean_tco2_ha": round(r["mean"] or 0), "cv_pct": round((r["sd"] or 0) / r["mean"] * 100) if r["mean"] else None,
        } for r in rows]
        return Response(out)


class FencePairViewSet(ScopedViewSet):
    module = "sites"
    queryset = FencePair.objects.select_related("site").prefetch_related("plots")
    serializer_class = s.FencePairSerializer
    scope_fields = scope(prov="site__province__code", dist="site__district__name", lm="site__local_municipality__name",
                         ward="site__ward__code", biome="site__biome__name", catch="site__catchment__code")
    search_fields = ["code", "site__name"]


class PlotViewSet(ScopedViewSet):
    module = "sites"
    queryset = Plot.objects.select_related(
        "site", "pair", "stratum", "enumerator", "province", "district", "local_municipality", "ward", "catchment", "biome"
    )
    serializer_class = s.PlotSerializer
    search_fields = ["code", "site__name", "landform"]
    filterset_fields = ["treatment", "status", "landform", "degradation_class", "pair__code"]

    @action(detail=False)
    def geojson(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response(s.PlotGeoSerializer(qs, many=True).data)

    @action(detail=False)
    def by_treatment(self, request):
        field = request.query_params.get("field", "tco2_ha")
        if field not in {"tco2_ha", "soc_t_ha", "agb_t_ha", "bare_pct", "richness", "aci", "infiltration_mm_h", "canopy_pct"}:
            return Response({"detail": "Unknown field"}, status=400)
        qs = self.filter_queryset(self.get_queryset())
        rows = qs.values("treatment").annotate(v=Avg(field), n=Count("id"))
        order = {"Degraded": 0, "Restoring": 1, "Intact": 2}
        return Response(sorted([{"label": r["treatment"], "value": round(r["v"] or 0, 1), "n": r["n"]} for r in rows],
                               key=lambda r: order.get(r["label"], 9)))
