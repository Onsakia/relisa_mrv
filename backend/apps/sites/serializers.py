from rest_framework import serializers
from rest_framework_gis.serializers import GeoFeatureModelSerializer

from apps.common.serializers import TagLabelsMixin, tag_read_only

from .models import FencePair, Plot, Site, Stratum


class SiteSerializer(TagLabelsMixin, serializers.ModelSerializer):
    plots = serializers.IntegerField(source="plots.count", read_only=True)

    class Meta:
        model = Site
        exclude = ["boundary"]
        extra_kwargs = {**tag_read_only(), "centroid": {"read_only": True}, "area_ha": {"read_only": True}}


class SiteGeoSerializer(GeoFeatureModelSerializer):
    class Meta:
        model = Site
        geo_field = "boundary"
        fields = ["id", "code", "name", "status", "area_ha"]


class StratumSerializer(serializers.ModelSerializer):
    biome_name = serializers.CharField(source="biome.name", read_only=True)
    plots = serializers.IntegerField(source="plots.count", read_only=True)

    class Meta:
        model = Stratum
        fields = "__all__"


class FencePairSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)
    values = serializers.SerializerMethodField()
    min_fence_distance_m = serializers.SerializerMethodField()
    buffer_ok = serializers.SerializerMethodField()

    class Meta:
        model = FencePair
        exclude = ["fence_line"]

    def get_values(self, obj):
        return {p.treatment: p.tco2_ha for p in obj.plots.all()}

    def get_min_fence_distance_m(self, obj):
        d = [p.fence_distance_m for p in obj.plots.all() if p.fence_distance_m is not None]
        return min(d) if d else None

    def get_buffer_ok(self, obj):
        m = self.get_min_fence_distance_m(obj)
        return None if m is None else m >= 20


class PlotSerializer(TagLabelsMixin, serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)
    pair_code = serializers.CharField(source="pair.code", read_only=True, default=None)
    stratum_code = serializers.CharField(source="stratum.code", read_only=True, default=None)
    enumerator_name = serializers.CharField(source="enumerator.get_full_name", read_only=True, default=None)
    flags = serializers.ListField(read_only=True)
    lon = serializers.FloatField(source="location.x", read_only=True)
    lat = serializers.FloatField(source="location.y", read_only=True)

    class Meta:
        model = Plot
        fields = "__all__"
        extra_kwargs = tag_read_only()

    def validate_gps_accuracy_m(self, v):
        if v is not None and v < 0:
            raise serializers.ValidationError("Must be positive.")
        return v


class PlotGeoSerializer(GeoFeatureModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)

    class Meta:
        model = Plot
        geo_field = "location"
        fields = ["id", "code", "site_code", "treatment", "tco2_ha", "bare_pct", "richness", "status"]
