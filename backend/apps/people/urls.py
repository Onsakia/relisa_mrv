from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("households", v.HouseholdViewSet)
router.register("ward-summaries", v.WardSurveySummaryViewSet)
router.register("jobs", v.JobRecordViewSet)
router.register("grievances", v.GrievanceViewSet)
router.register("rights", v.CarbonRightsViewSet)
router.register("contracts", v.BenefitSharingContractViewSet)
router.register("payments", v.PaymentViewSet)
router.register("livestock", v.LivestockWardViewSet)
router.register("pii", v.PIIFieldViewSet)

urlpatterns = [path("privacy-check/", v.privacy_check, name="privacy-check")] + router.urls
