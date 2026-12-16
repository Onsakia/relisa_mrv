from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("compliance", v.ComplianceItemViewSet)
router.register("reports", v.ReportViewSet)

urlpatterns = [
    path("exports/", v.exports_list, name="exports"),
    path("exports/<str:name>", v.export, name="export"),
    path("public/wards/", v.public_wards, name="public-wards"),
] + router.urls
