from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

collect = DefaultRouter()
collect.register("forms", v.FormVersionViewSet)
collect.register("devices", v.DeviceViewSet)
collect.register("surveys", v.SubmissionViewSet)
collect.register("photos", v.PhotoViewSet)
collect.register("points", v.SurveyPointViewSet)
collect.register("survey-photos", v.SurveyPhotoViewSet)
collect.register("layers", v.MapLayerViewSet)
collect_urls = [
    path("dashboard/", v.collect_dashboard, name="collect-dashboard"),
    path("connection/", v.collect_connection, name="collect-connection"),
    path("pull/", v.collect_pull, name="collect-pull"),
    path("import/", v.collect_import, name="collect-import"),
    path("stats/", v.collect_stats, name="collect-stats"),
    path("records/", v.collect_records, name="collect-records"),
] + collect.urls

lims = DefaultRouter()
lims.register("batches", v.LabBatchViewSet)
lims.register("samples", v.SoilSampleViewSet)
lims.register("custody", v.CustodyViewSet)
lims.register("instruments", v.InstrumentViewSet)
lims.register("methods", v.LabMethodViewSet)
lims_urls = [path("dashboard/", v.lims_dashboard, name="lims-dashboard")] + lims.urls
