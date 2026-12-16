from django.contrib.gis.db import models
from django.contrib.gis.measure import D
from django.utils import timezone

from apps.common.models import SpatialTagged, TimeStamped


class FireHotspot(SpatialTagged):
    """Active-fire detection (e.g. VIIRS 375 m from NASA FIRMS)."""

    class Status(models.TextChoices):
        ALERT = "Alert"  # within 1.5 km of a site or inside an intervention polygon
        WATCH = "Watch"  # within 4 km
        OK = "OK", "OK"

    source_id = models.CharField(max_length=60, blank=True)
    detected_at = models.DateTimeField()
    location = models.PointField(srid=4326)
    frp_mw = models.FloatField(null=True, blank=True, help_text="Fire radiative power")
    nearest_site = models.ForeignKey("sites.Site", null=True, blank=True, on_delete=models.SET_NULL, related_name="fires")
    distance_km = models.FloatField(null=True, blank=True)
    intervention = models.ForeignKey("interventions.Intervention", null=True, blank=True, on_delete=models.SET_NULL, related_name="fires")
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.OK)
    acknowledged = models.BooleanField(default=False)
    acknowledged_by = models.ForeignKey("accounts.User", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    tag_geometry_field = "location"

    class Meta:
        ordering = ["-detected_at"]

    def classify(self):
        from apps.interventions.models import Intervention
        from apps.sites.models import Site

        self.intervention = Intervention.objects.filter(geom__dwithin=(self.location, D(km=1.5).km / 111.0)).first()
        site = (Site.objects.exclude(centroid__isnull=True)
                .filter(centroid__dwithin=(self.location, 0.5)).first())
        if site:
            self.nearest_site = site
            self.distance_km = round(site.centroid.distance(self.location) * 111.0, 1)
        if self.intervention or (self.distance_km is not None and self.distance_km < 1.5):
            self.status = self.Status.ALERT
        elif self.distance_km is not None and self.distance_km < 4:
            self.status = self.Status.WATCH
        else:
            self.status = self.Status.OK

    def save(self, *args, **kwargs):
        if kwargs.pop("classify", True):
            self.classify()
        super().save(*args, **kwargs)


class DroughtIndex(models.Model):
    province = models.ForeignKey("geo.Province", on_delete=models.CASCADE, related_name="drought")
    month = models.DateField()
    spei3 = models.FloatField()

    class Meta:
        unique_together = [("province", "month")]
        ordering = ["month"]


class LeakageBelt(TimeStamped):
    site = models.OneToOneField("sites.Site", on_delete=models.CASCADE, related_name="leakage_belt")
    belt_km = models.FloatField(default=3)
    ring = models.MultiPolygonField(srid=4326, null=True, blank=True)
    project_ndvi_change = models.FloatField(default=0)
    belt_ndvi_change = models.FloatField(default=0)
    herd_baseline = models.PositiveIntegerField(default=0)
    herd_now = models.PositiveIntegerField(default=0)

    @property
    def deduction_pct(self):
        herd = (self.herd_now / self.herd_baseline - 1) * 20 if self.herd_baseline else 0
        return max(0.0, round(-self.belt_ndvi_change * 100 + herd, 1))

    @property
    def status(self):
        ratio = self.herd_now / self.herd_baseline if self.herd_baseline else 1
        if self.belt_ndvi_change < -0.02 or ratio > 1.3:
            return "Leakage risk"
        return "Watch" if self.belt_ndvi_change < 0 else "OK"


class NDVIObservation(models.Model):
    """Monthly NDVI per plot (from GEE) with the rainfall used to adjust it."""

    plot = models.ForeignKey("sites.Plot", on_delete=models.CASCADE, related_name="ndvi")
    month = models.DateField()
    ndvi = models.FloatField()
    rainfall_mm = models.FloatField(null=True, blank=True)

    class Meta:
        unique_together = [("plot", "month")]
        ordering = ["month"]


class AcousticDeployment(TimeStamped):
    class Edge(models.TextChoices):
        BIRDNET = "On-device BirdNET", "On-device BirdNET"
        RAW = "Raw upload", "Raw upload"

    code = models.CharField(max_length=20, unique=True)
    plot = models.ForeignKey("sites.Plot", on_delete=models.CASCADE, related_name="recorders")
    deployed = models.DateField()
    retrieved = models.DateField(null=True, blank=True)
    hours = models.FloatField(default=0)
    detections = models.PositiveIntegerField(default=0)
    species = models.PositiveIntegerField(default=0)
    aci = models.FloatField(null=True, blank=True)
    adi = models.FloatField(null=True, blank=True)
    edge_mode = models.CharField(max_length=20, choices=Edge.choices, default=Edge.BIRDNET)
    raw_gb = models.FloatField(default=0)
    uploaded_gb = models.FloatField(default=0)

    @property
    def status(self):
        return "Retrieved" if self.retrieved else "Deployed"


class SpeciesDetection(models.Model):
    deployment = models.ForeignKey(AcousticDeployment, on_delete=models.CASCADE, related_name="detections_list")
    species = models.CharField(max_length=120)
    count = models.PositiveIntegerField()
    mean_confidence = models.FloatField(null=True, blank=True)


class WaterPoint(SpatialTagged):
    TYPES = ["River", "Stream", "Spring", "Dam", "Wetland", "Borehole"]
    code = models.CharField(max_length=20, unique=True)
    site = models.ForeignKey("sites.Site", on_delete=models.CASCADE, related_name="water_points")
    type = models.CharField(max_length=12, choices=[(t, t) for t in TYPES])
    location = models.PointField(srid=4326)
    ph = models.FloatField(null=True, blank=True)
    ec_us_cm = models.FloatField(null=True, blank=True)
    turbidity_ntu = models.FloatField(null=True, blank=True)
    riparian_condition = models.CharField(max_length=10, blank=True)
    bank_erosion = models.CharField(max_length=10, blank=True)
    date = models.DateField(default=timezone.localdate)

    tag_geometry_field = "location"


class SpeciesRecord(TimeStamped):
    THREATENED = {"Vulnerable", "Endangered", "Critically Endangered"}
    plot = models.ForeignKey("sites.Plot", on_delete=models.CASCADE, related_name="species")
    species = models.CharField(max_length=120)
    group = models.CharField(max_length=20)
    iucn = models.CharField(max_length=30)
    count = models.PositiveIntegerField(default=1)
    date = models.DateField(default=timezone.localdate)
    location = models.PointField(srid=4326, null=True, blank=True)

    @property
    def threatened(self):
        return self.iucn in self.THREATENED
