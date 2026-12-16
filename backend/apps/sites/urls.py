from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("sites", v.SiteViewSet)
router.register("strata", v.StratumViewSet)
router.register("pairs", v.FencePairViewSet)
router.register("plots", v.PlotViewSet)
urlpatterns = router.urls
