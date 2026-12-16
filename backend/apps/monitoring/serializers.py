from rest_framework import serializers

from apps.accounts.permissions import can_see_personal_data
from apps.common.serializers import TagLabelsMixin, tag_read_only

from .models import (AcousticDeployment, DroughtIndex, FireHotspot, LeakageBelt, NDVIObservation, SpeciesDetection,
                     SpeciesRecord, WaterPoint)


class FireHotspotSerializer(TagLabelsMixin, serializers.ModelSerializer):
    site_code = serializers.CharField(source="nearest_site.code", read_only=True, default=None)
    site_name = serializers.CharField(source="nearest_site.name", read_only=True, default=None)
    intervention_code = serializers.CharField(source="intervention.code", read_only=True, default=None)

    class Meta:
        model = FireHotspot
        fields = "__all__"
        extra_kwargs = {**tag_read_only(), "status": {"read_only": True}, "distance_km": {"read_only": True}}


class DroughtIndexSerializer(serializers.ModelSerializer):
    province_code = serializers.CharField(source="province.code", read_only=True)

    class Meta:
        model = DroughtIndex
        fields = "__all__"


class LeakageBeltSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)
    province_code = serializers.CharField(source="site.province.code", read_only=True, default=None)
    deduction_pct = serializers.FloatField(read_only=True)
    status = serializers.CharField(read_only=True)

    class Meta:
        model = LeakageBelt
        exclude = ["ring"]


class NDVISerializer(serializers.ModelSerializer):
    class Meta:
        model = NDVIObservation
        fields = "__all__"


class SpeciesDetectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = SpeciesDetection
        fields = "__all__"


class AcousticDeploymentSerializer(serializers.ModelSerializer):
    plot_code = serializers.CharField(source="plot.code", read_only=True)
    treatment = serializers.CharField(source="plot.treatment", read_only=True)
    pair_code = serializers.CharField(source="plot.pair.code", read_only=True, default=None)
    status = serializers.CharField(read_only=True)

    class Meta:
        model = AcousticDeployment
        fields = "__all__"


class WaterPointSerializer(TagLabelsMixin, serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)

    class Meta:
        model = WaterPoint
        fields = "__all__"
        extra_kwargs = tag_read_only()


class SpeciesRecordSerializer(serializers.ModelSerializer):
    plot_code = serializers.CharField(source="plot.code", read_only=True)
    treatment = serializers.CharField(source="plot.treatment", read_only=True)
    threatened = serializers.BooleanField(read_only=True)

    class Meta:
        model = SpeciesRecord
        fields = "__all__"

    def to_representation(self, obj):
        data = super().to_representation(obj)
        from apps.governance.models import SystemConfig

        request = self.context.get("request")
        if obj.threatened and SystemConfig.get().blur_threatened and not can_see_personal_data(getattr(request, "user", None)):
            data["location"] = None  # exact location of threatened species withheld outside the project tier
        return data
