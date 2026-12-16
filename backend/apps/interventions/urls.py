from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter()
router.register("options", v.RestorationOptionViewSet)
router.register("interventions", v.InterventionViewSet)
router.register("activities", v.ActivityLogViewSet)
router.register("biochar", v.BiocharBatchViewSet)
router.register("camps", v.GrazingCampViewSet)
router.register("followups", v.FollowUpViewSet)
urlpatterns = router.urls
