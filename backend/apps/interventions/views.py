from django.db.models import Avg, Count, Sum
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import ScopedViewSet, scope

from . import serializers as s
from .models import ActivityLog, BiocharBatch, FollowUp, GrazingCamp, Intervention, RestorationOption

SITE_SCOPE = scope(prov="site__province__code", dist="site__district__name", lm="site__local_municipality__name",
                   ward="site__ward__code", biome="site__biome__name", catch="site__catchment__code", site="site__code")
INTV_SCOPE = {k: "intervention__" + v for k, v in SITE_SCOPE.items()}


class RestorationOptionViewSet(ScopedViewSet):
    module = "interventions"
    queryset = RestorationOption.objects.all()
    serializer_class = s.RestorationOptionSerializer
    scope_fields = {}
    search_fields = ["code", "name", "landform"]


class InterventionViewSet(ScopedViewSet):
    module = "interventions"
    queryset = Intervention.objects.select_related("option", "site", "province", "district", "local_municipality",
                                                    "ward", "catchment", "biome")
    scope_fields = scope(site="site__code")
    search_fields = ["code", "option__name", "site__name"]
    filterset_fields = ["status", "funding", "additionality", "option__code", "legal_obligation"]

    def get_serializer_class(self):
        return s.InterventionWriteSerializer if self.action in ("create", "update", "partial_update") else s.InterventionSerializer

    @action(detail=False)
    def geojson(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response(s.InterventionGeoSerializer(qs, many=True).data)

    @action(detail=False)
    def by_option(self, request):
        qs = self.filter_queryset(self.get_queryset())
        rows = qs.values("option__name").annotate(ha=Sum("area_ha")).order_by("-ha")
        return Response([{"label": r["option__name"], "value": round(r["ha"] or 0)} for r in rows])

    @action(detail=False)
    def additionality_summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        out = []
        for f in Intervention.Funding:
            row = {"label": f.value}
            for a in Intervention.Additionality:
                row[a.value] = round(qs.filter(funding=f.value, additionality=a.value).aggregate(h=Sum("area_ha"))["h"] or 0)
            out.append(row)
        return Response(out)


class ActivityLogViewSet(ScopedViewSet):
    module = "interventions"
    queryset = ActivityLog.objects.select_related("intervention__option", "intervention__site")
    serializer_class = s.ActivityLogSerializer
    scope_fields = INTV_SCOPE
    search_fields = ["intervention__code", "notes"]

    @action(detail=False)
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        a = qs.aggregate(pd=Sum("person_days"), w=Avg("women_pct"), y=Avg("youth_pct"), t=Sum("total_zar"))
        return Response([
            {"label": "Person-days", "value": round(a["pd"] or 0)},
            {"label": "Women share %", "value": round(a["w"] or 0)},
            {"label": "Youth share %", "value": round(a["y"] or 0)},
            {"label": "Total spend ZAR", "value": round(a["t"] or 0)},
        ])


class BiocharBatchViewSet(ScopedViewSet):
    module = "interventions"
    queryset = BiocharBatch.objects.select_related("site")
    serializer_class = s.BiocharBatchSerializer
    scope_fields = SITE_SCOPE
    search_fields = ["code", "feedstock"]

    @action(detail=False)
    def summary(self, request):
        a = self.filter_queryset(self.get_queryset()).aggregate(
            g=Sum("gross_tco2e"), t=Sum("transport_tco2e"), r=Sum("reactor_tco2e"), n=Sum("net_tco2e"))
        return Response([
            {"label": "Gross stable carbon tCO₂e", "value": round(a["g"] or 0, 1)},
            {"label": "Transport tCO₂e", "value": round(a["t"] or 0, 2)},
            {"label": "Reactor CH₄ tCO₂e", "value": round(a["r"] or 0, 2)},
            {"label": "Net creditable tCO₂e", "value": round(a["n"] or 0, 1)},
        ])


class GrazingCampViewSet(ScopedViewSet):
    module = "interventions"
    queryset = GrazingCamp.objects.select_related("site")
    serializer_class = s.GrazingCampSerializer
    scope_fields = SITE_SCOPE


class FollowUpViewSet(ScopedViewSet):
    module = "interventions"
    queryset = FollowUp.objects.select_related("intervention__option", "intervention__site")
    serializer_class = s.FollowUpSerializer
    scope_fields = INTV_SCOPE

    @action(detail=True, methods=["post"])
    def done(self, request, pk=None):
        f = self.get_object()
        f.done_at = timezone.localdate()
        f.save()
        return Response(s.FollowUpSerializer(f).data)
