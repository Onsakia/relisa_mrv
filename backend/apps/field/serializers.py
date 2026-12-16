import re

from rest_framework import serializers

from apps.sites.models import GPS_LIMIT_M

from .models import (CollectConnection, CollectPull, CustodyEvent, Device, FormVersion, Instrument, LabBatch, LabMethod, MapLayer,
                     Photo, SoilSample, Submission, SurveyPhoto, SurveyPoint)

BARCODE = re.compile(r"^RS-\d{3,8}$")


class FormVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FormVersion
        fields = "__all__"


class DeviceSerializer(serializers.ModelSerializer):
    status = serializers.CharField(read_only=True)
    user_name = serializers.CharField(source="user.get_full_name", read_only=True, default=None)
    site_code = serializers.CharField(source="site.code", read_only=True, default=None)
    province_code = serializers.CharField(source="site.province.code", read_only=True, default=None)

    class Meta:
        model = Device
        fields = "__all__"


class SubmissionSerializer(serializers.ModelSerializer):
    form_label = serializers.CharField(source="form.__str__", read_only=True)
    plot_code = serializers.CharField(source="plot.code", read_only=True, default=None)
    site_code = serializers.CharField(source="plot.site.code", read_only=True, default=None)
    province_code = serializers.CharField(source="plot.province.code", read_only=True, default=None)
    enumerator_name = serializers.CharField(source="enumerator.get_full_name", read_only=True, default=None)
    device_code = serializers.CharField(source="device.code", read_only=True, default=None)

    class Meta:
        model = Submission
        exclude = ["location"]
        read_only_fields = ["flags", "status", "reviewed_by", "reviewed_at", "enumerator", "survey_uid", "source", "sync_error"]

    def validate(self, data):
        """Field rules enforced again on the server, whatever the app did."""
        gps = data.get("gps_accuracy_m")
        if gps is not None and gps > GPS_LIMIT_M:
            raise serializers.ValidationError({"gps_accuracy_m": f"GPS accuracy must be {GPS_LIMIT_M} m or better."})
        payload = data.get("payload") or {}
        for d in payload.get("dbh_cm", []) or []:
            try:
                d = float(d)
            except (TypeError, ValueError):
                raise serializers.ValidationError({"payload": "DBH values must be numbers."})
            if not 5 <= d <= 300:
                raise serializers.ValidationError({"payload": "Every DBH must be between 5 and 300 cm."})
        bc = payload.get("barcode")
        if bc and not BARCODE.match(str(bc).upper()):
            raise serializers.ValidationError({"payload": "Barcode must be RS- followed by 3–8 digits, e.g. RS-2026 or RS-12001."})
        if payload.get("consent") is False:
            raise serializers.ValidationError({"payload": "Landholder consent must be recorded."})
        bare = payload.get("bare_pct")
        flags = []
        if bare is not None and float(bare) > 60:
            flags.append("Bare ground outlier")
        data["flags"] = flags
        return data


class LabBatchSerializer(serializers.ModelSerializer):
    status = serializers.CharField(read_only=True)
    samples = serializers.IntegerField(source="samples.count", read_only=True)
    instrument_label = serializers.CharField(source="instrument.__str__", read_only=True, default=None)

    class Meta:
        model = LabBatch
        fields = "__all__"


class CustodyEventSerializer(serializers.ModelSerializer):
    barcode = serializers.CharField(source="sample.barcode", read_only=True)
    by_name = serializers.CharField(source="by.get_full_name", read_only=True, default=None)

    class Meta:
        model = CustodyEvent
        fields = ["id", "barcode", "stage", "at", "by", "by_name", "held_by", "location"]


class SoilSampleSerializer(serializers.ModelSerializer):
    plot_code = serializers.CharField(source="plot.code", read_only=True)
    site_code = serializers.CharField(source="plot.site.code", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True, default=None)
    custody = CustodyEventSerializer(many=True, read_only=True)

    class Meta:
        model = SoilSample
        fields = "__all__"

    def validate_barcode(self, v):
        v = v.upper().strip()
        if not BARCODE.match(v):
            raise serializers.ValidationError("Barcode must be RS- followed by 3–8 digits, e.g. RS-2026 or RS-12001.")
        return v

    def validate(self, data):
        soc = data.get("soc_pct")
        bd = data.get("bulk_density")
        if soc is not None and not 0 < soc < 20:
            raise serializers.ValidationError({"soc_pct": "SOC % must be between 0 and 20."})
        if bd is not None and not 0.5 <= bd <= 2.0:
            raise serializers.ValidationError({"bulk_density": "Bulk density must be 0.5–2.0 g/cm³."})
        return data


class PhotoSerializer(serializers.ModelSerializer):
    plot_code = serializers.CharField(source="plot.code", read_only=True)

    class Meta:
        model = Photo
        fields = "__all__"


class InstrumentSerializer(serializers.ModelSerializer):
    status = serializers.CharField(read_only=True)

    class Meta:
        model = Instrument
        fields = "__all__"


class LabMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = LabMethod
        fields = "__all__"


class CollectConnectionSerializer(serializers.ModelSerializer):
    token_set = serializers.SerializerMethodField()

    class Meta:
        model = CollectConnection
        fields = "__all__"
        read_only_fields = ["last_pull", "last_status", "last_message"]

    def get_token_set(self, obj):
        from django.conf import settings
        return bool(getattr(settings, "RELISA_COLLECT_TOKEN", ""))


class CollectPullSerializer(serializers.ModelSerializer):
    by_name = serializers.CharField(source="by.username", read_only=True, default=None)

    class Meta:
        model = CollectPull
        fields = "__all__"


class SurveyPointSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    survey_uid = serializers.CharField(source="submission.survey_uid", read_only=True)
    plot_code = serializers.CharField(source="submission.plot_code", read_only=True)
    lat = serializers.SerializerMethodField()
    lng = serializers.SerializerMethodField()

    class Meta:
        model = SurveyPoint
        exclude = ["location"]

    def get_lat(self, o):
        return round(o.location.y, 7)

    def get_lng(self, o):
        return round(o.location.x, 7)


class SurveyPhotoSerializer(serializers.ModelSerializer):
    survey_uid = serializers.CharField(source="submission.survey_uid", read_only=True)
    plot_code = serializers.CharField(source="submission.plot_code", read_only=True)
    lat = serializers.SerializerMethodField()
    lng = serializers.SerializerMethodField()

    class Meta:
        model = SurveyPhoto
        exclude = ["location"]

    def get_lat(self, o):
        return round(o.location.y, 7) if o.location else None

    def get_lng(self, o):
        return round(o.location.x, 7) if o.location else None


class MapLayerSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.CharField(source="uploaded_by.get_full_name", read_only=True, default=None)

    class Meta:
        model = MapLayer
        exclude = ["geojson"]
        read_only_fields = ["source_format", "geometry_types", "feature_count", "uploaded_by"]
