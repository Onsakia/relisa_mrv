import json

from rest_framework import viewsets
from rest_framework.response import Response

from apps.common.viewsets import module_api

from . import serializers as s
from .models import HRU, BaselineLayer, Biome, Catchment, District, LocalMunicipality, Province, Ward


class GeoReadOnly(viewsets.ReadOnlyModelViewSet):
    module = "geo"
    pagination_class = None


class ProvinceViewSet(GeoReadOnly):
    queryset = Province.objects.all()
    serializer_class = s.ProvinceSerializer


class DistrictViewSet(GeoReadOnly):
    queryset = District.objects.select_related("province")
    serializer_class = s.DistrictSerializer
    filterset_fields = {"province__code": ["exact"]}


class MunicipalityViewSet(GeoReadOnly):
    queryset = LocalMunicipality.objects.select_related("district__province")
    serializer_class = s.MunicipalitySerializer
    filterset_fields = {"district__name": ["exact"], "district__province__code": ["exact"]}


class WardViewSet(GeoReadOnly):
    queryset = Ward.objects.select_related("local_municipality__district__province")
    serializer_class = s.WardSerializer
    filterset_fields = {
        "local_municipality__name": ["exact"],
        "local_municipality__district__name": ["exact"],
        "local_municipality__district__province__code": ["exact"],
    }
    search_fields = ["name", "code"]


class BiomeViewSet(GeoReadOnly):
    queryset = Biome.objects.all()
    serializer_class = s.BiomeSerializer


class CatchmentViewSet(GeoReadOnly):
    queryset = Catchment.objects.all()
    serializer_class = s.CatchmentSerializer


class HRUViewSet(viewsets.ModelViewSet):
    module = "geo"
    queryset = HRU.objects.select_related("catchment")
    serializer_class = s.HRUSerializer
    search_fields = ["code", "land_use", "soil", "subbasin"]
    filterset_fields = {"catchment__code": ["exact"]}


class BaselineLayerViewSet(viewsets.ModelViewSet):
    module = "geo"
    queryset = BaselineLayer.objects.all().order_by("name")
    serializer_class = s.BaselineLayerSerializer
    search_fields = ["name", "source", "theme"]


LEVELS = {
    "prov": (Province, "code"),
    "dist": (District, "name"),
    "lm": (LocalMunicipality, "name"),
    "ward": (Ward, "code"),
    "biome": (Biome, "name"),
    "catch": (Catchment, "code"),
}


def units_geojson(level, tolerance=0.01, qs_filter=None):
    model, key = LEVELS[level]
    qs = model.objects.exclude(geom__isnull=True)
    if qs_filter:
        qs = qs.filter(**qs_filter)
    feats = []
    for u in qs:
        g = u.geom.simplify(tolerance, preserve_topology=True) if tolerance else u.geom
        feats.append({
            "type": "Feature",
            "id": u.pk,
            "properties": {"key": getattr(u, key), "name": getattr(u, "name", getattr(u, "code", "")), "level": level},
            "geometry": json.loads(g.geojson),
        })
    return {"type": "FeatureCollection", "features": feats}


@module_api("geo")
def units(request):
    """GeoJSON of admin or ecological units: ?level=prov|dist|lm|ward|biome|catch&prov=EC."""
    level = request.query_params.get("level", "prov")
    if level not in LEVELS:
        return Response({"detail": "Unknown level"}, status=400)
    prov = request.query_params.get("prov")
    flt = None
    if prov:
        flt = {
            "prov": {"code": prov},
            "dist": {"province__code": prov},
            "lm": {"district__province__code": prov},
            "ward": {"local_municipality__district__province__code": prov},
        }.get(level)
    tol = float(request.query_params.get("tolerance", 0.01))
    return Response(units_geojson(level, tol, flt))

