from django.conf import settings
from django.db import models

from apps.common.models import TimeStamped


class ComplianceItem(TimeStamped):
    framework = models.CharField(max_length=80)
    instrument = models.CharField(max_length=160)
    contribution = models.TextField()
    page_route = models.CharField(max_length=60, blank=True, help_text="Frontend route that produces it")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order"]


class Report(TimeStamped):
    class Kind(models.TextChoices):
        MILESTONE = "Milestone", "Milestone"
        PROGRESS = "Progress", "Progress"
        CONVENTION = "Convention", "Convention"
        FUNDER = "Funder", "Funder"

    title = models.CharField(max_length=200)
    kind = models.CharField(max_length=12, choices=Kind.choices)
    snapshot = models.CharField(max_length=20, default="2026 v2")
    status = models.CharField(max_length=12, default="Draft")
    content = models.JSONField(default=dict, blank=True)
    generated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    generated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
