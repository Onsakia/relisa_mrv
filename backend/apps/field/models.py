from django.conf import settings
from django.contrib.gis.db import models
from django.utils import timezone

from apps.common.models import TimeStamped


class FormVersion(TimeStamped):
    form_id = models.CharField(max_length=30)
    name = models.CharField(max_length=160)
    version = models.CharField(max_length=10)
    fields_count = models.PositiveIntegerField(default=0)
    published = models.DateField(default=timezone.localdate)
    notes = models.TextField(blank=True)
    xlsform = models.FileField(upload_to="forms/", null=True, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        unique_together = [("form_id", "version")]
        ordering = ["form_id", "-published"]

    def __str__(self):
        return f"{self.form_id} v{self.version}"


class Device(TimeStamped):
    class Status(models.TextChoices):
        SYNCED = "Synced", "Synced"
        PENDING = "Pending sync", "Pending sync"
        OFFLINE = "Offline", "Offline"

    code = models.CharField(max_length=20, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="devices")
    site = models.ForeignKey("sites.Site", null=True, blank=True, on_delete=models.SET_NULL, related_name="devices")
    last_sync = models.DateTimeField(null=True, blank=True)
    pending_records = models.PositiveIntegerField(default=0)
    storage_pct = models.PositiveIntegerField(default=0)
    app_version = models.CharField(max_length=12, blank=True)
    network = models.CharField(max_length=10, blank=True)

    @property
    def status(self):
        if self.pending_records > 25:
            return self.Status.PENDING
        if not self.last_sync or (timezone.now() - self.last_sync).days > 7:
            return self.Status.OFFLINE
        return self.Status.SYNCED

    def __str__(self):
        return self.code


class Submission(TimeStamped):
    """One survey from ReLISA Collect (the EC Carbon & Biodiversity Survey app), or entered on the platform."""

    class Status(models.TextChoices):
        SUBMITTED = "Submitted", "Submitted"
        APPROVED = "Approved", "Approved"
        REJECTED = "Rejected", "Rejected"

    class Sync(models.TextChoices):
        DRAFT = "Draft", "Draft"
        PENDING = "Pending sync", "Pending sync"
        SYNCED = "Synced", "Synced"
        ERROR = "Sync error", "Sync error"

    MODULES = ["Biomass", "Biodiversity", "Soil carbon", "Water & hydrology", "Socio-economic"]

    survey_uid = models.CharField(max_length=64, unique=True, null=True, blank=True, help_text="ID of the survey in ReLISA Collect")
    source = models.CharField(max_length=20, default="ReLISA Collect")
    sync_status = models.CharField(max_length=12, choices=Sync.choices, default=Sync.SYNCED)
    sync_error = models.CharField(max_length=200, blank=True)
    modules = models.JSONField(default=list, blank=True)
    plot_code = models.CharField(max_length=30, blank=True, help_text="Plot ID as typed in the field")
    site_name = models.CharField(max_length=120, blank=True)
    province_name = models.CharField(max_length=40, blank=True)
    location = models.PointField(srid=4326, null=True, blank=True)
    photos_count = models.PositiveIntegerField(default=0)

    form = models.ForeignKey(FormVersion, on_delete=models.PROTECT, related_name="submissions")
    plot = models.ForeignKey("sites.Plot", null=True, blank=True, on_delete=models.SET_NULL, related_name="submissions")
    enumerator = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="submissions")
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="submissions")
    payload = models.JSONField(default=dict)
    gps_accuracy_m = models.FloatField(null=True, blank=True)
    flags = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.SUBMITTED)
    submitted_at = models.DateTimeField(default=timezone.now)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-submitted_at"]


class Instrument(TimeStamped):
    code = models.CharField(max_length=12, unique=True)
    name = models.CharField(max_length=120)
    used_for = models.CharField(max_length=160, blank=True)
    last_calibrated = models.DateField(null=True, blank=True)
    next_due = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["code"]

    @property
    def status(self):
        if not self.next_due:
            return "Unknown"
        today = timezone.localdate()
        if self.next_due < today:
            return "Overdue"
        return "Due" if (self.next_due - today).days <= 7 else "OK"

    def __str__(self):
        return f"{self.code} {self.name}"


class LabMethod(models.Model):
    name = models.CharField(max_length=80, unique=True)
    reference = models.CharField(max_length=120, blank=True)
    output = models.CharField(max_length=40, blank=True)

    def __str__(self):
        return self.name


class LabBatch(TimeStamped):
    class Method(models.TextChoices):
        DRY = "Dry combustion", "Dry combustion"
        WB = "Walkley-Black", "Walkley-Black"

    code = models.CharField(max_length=20, unique=True)
    date = models.DateField()
    method = models.CharField(max_length=20, choices=Method.choices, default=Method.DRY)
    crm_recovery_pct = models.FloatField(null=True, blank=True)
    duplicate_rpd_pct = models.FloatField(null=True, blank=True)
    blank_value = models.FloatField(null=True, blank=True)
    analyst = models.CharField(max_length=80, blank=True)
    instrument = models.ForeignKey(Instrument, null=True, blank=True, on_delete=models.SET_NULL, related_name="batches")
    signed_off_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-date"]
        verbose_name_plural = "lab batches"

    @property
    def status(self):
        if self.crm_recovery_pct is None or self.duplicate_rpd_pct is None:
            return "Running"
        ok = 90 <= self.crm_recovery_pct <= 110 and self.duplicate_rpd_pct <= 10
        return "Passed" if ok else "Flagged"

    def __str__(self):
        return self.code


class SoilSample(TimeStamped):
    PIPELINE = ["Collected", "In transit", "Received", "Prepared", "Analysed", "QA passed"]
    DEPTHS = ["0–10", "10–20", "20–30"]

    barcode = models.CharField(max_length=20, unique=True)
    plot = models.ForeignKey("sites.Plot", on_delete=models.CASCADE, related_name="samples")
    point_label = models.CharField(max_length=20, default="Centre")
    depth = models.CharField(max_length=6, choices=[(d, d) for d in DEPTHS])
    ring_volume_cm3 = models.FloatField(null=True, blank=True)
    fresh_weight_g = models.FloatField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=[(s, s) for s in PIPELINE + ["Flagged"]], default="Collected")
    batch = models.ForeignKey(LabBatch, null=True, blank=True, on_delete=models.SET_NULL, related_name="samples")
    soc_pct = models.FloatField(null=True, blank=True)
    bulk_density = models.FloatField(null=True, blank=True, help_text="g/cm3")
    gravel_fraction = models.FloatField(null=True, blank=True)
    clay_pct = models.FloatField(null=True, blank=True)
    inorganic_c_pct = models.FloatField(null=True, blank=True)
    stock_tc_ha = models.FloatField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["barcode"]

    @property
    def depth_cm(self):
        a, b = self.depth.split("–")
        return float(b) - float(a)

    def save(self, *args, **kwargs):
        if self.soc_pct is not None and self.bulk_density is not None:
            self.stock_tc_ha = round(self.soc_pct * self.bulk_density * self.depth_cm * (1 - (self.gravel_fraction or 0)), 2)
        super().save(*args, **kwargs)

    HOLDER = {"Collected": "Field team", "In transit": "Courier", "Received": "Lab reception", "Prepared": "Sample prep",
              "Analysed": "Analyst", "QA passed": "QA officer"}

    def advance(self, user=None, location=""):
        if self.status not in self.PIPELINE or self.status == self.PIPELINE[-1]:
            return False
        self.status = self.PIPELINE[self.PIPELINE.index(self.status) + 1]
        self.save()
        self.log_custody(user, location)
        return True

    def log_custody(self, user=None, location=""):
        CustodyEvent.objects.create(sample=self, stage=self.status, by=user if user and user.is_authenticated else None,
                                    held_by=self.HOLDER.get(self.status, ""),
                                    location=location or ("Field" if self.status in ("Collected", "In transit") else "Soil lab"))

    def __str__(self):
        return self.barcode


class CustodyEvent(models.Model):
    """Append-only: the API never updates or deletes custody events."""
    sample = models.ForeignKey(SoilSample, on_delete=models.CASCADE, related_name="custody")
    stage = models.CharField(max_length=12)
    at = models.DateTimeField(default=timezone.now)
    by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    held_by = models.CharField(max_length=40, blank=True)
    location = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ["-at"]


class Photo(TimeStamped):
    DIRECTIONS = ["North", "East", "South", "West", "Overview", "Other"]
    plot = models.ForeignKey("sites.Plot", on_delete=models.CASCADE, related_name="photos")
    direction = models.CharField(max_length=10, choices=[(d, d) for d in DIRECTIONS])
    image = models.ImageField(upload_to="photos/%Y/%m/", null=True, blank=True)
    taken_at = models.DateTimeField(default=timezone.now)
    faces_blurred = models.BooleanField(default=False)


class CollectConnection(models.Model):
    """Singleton: how the platform pulls surveys from ReLISA Collect. The API token comes from RELISA_COLLECT_TOKEN."""
    base_url = models.URLField(default="https://relisacollect.geoenvis.org")
    surveys_path = models.CharField(max_length=120, default="/api/surveys/",
                                    help_text="Endpoint that lists surveys as JSON; confirm with the field app")
    schedule_minutes = models.PositiveIntegerField(default=15)
    enabled = models.BooleanField(default=True)
    last_pull = models.DateTimeField(null=True, blank=True)
    last_status = models.CharField(max_length=20, blank=True)
    last_message = models.CharField(max_length=300, blank=True)

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class CollectPull(models.Model):
    started = models.DateTimeField(default=timezone.now)
    trigger = models.CharField(max_length=20, default="Manual")
    source = models.CharField(max_length=20, default="API")
    received = models.PositiveIntegerField(default=0)
    created = models.PositiveIntegerField(default=0)
    updated = models.PositiveIntegerField(default=0)
    skipped = models.PositiveIntegerField(default=0)
    errors = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, default="OK")
    message = models.CharField(max_length=300, blank=True)
    by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-started"]


class SurveyPoint(models.Model):
    """One GPS point captured in a survey, by sample category (plot centre, transect ends, grass and soil samples, water source)."""

    class Category(models.TextChoices):
        PLOT = "plot_centre", "Plot centre"
        T_START = "transect_start", "Transect start"
        T_END = "transect_end", "Transect end"
        GRASS = "grass_sample", "Grass biomass sample"
        SOIL = "soil_point", "Soil sample point"
        WATER = "water_source", "Water source"

    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="points")
    plot = models.ForeignKey("sites.Plot", null=True, blank=True, on_delete=models.SET_NULL, related_name="survey_points")
    category = models.CharField(max_length=20, choices=Category.choices)
    ref = models.CharField(max_length=80, blank=True, help_text="e.g. 'Transect 1 (NE-SW) · sample 2' or 'Point 1 (Center)'")
    seq = models.PositiveIntegerField(default=1)
    location = models.PointField(srid=4326)
    altitude_m = models.FloatField(null=True, blank=True)
    accuracy_m = models.FloatField(null=True, blank=True)
    attributes = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["submission_id", "category", "seq"]
        indexes = [models.Index(fields=["category"])]

    def __str__(self):
        return f"{self.get_category_display()} {self.ref}"


class SurveyPhoto(TimeStamped):
    """A photo taken in a survey. `field` is the question path, e.g. 'tree_measurement[2].tree_photo_1'."""
    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="survey_photos")
    field = models.CharField(max_length=160)
    label = models.CharField(max_length=120, blank=True)
    image = models.ImageField(upload_to="survey_photos/%Y/%m/")
    location = models.PointField(srid=4326, null=True, blank=True)
    accuracy_m = models.FloatField(null=True, blank=True)
    taken_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["submission_id", "field"]
        constraints = [models.UniqueConstraint(fields=["submission", "field"], name="one_photo_per_field")]


class MapLayer(TimeStamped):
    """A layer uploaded on the Collect map (GeoJSON, Shapefile .zip, KML, GPX or CSV), stored as GeoJSON in WGS84."""
    THEMES = ["Admin / Governance", "Land Use / Land Cover", "Topography / Terrain", "Hydrology", "Soil / Edaphic", "Climate",
              "Biodiversity", "Fire Regime", "Biomass / Carbon", "Infrastructure", "Socio-economic", "Threats / Pressures",
              "Restoration Sites", "Monitoring Data", "Other"]
    name = models.CharField(max_length=120)
    theme = models.CharField(max_length=30, choices=[(t, t) for t in THEMES], default="Other")
    source_format = models.CharField(max_length=12)
    geometry_types = models.CharField(max_length=60, blank=True)
    feature_count = models.PositiveIntegerField(default=0)
    geojson = models.JSONField()
    colour = models.CharField(max_length=9, default="#2e7d4f")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["theme", "name"]

    def __str__(self):
        return self.name
