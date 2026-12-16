"""People, safeguards and economics.

Personal information (POPIA) lives only in Household. Identifiers are hashed on
save, locations are generalised to the ward, and serializers hide personal
fields from roles outside the project tier. Everything published goes through
WardSurveySummary, which suppresses groups smaller than the configured minimum.
"""
import hashlib

from django.conf import settings
from django.contrib.gis.db import models
from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.common.models import TimeStamped


def pii_hash(value: str) -> str:
    return hashlib.sha256((settings.PII_HASH_SALT + (value or "")).encode()).hexdigest() if value else ""


class Household(TimeStamped):
    ward = models.ForeignKey("geo.Ward", on_delete=models.PROTECT, related_name="households")
    consent = models.BooleanField(default=False)
    consent_date = models.DateField(null=True, blank=True)
    head_name = models.CharField(max_length=120, blank=True, help_text="Personal; removed before analysis")
    phone = models.CharField(max_length=30, blank=True, help_text="Never stored in clear; hashed on save")
    phone_hash = models.CharField(max_length=64, blank=True, editable=False)
    size = models.PositiveIntegerField(null=True, blank=True)
    main_income = models.CharField(max_length=40, blank=True)
    income_bracket = models.CharField(max_length=30, blank=True)
    livestock_lsu = models.FloatField(null=True, blank=True)
    supports_restoration = models.BooleanField(null=True)
    willing_to_participate = models.BooleanField(null=True)
    language = models.CharField(max_length=20, blank=True)

    def clean(self):
        if not self.consent:
            raise ValidationError("A household record needs recorded consent.")

    def save(self, *args, **kwargs):
        if self.phone:
            self.phone_hash = pii_hash(self.phone)
            self.phone = ""
        if self.consent and not self.consent_date:
            self.consent_date = timezone.localdate()
        super().save(*args, **kwargs)


class WardSurveySummary(TimeStamped):
    """Aggregated household results per ward and snapshot; safe to publish once n ≥ minimum."""

    ward = models.ForeignKey("geo.Ward", on_delete=models.CASCADE, related_name="survey_summaries")
    snapshot = models.CharField(max_length=20, default="2026 v2")
    households = models.PositiveIntegerField(default=0)
    mean_size = models.FloatField(null=True, blank=True)
    main_income = models.CharField(max_length=40, blank=True)
    support_pct = models.FloatField(null=True, blank=True)
    willing_pct = models.FloatField(null=True, blank=True)
    jobs_fte = models.FloatField(default=0)

    class Meta:
        unique_together = [("ward", "snapshot")]


class JobRecord(TimeStamped):
    month = models.DateField()
    intervention = models.ForeignKey("interventions.Intervention", null=True, blank=True, on_delete=models.SET_NULL, related_name="jobs")
    province = models.ForeignKey("geo.Province", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    workers = models.PositiveIntegerField()
    women = models.PositiveIntegerField(default=0)
    youth = models.PositiveIntegerField(default=0)
    person_days = models.FloatField(default=0)

    class Meta:
        ordering = ["month"]


class Grievance(TimeStamped):
    class Status(models.TextChoices):
        OPEN = "Open", "Open"
        IN_PROGRESS = "In progress", "In progress"
        RESOLVED = "Resolved", "Resolved"

    site = models.ForeignKey("sites.Site", on_delete=models.CASCADE, related_name="grievances")
    date = models.DateField(default=timezone.localdate)
    topic = models.CharField(max_length=240)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    resolution = models.TextField(blank=True)


class CarbonRightsAgreement(TimeStamped):
    class Status(models.TextChoices):
        DRAFT = "Draft", "Draft"
        IN_PROGRESS = "In progress", "In progress"
        SIGNED = "Signed", "Signed"

    site = models.OneToOneField("sites.Site", on_delete=models.CASCADE, related_name="rights")
    rights_holder = models.CharField(max_length=120)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    fpic_status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    resolution_date = models.DateField(null=True, blank=True)
    document = models.FileField(upload_to="rights/", null=True, blank=True)

    @property
    def issuance_blocked(self):
        return self.status != self.Status.SIGNED or self.fpic_status != self.Status.SIGNED


class BenefitSharingContract(TimeStamped):
    code = models.CharField(max_length=20, unique=True)
    site = models.ForeignKey("sites.Site", on_delete=models.CASCADE, related_name="contracts")
    community_pct = models.FloatField()
    landholder_pct = models.FloatField()
    implementer_pct = models.FloatField()
    admin_pct = models.FloatField()
    status = models.CharField(max_length=12, choices=CarbonRightsAgreement.Status.choices, default="Draft")

    def clean(self):
        total = self.community_pct + self.landholder_pct + self.implementer_pct + self.admin_pct
        if abs(total - 100) > 0.01:
            raise ValidationError(f"Shares must add up to 100% (now {total}%).")

    def disburse(self, credits: float, price: float, buffer_pct: float):
        net = credits * price * (1 - buffer_pct / 100)
        return {
            "net_revenue": round(net),
            "community": round(net * self.community_pct / 100),
            "landholder": round(net * self.landholder_pct / 100),
            "implementer": round(net * self.implementer_pct / 100),
            "admin_reserve": round(net * self.admin_pct / 100),
        }


class Payment(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "Pending", "Pending"
        PAID = "Paid", "Paid"

    contract = models.ForeignKey(BenefitSharingContract, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments")
    ward = models.ForeignKey("geo.Ward", on_delete=models.PROTECT, related_name="payments")
    site = models.ForeignKey("sites.Site", null=True, blank=True, on_delete=models.SET_NULL, related_name="payments")
    date = models.DateField(default=timezone.localdate)
    recipient = models.CharField(max_length=80)
    type = models.CharField(max_length=40)
    amount_zar = models.FloatField()
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.PENDING)


class LivestockWard(TimeStamped):
    ward = models.OneToOneField("geo.Ward", on_delete=models.CASCADE, related_name="livestock")
    lsu = models.FloatField()
    capacity_lsu = models.FloatField()

    @property
    def stocking_ratio(self):
        return round(self.lsu / self.capacity_lsu, 2) if self.capacity_lsu else None


class PIIField(TimeStamped):
    """Register of personal-information fields and how each is treated."""

    class Classification(models.TextChoices):
        PERSONAL = "Personal", "Personal"
        SPECIAL = "Special personal", "Special personal"
        NONE = "Not personal", "Not personal"

    field = models.CharField(max_length=80)
    form = models.CharField(max_length=30)
    classification = models.CharField(max_length=20, choices=Classification.choices)
    treatment = models.CharField(max_length=80)
    status = models.CharField(max_length=20)
