from rest_framework import serializers

TAG_FIELDS = ["province", "district", "local_municipality", "ward", "catchment", "biome"]


class TagLabelsMixin(serializers.Serializer):
    """Adds human-readable labels for the spatial tags."""

    province_code = serializers.CharField(source="province.code", read_only=True, default=None)
    province_name = serializers.CharField(source="province.name", read_only=True, default=None)
    district_name = serializers.CharField(source="district.name", read_only=True, default=None)
    municipality_name = serializers.CharField(source="local_municipality.name", read_only=True, default=None)
    ward_code = serializers.CharField(source="ward.code", read_only=True, default=None)
    ward_name = serializers.CharField(source="ward.name", read_only=True, default=None)
    catchment_code = serializers.CharField(source="catchment.code", read_only=True, default=None)
    biome_name = serializers.CharField(source="biome.name", read_only=True, default=None)


def tag_read_only():
    return {f: {"read_only": True} for f in TAG_FIELDS}
