from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStamped


def default_risk():
    return {"fire": "Medium", "drought": "Medium", "tenure": "Low", "management": "Low", "finance": "Medium"}


class SystemConfig(models.Model):
    """Single row of platform-wide settings."""

    ci_level = models.PositiveIntegerField(default=90, choices=[(90, "90%"), (95, "95%")])
    min_group_size = models.PositiveIntegerField(default=5, help_text="Smallest group shown outside the project tier")
    blur_threatened = models.BooleanField(default=True)
    uncertainty_threshold_pct = models.FloatField(default=15)
    mc_iterations = models.PositiveIntegerField(default=10000)
    mc_method = models.CharField(max_length=12, default="LHS", choices=[("LHS", "Latin Hypercube"), ("random", "Simple random")])
    carbon_price_zar = models.FloatField(default=250)
    water_value_zar_m3 = models.FloatField(default=3.5)
    discount_rate_pct = models.FloatField(default=8)
    labour_zar_per_day = models.FloatField(default=230)
    equipment_zar_per_hour = models.FloatField(default=650)
    buffer_risk = models.JSONField(default=default_risk)

    class Meta:
        verbose_name = "system configuration"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class CodeList(models.Model):
    name = models.CharField(max_length=60, unique=True)

    def __str__(self):
        return self.name


class CodeValue(models.Model):
    code_list = models.ForeignKey(CodeList, on_delete=models.CASCADE, related_name="values")
    value = models.CharField(max_length=120)
    order = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)

    class Meta:
        unique_together = [("code_list", "value")]
        ordering = ["code_list", "order", "value"]


class DataSharingAgreement(TimeStamped):
    party = models.CharField(max_length=120)
    scope = models.CharField(max_length=200)
    starts = models.DateField(null=True, blank=True)
    ends = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=12, default="Draft")
    document = models.FileField(upload_to="dsa/", null=True, blank=True)


class HandoverComponent(TimeStamped):
    component = models.CharField(max_length=120)
    owner = models.CharField(max_length=120)
    stack = models.CharField(max_length=160)
    service_level = models.CharField(max_length=120)
    annual_cost_zar = models.FloatField(default=0)
    status = models.CharField(max_length=20, default="Planned")


class AuditLog(models.Model):
    at = models.DateTimeField(default=timezone.now, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    method = models.CharField(max_length=8)
    path = models.CharField(max_length=300)
    status = models.PositiveIntegerField()
    detail = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-at"]


class Task(TimeStamped):
    title = models.CharField(max_length=240)
    due = models.DateField()
    done = models.BooleanField(default=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="tasks")

    class Meta:
        ordering = ["done", "due"]


class Alert(TimeStamped):
    class Severity(models.TextChoices):
        HIGH = "High", "High"
        MEDIUM = "Medium", "Medium"
        LOW = "Low", "Low"

    severity = models.CharField(max_length=8, choices=Severity.choices)
    title = models.CharField(max_length=200)
    detail = models.CharField(max_length=300, blank=True)
    open = models.BooleanField(default=True)
    route = models.CharField(max_length=60, blank=True, help_text="Frontend page that deals with it")

    class Meta:
        ordering = ["-open", "severity", "-created_at"]


class Milestone(TimeStamped):
    code = models.CharField(max_length=10)
    name = models.CharField(max_length=200)
    due = models.DateField()
    status = models.CharField(max_length=20, default="Planned")

    class Meta:
        ordering = ["due"]
