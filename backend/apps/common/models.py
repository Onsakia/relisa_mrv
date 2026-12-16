"""Shared abstract models.

SpatialTagged gives every geographic record the composite spatial ID used across
the platform: province, district, local municipality, ward, quaternary catchment
and biome. Tags are filled automatically from the record's geometry with
ST_Intersects queries, so field teams never type them.
"""
from django.contrib.gis.db import models


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class SpatialTagged(TimeStamped):
    province = models.ForeignKey("geo.Province", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    district = models.ForeignKey("geo.District", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    local_municipality = models.ForeignKey(
        "geo.LocalMunicipality", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    ward = models.ForeignKey("geo.Ward", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    catchment = models.ForeignKey("geo.Catchment", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    biome = models.ForeignKey("geo.Biome", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    #: name of the geometry field used for tagging; set on subclasses
    tag_geometry_field = None

    class Meta:
        abstract = True

    def tag_from_geometry(self, geom=None):
        """Fill the administrative and ecological tags from a geometry."""
        from apps.geo.models import Biome, Catchment, Ward

        geom = geom or (getattr(self, self.tag_geometry_field) if self.tag_geometry_field else None)
        if geom is None:
            return
        point = geom if geom.geom_type == "Point" else geom.point_on_surface
        ward = (
            Ward.objects.filter(geom__contains=point)
            .select_related("local_municipality__district__province")
            .first()
        )
        if ward:
            self.ward = ward
            self.local_municipality = ward.local_municipality
            self.district = ward.local_municipality.district
            self.province = ward.local_municipality.district.province
        self.catchment = Catchment.objects.filter(geom__contains=point).first() or self.catchment
        self.biome = Biome.objects.filter(geom__contains=point).first() or self.biome

    def save(self, *args, **kwargs):
        skip = kwargs.pop("skip_tagging", False)
        if not skip and self.tag_geometry_field and getattr(self, self.tag_geometry_field) is not None:
            self.tag_from_geometry()
        super().save(*args, **kwargs)
