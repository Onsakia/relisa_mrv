"""Administrative and ecological units.

Load the real boundaries with ``manage.py load_mdb`` (Municipal Demarcation Board
provinces, districts, local municipalities and wards; DWS quaternary catchments;
SANBI biomes). ``manage.py seed_demo`` builds schematic boundaries for testing.
"""
from django.contrib.gis.db import models


class Province(models.Model):
    code = models.CharField(max_length=4, unique=True)
    name = models.CharField(max_length=60, unique=True)
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class District(models.Model):
    code = models.CharField(max_length=12, blank=True)
    name = models.CharField(max_length=120)
    province = models.ForeignKey(Province, on_delete=models.CASCADE, related_name="districts")
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    class Meta:
        ordering = ["province__name", "name"]
        unique_together = [("province", "name")]

    def __str__(self):
        return self.name


class LocalMunicipality(models.Model):
    code = models.CharField(max_length=12, blank=True)
    name = models.CharField(max_length=120)
    district = models.ForeignKey(District, on_delete=models.CASCADE, related_name="municipalities")
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "local municipalities"
        unique_together = [("district", "name")]

    def __str__(self):
        return self.name


class Ward(models.Model):
    code = models.CharField(max_length=16, unique=True, help_text="MDB ward ID")
    name = models.CharField(max_length=160)
    number = models.PositiveIntegerField(null=True, blank=True)
    local_municipality = models.ForeignKey(LocalMunicipality, on_delete=models.CASCADE, related_name="wards")
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)
    potential_score = models.FloatField(null=True, blank=True, help_text="Site potential score 0–100")
    degraded_pct = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.name


class Biome(models.Model):
    name = models.CharField(max_length=80, unique=True)
    agb_intact_t_ha = models.FloatField(null=True, blank=True, help_text="Reference intact AGB")
    soc_intact_t_ha = models.FloatField(null=True, blank=True, help_text="Reference intact SOC 0–30 cm")
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    def __str__(self):
        return self.name


class Catchment(models.Model):
    code = models.CharField(max_length=8, unique=True, help_text="Quaternary catchment code")
    primary_region = models.CharField(max_length=2, blank=True)
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.code


class HRU(models.Model):
    code = models.CharField(max_length=20, unique=True)
    subbasin = models.CharField(max_length=20)
    catchment = models.ForeignKey(Catchment, null=True, blank=True, on_delete=models.SET_NULL, related_name="hrus")
    land_use = models.CharField(max_length=60)
    soil = models.CharField(max_length=60)
    slope_class = models.CharField(max_length=20)
    area_ha = models.FloatField()
    curve_number = models.FloatField(null=True, blank=True)
    geom = models.MultiPolygonField(srid=4326, null=True, blank=True)

    class Meta:
        verbose_name = "SWAT HRU"

    def __str__(self):
        return self.code


class BaselineLayer(models.Model):
    name = models.CharField(max_length=120)
    source = models.CharField(max_length=120)
    theme = models.CharField(max_length=60)
    resolution = models.CharField(max_length=30, blank=True)
    updated = models.DateField(null=True, blank=True)
    url = models.URLField(blank=True)
    notes = models.TextField(blank=True)

    def __str__(self):
        return self.name
