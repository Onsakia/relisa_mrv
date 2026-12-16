"""Load real boundaries from shapefiles or GeoPackages with GDAL.

Example (field names vary between releases; check with ogrinfo and pass --map):

    python manage.py load_mdb provinces data/MDB_Provinces.shp --map code=PROVINCE name=PROVNAME
    python manage.py load_mdb districts data/MDB_Districts.shp --map name=DISTRICT province=PROVINCE
    python manage.py load_mdb municipalities data/MDB_Local_Municipalities.shp --map name=MUNICNAME district=DISTRICT
    python manage.py load_mdb wards data/MDB_Wards.shp --map code=WardID name=WardLabel number=WardNo municipality=LocalMunic
    python manage.py load_mdb catchments data/quaternaries.shp --map code=QUATERNARY
    python manage.py load_mdb biomes data/vegmap_biomes.shp --map name=BIOME

Parents are matched by name/code, geometry is reprojected to EPSG:4326 and
dissolved into MultiPolygons. Re-running updates existing rows.
"""
from django.contrib.gis.gdal import CoordTransform, DataSource, SpatialReference
from django.contrib.gis.geos import MultiPolygon
from django.core.management.base import BaseCommand, CommandError

from apps.geo.models import Biome, Catchment, District, LocalMunicipality, Province, Ward

WGS84 = SpatialReference(4326)


def to_multi(geom):
    g = geom.geos
    if g.srid != 4326:
        g.transform(4326)
    return g if g.geom_type == "MultiPolygon" else MultiPolygon(g)


class Command(BaseCommand):
    help = "Load provinces, districts, municipalities, wards, catchments or biomes from a vector file."

    def add_arguments(self, parser):
        parser.add_argument("layer", choices=["provinces", "districts", "municipalities", "wards", "catchments", "biomes"])
        parser.add_argument("path")
        parser.add_argument("--map", nargs="+", required=True, help="target=SOURCE_FIELD pairs")
        parser.add_argument("--layer-index", type=int, default=0)

    def handle(self, layer, path, **opts):
        fmap = dict(pair.split("=", 1) for pair in opts["map"])
        lyr = DataSource(path)[opts["layer_index"]]
        ct = CoordTransform(lyr.srs, WGS84) if lyr.srs and lyr.srs.srid != 4326 else None
        n = 0
        for feat in lyr:
            geom = feat.geom.clone()
            if ct:
                geom.transform(ct)
            g = to_multi(geom)
            v = {k: str(feat.get(src)).strip() for k, src in fmap.items()}
            if layer == "provinces":
                Province.objects.update_or_create(code=v["code"], defaults={"name": v.get("name", v["code"]), "geom": g})
            elif layer == "districts":
                prov = Province.objects.filter(code=v["province"]).first() or Province.objects.filter(name__iexact=v["province"]).first()
                if not prov:
                    raise CommandError(f"Province {v['province']} not found; load provinces first.")
                District.objects.update_or_create(province=prov, name=v["name"], defaults={"geom": g, "code": v.get("code", "")})
            elif layer == "municipalities":
                dist = District.objects.filter(name__iexact=v["district"]).first() or District.objects.filter(code=v["district"]).first()
                if not dist:
                    raise CommandError(f"District {v['district']} not found; load districts first.")
                LocalMunicipality.objects.update_or_create(district=dist, name=v["name"], defaults={"geom": g, "code": v.get("code", "")})
            elif layer == "wards":
                lm = LocalMunicipality.objects.filter(name__iexact=v["municipality"]).first() or LocalMunicipality.objects.filter(code=v["municipality"]).first()
                if not lm:
                    raise CommandError(f"Municipality {v['municipality']} not found; load municipalities first.")
                num = int(v["number"]) if v.get("number", "").isdigit() else None
                Ward.objects.update_or_create(code=v["code"], defaults={"name": v.get("name", v["code"]), "number": num,
                                                                         "local_municipality": lm, "geom": g})
            elif layer == "catchments":
                Catchment.objects.update_or_create(code=v["code"], defaults={"geom": g, "primary_region": v["code"][:1]})
            elif layer == "biomes":
                existing = Biome.objects.filter(name=v["name"]).first()
                if existing and existing.geom:
                    g = to_multi(existing.geom.union(g))
                Biome.objects.update_or_create(name=v["name"], defaults={"geom": g})
            n += 1
        self.stdout.write(self.style.SUCCESS(f"Loaded {n} {layer}."))
