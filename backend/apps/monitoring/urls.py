from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("fires", v.FireHotspotViewSet)
router.register("drought", v.DroughtIndexViewSet)
router.register("leakage", v.LeakageBeltViewSet)
router.register("ndvi", v.NDVIViewSet)
router.register("acoustics", v.AcousticDeploymentViewSet)
router.register("water", v.WaterPointViewSet)
router.register("species", v.SpeciesRecordViewSet)
urlpatterns = router.urls
