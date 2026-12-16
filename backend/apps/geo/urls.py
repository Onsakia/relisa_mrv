from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("provinces", v.ProvinceViewSet)
router.register("districts", v.DistrictViewSet)
router.register("municipalities", v.MunicipalityViewSet)
router.register("wards", v.WardViewSet)
router.register("biomes", v.BiomeViewSet)
router.register("catchments", v.CatchmentViewSet)
router.register("hrus", v.HRUViewSet)
router.register("layers", v.BaselineLayerViewSet)

urlpatterns = [path("units/", v.units, name="units")] + router.urls
