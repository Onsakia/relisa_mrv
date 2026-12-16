from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("codelists", v.CodeListViewSet)
router.register("codevalues", v.CodeValueViewSet)
router.register("dsa", v.DataSharingAgreementViewSet)
router.register("handover", v.HandoverComponentViewSet)
router.register("audit", v.AuditLogViewSet)
router.register("tasks", v.TaskViewSet, basename="task")
router.register("alerts", v.AlertViewSet)
router.register("milestones", v.MilestoneViewSet)

urlpatterns = [path("config/", v.config_view, name="config")] + router.urls
