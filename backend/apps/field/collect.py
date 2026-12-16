"""Import surveys from ReLISA Collect (relisacollect.geoenvis.org, "EC Carbon & Biodiversity Survey").

The field app has eight sections: Site information, Plot photos (with the module switches), Biomass
inventory, Biodiversity, Soil samples, Water & hydrology, Socio-economic, and Standards & compliance.

Each survey arrives as one JSON object. Keys are matched loosely: "Plot ID", "plot_id" and "plotId"
all read the same field, so the importer works with the app's export or its API. The exact API path
and JSON shape must be confirmed with the field app; set them on CollectConnection.

Rules applied on the server, whatever the app did:
* GPS accuracy must be below 10 m (flag; approval is blocked).
* DBH 5–300 cm; soil barcodes RS-#####, unique; consent recorded for socio-economic data.
* A survey that is already approved is never overwritten.
"""
import json
import re
import urllib.parse
import urllib.request

from django.conf import settings
from django.contrib.gis.geos import Point
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.sites.models import GPS_LIMIT_M, Plot

from django.core.files.base import ContentFile

from . import xform
from .models import CollectConnection, CollectPull, FormVersion, SoilSample, Submission, SurveyPhoto, SurveyPoint

BARCODE = re.compile(r"^RS-\d{3,8}$")

# Field app section → platform table (shown on the Integration page).
MAPPING = [
    {"section": "Site information", "table": "field.Submission, field.SurveyPoint (plot centre), sites.Plot",
     "fields": "Plot ID, Plot Center GPS, GPS accuracy, altitude, device, enumerator", "checks": "GPS accuracy below 10 m; plot matched by Plot ID"},
    {"section": "Plot photos", "table": "field.SurveyPhoto", "fields": "North, East, South, West; module switches", "checks": "4 cardinal photos recommended"},
    {"section": "Biomass inventory", "table": "Submission payload (tree_measurement), Plot records", "fields": "Tree ID, status, species, DBH, height, crown, deadwood, 5 photos per tree",
     "checks": "DBH 5–300 cm"},
    {"section": "Biodiversity", "table": "field.SurveyPoint (transect start/end, grass samples)", "fields": "Transects, grass biomass samples, species observations, micro-habitat, photos",
     "checks": "Threatened species locations withheld from public views"},
    {"section": "Soil samples", "table": "field.SurveyPoint (soil points), field.SoilSample (LIMS)", "fields": "Point ID, GPS, depth class, texture, bulk density, pH, Laboratory ID",
     "checks": "5 points per plot; Laboratory ID = bag barcode, RS- + 3–8 digits, unique; custody starts on approval"},
    {"section": "Water & hydrology", "table": "field.SurveyPoint (water source)", "fields": "Source type and GPS, flow regime, pH, EC, turbidity, riparian, wetland",
     "checks": "pH 4–10"},
    {"section": "Socio-economic", "table": "Submission payload, Statistics", "fields": "Community type, households, tenure, livelihoods, restoration support",
     "checks": "Community consultation (FPIC) recorded"},
    {"section": "Standards & compliance", "table": "Submission payload", "fields": "Carbon standard, CCB, Gold Standard SDGs, Plan Vivo, tenure documents",
     "checks": "—"},
]

MODULE_KEYS = {
    "collect_biomass_data": "Biomass", "collect_biodiversity_data": "Biodiversity", "collect_soil_carbon_data": "Soil carbon",
    "collect_water_hydrology_data": "Water & hydrology", "collect_socio_economic_data": "Socio-economic",
}


def norm(k):
    """'Plot ID' / 'plotId' / 'plot_id' → 'plot_id'."""
    k = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", str(k))
    return re.sub(r"[^a-z0-9]+", "_", k.lower()).strip("_")


def flatten(d, out=None):
    """Sections may be nested ({"site_information": {...}}); bring every field to one level."""
    out = {} if out is None else out
    for k, v in (d or {}).items():
        if isinstance(v, dict) and not {"lat", "lng", "lon", "latitude", "longitude"} & {norm(x) for x in v}:
            flatten(v, out)
        else:
            out[norm(k)] = v
    return out


def first(f, *keys):
    for k in keys:
        if f.get(k) not in (None, ""):
            return f[k]
    return None


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def point(f):
    g = first(f, "plot_center_gps", "plot_centre_gps", "gps", "location")
    lat = lon = None
    if isinstance(g, dict):
        g = {norm(k): v for k, v in g.items()}
        lat, lon = num(first(g, "lat", "latitude")), num(first(g, "lng", "lon", "longitude"))
    elif isinstance(g, (list, tuple)) and len(g) >= 2:
        lat, lon = num(g[0]), num(g[1])
    elif isinstance(g, str) and "," in g:
        a, b = g.split(",")[:2]
        lat, lon = num(a), num(b)
    lat = lat if lat is not None else num(first(f, "latitude", "lat"))
    lon = lon if lon is not None else num(first(f, "longitude", "lon", "lng"))
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return Point(lon, lat, srid=4326)


def check_xform(d, mods):
    """Flags for a survey in the field app's own format."""
    flags = []
    acc = xform.plot_accuracy(d)
    if xform.geo(d.get("plot_gps")) is None:
        flags.append("Plot centre GPS missing")
    if acc is None:
        flags.append("GPS accuracy missing")
    elif acc >= GPS_LIMIT_M:
        flags.append(f"GPS accuracy {acc:g} m (must be below {GPS_LIMIT_M} m)")
    bad = [t for t in xform.trees(d) if xform.num(t.get("dbh")) is not None and not 5 <= xform.num(t.get("dbh")) <= 300]
    if bad:
        flags.append(f"{len(bad)} DBH value(s) outside 5–300 cm")
    for smp in xform.soil_samples(d):
        if not BARCODE.match(smp["barcode"]):
            flags.append(f"Laboratory ID {smp['barcode']} is not RS- followed by 3–8 digits")
    if "Soil carbon" in mods and len(xform.rows(d.get("soil_sample"))) < 5:
        flags.append(f"{len(xform.rows(d.get('soil_sample')))} of 5 soil points")
    if "Socio-economic" in mods and str(d.get("community_consult", "")).lower() != "yes":
        flags.append("Community consultation (FPIC) not recorded")
    ph = xform.num(d.get("water_ph"))
    if ph is not None and not 4 <= ph <= 10:
        flags.append(f"Water pH {ph:g} outside 4–10")
    return flags


def check(f, modules):
    """Flags that stop approval or need a reviewer's eye."""
    flags = []
    acc = num(first(f, "gps_accuracy_m", "gps_accuracy"))
    if acc is None:
        flags.append("GPS accuracy missing")
    elif acc >= GPS_LIMIT_M:
        flags.append(f"GPS accuracy {acc:g} m (must be below {GPS_LIMIT_M} m)")
    trees = first(f, "trees", "tree_records", "biomass_records") or []
    bad = [t for t in trees if isinstance(t, dict) and (num(t.get("dbh") or t.get("dbh_cm")) or 0) and not 5 <= num(t.get("dbh") or t.get("dbh_cm")) <= 300]
    if bad:
        flags.append(f"{len(bad)} DBH value(s) outside 5–300 cm")
    for s in samples(f):
        if not BARCODE.match(s["barcode"]):
            flags.append(f"Barcode {s['barcode']} is not RS-#####")
    if "Socio-economic" in modules and first(f, "consent_recorded", "consent", "consent_recorded_popia") not in (True, "true", "Yes", "yes", 1, "1"):
        flags.append("Consent not recorded for socio-economic data")
    return flags


def samples(f):
    out = []
    for s in first(f, "soil_samples", "samples", "sample_records") or []:
        if isinstance(s, dict):
            s = {norm(k): v for k, v in s.items()}
            bc = str(first(s, "barcode", "sample_id", "code") or "").strip().upper()
            if bc:
                out.append({"barcode": bc, "depth": str(first(s, "depth", "depth_cm") or "0–10").replace("-", "–"),
                            "ring_volume_cm3": num(first(s, "ring_volume", "ring_volume_cm3")),
                            "fresh_weight_g": num(first(s, "fresh_weight", "fresh_weight_g"))})
    return out


def survey_form():
    form, _ = FormVersion.objects.get_or_create(form_id="RC-ECCBS", version="1.0", defaults={
        "name": "ReLISA Collect: EC Carbon & Biodiversity Survey", "fields_count": 180,
        "notes": "8 sections; modules switched on in Plot photos"})
    return form


def import_surveys(items, user=None, trigger="Manual", source="API"):
    """Create or update Submissions from a list of survey dicts. Returns the CollectPull record."""
    pull = CollectPull.objects.create(trigger=trigger, source=source, received=len(items), by=user if user and user.is_authenticated else None)
    form = survey_form()
    msgs = []
    for raw in items:
        try:
            if xform.is_xform(raw):
                res = import_xform(raw, form)
                if res == "skipped":
                    pull.skipped += 1
                elif res == "created":
                    pull.created += 1
                elif res == "updated":
                    pull.updated += 1
                else:
                    pull.errors += 1
                    msgs.append(res)
                continue
            f = flatten(raw if isinstance(raw, dict) else {})
            uid = str(first(f, "survey_id", "uuid", "id", "_id") or "").strip()
            if not uid:
                pull.errors += 1
                msgs.append("A survey without an ID was skipped")
                continue
            with transaction.atomic():
                sub = Submission.objects.filter(survey_uid=uid).first()
                if sub and sub.status == Submission.Status.APPROVED:
                    pull.skipped += 1
                    continue
                modules = [m for k, m in MODULE_KEYS.items() if f.get(k) in (True, "true", "Yes", "yes", 1, "1")] or \
                          [m for m in (first(f, "modules") or []) if m in Submission.MODULES]
                plot_code = str(first(f, "plot_id", "plot_code", "plot") or "").strip()
                draft = str(first(f, "status", "state") or "").lower() == "draft"
                photos = [k for k in f if k.startswith("photo_") and f[k]]
                when = parse_datetime(str(first(f, "end_time", "submitted_at", "date") or "")) or timezone.now()
                if timezone.is_naive(when):
                    when = timezone.make_aware(when)
                values = dict(
                    form=form, source="ReLISA Collect", payload=raw, modules=modules, plot_code=plot_code,
                    plot=Plot.objects.filter(code=plot_code).first() if plot_code else None,
                    site_name=str(first(f, "site_project_name", "site_name", "site") or ""),
                    province_name=str(first(f, "province") or ""), location=point(f),
                    gps_accuracy_m=num(first(f, "gps_accuracy_m", "gps_accuracy")),
                    photos_count=int(num(first(f, "cardinal_photos_count")) or len(photos)),
                    flags=check(f, modules), submitted_at=when,
                    sync_status=Submission.Sync.DRAFT if draft else Submission.Sync.SYNCED,
                    sync_error="" if plot_code else "Plot ID missing",
                )
                if not plot_code:
                    values["sync_status"] = Submission.Sync.ERROR
                if sub:
                    for k, v in values.items():
                        setattr(sub, k, v)
                    sub.status = Submission.Status.SUBMITTED
                    sub.save()
                    pull.updated += 1
                else:
                    Submission.objects.create(survey_uid=uid, **values)
                    pull.created += 1
        except Exception as e:  # one bad survey must not stop the rest
            pull.errors += 1
            msgs.append(str(e)[:120])
    pull.status = "OK" if not pull.errors else ("Partial" if pull.created + pull.updated else "Failed")
    pull.message = "; ".join(msgs)[:300]
    pull.save()
    conn = CollectConnection.get()
    conn.last_pull, conn.last_status = timezone.now(), pull.status
    conn.last_message = f"{pull.created} new, {pull.updated} updated, {pull.skipped} already approved, {pull.errors} errors"
    conn.save()
    return pull


def save_points(sub, d):
    """Replace the survey's GPS points with the ones in its answers (one per point, by sample category)."""
    sub.points.all().delete()
    SurveyPoint.objects.bulk_create([
        SurveyPoint(submission=sub, plot=sub.plot, category=p["category"], ref=p["ref"], seq=p["seq"], location=xform.point_geom(p),
                    altitude_m=p["alt"], accuracy_m=p["acc"], attributes=p["attributes"])
        for p in xform.points(d)])


def save_photos(sub, d):
    """Photos sent inside the survey as data URLs become files; returns how many were stored."""
    n = 0
    for path, url in xform.photos(d):
        raw, ext = xform.decode(url)
        if not raw or len(raw) > 15 * 1024 * 1024:
            continue
        ph, _ = SurveyPhoto.objects.get_or_create(submission=sub, field=path[:160], defaults={"label": path.split(".")[-1]})
        ph.image.save(f"{sub.survey_uid}_{re.sub(r'[^A-Za-z0-9]+', '_', path)}.{ext}", ContentFile(raw), save=True)
        n += 1
    return n


def import_xform(raw, form):
    """One survey in the field app's format. Returns 'created', 'updated', 'skipped' or an error message."""
    d = xform.unwrap(raw)
    uid = str(d.get("instance_id") or d.get("survey_id") or d.get("_id") or "").strip()
    if not uid:
        return "A survey without an instance ID was skipped"
    with transaction.atomic():
        sub = Submission.objects.filter(survey_uid=uid).first()
        if sub and sub.status == Submission.Status.APPROVED:
            return "skipped"
        mods = xform.modules(d)
        plot_code = str(d.get("plot_id") or "").strip()
        g = xform.geo(d.get("plot_gps"))
        when = parse_datetime(str(d.get("submitted_at") or d.get("end") or "")) or timezone.now()
        if timezone.is_naive(when):
            when = timezone.make_aware(when)
        draft = str(d.get("status") or "").lower() == "draft"
        values = dict(
            form=form, source="ReLISA Collect", payload=xform.strip_photos(d), modules=mods, plot_code=plot_code,
            plot=Plot.objects.filter(code=plot_code).first() if plot_code else None,
            site_name=str(d.get("site_name") or ""), province_name=str(d.get("province") or "").replace("_", " ").title(),
            location=Point(g[1], g[0], srid=4326) if g else None, gps_accuracy_m=xform.plot_accuracy(d),
            photos_count=xform.photo_count(d), flags=check_xform(d, mods), submitted_at=when,
            sync_status=Submission.Sync.DRAFT if draft else Submission.Sync.SYNCED, sync_error="",
        )
        if not plot_code:
            values["sync_status"], values["sync_error"] = Submission.Sync.ERROR, "Plot ID missing"
        if sub:
            for k, v in values.items():
                setattr(sub, k, v)
            sub.status = Submission.Status.SUBMITTED
            sub.save()
            res = "updated"
        else:
            sub = Submission.objects.create(survey_uid=uid, **values)
            res = "created"
        save_points(sub, d)
        save_photos(sub, d)
    return res


def pull_from_api(user=None, trigger="Manual"):
    """Fetch surveys changed since the last pull. Needs RELISA_COLLECT_TOKEN in the environment."""
    conn = CollectConnection.get()
    token = getattr(settings, "RELISA_COLLECT_TOKEN", "")
    if not token:
        pull = CollectPull.objects.create(trigger=trigger, status="Failed", by=user if user and user.is_authenticated else None,
                                          message="RELISA_COLLECT_TOKEN is not set on the server")
        conn.last_status, conn.last_message = "Failed", pull.message
        conn.save()
        return pull
    url = conn.base_url.rstrip("/") + "/" + conn.surveys_path.lstrip("/")
    if conn.last_pull:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode({"since": conn.last_pull.isoformat()})
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read().decode("utf-8"))
    except Exception as e:
        pull = CollectPull.objects.create(trigger=trigger, status="Failed", message=f"Could not reach the field app: {e}"[:300],
                                          by=user if user and user.is_authenticated else None)
        conn.last_status, conn.last_message = "Failed", pull.message
        conn.save()
        return pull
    items = data.get("results", data.get("surveys", [])) if isinstance(data, dict) else data
    return import_surveys(items or [], user=user, trigger=trigger, source="API")


def register_samples(sub, user=None):
    """On approval: soil barcodes from the survey become LIMS samples, and custody starts."""
    if not sub.plot_id:
        return 0
    n = 0
    if xform.is_xform(sub.payload):
        for smp in xform.soil_samples(sub.payload):
            if not BARCODE.match(smp["barcode"]) or SoilSample.objects.filter(barcode=smp["barcode"]).exists():
                continue
            obj = SoilSample.objects.create(barcode=smp["barcode"], plot=sub.plot, depth=smp["depth"], point_label=smp["point_label"],
                                            bulk_density=smp["bulk_density"], status="Collected")
            obj.log_custody(user, location=sub.site_name or "Field")
            n += 1
        return n
    for s in samples(flatten(sub.payload)):
        if not BARCODE.match(s["barcode"]) or SoilSample.objects.filter(barcode=s["barcode"]).exists():
            continue
        depth = s["depth"] if s["depth"] in SoilSample.DEPTHS else SoilSample.DEPTHS[0]
        smp = SoilSample.objects.create(barcode=s["barcode"], plot=sub.plot, depth=depth, ring_volume_cm3=s["ring_volume_cm3"],
                                        fresh_weight_g=s["fresh_weight_g"], status="Collected")
        smp.log_custody(user, location=sub.site_name or "Field")
        n += 1
    return n
