from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStamped


class Snapshot(TimeStamped):
    """Locked yearly dataset that model runs and reports are built on."""

    label = models.CharField(max_length=20, unique=True)
    locked = models.BooleanField(default=False)
    locked_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-label"]

    def __str__(self):
        return self.label


class ModelRun(TimeStamped):
    class Model(models.TextChoices):
        BIOMASS = "biomass", "Biomass allometry"
        ROTHC = "rothc", "RothC"
        SWAT = "swat", "SWAT+"
        LDN = "ldn", "Trends.Earth LDN"
        MONTECARLO = "montecarlo", "Monte Carlo"

    class Status(models.TextChoices):
        QUEUED = "Queued", "Queued"
        RUNNING = "Running", "Running"
        COMPLETE = "Complete", "Complete"
        FAILED = "Failed", "Failed"
        EXTERNAL = "Waiting for external run", "Waiting for external run"

    model = models.CharField(max_length=12, choices=Model.choices)
    snapshot = models.ForeignKey(Snapshot, null=True, blank=True, on_delete=models.SET_NULL, related_name="runs")
    started = models.DateTimeField(default=timezone.now)
    finished = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.QUEUED)
    params = models.JSONField(default=dict, blank=True)
    result = models.JSONField(default=dict, blank=True)
    message = models.TextField(blank=True)
    run_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-started"]

    @property
    def duration(self):
        if not self.finished:
            return None
        return max(0.0, round((self.finished - self.started).total_seconds(), 1))


class MCParameter(TimeStamped):
    class Dist(models.TextChoices):
        NORMAL = "N", "Normal (a=mean, b=sd)"
        LOGNORMAL = "LN", "Lognormal (a=mean, b=log-sd)"
        TRIANGULAR = "T", "Triangular (a=min, b=mode, c=max)"
        UNIFORM = "U", "Uniform (a=min, b=max)"

    key = models.CharField(max_length=20, unique=True)
    label = models.CharField(max_length=120)
    module = models.CharField(max_length=60, help_text="Source module of the input")
    dist = models.CharField(max_length=2, choices=Dist.choices)
    a = models.FloatField()
    b = models.FloatField()
    c = models.FloatField(null=True, blank=True)
    active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "key"]

    def to_param(self):
        from .services.montecarlo import Param

        return Param(self.key, self.label, self.module, self.dist, self.a, self.b, self.c)


class GHGCategory(TimeStamped):
    """Net removals by IPCC AFOLU category for a snapshot (negative = removal)."""

    snapshot = models.ForeignKey(Snapshot, on_delete=models.CASCADE, related_name="ghg")
    code = models.CharField(max_length=8)
    name = models.CharField(max_length=120)
    area_ha = models.FloatField(null=True, blank=True)
    tco2e_yr = models.FloatField()
    uncertainty_pct = models.FloatField()

    class Meta:
        unique_together = [("snapshot", "code")]
        ordering = ["code"]
        verbose_name_plural = "GHG categories"


class BufferEvent(TimeStamped):
    """Issuance or reversal recorded against the buffer pool."""

    class Kind(models.TextChoices):
        ISSUANCE = "Issuance", "Issuance"
        REVERSAL = "Reversal", "Reversal"

    year = models.PositiveIntegerField()
    kind = models.CharField(max_length=10, choices=Kind.choices)
    tco2e = models.FloatField()
    cause = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["year", "kind"]
