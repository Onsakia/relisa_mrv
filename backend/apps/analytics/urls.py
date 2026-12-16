from django.urls import path
from rest_framework.routers import DefaultRouter

from . import explore as ex
from . import views as v

router = DefaultRouter()
router.register("indicators", v.IndicatorViewSet)

urlpatterns = [
    path("overview/", v.overview, name="overview"),
    path("choropleth/", v.choropleth, name="choropleth"),
    path("provinces/", v.provinces, name="provinces"),
    path("fence/", v.fence, name="fence"),
    path("trends/", v.trends, name="trends"),
    path("themes/", ex.themes, name="themes"),
    path("public/site/", ex.public_site, name="public-site"),
    path("public/province/", ex.public_province, name="public-province"),
    path("public/map/", ex.public_map, name="public-map"),
    path("story/", ex.story, name="story"),
    path("scoping/", v.scoping, name="scoping"),
    path("units/", ex.units_list, name="units"),
    path("explore-map/", ex.explore_choropleth, name="explore-map"),
    path("unit-summary/", ex.unit_summary, name="unit-summary"),
    path("query/", v.query, name="query"),
    path("data-quality/", v.data_quality, name="data-quality"),
] + router.urls
