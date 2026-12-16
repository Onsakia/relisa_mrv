from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from apps.field import urls as field_urls
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/token/", TokenObtainPairView.as_view(), name="token"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("api/accounts/", include("apps.accounts.urls")),
    path("api/geo/", include("apps.geo.urls")),
    path("api/sites/", include("apps.sites.urls")),
    path("api/collect/", include((field_urls.collect_urls, "collect"))),
    path("api/lims/", include((field_urls.lims_urls, "lims"))),
    path("api/interventions/", include("apps.interventions.urls")),
    path("api/monitoring/", include("apps.monitoring.urls")),
    path("api/modelling/", include("apps.modelling.urls")),
    path("api/people/", include("apps.people.urls")),
    path("api/analytics/", include("apps.analytics.urls")),
    path("api/reporting/", include("apps.reporting.urls")),
    path("api/governance/", include("apps.governance.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
