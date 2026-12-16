from rest_framework import serializers

from .models import BufferEvent, GHGCategory, MCParameter, ModelRun, Snapshot


class SnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = Snapshot
        fields = "__all__"


class ModelRunSerializer(serializers.ModelSerializer):
    model_label = serializers.CharField(source="get_model_display", read_only=True)
    snapshot_label = serializers.CharField(source="snapshot.label", read_only=True, default=None)
    duration = serializers.FloatField(read_only=True)
    run_by_name = serializers.CharField(source="run_by.username", read_only=True, default=None)

    class Meta:
        model = ModelRun
        exclude = ["result"]


class ModelRunDetailSerializer(ModelRunSerializer):
    class Meta:
        model = ModelRun
        fields = "__all__"


class MCParameterSerializer(serializers.ModelSerializer):
    dist_label = serializers.CharField(source="get_dist_display", read_only=True)

    class Meta:
        model = MCParameter
        fields = "__all__"

    def validate(self, d):
        dist = d.get("dist", getattr(self.instance, "dist", None))
        a, b, c = d.get("a", getattr(self.instance, "a", None)), d.get("b", getattr(self.instance, "b", None)), d.get("c", getattr(self.instance, "c", None))
        if dist == "T" and (c is None or not a <= b <= c):
            raise serializers.ValidationError("Triangular needs min ≤ mode ≤ max (a ≤ b ≤ c).")
        if dist in ("N", "LN") and b is not None and b <= 0:
            raise serializers.ValidationError("Spread (b) must be positive.")
        if dist == "LN" and a is not None and a <= 0:
            raise serializers.ValidationError("Lognormal mean must be positive.")
        return d


class GHGCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = GHGCategory
        fields = "__all__"


class BufferEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = BufferEvent
        fields = "__all__"
