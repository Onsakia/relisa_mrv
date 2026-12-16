"""Tests for field-app surveys: points per sample category, photos, statistics, plot records, uploaded layers.

    python manage.py test apps.field
"""
import shutil
import unittest
import base64, io, json, zipfile
from PIL import Image
from django.test import TestCase
from rest_framework.test import APIClient
from django.core.files.uploadedfile import SimpleUploadedFile
from apps.accounts.models import User
from apps.field.models import Submission, SurveyPoint, SurveyPhoto, MapLayer, SoilSample

def png():
    b = io.BytesIO(); Image.new("RGB", (8, 8), "green").save(b, "PNG"); return b.getvalue()

URL = "data:image/png;base64," + base64.b64encode(png()).decode()

def survey(uid="FA-1", acc=4.2, lab="RS-2026"):
    gp = lambda la, ln: {"lat": la, "lng": ln, "alt": 700.5, "acc": 3.0}
    return {"instance_id": uid, "form_id": "ec_carbon", "status": "submitted", "device_id": "dev-1", "enumerator": "N. Williams",
            "submitted_at": "2026-12-16T08:00:00Z", "data": {
        "province": "eastern_cape", "site_name": "Amathole A", "plot_id": "P-TEST-01", "plot_gps": {"lat": -32.7, "lng": 27.4, "alt": 728, "acc": acc},
        "plot_gps_accuracy": acc, "photo_north": URL, "module_biomass": "yes", "module_biodiversity": "yes", "module_soil": "yes",
        "module_water": "yes", "module_socioeconomic": "no", "forest_type": "savanna", "canopy_cover": 40,
        "tree_measurement": [{"tree_id": "T1", "tree_status": "live", "dbh": 30, "height": 12, "species": "podocarpus", "tree_photo_1": URL},
                             {"tree_id": "T2", "tree_status": "dead_standing", "dbh": 400, "height": 8, "species": "ficus"}],
        "transect": [{"transect_id": "t1", "transect_start": gp(-32.7001, 27.4001), "transect_end_gps": gp(-32.6999, 27.3999),
                      "grass_biomass_sample": [{"grass_gps": gp(-32.70005, 27.40005), "grass_species": "themeda_triandra", "grass_weight": 0.4}],
                      "species_obs": [{"bio_type": "grass", "grass_species_bio": "themeda_triandra", "abundance": 12}]}],
        "soil_sample": [{"point_id": f"p{i}", "soil_gps": gp(-32.7 + i / 10000, 27.4), "sample_depth": "topsoil", "soil_ph": 5.5 + i / 10,
                         "lab_id": lab if i == 1 else ""} for i in range(1, 6)],
        "water_source_type": "spring", "water_source_gps": "-32.71 27.41 690 5", "water_ph": 7.1}}

class T(TestCase):
    def setUp(self):
        self.u = User.objects.create_user("a", password="x", role="ADMIN", is_superuser=True)
        self.c = APIClient(); self.c.force_authenticate(self.u)

    def test_import_points_photos_stats_records(self):
        r = self.c.post("/api/collect/import/", [survey()], format="json"); self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["created"], 1, r.json())
        sub = Submission.objects.get(survey_uid="FA-1")
        cats = sorted(SurveyPoint.objects.filter(submission=sub).values_list("category", flat=True))
        self.assertEqual(cats.count("soil_point"), 5); self.assertIn("water_source", cats); self.assertIn("grass_sample", cats)
        self.assertIn("transect_start", cats); self.assertIn("transect_end", cats); self.assertIn("plot_centre", cats)
        self.assertEqual(SurveyPhoto.objects.filter(submission=sub).count(), 2)
        self.assertEqual(sub.payload["photo_north"], "photo:photo_north")
        self.assertEqual(sub.payload["tree_measurement"][0]["tree_photo_1"], "photo:tree_measurement[1].tree_photo_1")
        self.assertTrue(any("DBH" in f for f in sub.flags), sub.flags)
        g = self.c.get("/api/collect/points/geojson/", {"category": "soil_point"}).json(); self.assertEqual(len(g["features"]), 5)
        st = self.c.get("/api/collect/stats/").json(); self.assertEqual(st["kpis"][0]["value"], 1); self.assertTrue(st["canopy_ph"])
        rec = self.c.get("/api/collect/records/").json()["results"][0]
        self.assertEqual(rec["trees"], 2); self.assertEqual(rec["waypoints"], 10); self.assertEqual(rec["status"], "Complete"); self.assertTrue(rec["carbon_t_co2e"] > 0)
        csvr = self.c.get("/api/collect/records/", {"fmt": "csv"}); self.assertIn(b"plot_id", csvr.content)
        self.assertEqual(self.c.get("/api/collect/records/", {"forest_type": "grassland"}).json()["count"], 0)
        # re-import replaces points, not duplicates
        self.c.post("/api/collect/import/", [survey()], format="json")
        self.assertEqual(SurveyPoint.objects.filter(submission=sub).count(), 10)
        # approve registers lab id as LIMS barcode
        from apps.sites.models import Plot
        sub.flags = []; sub.save()
        p = Plot.objects.first()
        if p:
            p.code = "P-TEST-01"; p.save(skip_tagging=True) if "skip_tagging" in p.save.__code__.co_varnames else p.save()
            r = self.c.post(f"/api/collect/surveys/{sub.id}/approve/"); self.assertEqual(r.status_code, 200, r.content)
            self.assertTrue(SoilSample.objects.filter(barcode="RS-2026", point_label="Centre", depth="0–10").exists())

    def test_bad_lab_id_and_accuracy_flags(self):
        self.c.post("/api/collect/import/", [survey("FA-2", acc=14, lab="RW-1")], format="json")
        f = Submission.objects.get(survey_uid="FA-2").flags
        self.assertTrue(any("GPS accuracy 14" in x for x in f)); self.assertTrue(any("RW-1" in x for x in f))

    def test_photo_upload(self):
        self.c.post("/api/collect/import/", [survey("FA-3")], format="json")
        img = SimpleUploadedFile("p.png", png(), content_type="image/png")
        r = self.c.post("/api/collect/survey-photos/", {"survey_uid": "FA-3", "field": "photo_east", "image": img, "lat": -32.7, "lng": 27.4}, format="multipart")
        self.assertEqual(r.status_code, 201, r.content); self.assertEqual(r.json()["lat"], -32.7)
        bad = SimpleUploadedFile("p.png", b"not an image", content_type="image/png")
        self.assertEqual(self.c.post("/api/collect/survey-photos/", {"survey_uid": "FA-3", "field": "x", "image": bad}, format="multipart").status_code, 400)

    def test_layers(self):
        gj = json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [27, -32]}, "properties": {"n": 1}}]}).encode()
        r = self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("a.geojson", gj), "theme": "Hydrology"}, format="multipart")
        self.assertEqual(r.status_code, 201, r.content); lid = r.json()["id"]
        self.assertEqual(self.c.get(f"/api/collect/layers/{lid}/geojson/").json()["features"][0]["properties"]["n"], 1)
        r = self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("b.csv", b"name,Latitude,Longitude\nA,-32.1,27.2\nB,x,y\n")}, format="multipart")
        self.assertEqual(r.json()["feature_count"], 1, r.content)
        self.assertEqual(self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("c.csv", b"a,b\n1,2\n")}, format="multipart").json()["detail"], "CSV must contain latitude and longitude columns")
        kml = b'<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>K</name><Point><coordinates>27.1,-32.2,0</coordinates></Point></Placemark></Document></kml>'
        r = self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("k.kml", kml)}, format="multipart"); self.assertEqual(r.status_code, 201, r.content)
        gpx = b'<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="-32.3" lon="27.3"><name>W</name></wpt><trk><trkseg><trkpt lat="-32.3" lon="27.3"/><trkpt lat="-32.31" lon="27.31"/></trkseg></trk></gpx>'
        r = self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("g.gpx", gpx)}, format="multipart"); self.assertEqual(r.status_code, 201, r.content)
        self.assertGreaterEqual(r.json()["feature_count"], 2)
        self.assertEqual(self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("x.txt", b"x")}, format="multipart").status_code, 400)
        # only the uploader or an admin can delete
        o = User.objects.create_user("e", password="x", role="ENUMERATOR"); c2 = APIClient(); c2.force_authenticate(o)
        self.assertEqual(c2.delete(f"/api/collect/layers/{lid}/").status_code, 403)
        self.assertEqual(self.c.delete(f"/api/collect/layers/{lid}/").status_code, 204)

    @unittest.skipUnless(shutil.which("ogr2ogr"), "ogr2ogr not on PATH")
    def test_shapefile_zip(self):
        import os, subprocess, tempfile
        gj = json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [27, -32]}, "properties": {"n": 1}}]}).encode()
        d = tempfile.mkdtemp(); src = os.path.join(d, "s.geojson"); open(src, "wb").write(gj)
        subprocess.run(["ogr2ogr", "-f", "ESRI Shapefile", os.path.join(d, "s.shp"), src, "-a_srs", "EPSG:4326"], check=True, capture_output=True)
        b = io.BytesIO(); z = zipfile.ZipFile(b, "w")
        for ext in ("shp", "shx", "dbf", "prj"):
            z.write(os.path.join(d, f"s.{ext}"), f"s.{ext}")
        z.close()
        r = self.c.post("/api/collect/layers/upload/", {"file": SimpleUploadedFile("s.zip", b.getvalue()), "theme": "Other"}, format="multipart")
        self.assertEqual(r.status_code, 201, r.content); self.assertEqual(r.json()["source_format"], "Shapefile")
