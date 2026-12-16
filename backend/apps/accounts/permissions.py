"""Role-based access by module.

Each viewset declares ``module``. A role may read a module, write to it, both, or
neither. This mirrors the role switcher in the frontend.
"""
from rest_framework.permissions import SAFE_METHODS, BasePermission

ALL = "*"

READ = {
    "ADMIN": ALL,
    "ANALYST": {"explore", "home", "geo", "sites", "collect", "lims", "interventions", "monitoring", "modelling", "people", "analytics", "reporting", "config"},
    "ENUMERATOR": {"explore", "home", "geo", "sites", "collect", "lims", "interventions", "config"},
    "LAB": {"explore", "home", "geo", "lims", "config"},
    "VIEWER": {"explore", "home", "geo", "analytics", "reporting", "config"},
    "PUBLIC": {"public"},
}

WRITE = {
    "ADMIN": ALL,
    "ANALYST": {"home", "geo", "sites", "collect", "lims", "interventions", "monitoring", "modelling", "people", "analytics", "reporting"},
    "ENUMERATOR": {"home", "collect", "interventions"},
    "LAB": {"lims"},
    "VIEWER": set(),
    "PUBLIC": set(),
}

PERSONAL_DATA_ROLES = {"ADMIN", "ANALYST"}


def _allowed(table, role, module):
    allowed = table.get(role, set())
    return allowed == ALL or module in allowed


class RoleModulePermission(BasePermission):
    message = "Your role does not give access to this module."

    def has_permission(self, request, view):
        module = getattr(view, "module", None)
        if module == "public":
            return request.method in SAFE_METHODS
        user = request.user
        if not user or not user.is_authenticated:
            return False
        role = user.effective_role
        if module is None:
            return role == "ADMIN"
        if request.method in SAFE_METHODS:
            return _allowed(READ, role, module)
        return _allowed(WRITE, role, module)


def can_see_personal_data(user):
    return bool(user and user.is_authenticated and user.effective_role in PERSONAL_DATA_ROLES)
