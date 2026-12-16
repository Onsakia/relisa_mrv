from django.apps import AppConfig


class ModellingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.modelling"
    label = "modelling"
    verbose_name = "Models and accounting"
