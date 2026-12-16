"""Read an uploaded map layer into GeoJSON (WGS84): GeoJSON, Shapefile (.zip or .shp with its side files), KML, GPX or CSV.

Vector formats are read with GDAL/OGR (already needed by GeoDjango). CSV needs latitude and longitude columns.
"""
import csv
import datetime
import decimal
import io
import json
import os
import tempfile
import zipfile

from django.contrib.gis.gdal import DataSource, GDALException

MAX_BYTES = 25 * 1024 * 1024
MAX_FEATURES = 50000
LAT = ("latitude", "lat", "y", "lat_dd", "gps_latitude")
LNG = ("longitude", "lon", "lng", "long", "x", "lon_dd", "gps_longitude")


class LayerError(ValueError):
    pass


def _value(v):
    if isinstance(v, (datetime.date, datetime.datetime, datetime.time)):
        return v.isoformat()
    if isinstance(v, decimal.Decimal):
        return float(v)
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    return v


def _from_ogr(path):
    try:
        ds = DataSource(path)
    except GDALException as e:
        raise LayerError(f"Could not read the file: {e}")
    feats, types = [], set()
    for layer in ds:
        if layer.geom_type.name == "None" and not len(layer):
            continue
        srs = layer.srs
        for f in layer:
            try:
                g = f.geom
            except GDALException:
                continue
            if g is None:
                continue
            if srs is not None and srs.srid != 4326:
                try:
                    g.transform(4326)
                except GDALException:
                    raise LayerError("The layer's coordinate system could not be converted to WGS84.")
            props = {}
            for name in f.fields:
                try:
                    props[name] = _value(f.get(name))
                except Exception:  # unreadable attribute: skip it, keep the feature
                    props[name] = None
            if layer.name and len(ds) > 1:
                props.setdefault("_layer", layer.name)
            gj = json.loads(g.json)
            types.add(gj["type"])
            feats.append({"type": "Feature", "geometry": gj, "properties": props})
            if len(feats) > MAX_FEATURES:
                raise LayerError(f"More than {MAX_FEATURES:,} features; split the layer.")
    return feats, types


def _from_csv(data):
    text = data.decode("utf-8-sig", "replace")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise LayerError("CSV is empty")
    cols = {c.strip().lower(): c for c in rows[0].keys() if c}
    lat = next((cols[c] for c in LAT if c in cols), None)
    lng = next((cols[c] for c in LNG if c in cols), None)
    if not lat or not lng:
        raise LayerError("CSV must contain latitude and longitude columns")
    feats = []
    for r in rows:
        try:
            y, x = float(r[lat]), float(r[lng])
        except (TypeError, ValueError):
            continue
        if not (-90 <= y <= 90 and -180 <= x <= 180):
            continue
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [x, y]},
                      "properties": {k: v for k, v in r.items() if k not in (lat, lng)}})
        if len(feats) > MAX_FEATURES:
            raise LayerError(f"More than {MAX_FEATURES:,} features; split the layer.")
    return feats, {"Point"}


def read(upload):
    """Uploaded file → (format, FeatureCollection, geometry types)."""
    if upload.size > MAX_BYTES:
        raise LayerError("File larger than 25 MB.")
    name = upload.name.lower()
    data = upload.read()
    ext = os.path.splitext(name)[1]
    if ext == ".csv":
        feats, types = _from_csv(data)
        fmt = "CSV"
    else:
        fmt = {".geojson": "GeoJSON", ".json": "GeoJSON", ".zip": "Shapefile", ".kml": "KML", ".kmz": "KMZ", ".gpx": "GPX"}.get(ext)
        if not fmt:
            raise LayerError("Upload GeoJSON, Shapefile (.zip), KML, GPX or CSV.")
        with tempfile.TemporaryDirectory() as tmp:
            if ext == ".zip":
                try:
                    z = zipfile.ZipFile(io.BytesIO(data))
                except zipfile.BadZipFile:
                    raise LayerError("Could not read ZIP file")
                shp = [n for n in z.namelist() if n.lower().endswith(".shp") and not n.startswith("__MACOSX")]
                if not shp:
                    raise LayerError("No .shp file in the ZIP (it needs the .shp, .shx, .dbf and ideally .prj).")
                for n in z.namelist():
                    target = os.path.realpath(os.path.join(tmp, n))
                    if not target.startswith(os.path.realpath(tmp) + os.sep):
                        raise LayerError("The ZIP contains unsafe paths.")
                z.extractall(tmp)
                path = os.path.join(tmp, shp[0])
            else:
                path = os.path.join(tmp, "layer" + ext)
                with open(path, "wb") as fh:
                    fh.write(data)
            if ext == ".kmz":
                path = "/vsizip/" + path
            feats, types = _from_ogr(path)
    if not feats:
        raise LayerError("No valid features found in the file.")
    return fmt, {"type": "FeatureCollection", "features": feats}, sorted(types)
