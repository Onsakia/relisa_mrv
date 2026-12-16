from rest_framework import serializers
from rest_framework_gis.serializers import GeoFeatureModelSerializer

from apps.common.serializers import TagLabelsMixin, tag_read_only

from .models import ActivityLog, BiocharBatch, FollowUp, GrazingCamp, Intervention, RestorationOption


class RestorationOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = RestorationOption
        fields = "__all__"


class InterventionSerializer(TagLabelsMixin, serializers.ModelSerializer):
    option_name = serializers.CharField(source="option.name", read_only=True)
    option_code = serializers.CharField(source="option.code", read_only=True)
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)

    class Meta:
        model = Intervention
        exclude = ["geom"]
        extra_kwargs = {**tag_read_only(), "area_ha": {"read_only": True}, "overlap_pct": {"read_only": True}}


class InterventionWriteSerializer(TagLabelsMixin, serializers.ModelSerializer):
    class Meta:
        model = Intervention
        fields = "__all__"
        extra_kwargs = {**tag_read_only(), "area_ha": {"read_only": True}, "overlap_pct": {"read_only": True}}


class InterventionGeoSerializer(GeoFeatureModelSerializer):
    option_code = serializers.CharField(source="option.code", read_only=True)

    class Meta:
        model = Intervention
        geo_field = "geom"
        fields = ["id", "code", "option_code", "area_ha", "status", "additionality"]


class ActivityLogSerializer(serializers.ModelSerializer):
    intervention_code = serializers.CharField(source="intervention.code", read_only=True)
    option_name = serializers.CharField(source="intervention.option.name", read_only=True)
    funding = serializers.CharField(source="intervention.funding", read_only=True)

    class Meta:
        model = ActivityLog
        fields = "__all__"

    def validate(self, d):
        for k in ("women_pct", "youth_pct"):
            if not 0 <= d.get(k, 0) <= 100:
                raise serializers.ValidationError({k: "Must be between 0 and 100."})
        if d.get("person_days", 0) < 0:
            raise serializers.ValidationError({"person_days": "Must be 0 or more."})
        return d


class BiocharBatchSerializer(serializers.ModelSerializer):
    eligible = serializers.BooleanField(read_only=True)
    fperm = serializers.FloatField(read_only=True)
    site_code = serializers.CharField(source="site.code", read_only=True)

    class Meta:
        model = BiocharBatch
        fields = "__all__"


class GrazingCampSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)

    class Meta:
        model = GrazingCamp
        exclude = ["geom"]


class FollowUpSerializer(serializers.ModelSerializer):
    status = serializers.CharField(read_only=True)
    intervention_code = serializers.CharField(source="intervention.code", read_only=True)
    option_name = serializers.CharField(source="intervention.option.name", read_only=True)
    site_code = serializers.CharField(source="intervention.site.code", read_only=True)

    class Meta:
        model = FollowUp
        fields = "__all__"
