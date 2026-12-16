"""Read surveys in the field app's own format (the XLSForm of the EC Carbon & Biodiversity Survey).

The field app (relisacollect.geoenvis.org) sends each survey as
    {"instance_id", "form_id", "status", "device_id", "enumerator", "created_at", "submitted_at", "data": {...}}
where `data` is keyed by the form's question names (plot_id, plot_gps, tree_measurement, soil_sample, ...).
Repeat groups are lists of objects, geopoints are {"lat", "lng", "alt", "acc"} (or the ODK string
"lat lng alt acc"), and photos are data URLs. The New survey page of the platform sends the same shape.

This module turns that into what the platform stores: one SurveyPoint per GPS point by sample category,
photo files, soil samples for the LIMS, and the figures used by Statistics and Plot records.
"""
import base64
import binascii
import math
import re

from django.contrib.gis.geos import Point

# soil point_id → LIMS point label; depth class → LIMS depth increment
SOIL_POINT = {"p1": "Centre", "p2": "North", "p3": "East", "p4": "South", "p5": "West"}
SOIL_POINT_LABEL = {"p1": "Point 1 (Center)", "p2": "Point 2 (North)", "p3": "Point 3 (East)", "p4": "Point 4 (South)", "p5": "Point 5 (West)"}
DEPTH = {"topsoil": "0–10", "subsoil": "10–20", "deep": "20–30"}
TRANSECT = {"t1": "Transect 1 (NE-SW)", "t2": "Transect 2 (NW-SE)"}
MODULES = {"module_biomass": "Biomass", "module_biodiversity": "Biodiversity", "module_soil": "Soil carbon",
           "module_water": "Water & hydrology", "module_socioeconomic": "Socio-economic"}
DATA_URL = re.compile(r"^data:image/(png|jpe?g|webp|gif);base64,", re.I)


def is_xform(raw):
    """True when the dict is in the field app's format (wrapper with `data`, or question names at the top)."""
    if not isinstance(raw, dict):
        return False
    d = raw.get("data") if isinstance(raw.get("data"), dict) else raw
    return any(k in d for k in ("plot_gps", "module_biomass", "tree_measurement", "soil_sample", "plot_gps_accuracy"))


def unwrap(raw):
    """Wrapper + data → one dict of answers, with the wrapper's metadata under the same names the form uses."""
    if isinstance(raw.get("data"), dict):
        d = dict(raw["data"])
        for k in ("instance_id", "form_id", "status", "submitted_at", "created_at"):
            if raw.get(k) not in (None, ""):
                d.setdefault(k, raw[k])
        if raw.get("device_id"):
            d.setdefault("device_id", raw["device_id"])
        if raw.get("enumerator"):
            d.setdefault("enumerator", raw["enumerator"])
        return d
    return dict(raw)


def num(v):
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def geo(v):
    """Geopoint → (lat, lng, alt, acc) or None."""
    lat = lng = alt = acc = None
    if isinstance(v, dict):
        lat, lng = num(v.get("lat", v.get("latitude"))), num(v.get("lng", v.get("lon", v.get("longitude"))))
        alt, acc = num(v.get("alt", v.get("altitude"))), num(v.get("acc", v.get("accuracy")))
    elif isinstance(v, str) and v.strip():
        p = v.replace(",", " ").split()
        if len(p) >= 2:
            lat, lng = num(p[0]), num(p[1])
            alt = num(p[2]) if len(p) > 2 else None
            acc = num(p[3]) if len(p) > 3 else None
    elif isinstance(v, (list, tuple)) and len(v) >= 2:
        lat, lng = num(v[0]), num(v[1])
    if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180) or (lat == 0 and lng == 0):
        return None
    return lat, lng, alt, acc


def rows(v):
    return [r for r in v if isinstance(r, dict)] if isinstance(v, list) else []


def multi(v):
    """select_multiple answer → list (the app may send a list or a space-separated string)."""
    if isinstance(v, list):
        return [str(x) for x in v]
    return str(v).split() if v not in (None, "") else []


def modules(d):
    return [m for k, m in MODULES.items() if str(d.get(k, "")).lower() == "yes"]


def plot_accuracy(d):
    g = geo(d.get("plot_gps"))
    return num(d.get("plot_gps_accuracy")) if num(d.get("plot_gps_accuracy")) is not None else (g[3] if g else None)


def points(d):
    """Every GPS point in the survey, by sample category."""
    out = []

    def add(cat, ref, seq, v, **attrs):
        g = geo(v)
        if g:
            out.append({"category": cat, "ref": ref[:80], "seq": seq, "lat": g[0], "lng": g[1], "alt": g[2], "acc": g[3],
                        "attributes": {k: x for k, x in attrs.items() if x not in (None, "", [])}})

    add("plot_centre", str(d.get("plot_id") or "Plot centre"), 1, d.get("plot_gps"),
        altitude_manual=num(d.get("altitude_manual")), gps_point_number=d.get("gps_point_number"))
    for i, t in enumerate(rows(d.get("transect")), 1):
        name = TRANSECT.get(t.get("transect_id"), t.get("transect_id_specify") or f"Transect {i}")
        add("transect_start", name, i, t.get("transect_start"))
        add("transect_end", name, i, t.get("transect_end_gps"))
        for j, g in enumerate(rows(t.get("grass_biomass_sample")), 1):
            add("grass_sample", f"{name} · sample {j}", j, g.get("grass_gps"), transect=name, grass_species=g.get("grass_species"),
                grass_weight_kg_m2=num(g.get("grass_weight")), last_burned=g.get("last_burned"), notes=g.get("grass_notes"))
    for i, s in enumerate(rows(d.get("soil_sample")), 1):
        pid = s.get("point_id")
        add("soil_point", SOIL_POINT_LABEL.get(pid, s.get("point_id_specify") or f"Point {i}"), i, s.get("soil_gps"),
            point_id=pid, depth_class=s.get("sample_depth"), depth_cm=num(s.get("depth_cm")), texture=s.get("soil_texture"),
            bulk_density=num(s.get("bulk_density")), ph=num(s.get("soil_ph")), lab_id=s.get("lab_id"))
    add("water_source", str(d.get("water_source_name") or "Water source"), 1, d.get("water_source_gps"),
        source_type=d.get("water_source_type"), flow_regime=d.get("flow_regime"), ph=num(d.get("water_ph")),
        ec_us_cm=num(d.get("electrical_conductivity")), turbidity_ntu=num(d.get("water_turbidity_ntu")))
    return out


def point_geom(p):
    return Point(p["lng"], p["lat"], srid=4326)


def photos(d, path=""):
    """(field path, data URL) for every photo in the answers, repeats included: 'tree_measurement[2].tree_photo_1'."""
    out = []
    for k, v in d.items():
        here = f"{path}.{k}" if path else k
        if isinstance(v, str) and DATA_URL.match(v):
            out.append((here, v))
        elif isinstance(v, dict) and isinstance(v.get("data"), str) and DATA_URL.match(v["data"]):
            out.append((here, v["data"]))
        elif isinstance(v, list):
            for i, r in enumerate(v, 1):
                if isinstance(r, dict):
                    out.extend(photos(r, f"{here}[{i}]"))
    return out


def strip_photos(d):
    """Copy of the answers with data URLs replaced by 'photo:<path>' so the stored JSON stays small."""
    def walk(x, path):
        if isinstance(x, dict):
            if isinstance(x.get("data"), str) and DATA_URL.match(x["data"]):
                return f"photo:{path}"
            return {k: walk(v, f"{path}.{k}" if path else k) for k, v in x.items()}
        if isinstance(x, list):
            return [walk(v, f"{path}[{i}]") for i, v in enumerate(x, 1)]
        if isinstance(x, str) and DATA_URL.match(x):
            return f"photo:{path}"
        return x
    return walk(d, "")


def decode(data_url):
    m = DATA_URL.match(data_url)
    if not m:
        return None, None
    try:
        raw = base64.b64decode(data_url[m.end():], validate=False)
    except (binascii.Error, ValueError):
        return None, None
    ext = {"jpeg": "jpg"}.get(m.group(1).lower(), m.group(1).lower())
    return raw, ext


def photo_count(d):
    n = 0

    def walk(x):
        nonlocal n
        if isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, str) and (x.startswith("photo:") or x.startswith("local:") or DATA_URL.match(x)):
            n += 1
    walk(d)
    return n


def soil_samples(d):
    """Soil points with a Laboratory ID → LIMS samples (barcode = Laboratory ID)."""
    out = []
    for s in rows(d.get("soil_sample")):
        bc = str(s.get("lab_id") or "").strip().upper()
        if not bc:
            continue
        depth = DEPTH.get(s.get("sample_depth"))
        if not depth:
            cm = num(s.get("depth_cm"))
            depth = "0–10" if cm is None or cm <= 10 else ("10–20" if cm <= 20 else "20–30")
        out.append({"barcode": bc, "depth": depth, "point_label": SOIL_POINT.get(s.get("point_id"), "Centre"),
                    "bulk_density": num(s.get("bulk_density")), "ring_volume_cm3": None, "fresh_weight_g": None})
    return out


def trees(d):
    return rows(d.get("tree_measurement"))


# --- figures for Statistics and Plot records ---------------------------------------------------------------

# Assumptions for the quick per-plot estimate on Statistics and Plot records. Replace them with the values
# your carbon methodology prescribes (species wood densities, biome root:shoot ratios) before reporting.
WOOD_DENSITY = 0.6      # g/cm³, one value for every species (assumed)
ROOT_SHOOT = 0.24       # below-ground : above-ground biomass (assumed)
CARBON_FRACTION = 0.47  # IPCC 2006 default carbon fraction of dry matter


def tree_agb_kg(t):
    """Chave et al. 2014: AGB = 0.0673 × (ρ D² H)^0.976 (kg; D cm, H m). Needs DBH and height."""
    dbh, h = num(t.get("dbh")), num(t.get("height"))
    if not dbh or not h or dbh <= 0 or h <= 0:
        return None
    return 0.0673 * (WOOD_DENSITY * dbh ** 2 * h) ** 0.976


def plot_carbon_t_co2e(d):
    """Carbon in the measured live trees of the plot, tCO₂e (above + below ground). An estimate, not a verified figure."""
    agb = [tree_agb_kg(t) for t in trees(d) if str(t.get("tree_status", "live")).startswith("live")]
    agb = [a for a in agb if a]
    if not agb:
        return None
    return round(sum(agb) / 1000 * (1 + ROOT_SHOOT) * CARBON_FRACTION * 44 / 12, 2)


def completeness(d):
    """Complete when every module switched on has data; Partial otherwise."""
    mods = modules(d)
    if not mods:
        return "Partial"
    have = {
        "Biomass": bool(trees(d)),
        "Biodiversity": bool(rows(d.get("transect"))),
        "Soil carbon": len(rows(d.get("soil_sample"))) >= 5,
        "Water & hydrology": bool(d.get("water_source_type")),
        "Socio-economic": bool(d.get("community_type")),
    }
    return "Complete" if all(have[m] for m in mods) else "Partial"


def set_photo_ref(d, path):
    """Point the answer at 'tree_measurement[2].tree_photo_1' to the stored photo: 'photo:<path>'. Returns True if set."""
    cur = d
    parts = re.findall(r"([A-Za-z0-9_]+)(?:\[(\d+)\])?", path)
    for i, (name, idx) in enumerate(parts):
        last = i == len(parts) - 1
        if last and not idx:
            if isinstance(cur, dict) and name in cur:
                cur[name] = f"photo:{path}"
                return True
            return False
        nxt = cur.get(name) if isinstance(cur, dict) else None
        if idx:
            if not isinstance(nxt, list) or int(idx) > len(nxt):
                return False
            nxt = nxt[int(idx) - 1]
        cur = nxt
    return False
