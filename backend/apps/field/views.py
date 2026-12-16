"""ReLISA Collect (module "collect") and LIMS (module "lims") APIs."""
import csv
import io
import json
from datetime import timedelta

from django.db.models import Avg, Count, F, Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import ScopedReadOnlyViewSet, ScopedViewSet, module_api, scope

from . import collect
from . import serializers as s
from django.contrib.gis.geos import Point
from PIL import Image, UnidentifiedImageError
from rest_framework import mixins, viewsets
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser

from . import layers as layer_io
from . import xform
from .models import (CollectConnection, CollectPull, CustodyEvent, Device, FormVersion, Instrument, LabBatch, LabMethod, MapLayer,
                     Photo, SoilSample, Submission, SurveyPhoto, SurveyPoint)

PLOT_SCOPE = scope(prov="plot__province__code", dist="plot__district__name", lm="plot__local_municipality__name",
                   ward="plot__ward__code", biome="plot__biome__name", catch="plot__catchment__code", site="plot__site__code")
SITE_SCOPE = scope(prov="site__province__code", dist="site__district__name", lm="site__local_municipality__name",
                   ward="site__ward__code", biome="site__biome__name", catch="site__catchment__code", site="site__code")


class FormVersionViewSet(ScopedViewSet):
    module = "collect"
    queryset = FormVersion.objects.all()
    serializer_class = s.FormVersionSerializer
    scope_fields = {}
    search_fields = ["form_id", "name", "notes"]


class DeviceViewSet(ScopedViewSet):
    module = "collect"
    queryset = Device.objects.select_related("user", "site__province").order_by("code")
    serializer_class = s.DeviceSerializer
    scope_fields = SITE_SCOPE
    search_fields = ["code", "user__username"]

    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        d = self.get_object()
        d.pending_records = 0
        d.last_sync = timezone.now()
        d.save()
        return Response(s.DeviceSerializer(d).data)

    @action(detail=False)
    def summary(self, request):
        qs = list(self.filter_queryset(self.get_queryset()))
        return Response([
            {"label": "Devices", "value": len(qs)},
            {"label": "Records waiting to sync", "value": sum(d.pending_records for d in qs)},
            {"label": "Offline more than 7 days", "value": sum(1 for d in qs if d.status == "Offline"), "bad": True},
        ])


class SubmissionViewSet(ScopedViewSet):
    module = "collect"
    queryset = Submission.objects.select_related("form", "plot__site", "plot__province", "enumerator")
    serializer_class = s.SubmissionSerializer
    scope_fields = PLOT_SCOPE
    filterset_fields = ["status", "sync_status", "form__form_id", "source"]
    search_fields = ["plot__code", "plot_code", "survey_uid", "site_name", "enumerator__username"]

    def perform_create(self, serializer):
        serializer.save(enumerator=self.request.user)

    def _review(self, request, status):
        sub = self.get_object()
        sub.status = status
        sub.reviewed_by = request.user
        sub.reviewed_at = timezone.now()
        sub.review_note = request.data.get("note", "")
        sub.save()
        if sub.plot_id:
            sub.plot.status = status
            sub.plot.save(skip_tagging=True)
        return Response(s.SubmissionSerializer(sub).data)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        sub = self.get_object()
        if sub.gps_accuracy_m and sub.gps_accuracy_m > 10:
            return Response({"detail": "GPS accuracy above 10 m: re-measure before approval."}, status=400)
        if sub.source == "ReLISA Collect" and not sub.plot_id:
            from apps.sites.models import Plot
            sub.plot = Plot.objects.filter(code=sub.plot_code).first()
            if not sub.plot:
                return Response({"detail": f"Plot {sub.plot_code or '(no ID)'} is not registered. Add it in Sites › Plots, then approve."}, status=400)
            sub.save()
        resp = self._review(request, Submission.Status.APPROVED)
        n = collect.register_samples(sub, request.user)
        if n:
            resp.data["samples_registered"] = n
        return resp

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._review(request, Submission.Status.REJECTED)

    @action(detail=False)
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        c = dict(qs.values_list("status").annotate(n=Count("id")))
        if request.query_params.get("by") == "sync":
            y = dict(qs.values_list("sync_status").annotate(n=Count("id")))
            return Response([{"label": k, "value": y.get(k, 0)} for k in Submission.Sync.values])
        return Response([
            {"label": "Waiting", "value": c.get("Submitted", 0)},
            {"label": "Approved", "value": c.get("Approved", 0)},
            {"label": "Rejected", "value": c.get("Rejected", 0), "bad": True},
        ])


class LabBatchViewSet(ScopedViewSet):
    module = "lims"
    queryset = LabBatch.objects.select_related("instrument")
    serializer_class = s.LabBatchSerializer
    scope_fields = {}
    search_fields = ["code", "analyst"]

    @action(detail=False, methods=["post"])
    def start(self, request):
        """New batch from the oldest prepared samples; they move to Analysed with a custody event."""
        try:
            n = int(request.data.get("n", 0))
        except (TypeError, ValueError):
            n = 0
        ready = list(SoilSample.objects.filter(status="Prepared").order_by("created_at", "barcode")[: max(n, 0)])
        if n < 1 or not ready:
            return Response({"detail": "Choose at least one sample; prepared samples must be waiting."}, status=400)
        method = request.data.get("method") or LabBatch.Method.DRY
        if method not in LabBatch.Method.values:
            return Response({"detail": "Unknown method."}, status=400)
        last = LabBatch.objects.filter(code__startswith="LB-").order_by("-code").values_list("code", flat=True).first()
        try:
            nxt = int(last.split("-")[1]) + 1 if last else 2601
        except ValueError:
            nxt = 2601 + LabBatch.objects.count()
        inst = Instrument.objects.filter(pk=request.data.get("instrument")).first() if request.data.get("instrument") else None
        b = LabBatch.objects.create(code=f"LB-{nxt}", date=timezone.localdate(), method=method, instrument=inst,
                                    analyst=request.user.get_full_name() or request.user.username)
        for smp in ready:
            smp.batch = b
            smp.status = "Analysed"
            smp.save()
            smp.log_custody(request.user)
        return Response(s.LabBatchSerializer(b).data, status=201)

    @action(detail=True)
    def certificate(self, request, pk=None):
        """Result certificate: QA figures and every result in the batch. ?format=csv for a file."""
        b = self.get_object()
        if b.status != "Passed":
            return Response({"detail": f"Batch {b.code} is {b.status}; only passed batches get a certificate."}, status=400)
        rows = list(b.samples.filter(soc_pct__isnull=False).select_related("plot").order_by("barcode"))
        if request.query_params.get("fmt") == "csv":
            out = io.StringIO()
            w = csv.writer(out)
            w.writerow([f"Result certificate {b.code}", b.method, b.date, f"CRM {b.crm_recovery_pct}%", f"RPD {b.duplicate_rpd_pct}%", f"blank {b.blank_value}"])
            w.writerow(["barcode", "plot", "depth_cm", "soc_pct", "bulk_density_g_cm3", "gravel_fraction", "stock_tc_ha"])
            for r in rows:
                w.writerow([r.barcode, r.plot.code, r.depth, r.soc_pct, r.bulk_density, r.gravel_fraction, r.stock_tc_ha])
            resp = HttpResponse(out.getvalue(), content_type="text/csv")
            resp["Content-Disposition"] = f'attachment; filename="certificate_{b.code}.csv"'
            return resp
        return Response({
            "batch": s.LabBatchSerializer(b).data,
            "issued": timezone.now(),
            "issued_by": request.user.get_full_name() or request.user.username,
            "results": [{"barcode": r.barcode, "plot": r.plot.code, "depth": r.depth, "soc_pct": r.soc_pct, "bulk_density": r.bulk_density,
                         "gravel_fraction": r.gravel_fraction, "stock_tc_ha": r.stock_tc_ha} for r in rows],
        })


class SoilSampleViewSet(ScopedViewSet):
    module = "lims"
    queryset = SoilSample.objects.select_related("plot__site", "batch").prefetch_related("custody")
    serializer_class = s.SoilSampleSerializer
    scope_fields = PLOT_SCOPE
    filterset_fields = {"status": ["exact"], "depth": ["exact"], "batch__code": ["exact"], "plot": ["exact"], "soc_pct": ["isnull"]}
    search_fields = ["barcode", "plot__code"]

    @action(detail=False, methods=["post"])
    def scan(self, request):
        code = str(request.data.get("barcode", "")).strip().upper()
        sample = SoilSample.objects.filter(barcode=code).first()
        if not sample:
            return Response({"detail": "No sample with that barcode."}, status=404)
        if not sample.advance(request.user, request.data.get("location", "")):
            return Response({"detail": f"{sample.barcode} is already {sample.status}."}, status=400)
        return Response({"detail": f"{sample.barcode} moved to {sample.status}.", "sample": s.SoilSampleSerializer(sample).data})

    @action(detail=False)
    def pipeline(self, request):
        qs = self.filter_queryset(self.get_queryset())
        c = dict(qs.values_list("status").annotate(n=Count("id")))
        return Response([{"label": st, "value": c.get(st, 0)} for st in SoilSample.PIPELINE + ["Flagged"]])

    @action(detail=False)
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset()).filter(soc_pct__isnull=False)
        a = qs.aggregate(soc=Avg("soc_pct"), bd=Avg("bulk_density"))
        top = qs.filter(depth="0–10").aggregate(st=Avg("stock_tc_ha"))
        return Response([
            {"label": "Results", "value": qs.count()},
            {"label": "Mean SOC %", "value": round(a["soc"] or 0, 2)},
            {"label": "Mean bulk density g/cm³", "value": round(a["bd"] or 0, 2)},
            {"label": "Mean stock 0–10 cm tC/ha", "value": round(top["st"] or 0, 1)},
        ])


class PhotoViewSet(ScopedViewSet):
    module = "collect"
    queryset = Photo.objects.select_related("plot").order_by("-taken_at")
    serializer_class = s.PhotoSerializer
    scope_fields = PLOT_SCOPE
    filterset_fields = ["plot__code", "direction"]


class CustodyViewSet(ScopedReadOnlyViewSet):
    """Chain of custody: read-only through the API, so events can be added (by scanning) but never changed."""
    module = "lims"
    queryset = CustodyEvent.objects.select_related("sample__plot", "by")
    serializer_class = s.CustodyEventSerializer
    scope_fields = scope(prov="sample__plot__province__code", dist="sample__plot__district__name", lm="sample__plot__local_municipality__name",
                         ward="sample__plot__ward__code", biome="sample__plot__biome__name", catch="sample__plot__catchment__code",
                         site="sample__plot__site__code")
    filterset_fields = ["stage", "sample__barcode"]
    search_fields = ["sample__barcode", "held_by", "location"]


class InstrumentViewSet(ScopedViewSet):
    module = "lims"
    queryset = Instrument.objects.all()
    serializer_class = s.InstrumentSerializer
    scope_fields = {}
    search_fields = ["code", "name"]


class LabMethodViewSet(ScopedViewSet):
    module = "lims"
    queryset = LabMethod.objects.order_by("name")
    serializer_class = s.LabMethodSerializer
    scope_fields = {}


@module_api("lims")
def lims_dashboard(request):
    qs = SoilSampleViewSet(request=request, format_kwarg=None)
    qs.request = request
    samples = qs.filter_queryset(qs.get_queryset())
    c = dict(samples.values_list("status").annotate(n=Count("id")))
    # turnaround: first custody event to QA passed
    tat = []
    for smp in samples.filter(status="QA passed").prefetch_related("custody")[:500]:
        ev = sorted(smp.custody.all(), key=lambda e: e.at)
        if len(ev) >= 2:
            tat.append((ev[-1].at - ev[0].at).days)
    backlog = (samples.filter(status__in=["Collected", "In transit", "Received", "Prepared"])
               .values("plot__site__code", "plot__site__name").annotate(n=Count("id")).order_by("-n")[:10])
    batches = list(LabBatch.objects.all())
    return Response({
        "kpis": [
            {"label": "Samples registered", "value": samples.count()},
            {"label": "In transit", "value": c.get("In transit", 0)},
            {"label": "Awaiting analysis", "value": c.get("Received", 0) + c.get("Prepared", 0)},
            {"label": "QA passed", "value": c.get("QA passed", 0)},
            {"label": "Flagged", "value": c.get("Flagged", 0), "bad": True},
            {"label": "Mean turnaround", "value": round(sum(tat) / len(tat)) if tat else None, "unit": "days"},
        ],
        "pipeline": [{"label": st, "value": c.get(st, 0)} for st in SoilSample.PIPELINE + ["Flagged"]],
        "batches": [{"label": st, "value": sum(1 for b in batches if b.status == st)} for st in ("Passed", "Flagged", "Running")],
        "backlog": [{"label": f"{r['plot__site__code']} {r['plot__site__name']}", "value": r["n"]} for r in backlog],
        "instruments": s.InstrumentSerializer([i for i in Instrument.objects.all() if i.status != "OK"], many=True).data,
    })


@module_api("collect")
def collect_dashboard(request):
    v = SubmissionViewSet(request=request, format_kwarg=None)
    v.request = request
    qs = v.filter_queryset(v.get_queryset())
    since = timezone.now() - timedelta(days=30)
    by_sync = dict(qs.values_list("sync_status").annotate(n=Count("id")))
    by_enum = qs.values("enumerator__first_name", "enumerator__last_name", "enumerator__username").annotate(n=Count("id")).order_by("-n")
    by_prov = qs.values("plot__province__name", "province_name").annotate(n=Count("id")).order_by("-n")
    mods = {m: 0 for m in Submission.MODULES}
    for ms in qs.values_list("modules", flat=True):
        for m in ms or []:
            if m in mods:
                mods[m] += 1
    daily = {}
    for d in qs.filter(submitted_at__gte=since).values_list("submitted_at", flat=True):
        k = timezone.localtime(d).date().isoformat()
        daily[k] = daily.get(k, 0) + 1
    conn = CollectConnection.get()
    dev = DeviceViewSet(request=request, format_kwarg=None)
    dev.request = request
    devices = list(dev.filter_queryset(dev.get_queryset()))
    return Response({
        "connection": s.CollectConnectionSerializer(conn).data,
        "kpis": [
            {"label": "Surveys", "value": qs.count()},
            {"label": "Synced", "value": by_sync.get("Synced", 0)},
            {"label": "Pending sync", "value": by_sync.get("Pending sync", 0)},
            {"label": "Sync errors", "value": by_sync.get("Sync error", 0), "bad": True},
            {"label": "Waiting for review", "value": qs.filter(status="Submitted").count()},
            {"label": "Devices offline", "value": sum(1 for d in devices if d.status == "Offline"), "bad": True},
        ],
        "by_sync": [{"label": k, "value": by_sync.get(k, 0)} for k in Submission.Sync.values],
        "by_enumerator": [{"label": (f"{r['enumerator__first_name']} {r['enumerator__last_name']}".strip() or r["enumerator__username"] or "Unknown"), "value": r["n"]} for r in by_enum],
        "by_province": [{"label": r["plot__province__name"] or r["province_name"] or "Unmatched", "value": r["n"]} for r in by_prov],
        "by_module": [{"label": k, "value": v} for k, v in mods.items()],
        "daily": [{"label": k, "value": daily[k]} for k in sorted(daily)],
    })


@module_api("collect", methods=("GET", "PATCH"))
def collect_connection(request):
    conn = CollectConnection.get()
    if request.method == "PATCH":
        if request.user.effective_role != "ADMIN":
            return Response({"detail": "Only an admin can change the connection."}, status=403)
        ser = s.CollectConnectionSerializer(conn, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
    return Response({
        "connection": s.CollectConnectionSerializer(conn).data,
        "mapping": collect.MAPPING,
        "pulls": s.CollectPullSerializer(CollectPull.objects.all()[:20], many=True).data,
    })


@module_api("collect", methods=("POST",))
def collect_pull(request):
    """Pull now from the field app's API."""
    pull = collect.pull_from_api(request.user)
    code = 200 if pull.status in ("OK", "Partial") else 502
    return Response(s.CollectPullSerializer(pull).data, status=code)


@module_api("collect", methods=("POST",))
def collect_import(request):
    """Import surveys exported from the field app: a JSON list in the body, or an uploaded .json file."""
    items = None
    if "file" in request.FILES:
        f = request.FILES["file"]
        if f.size > 50 * 1024 * 1024:
            return Response({"detail": "File larger than 50 MB."}, status=400)
        try:
            items = json.loads(f.read().decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return Response({"detail": "The file is not valid JSON."}, status=400)
    else:
        items = request.data.get("surveys", request.data) if isinstance(request.data, dict) else request.data
    if isinstance(items, dict):
        items = items.get("results", items.get("surveys", [items]))
    if not isinstance(items, list) or not items:
        return Response({"detail": "Send a list of surveys."}, status=400)
    pull = collect.import_surveys(items, user=request.user, source="File" if "file" in request.FILES else "Upload")
    return Response(s.CollectPullSerializer(pull).data, status=201)


SUB_SCOPE = scope(prov="submission__plot__province__code", dist="submission__plot__district__name",
                  lm="submission__plot__local_municipality__name", ward="submission__plot__ward__code",
                  biome="submission__plot__biome__name", catch="submission__plot__catchment__code", site="submission__plot__site__code")


class SurveyPointViewSet(ScopedReadOnlyViewSet):
    """GPS points captured in surveys, by sample category. /geojson/ for the map."""
    module = "collect"
    queryset = SurveyPoint.objects.select_related("submission")
    serializer_class = s.SurveyPointSerializer
    scope_fields = SUB_SCOPE
    filterset_fields = ["category", "submission", "submission__survey_uid", "submission__plot_code"]
    search_fields = ["ref", "submission__plot_code", "submission__survey_uid"]

    @action(detail=False)
    def geojson(self, request):
        qs = self.filter_queryset(self.get_queryset())[:20000]
        return Response({"type": "FeatureCollection", "features": [{
            "type": "Feature", "id": p.id,
            "geometry": {"type": "Point", "coordinates": [round(p.location.x, 7), round(p.location.y, 7)]},
            "properties": {"category": p.category, "label": p.get_category_display(), "ref": p.ref, "seq": p.seq,
                           "survey": p.submission_id, "survey_uid": p.submission.survey_uid, "plot_code": p.submission.plot_code,
                           "alt": p.altitude_m, "acc": p.accuracy_m, **p.attributes},
        } for p in qs]})


class SurveyPhotoViewSet(mixins.CreateModelMixin, mixins.DestroyModelMixin, ScopedReadOnlyViewSet):
    """Photos taken in surveys. POST multipart: survey_uid, field, image, optional label, lat, lng, acc, taken_at."""
    module = "collect"
    queryset = SurveyPhoto.objects.select_related("submission")
    serializer_class = s.SurveyPhotoSerializer
    scope_fields = SUB_SCOPE
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ["submission", "submission__survey_uid", "submission__plot_code"]
    search_fields = ["field", "label", "submission__plot_code"]

    def create(self, request, *args, **kwargs):
        sub = Submission.objects.filter(survey_uid=str(request.data.get("survey_uid", ""))).first()
        if not sub:
            return Response({"detail": "Unknown survey; send the survey first."}, status=400)
        if sub.status == Submission.Status.APPROVED:
            return Response({"detail": "This survey is approved; its photos can no longer change."}, status=400)
        img = request.FILES.get("image")
        field = str(request.data.get("field", "")).strip()[:160]
        if not img or not field:
            return Response({"detail": "Send the photo and the question it belongs to."}, status=400)
        if img.size > 15 * 1024 * 1024:
            return Response({"detail": "Photo larger than 15 MB."}, status=400)
        try:
            Image.open(img).verify()
            img.seek(0)
        except (UnidentifiedImageError, OSError):
            return Response({"detail": "The file is not an image."}, status=400)
        lat, lng = xform.num(request.data.get("lat")), xform.num(request.data.get("lng"))
        ph, _ = SurveyPhoto.objects.get_or_create(submission=sub, field=field)
        ph.label = str(request.data.get("label", ""))[:120] or field.split(".")[-1]
        ph.image = img
        ph.location = Point(lng, lat, srid=4326) if lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180 else None
        ph.accuracy_m = xform.num(request.data.get("acc"))
        when = request.data.get("taken_at")
        from django.utils.dateparse import parse_datetime
        ph.taken_at = parse_datetime(str(when)) if when and parse_datetime(str(when)) else timezone.now()
        ph.save()
        payload = dict(sub.payload or {})
        if xform.set_photo_ref(payload, field):
            sub.payload = payload
        sub.photos_count = max(xform.photo_count(sub.payload), sub.survey_photos.count())
        sub.save(update_fields=["payload", "photos_count"])
        return Response(s.SurveyPhotoSerializer(ph, context={"request": request}).data, status=201)


class MapLayerViewSet(ScopedViewSet):
    """Layers uploaded on the Collect map. POST multipart to /upload/ with file, name, theme."""
    module = "collect"
    queryset = MapLayer.objects.select_related("uploaded_by")
    serializer_class = s.MapLayerSerializer
    scope_fields = {}
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ["theme"]
    search_fields = ["name", "theme"]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def create(self, request, *args, **kwargs):
        return self.upload(request)

    def _owner_or_admin(self, layer):
        u = self.request.user
        return layer.uploaded_by_id == u.id or getattr(u, "effective_role", "") == "ADMIN"

    def partial_update(self, request, *args, **kwargs):
        if not self._owner_or_admin(self.get_object()):
            return Response({"detail": "Only the person who uploaded the layer, or an admin, can change it."}, status=403)
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if not self._owner_or_admin(self.get_object()):
            return Response({"detail": "Only the person who uploaded the layer, or an admin, can delete it."}, status=403)
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=["post"])
    def upload(self, request):
        f = request.FILES.get("file")
        if not f:
            return Response({"detail": "Choose a file."}, status=400)
        theme = request.data.get("theme") or "Other"
        if theme not in MapLayer.THEMES:
            return Response({"detail": "Unknown theme."}, status=400)
        try:
            fmt, fc, types = layer_io.read(f)
        except layer_io.LayerError as e:
            return Response({"detail": str(e)}, status=400)
        name = (request.data.get("name") or f.name.rsplit(".", 1)[0])[:120]
        layer = MapLayer.objects.create(name=name, theme=theme, source_format=fmt, geometry_types=", ".join(types),
                                        feature_count=len(fc["features"]), geojson=fc, uploaded_by=request.user,
                                        colour=request.data.get("colour") or "#2e7d4f")
        return Response(s.MapLayerSerializer(layer).data, status=201)

    @action(detail=True)
    def geojson(self, request, pk=None):
        return Response(self.get_object().geojson)


def _surveys(request):
    v = SubmissionViewSet(request=request, format_kwarg=None)
    v.request = request
    return v.filter_queryset(v.get_queryset()).filter(source="ReLISA Collect").exclude(sync_status=Submission.Sync.DRAFT)


def _count(values):
    out = {}
    for x in values:
        if x not in (None, ""):
            out[x] = out.get(x, 0) + 1
    return [{"key": k, "value": n} for k, n in sorted(out.items(), key=lambda kv: -kv[1])]


@module_api("collect")
def collect_stats(request):
    """Survey statistics as in the field app's Statistics tab. Choice codes are returned; the page labels them."""
    subs = list(_surveys(request))
    data = [(sub, sub.payload if xform.is_xform(sub.payload) else {}) for sub in subs]
    trees = [t for _, d in data for t in xform.trees(d)]
    dbh = [xform.num(t.get("dbh")) for t in trees]
    dbh = [x for x in dbh if x]
    obs = [o for _, d in data for tr in xform.rows(d.get("transect")) for o in xform.rows(tr.get("species_obs"))]
    grass = [g for _, d in data for tr in xform.rows(d.get("transect")) for g in xform.rows(tr.get("grass_biomass_sample"))]
    carbon = [xform.plot_carbon_t_co2e(d) for _, d in data]
    bins = [(lo, lo + 10) for lo in range(0, 100, 10)] + [(100, None)]
    scatter = []
    for sub, d in data:
        ph = [xform.num(x.get("soil_ph")) for x in xform.rows(d.get("soil_sample"))]
        ph = [x for x in ph if x is not None]
        cc = xform.num(d.get("canopy_cover"))
        if ph and cc is not None:
            scatter.append({"x": cc, "y": round(sum(ph) / len(ph), 2), "label": sub.plot_code or sub.survey_uid})
    timeline = {}
    for sub, _ in data:
        k = timezone.localtime(sub.submitted_at).date().isoformat()
        timeline[k] = timeline.get(k, 0) + 1
    canopy = [xform.num(d.get("canopy_cover")) for _, d in data]
    canopy = [c for c in canopy if c is not None]
    return Response({
        "avg_canopy": round(sum(canopy) / len(canopy), 1) if canopy else None,
        "waypoints": SurveyPoint.objects.filter(submission__in=[sub for sub, _ in data]).count(),
        "kpis": [
            {"label": "Total plots", "value": len(subs)},
            {"label": "Trees", "value": len(trees)},
            {"label": "Avg tree DBH (cm)", "value": round(sum(dbh) / len(dbh), 1) if dbh else None},
            {"label": "Soil samples", "value": sum(len(xform.rows(d.get("soil_sample"))) for _, d in data)},
            {"label": "Species observations", "value": len(obs)},
            {"label": "Grass samples", "value": len(grass)},
            {"label": "Water assessments", "value": sum(1 for _, d in data if d.get("water_source_type"))},
            {"label": "Socio-economic", "value": sum(1 for _, d in data if d.get("community_type"))},
            {"label": "Total carbon (t CO₂e, estimate)", "value": round(sum(c for c in carbon if c), 1)},
        ],
        "forest_type": _count(d.get("forest_type") for _, d in data),
        "dbh": [{"key": f"{lo}–{hi}" if hi else f"{lo}+", "value": sum(1 for x in dbh if x >= lo and (hi is None or x < hi))} for lo, hi in bins],
        "species": _count(t.get("species") for t in trees)[:10],
        "canopy_ph": scatter,
        "water_source": _count(d.get("water_source_type") for _, d in data),
        "support": _count(d.get("restoration_support") for _, d in data),
        "province": _count(d.get("province") for _, d in data),
        "timeline": [{"key": k, "value": timeline[k]} for k in sorted(timeline)],
        "bio_types": _count(o.get("bio_type") for o in obs),
    })


RECORD_COLUMNS = ["plot_id", "site_name", "forest_type", "trees", "waypoints", "canopy_pct", "soil_samples", "carbon_t_co2e",
                  "latitude", "longitude", "altitude_m", "enumerator", "date", "status", "review", "survey_uid"]


@module_api("collect")
def collect_records(request):
    """Plot records: one row per survey. ?q= search, ?forest_type=, ?fmt=csv for a file."""
    q = (request.query_params.get("q") or "").strip().lower()
    ft = request.query_params.get("forest_type") or ""
    rows = []
    for sub in _surveys(request).annotate(np=Count("points")).order_by("-submitted_at"):
        d = sub.payload if xform.is_xform(sub.payload) else {}
        g = xform.geo(d.get("plot_gps"))
        r = {
            "id": sub.id, "survey_uid": sub.survey_uid, "plot_id": sub.plot_code, "site_name": sub.site_name,
            "forest_type": d.get("forest_type") or "", "trees": len(xform.trees(d)), "waypoints": sub.np,
            "canopy_pct": xform.num(d.get("canopy_cover")), "soil_samples": len(xform.rows(d.get("soil_sample"))),
            "carbon_t_co2e": xform.plot_carbon_t_co2e(d), "latitude": round(g[0], 6) if g else None, "longitude": round(g[1], 6) if g else None,
            "altitude_m": (g[2] if g and g[2] is not None else xform.num(d.get("altitude_manual"))),
            "enumerator": d.get("enumerator") or (sub.enumerator.get_full_name() if sub.enumerator else ""),
            "date": timezone.localtime(sub.submitted_at).date().isoformat(), "status": xform.completeness(d), "review": sub.status,
        }
        if ft and r["forest_type"] != ft:
            continue
        if q and q not in f"{r['plot_id']} {r['site_name']} {r['survey_uid']} {r['enumerator']}".lower():
            continue
        rows.append(r)
    if request.query_params.get("fmt") == "csv":
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(RECORD_COLUMNS)
        for r in rows:
            w.writerow([r[c] if r[c] is not None else "" for c in RECORD_COLUMNS])
        resp = HttpResponse(out.getvalue(), content_type="text/csv")
        resp["Content-Disposition"] = 'attachment; filename="plot_records.csv"'
        return resp
    return Response({"count": len(rows), "results": rows})
