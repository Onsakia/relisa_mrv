from django.db import models

from apps.common.models import TimeStamped


class Indicator(TimeStamped):
    """One definition per indicator; charts and exports read from here."""

    code = models.CharField(max_length=10, unique=True)
    name = models.CharField(max_length=120)
    formula = models.CharField(max_length=240)
    unit = models.CharField(max_length=30)
    aggregation = models.CharField(max_length=30, help_text="Sum, area-weighted, mean, ratio…")
    reports_to = models.CharField(max_length=80)
    source_module = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} {self.name}"
