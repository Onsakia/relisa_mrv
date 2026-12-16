"""Fill the database with a complete dummy dataset for demos and testing.

Builds schematic boundaries for all nine provinces (hexagon tiles grouped into
provinces, districts, local municipalities and wards), then sites, plots,
samples, interventions, monitoring, models and governance records.
Boundaries are approximate: load real MDB/DWS/SANBI layers with load_mdb.

    python manage.py seed_demo --reset
"""
import math
import random
from datetime import date, timedelta

from django.contrib.gis.geos import LineString, MultiPolygon, Point, Polygon
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.analytics.models import Indicator
from apps.field.models import (CollectConnection, CollectPull, CustodyEvent, Device, FormVersion, Instrument, LabBatch, LabMethod,
                               SoilSample, Submission)
from apps.geo.models import HRU, BaselineLayer, Biome, Catchment, District, LocalMunicipality, Province, Ward
from apps.governance.models import (Alert, CodeList, CodeValue, DataSharingAgreement, HandoverComponent, Milestone,
                                    SystemConfig, Task)
from apps.interventions.models import (ActivityLog, BiocharBatch, FollowUp, GrazingCamp, Intervention,
                                       RestorationOption)
from apps.modelling.models import GHGCategory, MCParameter, Snapshot
from apps.monitoring.models import (AcousticDeployment, DroughtIndex, FireHotspot, LeakageBelt, NDVIObservation,
                                    SpeciesDetection, SpeciesRecord, WaterPoint)
from apps.people.models import (BenefitSharingContract, CarbonRightsAgreement, Grievance, JobRecord, LivestockWard,
                                Payment, PIIField, WardSurveySummary)
from apps.reporting.models import ComplianceItem, Report
from apps.sites.models import FencePair, Plot, Site, Stratum

# --- schematic geography (same layout as the HTML prototype) -----------------
PX = lambda lon: (lon - 16.2) * 58  # noqa: E731
PY = lambda lat: (-lat - 21.9) * 64  # noqa: E731
LON = lambda x: x / 58 + 16.2  # noqa: E731
LAT = lambda y: -(y / 64 + 21.9)  # noqa: E731
SA = [(16.45, -28.6), (17.1, -29.9), (17.4, -30.7), (18.3, -32), (17.9, -32.9), (18.4, -33.9), (18.5, -34.35), (20, -34.83),
      (21.5, -34.4), (22.1, -34.2), (23.6, -34.05), (25.6, -34), (26.6, -33.7), (27.9, -33.05), (29, -32.2), (30.3, -31.1),
      (31, -29.9), (31.8, -28.9), (32.4, -28.4), (32.9, -26.85), (32, -26.8), (31.9, -25.9), (32, -24.5), (31.55, -22.9),
      (31.3, -22.4), (29.4, -22.2), (28, -22.6), (27.1, -23.6), (26.4, -24.6), (25.6, -25.6), (24.2, -25.7), (23, -25.4),
      (21.9, -26), (20.8, -26.8), (20, -24.8), (20, -28.4)]
PROVS = [
    ("WC", "Western Cape", (20.3, -33.2), 1.05, "HG", ["Fynbos", "Succulent Karoo", "Fynbos", "Albany Thicket"],
     [("Cape Winelands", ["Breede Valley", "Witzenberg"]), ("Garden Route", ["George", "Knysna"])]),
    ("NC", "Northern Cape", (21.4, -29.3), 1.55, "DD", ["Nama Karoo", "Succulent Karoo", "Savanna", "Nama Karoo"],
     [("Namakwa", ["Nama Khoi", "Kamiesberg"]), ("ZF Mgcawu", ["Dawid Kruiper", "Kai !Garib"])]),
    ("EC", "Eastern Cape", (26.3, -32), 1.15, "TSQ", ["Albany Thicket", "Grassland", "Indian Ocean Coastal Belt", "Albany Thicket", "Forest", "Savanna"],
     [("Sarah Baartman", ["Makana", "Ndlambe"]), ("Amathole", ["Mnquma", "Mbhashe"]), ("OR Tambo", ["Nyandeni", "Port St Johns"])]),
    ("FS", "Free State", (26.6, -28.6), 0.95, "CD", ["Grassland", "Grassland", "Nama Karoo"],
     [("Thabo Mofutsanyana", ["Maluti-a-Phofung", "Dihlabeng"]), ("Xhariep", ["Kopanong", "Letsemeng"])]),
    ("KZN", "KwaZulu-Natal", (30.6, -28.7), 0.85, "UV", ["Savanna", "Grassland", "Indian Ocean Coastal Belt", "Forest"],
     [("uMgungundlovu", ["Msunduzi", "Richmond"]), ("uThukela", ["Alfred Duma", "Okhahlamba"])]),
    ("NW", "North West", (25.6, -26.4), 0.9, "AC", ["Savanna", "Grassland"],
     [("Bojanala Platinum", ["Rustenburg", "Madibeng"]), ("Dr Ruth Segomotsi Mompati", ["Naledi", "Greater Taung"])]),
    ("GP", "Gauteng", (28.15, -26.1), 0.38, "CA", ["Grassland", "Grassland"],
     [("West Rand", ["Mogale City", "Rand West City"]), ("Sedibeng", ["Midvaal", "Lesedi"])]),
    ("MP", "Mpumalanga", (30.1, -25.9), 0.75, "XB", ["Grassland", "Savanna", "Forest"],
     [("Ehlanzeni", ["Bushbuckridge", "City of Mbombela"]), ("Gert Sibande", ["Chief Albert Luthuli", "Mkhondo"])]),
    ("LP", "Limpopo", (29.2, -23.8), 1.0, "AB", ["Savanna", "Savanna", "Forest"],
     [("Vhembe", ["Thulamela", "Makhado"]), ("Capricorn", ["Polokwane", "Lepelle-Nkumpi"])]),
]
BIOME_REF = {"Albany Thicket": (62, 92), "Forest": (140, 110), "Savanna": (34, 46), "Grassland": (5, 72),
             "Indian Ocean Coastal Belt": (44, 64), "Fynbos": (16, 58), "Nama Karoo": (4, 20), "Succulent Karoo": (3, 16)}
TF = {"Degraded": (0.22, 0.62), "Restoring": (0.52, 0.79), "Intact": (1, 1)}
OPTIONS = [("IAP", "Invasive alien clearing + follow-up", "Steep catchment / riparian", "Moderate–Severe", 9500, 1800, 5, 1.2, 850, 6, 2200),
           ("GAB", "Gabions and gully plugs", "Valley bottom", "Severe", 42000, 600, 3, 0.6, 300, 4, 180),
           ("WET", "Wetland rewetting", "Riparian / wetland", "Moderate–Severe", 28000, 900, 4, 3.1, 1200, 3, 240),
           ("ROT", "Rotational grazing + rest", "Undulating grassland", "Light–Moderate", 3200, 700, 10, 0.9, 150, 2, 5200),
           ("THN", "Selective bush thinning", "Savanna mid-slope", "Moderate", 6800, 500, 3, 0.7, 220, 5, 1600),
           ("SPK", "Spekboom truncheon planting", "Thicket footslope", "Moderate–Severe", 11500, 400, 5, 2.4, 90, 7, 1900),
           ("RSD", "Reseeding indigenous grasses", "Crest / mid-slope", "Moderate", 4200, 300, 2, 0.8, 120, 3, 1300),
           ("BCH", "Biochar amendment", "Footslope arable", "Light–Moderate", 15500, 200, 1, 2.0, 60, 2, 420),
           ("FIR", "Firebreaks + fire management", "All landforms", "Light", 1500, 450, 10, 0.3, 0, 2, 6400),
           ("EXC", "Browsing exclosure fencing", "Thicket", "Moderate", 8800, 350, 8, 1.1, 40, 2, 900)]


def in_poly(x, y, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def farthest(items, k, rnd):
    seeds = [rnd.choice(items)]
    while len(seeds) < k:
        seeds.append(max(items, key=lambda h: min((s["x"] - h["x"]) ** 2 + (s["y"] - h["y"]) ** 2 for s in seeds)))
    return seeds


def assign(items, seeds, key):
    for h in items:
        h[key] = min(range(len(seeds)), key=lambda i: (seeds[i]["x"] - h["x"]) ** 2 + (seeds[i]["y"] - h["y"]) ** 2)


def as_multi(geom):
    return geom if geom.geom_type == "MultiPolygon" else MultiPolygon(geom)


def union(polys):
    return as_multi(MultiPolygon(*polys).unary_union)


def small_poly(lon, lat, r, n=6, rot=0.0):
    pts = [(lon + r * math.cos(rot + 2 * math.pi * k / n), lat + r * 0.9 * math.sin(rot + 2 * math.pi * k / n)) for k in range(n)]
    return MultiPolygon(Polygon(pts + [pts[0]]))


def demo_survey(p, mods, rnd):
    """A survey in the field app's own format (XLSForm question names) for a demo plot, with GPS points for every sample."""
    lat, lng = (p.location.y, p.location.x) if p.location else (None, None)
    m = 1 / 111320  # degrees per metre (latitude)

    def gp(dn, de):
        if lat is None:
            return None
        return {"lat": round(lat + dn * m, 7), "lng": round(lng + de * m / max(0.2, abs(math.cos(math.radians(lat)))), 7),
                "alt": round(400 + rnd.random() * 900, 1), "acc": round(rnd.uniform(2, 8), 1)}

    biome = (p.biome.name if getattr(p, "biome", None) else "").lower()
    forest = "thicket" if "thicket" in biome else "grassland" if "grass" in biome else "savanna" if "savanna" in biome else \
        "afrotemperate" if "forest" in biome else rnd.choice(["savanna", "thicket", "grassland"])
    prov = (p.province.name if p.province else "Eastern Cape").lower().replace(" ", "_").replace("-", "_")
    on = {k: ("yes" if v in mods else "no") for k, v in {"module_biomass": "Biomass", "module_biodiversity": "Biodiversity",
          "module_soil": "Soil carbon", "module_water": "Water & hydrology", "module_socioeconomic": "Socio-economic"}.items()}
    d = {"plot_id": p.code, "site_name": p.site.name, "province": prov, "enumerator": p.enumerator.get_full_name() if p.enumerator else "",
         "plot_gps": gp(0, 0), "plot_gps_accuracy": p.gps_accuracy_m, "plot_radius": 25, "bare_pct": p.bare_pct,
         "dist_water_point": rnd.choice(["less_200m", "200_600m", "beyond_600m"]), "dist_settlement": rnd.choice(["less_500m", "500_1500m", "beyond_1500m"]),
         **on, "forest_type": forest, "canopy_cover": rnd.randint(5, 85), "habitat_condition": rnd.choice(["good", "moderate", "degraded"]),
         "transect_length": 71, "community_consult": rnd.choice(["yes", "yes", "no"]),
         "carbon_standard": rnd.choice([["vcs"], ["ccb_vcs"], ["gold"], ["planvivo"]])}
    if p.gps_accuracy_m is not None and d["plot_gps"]:
        d["plot_gps"]["acc"] = p.gps_accuracy_m
    species = ["acacia_karroo", "olea_capensis", "celtis_africana", "podocarpus", "euphorbia", "ficus", "acacia_mearnsii", "virgilia"]
    status = ["live"] * 7 + ["live_damaged", "dead_standing", "dead_down"]
    if on["module_biomass"] == "yes":
        n = rnd.randint(6, 14)
        d["trees_count_est"] = n * rnd.randint(4, 12)
        d["tree_measurement"] = [{"tree_id": f"{p.code}-T{j:02d}", "tree_status": rnd.choice(status), "dbh": round(rnd.uniform(6, 70), 1),
                                  "height": round(rnd.uniform(2.5, 20), 1), "species": rnd.choice(species),
                                  "crown_width_n": round(rnd.uniform(1, 9), 1), "crown_width_e": round(rnd.uniform(1, 9), 1)} for j in range(1, n + 1)]
    grasses = ["themeda_triandra", "eragrostis_curvula", "hyparrhenia_hirta", "cynodon_transvaalensis", "aristida_junciformis"]
    if on["module_biodiversity"] == "yes":
        d["transect"] = []
        for tid, (sn, se) in (("t1", (1, 1)), ("t2", (1, -1))):
            d["transect"].append({
                "transect_id": tid, "transect_start": gp(25 * sn, 25 * se), "transect_end_gps": gp(-25 * sn, -25 * se),
                "grass_biomass_sample": [{"grass_gps": gp(25 * sn * f, 25 * se * f), "grass_species": rnd.choice(grasses),
                                          "grass_weight": round(rnd.uniform(0.05, 0.9), 2),
                                          "last_burned": rnd.choice(["recent", "1_2_years", "2_5_years", "never"])} for f in (0.6, 0, -0.6)],
                "species_obs": [{"bio_type": rnd.choice(["tree", "grass", "herb", "animal_sign", "invasive"]), "abundance": rnd.randint(1, 30),
                                 "threat_status": rnd.choice(["lc", "lc", "nt", "invasive"])} for _ in range(rnd.randint(3, 7))]})
    if on["module_soil"] == "yes":
        d["soil_sample"] = [{"point_id": pid, "soil_gps": gp(dn, de), "sample_depth": "topsoil", "depth_cm": 10,
                             "soil_texture": rnd.choice(["sandy_loam", "clay_loam", "loam"]), "soil_ph": round(rnd.uniform(4.6, 7.4), 1),
                             "bulk_density": round(rnd.uniform(1.1, 1.5), 2)}
                            for pid, (dn, de) in (("p1", (0, 0)), ("p2", (12.5, 0)), ("p3", (0, 12.5)), ("p4", (-12.5, 0)), ("p5", (0, -12.5)))]
    if on["module_water"] == "yes":
        d.update({"water_source_type": rnd.choice(["perennial_river", "seasonal_river", "spring", "farm_dam", "wetland"]),
                  "water_source_gps": gp(rnd.uniform(-500, 500), rnd.uniform(-500, 500)), "flow_regime": rnd.choice(["perennial", "intermittent", "ephemeral"]),
                  "seasonal_availability": rnd.choice(["permanent", "seasonal_reliable", "seasonal_unreliable"]), "water_ph": round(rnd.uniform(6, 8.4), 1),
                  "riparian_veg_condition": rnd.choice(["good", "moderate", "degraded"]), "stream_bank_erosion": rnd.choice(["slight", "moderate", "severe"])})
    if on["module_socioeconomic"] == "yes":
        d.update({"community_type": rnd.choice(["rural_village", "communal_area", "rural_scattered"]), "households_nearby": rnd.randint(20, 400),
                  "restoration_support": rnd.choice(["very_supportive", "supportive", "supportive", "neutral", "opposed"]),
                  "tenure_security": rnd.choice(["secure", "moderate", "insecure"]), "land_use_current": rnd.choice(["grazing", "mixed_use", "cropland"]),
                  "livelihood_activities": ["livestock", "government_grant"], "primary_income_source": rnd.choice(["social_grants", "agriculture", "wage_labour"]),
                  "community_restoration_awareness": rnd.choice(["aware", "somewhat", "very_aware"]), "willingness_to_participate": "yes",
                  "traditional_leadership_involved": "yes", "indigenous_practices_present": rnd.choice(["yes", "no"]), "fire_risk_level": rnd.choice(["moderate", "high"])})
    return d


class Command(BaseCommand):
    help = "Seed a complete dummy dataset (schematic national geography + all modules)."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete existing demo data first")
        parser.add_argument("--seed", type=int, default=20261214)

    @transaction.atomic
    def handle(self, *args, **opts):
        rnd = random.Random(opts["seed"])
        if opts["reset"]:
            self.stdout.write("Clearing existing data…")
            for m in (Payment, BenefitSharingContract, CarbonRightsAgreement, Grievance, JobRecord, LivestockWard,
                      WardSurveySummary, PIIField, SpeciesDetection, AcousticDeployment, SpeciesRecord, WaterPoint,
                      NDVIObservation, LeakageBelt, FireHotspot, DroughtIndex, FollowUp, ActivityLog, BiocharBatch,
                      GrazingCamp, Intervention, RestorationOption, SoilSample, LabBatch, Submission, Device, FormVersion, CustodyEvent, Instrument, LabMethod, CollectPull, CollectConnection,
                      Plot, FencePair, Stratum, Site, HRU, Ward, LocalMunicipality, District, Province, Catchment, Biome,
                      BaselineLayer, GHGCategory, MCParameter, Snapshot, Indicator, ComplianceItem, Report, Task, Alert,
                      Milestone, CodeValue, CodeList, DataSharingAgreement, HandoverComponent):
                m.objects.all().delete()

        # ---- hex tiles -----------------------------------------------------
        sa_px = [(PX(a), PY(b)) for a, b in SA]
        les = (PX(28.25), PY(-29.55), 55, 48)
        esw = (PX(31.45), PY(-26.5), 22)
        hr, hw = 11, math.sqrt(3) * 11
        cents = [(PX(c[0]), PY(c[1]), w, code) for code, _, c, w, *_ in PROVS]
        hexes = []
        for row in range(54):
            for col in range(54):
                x, y = col * hw + (hw / 2 if row % 2 else 0) + 4, row * hr * 1.5 + 4
                if not in_poly(x, y, sa_px):
                    continue
                if ((x - les[0]) / les[2]) ** 2 + ((y - les[1]) / les[3]) ** 2 < 1 or (x - esw[0]) ** 2 + (y - esw[1]) ** 2 < esw[2] ** 2:
                    continue
                prov = min(cents, key=lambda c: math.hypot(c[0] - x, c[1] - y) / c[2])[3]
                ring = [(LON(x + hr * math.cos(math.pi / 3 * k + math.pi / 6)), LAT(y + hr * math.sin(math.pi / 3 * k + math.pi / 6))) for k in range(6)]
                hexes.append({"x": x, "y": y, "prov": prov, "poly": Polygon(ring + [ring[0]])})

        self.stdout.write(f"Building boundaries from {len(hexes)} hex tiles…")
        biomes = {n: Biome.objects.create(name=n, agb_intact_t_ha=v[0], soc_intact_t_ha=v[1]) for n, v in BIOME_REF.items()}
        wards, catch_polys, biome_polys = [], {}, {}
        for code, name, _, _, letters, bi, dists in PROVS:
            ph = [h for h in hexes if h["prov"] == code]
            prov = Province.objects.create(code=code, name=name, geom=union([h["poly"] for h in ph]))
            assign(ph, farthest(ph, len(dists), rnd), "di")
            for di, (dname, lms) in enumerate(dists):
                dh = [h for h in ph if h["di"] == di]
                dist = District.objects.create(name=dname, province=prov, code=f"{code}-D{di + 1}", geom=union([h["poly"] for h in dh]))
                assign(dh, farthest(dh, len(lms), rnd), "li")
                for li, lm_name in enumerate(lms):
                    lh = [h for h in dh if h["li"] == li]
                    lm = LocalMunicipality.objects.create(name=lm_name, district=dist, code=f"{code}-L{len(wards) + 1}",
                                                          geom=union([h["poly"] for h in lh]))
                    assign(lh, farthest(lh, min(2, len(lh)), rnd), "wi")
                    for wi in range(2):
                        wh = [h for h in lh if h["wi"] == wi]
                        if not wh:
                            continue
                        n = rnd.randint(2, 38)
                        ccode = f"{letters[di % len(letters)]}{rnd.randint(1, 9)}{rnd.randint(0, 9)}{rnd.choice('ABCDEFGH')}"
                        b = bi[len([w for w in wards if w.local_municipality.district.province_id == prov.id]) % len(bi)]
                        w = Ward.objects.create(code=f"W{len(wards) + 1:03d}", name=f"{lm_name} ward {n}", number=n,
                                                local_municipality=lm, geom=union([h["poly"] for h in wh]),
                                                potential_score=round(rnd.uniform(30, 95)), degraded_pct=round(rnd.uniform(8, 70)))
                        w._biome, w._catch = b, ccode
                        wards.append(w)
                        catch_polys.setdefault(ccode, []).extend(h["poly"] for h in wh)
                        biome_polys.setdefault(b, []).extend(h["poly"] for h in wh)
        catchments = {c: Catchment.objects.create(code=c, primary_region=c[0], geom=union(p)) for c, p in catch_polys.items()}
        for b, p in biome_polys.items():
            biomes[b].geom = union(p)
            biomes[b].save()

        # ---- users ---------------------------------------------------------
        def user(username, role, first, last, pw, scope=None, su=False):
            u, _ = User.objects.get_or_create(username=username)
            u.role, u.first_name, u.last_name, u.is_staff, u.is_superuser = role, first, last, su, su
            u.scope_province = scope
            u.set_password(pw)
            u.save()
            return u

        admin = user("admin", "ADMIN", "Admin", "User", "admin12345", su=True)
        analyst = user("analyst", "ANALYST", "Analyst", "A", "analyst12345")
        enums = [user(f"enum{i}", "ENUMERATOR", f, l, "enum12345")
                 for i, (f, l) in enumerate([("Thandeka", "N."), ("Sipho", "M."), ("Lerato", "K."), ("Aviwe", "D."), ("Johan", "V."), ("Nomsa", "B.")], 1)]
        user("lab", "LAB", "Lab", "Tech", "lab12345")
        user("viewer", "VIEWER", "Partner", "Viewer", "viewer12345")
        user("ecviewer", "VIEWER", "Eastern Cape", "Viewer", "viewer12345", scope=Province.objects.get(code="EC"))

        # ---- sites, strata, plots -----------------------------------------
        cfg = SystemConfig.get()
        cfg.save()
        snap = Snapshot.objects.create(label="2026 v2")
        Snapshot.objects.create(label="2026 v1", locked=True, locked_at=timezone.now())
        today = timezone.localdate()
        rdate = lambda: today - timedelta(days=rnd.randint(10, 600))  # noqa: E731
        sites, plots = [], []
        suffix = ["Valley", "Ridge", "Flats", "Commons", "Catchment", "Basin"]
        tenures = [c for c, _ in Site.Tenure.choices]
        strata = {}
        for code, *_ in PROVS:
            pw = [w for w in wards if w.local_municipality.district.province.code == code]
            for i in range(3 if code == "EC" else 2):
                w = pw[min(len(pw) - 1, i * len(pw) // (3 if code == "EC" else 2) + (1 if i else 0))]
                c = w.geom.point_on_surface
                s = Site.objects.create(code=f"S{len(sites) + 1:02d}", name=f"{w.local_municipality.name} {suffix[len(sites) % 6]}",
                                        boundary=small_poly(c.x, c.y, 0.06, 7, rnd.random()), tenure=rnd.choice(tenures),
                                        status="Planned" if len(sites) % 5 == 4 else "Active", since=rdate())
                sites.append(s)
                b = w._biome
                for k, tr in enumerate(["Degraded", "Restoring", "Intact", "Degraded", "Restoring", "Intact", "Restoring", "Restoring"]):
                    soil = rnd.choice(["LS", "CL", "SL"])
                    skey = f"ST-{''.join(x[0] for x in b.split())}-{soil}"
                    if skey not in strata:
                        strata[skey] = Stratum.objects.create(code=skey, biome=biomes[b], soil_class={"LS": "Loamy sand", "CL": "Clay loam", "SL": "Sandy loam"}[soil],
                                                              aridity_class=rnd.choice(["Semi-arid", "Dry sub-humid", "Humid"]))
                    pair = None
                    if k < 6:
                        pair, _ = FencePair.objects.get_or_create(code=f"FP-{s.code}-{1 if k < 3 else 2}", site=s,
                                                                  defaults={"aspect_matched": rnd.random() > .15,
                                                                            "fence_line": LineString((c.x - .01, c.y), (c.x + .01, c.y + .005))})
                    ref, f = BIOME_REF[b], TF[tr]
                    st = rnd.random()
                    p = Plot(code=f"P-{s.code}-{k + 1:02d}", site=s, pair=pair, stratum=strata[skey], treatment=tr,
                             location=Point(c.x + rnd.uniform(-.04, .04), c.y + rnd.uniform(-.035, .035)),
                             landform=rnd.choice(Plot.LANDFORMS),
                             degradation_class=rnd.choice({"Degraded": ["Moderate", "Severe"], "Restoring": ["Light", "Moderate"], "Intact": ["None", "Light"]}[tr]),
                             agb_t_ha=round(max(.5, ref[0] * f[0] * rnd.uniform(.8, 1.2)), 1), soc_t_ha=round(ref[1] * f[1] * rnd.uniform(.88, 1.12), 1),
                             canopy_pct=round(min(95, (8 if b in ("Grassland", "Nama Karoo", "Succulent Karoo") else 70) * f[0] * rnd.uniform(.7, 1.2) + 2)),
                             bare_pct=round({"Degraded": 46, "Restoring": 22, "Intact": 6}[tr] * rnd.uniform(.6, 1.4)),
                             richness=round({"Degraded": 14, "Restoring": 22, "Intact": 31}[tr] * rnd.uniform(.75, 1.25)),
                             aci=round({"Degraded": 142, "Restoring": 158, "Intact": 171}[tr] * rnd.uniform(.95, 1.05), 1),
                             infiltration_mm_h=round({"Degraded": 12, "Restoring": 26, "Intact": 47}[tr] * rnd.uniform(.7, 1.3)),
                             gps_accuracy_m=round(rnd.uniform(1.8, 12.5), 1), fence_distance_m=round(rnd.uniform(14, 55)) if k < 6 else None,
                             survey_date=rdate(), enumerator=rnd.choice(enums),
                             status="Approved" if st < .68 else "Submitted" if st < .84 else "Draft" if st < .92 else "Rejected")
                    p.save()
                    plots.append(p)
        self.stdout.write(f"{len(sites)} sites, {len(plots)} plots")

        # ---- field and lab ------------------------------------------------
        forms = {}
        for fid, name, ver, n, note in [
            ("F-PLOT", "Plot survey (site, biomass, biodiversity)", "3.2", 96, "GPS accuracy read from device, ≤10 m enforced"),
            ("F-SOIL", "Soil sampling and chain of custody", "2.1", 24, "Barcode per depth increment; ring volume and fresh weight"),
            ("F-FENCE", "Fence-line pair set-up", "1.0", 18, "Pair ID, treatment, buffer check, slope/aspect/soil match"),
            ("F-ACT", "Activity, cost and funding source", "1.2", 26, "Person-days by gender and youth; funding and legal tags"),
            ("F-BIOCHAR", "Biochar production, transport and application", "2.0", 24, "Feedstock origin, reactor emissions, transport"),
            ("F-PAM", "Acoustic recorder deployment", "1.1", 16, "Recorder ID, schedule, SD card, edge processing"),
            ("F-HYD", "Water and hydrology", "2.0", 28, "Infiltration, penetrometer, erosion features"),
            ("F-LEAK", "Leakage belt herd count", "1.0", 12, "Herd counts and wood harvesting in the 2–5 km belt"),
            ("F-HH", "Household and ward survey", "1.3", 64, "Consent first; isiXhosa, isiZulu, Sesotho, Afrikaans")]:
            forms[fid] = FormVersion.objects.create(form_id=fid, name=name, version=ver, fields_count=n, notes=note)
        for i in range(16):
            Device.objects.create(code=f"TAB-{i + 11:02d}", user=enums[i % len(enums)], site=sites[i % len(sites)],
                                  last_sync=timezone.now() - timedelta(days=rnd.choice([0, 1, 3, 9, 14])),
                                  pending_records=rnd.randint(0, 40), storage_pct=rnd.randint(18, 92),
                                  app_version=rnd.choice(["3.2.0", "3.2.0", "3.1.4"]), network=rnd.choice(["3G", "4G", "None"]))
        from apps.field.collect import save_points, survey_form
        rc = survey_form()
        devices = list(Device.objects.all())
        mods_all = Submission.MODULES
        for i, p in enumerate(plots):
            mods = mods_all[:3] + ([mods_all[3]] if i % 2 else []) + ([mods_all[4]] if i % 3 == 0 else [])
            sync = "Draft" if p.status == "Draft" else "Sync error" if i % 23 == 0 else "Pending sync" if i % 11 == 0 else "Synced"
            Submission.objects.create(
                form=rc, plot=p, enumerator=p.enumerator, device=devices[i % len(devices)], gps_accuracy_m=p.gps_accuracy_m,
                survey_uid=f"RC-{4101 + i}", source="ReLISA Collect", sync_status=sync,
                sync_error=rnd.choice(["Photo upload timed out", "Duplicate plot ID"]) if sync == "Sync error" else "",
                modules=mods, plot_code=p.code, site_name=p.site.name, province_name=p.province.name if p.province else "",
                location=p.location, photos_count=4 if i % 11 else 3,
                status="Approved" if p.status == "Approved" else "Rejected" if p.status == "Rejected" else "Submitted",
                payload=demo_survey(p, mods, rnd), flags=p.flags,
                submitted_at=timezone.now() - timedelta(days=rnd.randint(0, 60)))
            if p.location:
                save_points(Submission.objects.get(survey_uid=f"RC-{4101 + i}"), Submission.objects.get(survey_uid=f"RC-{4101 + i}").payload)
        CollectConnection.get()
        CollectPull.objects.create(trigger="Schedule", source="API", received=12, created=9, updated=3, status="OK",
                                   message="Demo pull")
        insts = {}
        for code, name, use, cal, due in [
                ("EA-01", "Elemental analyser (dry combustion)", "Total and organic C, N", -17, 13),
                ("MF-01", "Muffle furnace", "Loss on ignition, carbonate removal", -74, 18),
                ("OV-02", "Drying oven (105 °C)", "Bulk density, moisture", -91, 0),
                ("BL-03", "Analytical balance (0.1 mg)", "Weighing", -14, 76),
                ("SV-01", "2 mm sieve shaker", "Gravel fraction", -117, -25),
                ("PH-01", "pH / EC meter", "Soil pH, EC", -5, 9)]:
            insts[code] = Instrument.objects.create(code=code, name=name, used_for=use, last_calibrated=today + timedelta(days=cal),
                                                    next_due=today + timedelta(days=due))
        for n_, ref, out in [("Dry combustion", "ISO 10694", "SOC %"), ("Walkley-Black", "Walkley & Black 1934, correction 1.3", "SOC %"),
                             ("Core method bulk density", "ISO 11272", "g/cm³"), ("Gravel by 2 mm sieving", "—", "fraction"),
                             ("Hydrometer texture", "ASTM D7928", "clay, silt, sand %")]:
            LabMethod.objects.create(name=n_, reference=ref, output=out)
        batches = []
        for i in range(12):
            batches.append(LabBatch.objects.create(code=f"LB-26{i + 1:02d}", date=today - timedelta(days=rnd.randint(10, 330)),
                                                   method="Walkley-Black" if i % 3 == 0 else "Dry combustion",
                                                   crm_recovery_pct=round(rnd.uniform(87, 109), 1), duplicate_rpd_pct=round(rnd.uniform(1, 13), 1),
                                                   blank_value=round(rnd.uniform(0, .04), 3), analyst=rnd.choice(["Lab tech A", "Lab tech B"]),
                                                   instrument=insts["EA-01"] if i % 3 else insts["MF-01"]))
        n = 10231
        custody = []
        for p in plots:
            for j, d in enumerate(SoilSample.DEPTHS):
                stage = 0 if p.status == "Draft" else min(5, int(rnd.uniform(1, 7.2)))
                kw = {}
                if stage >= 4:
                    kw = dict(soc_pct=round(p.soc_t_ha / 30 / 1.3 * rnd.uniform(.7, 1.3) * (1 - j * .22), 2), bulk_density=round(rnd.uniform(1.05, 1.55), 2),
                              gravel_fraction=round(rnd.uniform(.02, .18), 2), clay_pct=rnd.randint(8, 42), batch=rnd.choice(batches))
                smp = SoilSample.objects.create(barcode=f"RS-{n}", plot=p, depth=d, ring_volume_cm3=100, fresh_weight_g=round(rnd.uniform(120, 190), 1),
                                                status="Flagged" if stage == 5 and rnd.random() < .06 else SoilSample.PIPELINE[stage], **kw)
                t0 = timezone.now() - timedelta(days=rnd.randint(20, 200))
                custody.extend(CustodyEvent(sample=smp, stage=SoilSample.PIPELINE[k], at=t0 + timedelta(days=3 * k + rnd.randint(0, 2)),
                                            held_by=SoilSample.HOLDER[SoilSample.PIPELINE[k]],
                                            location=p.site.name if k < 2 else "Soil lab") for k in range(stage + 1))
                n += 1
        CustodyEvent.objects.bulk_create(custody)

        # ---- interventions ------------------------------------------------
        opts = {o[0]: RestorationOption.objects.create(code=o[0], name=o[1], landform=o[2], degradation=o[3], capex_per_ha=o[4],
                                                       opex_per_ha_yr=o[5], opex_years=o[6], tco2_per_ha_yr=o[7], water_m3_per_ha_yr=o[8],
                                                       jobs_per_100ha=o[9], suitable_ha=o[10]) for o in OPTIONS}
        active = [s for s in sites if s.status == "Active"]
        ivs = []
        for i in range(44):
            s, o = rnd.choice(active), rnd.choice(list(opts.values()))
            c = s.centroid
            fund = rnd.choice([f for f, _ in Intervention.Funding.choices])
            iv = Intervention(code=f"IV-{301 + i}", option=o, site=s, start=rdate(),
                              geom=small_poly(c.x + rnd.uniform(-.05, .05), c.y + rnd.uniform(-.04, .04), rnd.uniform(.006, .02), 5, rnd.random()),
                              status=rnd.choice(["Active", "Active", "Complete", "Planned"]), funding=fund,
                              legal_obligation=o.code == "IAP" and rnd.random() < .6)
            iv.save()
            iv.overlap_pct = rnd.randint(0, 70) if o.code == "IAP" else rnd.randint(0, 15)
            iv.spent_zar = round((iv.area_ha or 10) * o.capex_per_ha * rnd.uniform(.3, 1.1))
            iv.save(skip_tagging=True)
            ivs.append(iv)
        for i in range(60):
            ActivityLog.objects.create(intervention=rnd.choice(ivs), date=rdate(), person_days=rnd.randint(4, 90), women_pct=rnd.randint(25, 70),
                                       youth_pct=rnd.randint(20, 65), equipment_hours=rnd.randint(0, 30), materials_zar=rnd.randint(0, 48000))
        feeds = [f for f, _ in BiocharBatch.Feedstock.choices]
        for i in range(8):
            t, tn, km = rnd.choice([380, 450, 520, 610, 650]), round(rnd.uniform(4, 26), 1), rnd.randint(8, 140)
            BiocharBatch.objects.create(code=f"BC-{i + 1:02d}", date=rdate(), feedstock=feeds[3] if i == 5 else rnd.choice(feeds[:3]),
                                        pyrolysis_temp_c=t, h_corg=round(rnd.uniform(.18, .32) if t > 600 else rnd.uniform(.3, .48) if t >= 450 else rnd.uniform(.5, .72), 2),
                                        tonnes=tn, site=rnd.choice(sites), area_ha=round(tn / rnd.uniform(4, 10), 1), transport_km=km,
                                        diesel_l=round(km * 2 * .35 * tn / 8), reactor_ch4_kg=round(tn * rnd.uniform(.5, 4), 1))
        for i in range(12):
            GrazingCamp.objects.create(code=f"C{i + 1}", site=rnd.choice(sites), area_ha=rnd.randint(40, 320), lsu=rnd.randint(15, 140),
                                       rest_days=rnd.randint(0, 210), last_grazed=rdate(), grass_kg_dm_ha=rnd.randint(600, 3400))
        for iv in ivs[:20]:
            due = today + timedelta(days=rnd.randint(-60, 40))
            FollowUp.objects.create(intervention=iv, round=rnd.randint(1, 4), due=due, done_at=due if due < today and rnd.random() < .6 else None)

        # ---- monitoring ---------------------------------------------------
        for i in range(22):
            s = rnd.choice(sites)
            c = s.centroid
            FireHotspot(source_id=f"VIIRS-{701 + i}", detected_at=timezone.now() - timedelta(days=rnd.randint(0, 30)),
                        location=Point(c.x + rnd.uniform(-.08, .08), c.y + rnd.uniform(-.07, .07)), frp_mw=round(rnd.uniform(4, 180))).save()
        months = [date(2024 + (m // 12), m % 12 + 1, 1) for m in range(35)]
        for code, *_ in PROVS:
            v = 0.0
            prov = Province.objects.get(code=code)
            for i, m in enumerate(months):
                v = .75 * v + rnd.gauss(0, .55) - (.35 if 14 < i < 24 and code in ("NC", "WC", "EC", "FS") else 0)
                DroughtIndex.objects.create(province=prov, month=m, spei3=round(v, 2))
        for s in sites:
            c = s.centroid
            belt = rnd.choice([2, 3, 5])
            outer, inner = c.buffer(.06 + belt * .01), c.buffer(.06)
            hb = rnd.randint(80, 400)
            LeakageBelt.objects.create(site=s, belt_km=belt, ring=as_multi(outer.difference(inner)),
                                       project_ndvi_change=round(rnd.uniform(.01, .06), 3), belt_ndvi_change=round(rnd.uniform(-.05, .03), 3),
                                       herd_baseline=hb, herd_now=round(hb * rnd.uniform(.8, 1.5)))
        ndvi_months = [date(2018 + m // 12, m % 12 + 1, 1) for m in range(0, 107, 3)]
        rain = {m: max(2, 45 + 38 * math.sin((m.month - 2) / 12 * 2 * math.pi) + rnd.gauss(0, 18)) for m in ndvi_months}
        base = {"Degraded": .29, "Restoring": .32, "Intact": .55}
        objs = []
        for p in plots:
            for i, m in enumerate(ndvi_months):
                trend = (i - 16) * .0072 if p.treatment == "Restoring" and i > 16 else -i * .0009 if p.treatment == "Degraded" else 0
                objs.append(NDVIObservation(plot=p, month=m, rainfall_mm=round(rain[m], 1),
                                            ndvi=round(base[p.treatment] + trend + rain[m] * .0021 + rnd.gauss(0, .015), 3)))
        NDVIObservation.objects.bulk_create(objs)
        birds = [("Cape turtle dove", 3120), ("Sombre greenbul", 2280), ("Southern boubou", 1960), ("Cape white-eye", 1710),
                 ("Fiery-necked nightjar", 1240), ("Black-collared barbet", 990), ("Red-chested cuckoo", 860), ("Knysna turaco", 610)]
        paired = [p for p in plots if p.pair_id]
        for i in range(18):
            p = paired[(i * 7) % len(paired)]
            a = AcousticDeployment.objects.create(
                code=f"AM-{i + 1:02d}", plot=p, deployed=rdate(), retrieved=rdate() if rnd.random() < .33 else None, hours=rnd.randint(320, 1480),
                detections=rnd.randint(900, 9800), species=round({"Degraded": 24, "Restoring": 33, "Intact": 44}[p.treatment] * rnd.uniform(.8, 1.2)),
                aci=p.aci, adi=round({"Degraded": 1.6, "Restoring": 1.9, "Intact": 2.2}[p.treatment] * rnd.uniform(.9, 1.1), 2),
                edge_mode=rnd.choice(["On-device BirdNET", "On-device BirdNET", "Raw upload"]), raw_gb=rnd.randint(18, 96), uploaded_gb=round(rnd.uniform(.2, 2.4), 1))
            for sp, cnt in birds:
                SpeciesDetection.objects.create(deployment=a, species=sp, count=round(cnt / 18 * rnd.uniform(.5, 1.5)), mean_confidence=round(rnd.uniform(.6, .9), 2))
        for i in range(18):
            s = sites[i % len(sites)]
            WaterPoint(code=f"WP-{i + 1:02d}", site=s, type=rnd.choice(WaterPoint.TYPES), location=Point(s.centroid.x + .02, s.centroid.y - .02),
                       ph=round(rnd.uniform(6.2, 8.6), 1), ec_us_cm=rnd.randint(80, 1900), turbidity_ntu=rnd.randint(2, 140),
                       riparian_condition=rnd.choice(["Good", "Fair", "Poor"]), bank_erosion=rnd.choice(["None", "Low", "Moderate", "Severe"]), date=rdate()).save()
        spec = [("Portulacaria afra", "Plant", "Least Concern"), ("Themeda triandra", "Plant", "Least Concern"), ("Aloe ferox", "Plant", "Least Concern"),
                ("Encephalartos altensteinii", "Plant", "Vulnerable"), ("Cape parrot", "Bird", "Endangered"), ("Blue duiker", "Mammal", "Least Concern"),
                ("Acacia mearnsii (invasive)", "Plant", "Alien invasive")]
        for i in range(60):
            p, sp = rnd.choice(plots), rnd.choice(spec)
            SpeciesRecord.objects.create(plot=p, species=sp[0], group=sp[1], iucn=sp[2], count=rnd.randint(1, 40), date=rdate(), location=p.location)
        for i in range(24):
            HRU.objects.create(code=f"HRU-{101 + i}", subbasin=f"SB{rnd.randint(1, 8)}", catchment=rnd.choice(list(catchments.values())),
                               land_use=rnd.choice(["Thicket (intact)", "Thicket (degraded)", "Grassland", "Cropland", "Alien invaded", "Bare / eroded"]),
                               soil=rnd.choice(["Sandy loam", "Clay loam", "Loam", "Duplex"]), slope_class=rnd.choice(["0–5%", "5–15%", "15–30%", ">30%"]),
                               area_ha=rnd.randint(40, 980), curve_number=rnd.randint(58, 89))

        # ---- models -------------------------------------------------------
        for i, (k, l, mod, d, a, b, c) in enumerate([
            ("A_thk", "Area restored: thicket (ha)", "EO activity data", "N", 1900, 114, None),
            ("A_grs", "Area restored: grassland / savanna (ha)", "EO activity data", "N", 5200, 416, None),
            ("A_wet", "Area rewetted: wetland (ha)", "EO activity data", "N", 240, 29, None),
            ("g_thk", "AGB gain thicket (t DM/ha/yr)", "Field + allometry", "LN", 2.2, .35, None),
            ("g_grs", "AGB gain grassland (t DM/ha/yr)", "Field + allometry", "LN", .35, .5, None),
            ("CF", "Carbon fraction of dry matter", "IPCC default", "N", .47, .015, None),
            ("RS", "Root : shoot ratio", "Literature range", "T", .2, .3, .45),
            ("s_thk", "SOC gain thicket (tC/ha/yr)", "LIMS + RothC", "N", .55, .18, None),
            ("s_grs", "SOC gain grassland (tC/ha/yr)", "LIMS + RothC", "N", .32, .12, None),
            ("s_wet", "SOC gain wetland (tC/ha/yr)", "LIMS + RothC", "N", 1.4, .45, None),
            ("BD", "Bulk density error multiplier", "LIMS", "N", 1, .05, None),
            ("BC", "Biochar net removals (tCO₂e/yr)", "Biochar LCA", "N", 150, 22, None),
            ("LK", "Leakage deduction (fraction)", "Leakage belts", "T", 0, .05, .15),
            ("FR", "Fire / drought reversal (fraction)", "Fire & drought alerts", "T", 0, .02, .08)]):
            MCParameter.objects.create(key=k, label=l, module=mod, dist=d, a=a, b=b, c=c, order=i)
        for code, name, ha, co2, u in [("3B1", "Forest land remaining / converted", 650, -7200, 18), ("3B2", "Cropland", 500, -900, 32),
                                       ("3B3", "Grassland remaining / converted", 4500, -10200, 27), ("3B4", "Wetlands (rewetted)", 190, -1500, 41),
                                       ("3B6", "Other land reclaimed", 140, -450, 46), ("3C1", "Biomass burning (avoided)", 4000, -700, 55),
                                       ("3D", "Biochar added to soils (net of LCA)", None, -150, 24)]:
            GHGCategory.objects.create(snapshot=snap, code=code, name=name, area_ha=ha, tco2e_yr=co2, uncertainty_pct=u)

        # ---- people -------------------------------------------------------
        for w in wards:
            hh = rnd.randint(0, 42)
            WardSurveySummary.objects.create(ward=w, households=hh, mean_size=round(rnd.uniform(3.2, 6.1), 1),
                                             main_income=rnd.choice(["Social grants", "Wage labour", "Livestock", "Remittances", "Crop farming"]),
                                             support_pct=rnd.randint(45, 94), willing_pct=rnd.randint(40, 92), jobs_fte=rnd.randint(2, 60))
            lsu = rnd.randint(300, 2600)
            LivestockWard.objects.create(ward=w, lsu=lsu, capacity_lsu=round(lsu * rnd.uniform(.55, 1.25)))
        for m in range(12):
            for prov in Province.objects.all():
                wk = rnd.randint(8, 40)
                JobRecord.objects.create(month=date(2026, m + 1, 1), province=prov, workers=wk, women=round(wk * rnd.uniform(.42, .6)),
                                         youth=round(wk * rnd.uniform(.35, .55)), person_days=wk * 22)
        for s, t, st in [(sites[1], "Grazing access during camp rest", "Resolved"), (sites[4], "Late payment of field team wages", "Resolved"),
                         (sites[0], "Fence across a cattle path", "Open"), (sites[6], "Selection of local contractors", "In progress"),
                         (sites[10], "Firewood collection in exclosure", "Open")]:
            Grievance.objects.create(site=s, topic=t, status=st, date=rdate())
        holders = {"Communal (CPA)": "Communal Property Association", "Communal (traditional council)": "Traditional council + community trust",
                   "Private freehold": "Landowner", "State land": "State (lease to community)", "Land reform farm": "Beneficiary CPA"}
        for s in sites:
            CarbonRightsAgreement.objects.create(site=s, rights_holder=holders[s.tenure], status=rnd.choice(["Signed", "Signed", "In progress", "Draft"]),
                                                 fpic_status=rnd.choice(["Signed", "Signed", "Signed", "In progress"]), resolution_date=rdate())
            if s.status == "Active":
                com, land = rnd.choice([40, 50, 55, 60]), 30 if s.tenure == "Private freehold" else rnd.choice([10, 15])
                adm = 20
                ctr = BenefitSharingContract.objects.create(code=f"BSC-{s.code}", site=s, community_pct=com, landholder_pct=land,
                                                            implementer_pct=100 - com - land - adm, admin_pct=adm,
                                                            status=rnd.choice(["Signed", "Signed", "In progress"]))
                for _ in range(2):
                    Payment.objects.create(contract=ctr, ward=s.ward, site=s, date=rdate(), recipient=rnd.choice(["Community trust", "CPA", "Local SMME"]),
                                           type=rnd.choice(["Wages (EPWP)", "Contractor payment", "Benefit share"]), amount_zar=rnd.randint(8000, 185000),
                                           status=rnd.choice(["Paid", "Paid", "Pending"]))
        for f, form, cls, treat, st in [
            ("Household head name", "F-HH", "Personal", "Removed before analysis", "Removed"), ("ID number", "F-HH", "Personal", "Not collected", "Removed"),
            ("Phone number", "F-HH", "Personal", "Hashed (SHA-256 + salt)", "Anonymised"), ("Household GPS point", "F-HH", "Personal", "Generalised to ward", "Generalised"),
            ("Household income bracket", "F-HH", "Personal", "Aggregated, n ≥ 5", "Generalised"), ("Health of household members", "F-HH", "Special personal", "Not collected", "Removed"),
            ("Livestock numbers", "F-HH", "Personal", "Aggregated, n ≥ 5", "Generalised"), ("Enumerator name", "All forms", "Personal", "Role-restricted", "Pending"),
            ("Plot GPS coordinates", "F-PLOT", "Not personal", "Blurred for threatened species", "Generalised"),
            ("Photos with people", "All forms", "Personal", "Faces blurred on upload", "Anonymised")]:
            PIIField.objects.create(field=f, form=form, classification=cls, treatment=treat, status=st)

        # ---- registry, reporting, governance --------------------------------
        for code, name, f, u, agg, conv in [
            ("IND-01", "Above-ground biomass carbon", "AGB × CF(0.47) × 44/12", "tCO₂e/ha", "Area-weighted", "UNFCCC"),
            ("IND-02", "SOC stock (ESM, 0–30 cm)", "Σ SOC% × BD × depth × (1−gravel), ESM-adjusted", "tC/ha", "Area-weighted", "UNFCCC · UNCCD"),
            ("IND-03", "Net GHG removals", "Δ stocks − emissions − leakage − LCA", "tCO₂e/yr", "Sum", "UNFCCC"),
            ("IND-04", "Land productivity trend", "Trends.Earth NPP trajectory", "class", "Area share", "UNCCD"),
            ("IND-05", "Proportion of degraded land", "LDN one-out-all-out", "%", "Area share", "UNCCD · SDG 15.3.1"),
            ("IND-06", "Bare ground cover", "Point-intercept on transects", "%", "Area-weighted", "UNCCD"),
            ("IND-07", "Native species richness", "Species per 0.25 ha plot", "count", "Mean", "CBD"),
            ("IND-08", "Acoustic complexity index", "ACI, dawn chorus window", "index", "Mean", "CBD"),
            ("IND-09", "Area cleared of alien plants", "Σ verified polygons", "ha", "Sum", "CBD GBF Target 6"),
            ("IND-10", "Area under restoration", "Σ active polygons by vegetation type", "ha", "Sum", "CBD GBF Target 2"),
            ("IND-11", "Water yield gain", "SWAT restored − baseline", "m³/yr", "Sum", "NCCRD (adaptation)"),
            ("IND-13", "Green jobs created", "Person-days ÷ 230", "FTE", "Sum", "NCCRD · safeguards"),
            ("IND-15", "Cost per tCO₂e", "PV cost ÷ PV removals", "ZAR/tCO₂e", "Ratio", "Investment"),
            ("IND-16", "Leakage deduction", "Belt NDVI decline + herd displacement", "% of removals", "Weighted mean", "UNFCCC · registries"),
            ("IND-17", "Buffer pool balance", "Σ contributions − reversals", "tCO₂e", "Sum", "Registries"),
            ("IND-18", "Uncertainty (90% CI half-width)", "Monte Carlo P5–P95 ÷ 2 ÷ mean", "%", "Per estimate", "UNFCCC (Approach 2)")]:
            Indicator.objects.create(code=code, name=name, formula=f, unit=u, aggregation=agg, reports_to=conv)
        for i, (fw, inst, contrib, route) in enumerate([
            ("UNFCCC / Paris Agreement", "National GHG inventory and BTR (IPCC 2006 / 2019 Refinement)", "3B land-use transitions; Tier 2 biome factors; 3C1; 3D biochar; Approach 2 uncertainty", "models/ghg"),
            ("UNFCCC Article 7", "Adaptation reporting in the BTR", "SWAT baseflow and sediment change", "sites/catch"),
            ("National climate governance", "NCCRD and Climate Change Act", "Project records to ward level; finance, jobs; overlap check", "reporting/exports"),
            ("UNCCD", "LDN national reporting (SDG 15.3.1)", "Land cover, productivity, ESM SOC; SPEI overlay", "analytics/trends"),
            ("CBD", "NBSAP and Kunming-Montreal GBF", "Target 2 restoration area; Target 6 alien clearing; ACI and richness", "analytics/indicators"),
            ("Carbon registries", "Voluntary standards and Article 6", "Additionality, leakage, buffer pool, uncertainty deduction, rights", "models/buffer"),
            ("POPIA", "Protection of Personal Information Act", "PII register, hashing, generalisation, minimum group size, access tiers", "people/privacy"),
            ("Lab quality", "ISO/IEC 17025 practice", "Barcoded chain of custody, CRM and duplicate checks", "lims/qaqc")]):
            ComplianceItem.objects.create(framework=fw, instrument=inst, contribution=contrib, page_route=route, order=i)
        for t, k, st in [("M4: Training complete and knowledge products", "Milestone", "Draft"), ("M3: MRV system UAT and GHG final report", "Milestone", "Delivered"),
                         ("Quarterly progress report Q4 2026", "Progress", "Draft"), ("UNFCCC report pack", "Convention", "Draft"), ("Funder pack", "Funder", "Draft")]:
            Report.objects.create(title=t, kind=k, status=st, snapshot=snap.label)
        for c, n, d, st in [("M1", "Prototype delivery", date(2026, 5, 31), "Delivered"), ("M2", "LIMS live + Site 4 complete", date(2026, 7, 31), "Delivered"),
                            ("M3", "MRV system UAT + GHG final report", date(2026, 10, 15), "Delivered"), ("M4", "Training complete + knowledge products", date(2026, 12, 15), "In progress")]:
            Milestone.objects.create(code=c, name=n, due=d, status=st)
        for t, d in [("Review plot submissions waiting in the queue", 2), ("Re-run flagged lab batches", 4), ("Confirm fence-line buffer for flagged pairs", 5),
                     ("Lock 2026 v2 snapshot for annual model runs", 30), ("Check fire alerts inside intervention polygons", 3)]:
            Task.objects.create(title=t, due=today + timedelta(days=d))
        for sev, t, d, r in [("High", "GPS accuracy above 10 m", "Plots need re-measurement before approval", "collect/review"),
                             ("High", "Lab batch outside CRM recovery range", "Re-run required before results are used", "lims/qaqc"),
                             ("High", "Active fire inside intervention polygons", "Reversal check needed", "monitoring/fire"),
                             ("Medium", "Leakage risk in belt zones", "Belt NDVI falling or herds up by more than 30%", "monitoring/leakage"),
                             ("Medium", "Strata below sample size target", "More plots needed for ±10% at 90% confidence", "models/sens"),
                             ("Low", "Ward with fewer than 5 households surveyed", "Results suppressed in public views", "people/privacy")]:
            Alert.objects.create(severity=sev, title=t, detail=d, route=r)
        for name, vals in {"Treatment": ["Degraded", "Restoring", "Intact"], "Landform": Plot.LANDFORMS, "Degradation class": Plot.DEGRADATION,
                           "Funding source": [f for f, _ in Intervention.Funding.choices], "Depth increment": SoilSample.DEPTHS}.items():
            cl = CodeList.objects.create(name=name)
            for i, v in enumerate(vals):
                CodeValue.objects.create(code_list=cl, value=v, order=i)
        for party, scope_, st in [("CSIR", "All project data", "Signed"), ("Soil laboratory", "Sample results", "Signed"),
                                  ("Provincial conservation agencies", "Biodiversity records (blurred)", "Pending"),
                                  ("National climate database", "Aggregated exports, no personal data", "Draft")]:
            DataSharingAgreement.objects.create(party=party, scope=scope_, status=st, starts=date(2026, 5, 1), ends=date(2027, 3, 31))
        for c, o, stack, sla, cost, st in [
            ("PostGIS database and API", "Host institution (to confirm)", "PostgreSQL, PostGIS, Django REST", "99.5% uptime, nightly backup", 96000, "Planned"),
            ("Field collection server", "Host institution", "ODK Central / offline web app", "Sync within 24 h", 24000, "Planned"),
            ("EO pipelines", "University partner (to confirm)", "GEE Python API, Prefect", "Monthly composites", 36000, "Draft"),
            ("Models (RothC, SWAT+, Monte Carlo)", "Analyst team", "Python, SciPy, SWAT+", "Annual snapshot runs", 18000, "Draft"),
            ("Dashboards and map tiles", "Host institution", "React, Leaflet, Mapbox GL", "99% uptime", 30000, "Planned"),
            ("LIMS", "Partner laboratory", "Django models + web forms", "Results within 30 days", 12000, "In progress")]:
            HandoverComponent.objects.create(component=c, owner=o, stack=stack, service_level=sla, annual_cost_zar=cost, status=st)
        for n, src, th, res in [("SANLC 2022", "DFFE", "Land cover", "20 m"), ("National Vegetation Map 2018", "SANBI", "Biomes", "1:250k"),
                                ("Quaternary catchments", "DWS", "Hydrology", "vector"), ("Municipal wards", "MDB", "Administrative", "vector"),
                                ("CHIRPS rainfall", "UCSB", "Climate", "5 km"), ("VIIRS active fire", "NASA FIRMS", "Fire", "375 m"),
                                ("SoilGrids 2.0", "ISRIC", "Soil", "250 m"), ("Sentinel-2 L2A", "ESA / GEE", "Earth observation", "10 m")]:
            BaselineLayer.objects.create(name=n, source=src, theme=th, resolution=res)

        from apps.modelling.views import run_montecarlo

        run = run_montecarlo(user=admin, snapshot=snap)
        self.stdout.write(self.style.SUCCESS(
            f"Done. Monte Carlo P50 = {run.result.get('p50', 0):,.0f} tCO2e/yr. "
            "Logins: admin/admin12345, analyst/analyst12345, enum1/enum12345, lab/lab12345, viewer/viewer12345, "
            "ecviewer/viewer12345 (Eastern Cape only). Change these before any real use."))
