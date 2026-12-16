from django.contrib.gis.db import models
from django.utils import timezone

from apps.common.models import SpatialTagged, TimeStamped

C_TO_CO2 = 44 / 12
DIESEL_KG_CO2_PER_L = 2.68
GWP_CH4 = 28  # IPCC AR5, as used for ETF reporting
BIOCHAR_FCP_WOOD = 0.77


class RestorationOption(TimeStamped):
    code = models.CharField(max_length=8, unique=True)
    name = models.CharField(max_length=120)
    landform = models.CharField(max_length=60)
    degradation = models.CharField(max_length=40)
    capex_per_ha = models.FloatField(help_text="ZAR/ha")
    opex_per_ha_yr = models.FloatField(help_text="ZAR/ha/yr")
    opex_years = models.PositiveIntegerField(default=5)
    tco2_per_ha_yr = models.FloatField()
    water_m3_per_ha_yr = models.FloatField(default=0)
    jobs_per_100ha = models.FloatField(default=0)
    suitable_ha = models.FloatField(default=0, help_text="Area where the option fits, for the cost curve")

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} {self.name}"


class Intervention(SpatialTagged):
    class Status(models.TextChoices):
        PLANNED = "Planned", "Planned"
        ACTIVE = "Active", "Active"
        COMPLETE = "Complete", "Complete"

    class Funding(models.TextChoices):
        PUBLIC = "Public grant (EPWP / NRM)", "Public grant (EPWP / NRM)"
        PRIVATE = "Private capex", "Private capex"
        CARBON = "Carbon pre-finance", "Carbon pre-finance"
        DONOR = "Donor grant", "Donor grant"

    class Additionality(models.TextChoices):
        ELIGIBLE = "Eligible", "Eligible"
        REVIEW = "Review", "Review"
        NOT_ADDITIONAL = "Not additional", "Not additional"

    code = models.CharField(max_length=20, unique=True)
    option = models.ForeignKey(RestorationOption, on_delete=models.PROTECT, related_name="interventions")
    site = models.ForeignKey("sites.Site", on_delete=models.CASCADE, related_name="interventions")
    geom = models.MultiPolygonField(srid=4326)
    area_ha = models.FloatField(null=True, blank=True)
    start = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PLANNED)
    spent_zar = models.FloatField(default=0)
    funding = models.CharField(max_length=40, choices=Funding.choices, default=Funding.DONOR)
    legal_obligation = models.BooleanField(default=False, help_text="Work required by law, e.g. CARA Category 1b clearing")
    overlap_pct = models.FloatField(default=0, help_text="Overlap with state-funded clearing polygons")
    additionality = models.CharField(max_length=16, choices=Additionality.choices, default=Additionality.REVIEW, editable=False)

    tag_geometry_field = "geom"

    class Meta:
        ordering = ["code"]

    def assess_additionality(self):
        if self.legal_obligation and self.funding != self.Funding.CARBON:
            return self.Additionality.NOT_ADDITIONAL
        if self.overlap_pct > 40 or self.funding == self.Funding.PUBLIC:
            return self.Additionality.REVIEW
        return self.Additionality.ELIGIBLE

    def compute_overlap(self):
        """Share of this polygon inside state-funded clearing polygons (BaselineOverlay)."""
        overlays = StateClearingPolygon.objects.filter(geom__intersects=self.geom)
        if not overlays.exists():
            return 0.0
        inter = sum(self.geom.intersection(o.geom).area for o in overlays)
        return round(min(100.0, inter / self.geom.area * 100), 1) if self.geom.area else 0.0

    def save(self, *args, **kwargs):
        recompute = kwargs.pop("recompute_overlap", False)
        if self.geom is not None:
            self.area_ha = round(self.geom.transform(6933, clone=True).area / 10_000, 1)
            if self.pk is None or recompute:
                try:
                    self.overlap_pct = self.compute_overlap()
                except Exception:  # overlay table empty or geometry issue
                    pass
        self.additionality = self.assess_additionality()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.code


class StateClearingPolygon(models.Model):
    """Polygons already cleared under state programmes; used for the double-counting check."""

    source = models.CharField(max_length=80, default="Working for Water")
    year = models.PositiveIntegerField(null=True, blank=True)
    geom = models.MultiPolygonField(srid=4326)


class ActivityLog(TimeStamped):
    LABOUR_ZAR_PER_DAY = 230
    EQUIPMENT_ZAR_PER_H = 650

    intervention = models.ForeignKey(Intervention, on_delete=models.CASCADE, related_name="activities")
    date = models.DateField(default=timezone.localdate)
    person_days = models.FloatField()
    women_pct = models.FloatField(default=0)
    youth_pct = models.FloatField(default=0)
    equipment_hours = models.FloatField(default=0)
    materials_zar = models.FloatField(default=0)
    total_zar = models.FloatField(editable=False, default=0)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-date"]

    def save(self, *args, **kwargs):
        from apps.governance.models import SystemConfig

        cfg = SystemConfig.get()
        self.total_zar = round(self.person_days * cfg.labour_zar_per_day + self.equipment_hours * cfg.equipment_zar_per_hour + self.materials_zar, 2)
        super().save(*args, **kwargs)


class BiocharBatch(TimeStamped):
    class Feedstock(models.TextChoices):
        IAP = "Invasive alien clearing (wattle)", "Invasive alien clearing (wattle)"
        ENCROACHER = "Encroacher bush (Vachellia)", "Encroacher bush (Vachellia)"
        RESIDUE = "Agricultural residue", "Agricultural residue"
        INDIGENOUS = "Indigenous woodland", "Indigenous woodland"

    ELIGIBLE = {Feedstock.IAP, Feedstock.ENCROACHER, Feedstock.RESIDUE}

    code = models.CharField(max_length=20, unique=True)
    date = models.DateField(default=timezone.localdate)
    feedstock = models.CharField(max_length=40, choices=Feedstock.choices)
    pyrolysis_temp_c = models.FloatField()
    h_corg = models.FloatField(null=True, blank=True, help_text="Molar H:Corg ratio from the lab")
    tonnes = models.FloatField()
    site = models.ForeignKey("sites.Site", on_delete=models.PROTECT, related_name="biochar")
    area_ha = models.FloatField(default=0)
    transport_km = models.FloatField(default=0)
    diesel_l = models.FloatField(default=0)
    reactor_ch4_kg = models.FloatField(default=0)
    gross_tco2e = models.FloatField(editable=False, default=0)
    transport_tco2e = models.FloatField(editable=False, default=0)
    reactor_tco2e = models.FloatField(editable=False, default=0)
    net_tco2e = models.FloatField(editable=False, default=0)

    class Meta:
        ordering = ["-date"]
        verbose_name_plural = "biochar batches"

    @property
    def eligible(self):
        return self.feedstock in self.ELIGIBLE

    @property
    def fperm(self):
        """Permanent fraction after 100 years by production temperature.

        Defaults from IPCC 2019 Refinement Vol. 4 Ch. 2 Appendix 4; confirm before use.
        """
        t = self.pyrolysis_temp_c
        return 0.89 if t > 600 else 0.80 if t >= 450 else 0.65

    def save(self, *args, **kwargs):
        self.gross_tco2e = round(self.tonnes * BIOCHAR_FCP_WOOD * self.fperm * C_TO_CO2, 2)
        self.transport_tco2e = round(self.diesel_l * DIESEL_KG_CO2_PER_L / 1000, 3)
        self.reactor_tco2e = round(self.reactor_ch4_kg * GWP_CH4 / 1000, 3)
        self.net_tco2e = round(self.gross_tco2e - self.transport_tco2e - self.reactor_tco2e, 2) if self.eligible else 0
        super().save(*args, **kwargs)


class GrazingCamp(TimeStamped):
    code = models.CharField(max_length=20, unique=True)
    site = models.ForeignKey("sites.Site", on_delete=models.CASCADE, related_name="camps")
    area_ha = models.FloatField()
    lsu = models.FloatField(help_text="Large stock units")
    rest_days = models.PositiveIntegerField(default=0)
    last_grazed = models.DateField(null=True, blank=True)
    grass_kg_dm_ha = models.FloatField(null=True, blank=True)
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)


class FollowUp(TimeStamped):
    class Status(models.TextChoices):
        DUE = "Due", "Due"
        DONE = "Done", "Done"
        OVERDUE = "Overdue", "Overdue"

    intervention = models.ForeignKey(Intervention, on_delete=models.CASCADE, related_name="followups")
    round = models.PositiveIntegerField(default=1)
    due = models.DateField()
    done_at = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["due"]

    @property
    def status(self):
        if self.done_at:
            return self.Status.DONE
        return self.Status.OVERDUE if self.due < timezone.localdate() else self.Status.DUE
