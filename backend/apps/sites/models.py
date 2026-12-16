from django.conf import settings
from django.contrib.gis.db import models
from django.core.exceptions import ValidationError

from apps.common.models import SpatialTagged, TimeStamped

CF = 0.47  # carbon fraction of dry matter (IPCC default)
ROOT_SHOOT = 0.3  # default root:shoot used for the plot total; refine per biome
C_TO_CO2 = 44 / 12
GPS_LIMIT_M = 10
FENCE_BUFFER_M = 20


class Site(SpatialTagged):
    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        PLANNED = "Planned", "Planned"
        CLOSED = "Closed", "Closed"

    class Tenure(models.TextChoices):
        CPA = "Communal (CPA)", "Communal (CPA)"
        TRADITIONAL = "Communal (traditional council)", "Communal (traditional council)"
        PRIVATE = "Private freehold", "Private freehold"
        STATE = "State land", "State land"
        REFORM = "Land reform farm", "Land reform farm"

    code = models.CharField(max_length=12, unique=True)
    name = models.CharField(max_length=160)
    boundary = models.MultiPolygonField(srid=4326, null=True, blank=True)
    centroid = models.PointField(srid=4326, null=True, blank=True)
    area_ha = models.FloatField(null=True, blank=True)
    tenure = models.CharField(max_length=40, choices=Tenure.choices, default=Tenure.CPA)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PLANNED)
    since = models.DateField(null=True, blank=True)

    tag_geometry_field = "centroid"

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} {self.name}"

    def save(self, *args, **kwargs):
        if self.boundary is not None:
            self.centroid = self.boundary.point_on_surface
            # equal-area projection for hectares
            self.area_ha = round(self.boundary.transform(6933, clone=True).area / 10_000, 1)
        super().save(*args, **kwargs)


class Stratum(TimeStamped):
    code = models.CharField(max_length=30, unique=True)
    biome = models.ForeignKey("geo.Biome", on_delete=models.PROTECT, related_name="strata")
    soil_class = models.CharField(max_length=40)
    aridity_class = models.CharField(max_length=40, blank=True)
    description = models.TextField(blank=True)

    class Meta:
        verbose_name_plural = "strata"
        ordering = ["code"]

    def __str__(self):
        return self.code


class FencePair(TimeStamped):
    code = models.CharField(max_length=30, unique=True)
    site = models.ForeignKey(Site, on_delete=models.CASCADE, related_name="pairs")
    fence_line = models.LineStringField(srid=4326, null=True, blank=True)
    slope_matched = models.BooleanField(default=True)
    aspect_matched = models.BooleanField(default=True)
    soil_matched = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.code


class Plot(SpatialTagged):
    class Treatment(models.TextChoices):
        DEGRADED = "Degraded", "Degraded"
        RESTORING = "Restoring", "Restoring"
        INTACT = "Intact", "Intact"

    class Status(models.TextChoices):
        DRAFT = "Draft", "Draft"
        SUBMITTED = "Submitted", "Submitted"
        APPROVED = "Approved", "Approved"
        REJECTED = "Rejected", "Rejected"

    LANDFORMS = ["Crest", "Mid-slope", "Footslope", "Valley bottom", "Riparian / wetland", "Escarpment"]
    DEGRADATION = ["None", "Light", "Moderate", "Severe"]

    code = models.CharField(max_length=30, unique=True)
    site = models.ForeignKey(Site, on_delete=models.CASCADE, related_name="plots")
    pair = models.ForeignKey(FencePair, null=True, blank=True, on_delete=models.SET_NULL, related_name="plots")
    stratum = models.ForeignKey(Stratum, null=True, blank=True, on_delete=models.SET_NULL, related_name="plots")
    treatment = models.CharField(max_length=10, choices=Treatment.choices)
    location = models.PointField(srid=4326)
    landform = models.CharField(max_length=30, choices=[(x, x) for x in LANDFORMS], blank=True)
    degradation_class = models.CharField(max_length=10, choices=[(x, x) for x in DEGRADATION], blank=True)
    agb_t_ha = models.FloatField(null=True, blank=True, help_text="Above-ground biomass, t DM/ha")
    soc_t_ha = models.FloatField(null=True, blank=True, help_text="SOC 0–30 cm, tC/ha (ESM)")
    tco2_ha = models.FloatField(null=True, blank=True, editable=False, help_text="Total carbon, tCO2e/ha")
    canopy_pct = models.FloatField(null=True, blank=True)
    bare_pct = models.FloatField(null=True, blank=True)
    richness = models.PositiveIntegerField(null=True, blank=True)
    aci = models.FloatField(null=True, blank=True, help_text="Acoustic complexity index")
    infiltration_mm_h = models.FloatField(null=True, blank=True)
    gps_accuracy_m = models.FloatField(null=True, blank=True)
    fence_distance_m = models.FloatField(null=True, blank=True)
    survey_date = models.DateField(null=True, blank=True)
    enumerator = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="plots")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)

    tag_geometry_field = "location"

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.code

    @property
    def flags(self):
        f = []
        if self.gps_accuracy_m is not None and self.gps_accuracy_m > GPS_LIMIT_M:
            f.append(f"GPS > {GPS_LIMIT_M} m")
        if self.pair_id and self.fence_distance_m is not None and self.fence_distance_m < FENCE_BUFFER_M:
            f.append(f"Inside {FENCE_BUFFER_M} m fence buffer")
        if self.bare_pct is not None and self.bare_pct > 60:
            f.append("Bare ground outlier")
        return f

    def clean(self):
        if self.status == self.Status.APPROVED and self.gps_accuracy_m and self.gps_accuracy_m > GPS_LIMIT_M:
            raise ValidationError({"gps_accuracy_m": f"Cannot approve: GPS accuracy above {GPS_LIMIT_M} m."})

    def save(self, *args, **kwargs):
        if self.agb_t_ha is not None and self.soc_t_ha is not None:
            self.tco2_ha = round((self.agb_t_ha * CF * (1 + ROOT_SHOOT) + self.soc_t_ha) * C_TO_CO2, 1)
        super().save(*args, **kwargs)
