from rest_framework import serializers
from rest_framework_gis.serializers import GeoFeatureModelSerializer

from .models import HRU, BaselineLayer, Biome, Catchment, District, LocalMunicipality, Province, Ward


class ProvinceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Province
        fields = ["id", "code", "name"]


class DistrictSerializer(serializers.ModelSerializer):
    province_code = serializers.CharField(source="province.code", read_only=True)

    class Meta:
        model = District
        fields = ["id", "code", "name", "province", "province_code"]


class MunicipalitySerializer(serializers.ModelSerializer):
    district_name = serializers.CharField(source="district.name", read_only=True)
    province_code = serializers.CharField(source="district.province.code", read_only=True)

    class Meta:
        model = LocalMunicipality
        fields = ["id", "code", "name", "district", "district_name", "province_code"]


class WardSerializer(serializers.ModelSerializer):
    municipality_name = serializers.CharField(source="local_municipality.name", read_only=True)
    district_name = serializers.CharField(source="local_municipality.district.name", read_only=True)
    province_code = serializers.CharField(source="local_municipality.district.province.code", read_only=True)

    class Meta:
        model = Ward
        fields = ["id", "code", "name", "number", "local_municipality", "municipality_name", "district_name",
                  "province_code", "potential_score", "degraded_pct"]


class BiomeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Biome
        fields = ["id", "name", "agb_intact_t_ha", "soc_intact_t_ha"]


class CatchmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Catchment
        fields = ["id", "code", "primary_region"]


class HRUSerializer(serializers.ModelSerializer):
    catchment_code = serializers.CharField(source="catchment.code", read_only=True, default=None)

    class Meta:
        model = HRU
        exclude = ["geom"]


class BaselineLayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = BaselineLayer
        fields = "__all__"


class UnitGeoSerializer(GeoFeatureModelSerializer):
    """Generic GeoJSON for any admin unit; geometry simplified in the view."""

    class Meta:
        geo_field = "geom"
        fields = ["id", "name"]
