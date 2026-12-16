from django.db.models import Sum
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import ScopedViewSet, module_api, scope
from apps.governance.models import SystemConfig

from . import serializers as s
from .models import (BenefitSharingContract, CarbonRightsAgreement, Grievance, Household, JobRecord, LivestockWard,
                     Payment, PIIField, WardSurveySummary)

WARD_SCOPE = {"prov": "ward__local_municipality__district__province__code", "dist": "ward__local_municipality__district__name",
              "lm": "ward__local_municipality__name", "ward": "ward__code"}
SITE_SCOPE = scope(prov="site__province__code", dist="site__district__name", lm="site__local_municipality__name",
                   ward="site__ward__code", biome="site__biome__name", catch="site__catchment__code", site="site__code")


class HouseholdViewSet(ScopedViewSet):
    module = "people"
    queryset = Household.objects.select_related("ward")
    serializer_class = s.HouseholdSerializer
    scope_fields = WARD_SCOPE


class WardSurveySummaryViewSet(ScopedViewSet):
    module = "people"
    queryset = WardSurveySummary.objects.select_related("ward__local_municipality__district__province")
    serializer_class = s.WardSurveySummarySerializer
    scope_fields = WARD_SCOPE
    search_fields = ["ward__name"]

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "min_n": SystemConfig.get().min_group_size}


class JobRecordViewSet(ScopedViewSet):
    module = "people"
    queryset = JobRecord.objects.all()
    serializer_class = s.JobRecordSerializer
    scope_fields = {"prov": "province__code"}
    pagination_class = None

    @action(detail=False)
    def monthly(self, request):
        rows = (self.filter_queryset(self.get_queryset()).values("month")
                .annotate(w=Sum("workers"), women=Sum("women"), youth=Sum("youth")).order_by("month"))
        return Response({"labels": [r["month"].strftime("%b %y") for r in rows], "series": [
            {"name": "Women", "values": [r["women"] for r in rows]},
            {"name": "Men", "values": [r["w"] - r["women"] for r in rows]},
            {"name": "Youth", "values": [r["youth"] for r in rows]},
        ]})


class GrievanceViewSet(ScopedViewSet):
    module = "people"
    queryset = Grievance.objects.select_related("site")
    serializer_class = s.GrievanceSerializer
    scope_fields = SITE_SCOPE
    filterset_fields = ["status"]

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        g = self.get_object()
        g.status = Grievance.Status.RESOLVED
        g.resolution = request.data.get("resolution", g.resolution)
        g.save()
        return Response(s.GrievanceSerializer(g).data)


class CarbonRightsViewSet(ScopedViewSet):
    module = "people"
    queryset = CarbonRightsAgreement.objects.select_related("site__province")
    serializer_class = s.CarbonRightsSerializer
    scope_fields = SITE_SCOPE


class BenefitSharingContractViewSet(ScopedViewSet):
    module = "people"
    queryset = BenefitSharingContract.objects.select_related("site")
    serializer_class = s.BenefitSharingContractSerializer
    scope_fields = SITE_SCOPE

    @action(detail=True)
    def disburse(self, request, pk=None):
        from apps.modelling.views import RISK_PCT

        cfg = SystemConfig.get()
        credits = float(request.query_params.get("credits", 1000))
        price = float(request.query_params.get("price", cfg.carbon_price_zar))
        buffer_pct = sum(RISK_PCT.get(v, 5) for v in cfg.buffer_risk.values())
        return Response({"credits": credits, "price": price, "buffer_pct": buffer_pct, **self.get_object().disburse(credits, price, buffer_pct)})


class PaymentViewSet(ScopedViewSet):
    module = "people"
    queryset = Payment.objects.select_related("ward", "site")
    serializer_class = s.PaymentSerializer
    scope_fields = SITE_SCOPE
    filterset_fields = ["status", "type"]


class LivestockWardViewSet(ScopedViewSet):
    module = "people"
    queryset = LivestockWard.objects.select_related("ward__local_municipality__district__province")
    serializer_class = s.LivestockWardSerializer
    scope_fields = WARD_SCOPE


class PIIFieldViewSet(ScopedViewSet):
    module = "people"
    queryset = PIIField.objects.all()
    serializer_class = s.PIIFieldSerializer
    scope_fields = {}
    pagination_class = None


@module_api("people", ["POST"])
def privacy_check(request):
    """Check every ward group against the minimum size before export."""
    min_n = SystemConfig.get().min_group_size
    qs = WardSurveySummary.objects.select_related("ward").filter(households__gt=0)
    prov = request.data.get("prov") or request.query_params.get("prov")
    if prov:
        qs = qs.filter(ward__local_municipality__district__province__code=prov)
    small = [w.ward.name for w in qs if w.households < min_n]
    return Response({"checked": qs.count(), "min_n": min_n, "suppressed": len(small), "wards": small[:50]})
