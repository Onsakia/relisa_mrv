"""Base viewsets with the platform-wide scope filters.

Every list endpoint accepts the same query parameters as the frontend filter bar:
prov, dist, lm, ward, biome, catch, site. Each viewset maps them to its own
field paths in ``scope_fields``. A user whose account is limited to a province
only ever sees records from that province.
"""
from rest_framework import viewsets
from rest_framework.decorators import api_view

DEFAULT_SCOPE = {
    "prov": "province__code",
    "dist": "district__name",
    "lm": "local_municipality__name",
    "ward": "ward__code",
    "biome": "biome__name",
    "catch": "catchment__code",
    "site": "site__code",
}


def apply_scope(qs, params, scope_fields, user=None):
    for key, path in scope_fields.items():
        value = params.get(key)
        if value and path:
            qs = qs.filter(**{path: value})
    prov_path = scope_fields.get("prov")
    if user is not None and getattr(user, "is_authenticated", False) and prov_path:
        scope = getattr(user, "scope_province_id", None)
        if scope:
            qs = qs.filter(**{prov_path.replace("__code", "_id") if prov_path.endswith("__code") else prov_path: scope})
    return qs


class ScopedViewSet(viewsets.ModelViewSet):
    """ModelViewSet with scope filters, search and ordering."""

    module = None
    scope_fields = DEFAULT_SCOPE
    ordering_fields = "__all__"

    def get_queryset(self):
        qs = super().get_queryset()
        return apply_scope(qs, self.request.query_params, self.scope_fields, self.request.user)


class ScopedReadOnlyViewSet(viewsets.ReadOnlyModelViewSet):
    module = None
    scope_fields = DEFAULT_SCOPE
    ordering_fields = "__all__"

    def get_queryset(self):
        qs = super().get_queryset()
        return apply_scope(qs, self.request.query_params, self.scope_fields, self.request.user)


def scope(**overrides):
    """Return DEFAULT_SCOPE with some paths replaced (None removes a key)."""
    d = dict(DEFAULT_SCOPE)
    d.update(overrides)
    return {k: v for k, v in d.items() if v}


def module_api(module, methods=("GET",)):
    """Function-view decorator that tags the view with its module for RoleModulePermission."""

    def deco(fn):
        view = api_view(list(methods))(fn)
        view.cls.module = module
        return view

    return deco
