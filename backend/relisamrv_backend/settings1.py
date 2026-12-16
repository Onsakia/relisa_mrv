"""Django settings for the ReLISA landscape restoration MRV platform (project package: relisamrv_backend)."""
import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv():
    """Read KEY=value lines from backend/.env (local runs). Real environment variables win; Docker sets its own."""
    f = BASE_DIR / ".env"
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()
env = os.environ.get

SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-only-change-me")
DEBUG = env("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS", "*").split(",")
CSRF_TRUSTED_ORIGINS = [o for o in env("DJANGO_CSRF_TRUSTED", "http://localhost:5173").split(",") if o]

# ---- GDAL / GEOS ----
# Linux and Docker find the libraries themselves. On Windows, GeoDjango needs the full path to the DLL files
# (a folder such as C:\OSGeo4W\bin is not enough). With OSGeo4W installed, they are found automatically;
# otherwise set GDAL_LIBRARY_PATH and GEOS_LIBRARY_PATH in backend/.env to the .dll files.
if os.name == "nt":
    import re as _re

    _root = Path(env("OSGEO4W_ROOT", r"C:\OSGeo4W"))
    _bin = _root / "bin"
    if _bin.is_dir():
        os.environ["PATH"] = str(_bin) + os.pathsep + os.environ.get("PATH", "")
        os.add_dll_directory(str(_bin))
        for _k, _sub in (("PROJ_LIB", "share/proj"), ("PROJ_DATA", "share/proj"), ("GDAL_DATA", "apps/gdal/share/gdal")):
            if (_root / _sub).is_dir():
                os.environ.setdefault(_k, str(_root / _sub))
        if not env("GDAL_LIBRARY_PATH"):
            _g = sorted(p for p in _bin.glob("gdal*.dll") if _re.fullmatch(r"gdal\d+\.dll", p.name))
            if _g:
                os.environ["GDAL_LIBRARY_PATH"] = str(_g[-1])
        if not env("GEOS_LIBRARY_PATH") and (_bin / "geos_c.dll").exists():
            os.environ["GEOS_LIBRARY_PATH"] = str(_bin / "geos_c.dll")

if env("GDAL_LIBRARY_PATH"):
    GDAL_LIBRARY_PATH = env("GDAL_LIBRARY_PATH")
if env("GEOS_LIBRARY_PATH"):
    GEOS_LIBRARY_PATH = env("GEOS_LIBRARY_PATH")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.gis",
    "rest_framework",
    "rest_framework_gis",
    "rest_framework_simplejwt",
    "django_filters",
    "corsheaders",
    "drf_spectacular",
    "apps.common",
    "apps.accounts",
    "apps.geo",
    "apps.sites",
    "apps.field",
    "apps.interventions",
    "apps.monitoring",
    "apps.modelling",
    "apps.people",
    "apps.analytics",
    "apps.reporting",
    "apps.governance",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.governance.middleware.AuditMiddleware",
]

ROOT_URLCONF = "relisamrv_backend.urls"
WSGI_APPLICATION = "relisamrv_backend.wsgi.application"
ASGI_APPLICATION = "relisamrv_backend.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {
    "default": {
        "ENGINE": "django.contrib.gis.db.backends.postgis",
        "NAME": env("POSTGRES_DB", "relisamrv"),
        "USER": env("POSTGRES_USER", "relisa"),
        "PASSWORD": env("POSTGRES_PASSWORD", "relisa"),
        "HOST": env("POSTGRES_HOST", "localhost"),
        "PORT": env("POSTGRES_PORT", "5433"),
        "CONN_MAX_AGE": 60,
    }
}

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

LANGUAGE_CODE = "en-za"
TIME_ZONE = "Africa/Johannesburg"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(env("MEDIA_ROOT", str(BASE_DIR / "media")))
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["apps.accounts.permissions.RoleModulePermission"],
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "apps.common.pagination.StandardPagination",
    "PAGE_SIZE": 25,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=int(env("JWT_ACCESS_HOURS", "8"))),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "ReLISA MRV API",
    "DESCRIPTION": "Landscape restoration monitoring, reporting and verification platform.",
    "VERSION": "1.0.0",
}

CORS_ALLOWED_ORIGINS = [o for o in env("CORS_ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o]
CORS_ALLOW_CREDENTIALS = True

# Personal data: salt for hashing phone numbers and other identifiers (POPIA layer).
PII_HASH_SALT = env("PII_HASH_SALT", "change-this-salt")
# ReLISA Collect (field app) API token; keep it in .env, never in the database or the repository.
RELISA_COLLECT_TOKEN = env("RELISA_COLLECT_TOKEN", "")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
}
