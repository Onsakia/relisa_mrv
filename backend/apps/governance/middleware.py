"""Records every write request (POST, PUT, PATCH, DELETE) to the API in AuditLog."""
import logging

log = logging.getLogger(__name__)
WRITE = {"POST", "PUT", "PATCH", "DELETE"}
SKIP = ("/api/auth/",)


class AuditMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.method in WRITE and request.path.startswith("/api/") and not request.path.startswith(SKIP):
            try:
                from .models import AuditLog

                user = getattr(request, "user", None)
                if user is None or not user.is_authenticated:
                    # JWT users are authenticated inside DRF; read it from the rendered request if present
                    user = getattr(getattr(response, "renderer_context", {}).get("request", None), "user", None)
                AuditLog.objects.create(
                    user=user if user is not None and user.is_authenticated else None,
                    method=request.method, path=request.path[:300], status=response.status_code,
                )
            except Exception:  # never block a request because the audit write failed
                log.exception("Audit write failed")
        return response
