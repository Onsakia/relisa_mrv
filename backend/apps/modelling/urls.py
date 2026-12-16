from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("snapshots", v.SnapshotViewSet)
router.register("runs", v.ModelRunViewSet)
router.register("parameters", v.MCParameterViewSet)
router.register("ghg", v.GHGCategoryViewSet)
router.register("buffer-events", v.BufferEventViewSet)

urlpatterns = [
    path("montecarlo/", v.montecarlo_view, name="montecarlo"),
    path("sample-size/", v.sample_size_view, name="sample-size"),
    path("buffer/", v.buffer_view, name="buffer"),
    path("economics/", v.economics_view, name="economics"),
    path("rothc/", v.rothc_view, name="rothc"),
] + router.urls
