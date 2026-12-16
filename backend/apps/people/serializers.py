from rest_framework import serializers

from apps.accounts.permissions import can_see_personal_data

from .models import (BenefitSharingContract, CarbonRightsAgreement, Grievance, Household, JobRecord, LivestockWard,
                     Payment, PIIField, WardSurveySummary)

PERSONAL = ("head_name", "phone_hash")


class HouseholdSerializer(serializers.ModelSerializer):
    ward_code = serializers.CharField(source="ward.code", read_only=True)

    class Meta:
        model = Household
        fields = "__all__"
        extra_kwargs = {"phone": {"write_only": True}}

    def validate(self, d):
        if not d.get("consent", getattr(self.instance, "consent", False)):
            raise serializers.ValidationError("Record consent before saving a household.")
        return d

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if not can_see_personal_data(getattr(self.context.get("request"), "user", None)):
            for f in PERSONAL:
                data.pop(f, None)
        return data


class WardSurveySummarySerializer(serializers.ModelSerializer):
    ward_code = serializers.CharField(source="ward.code", read_only=True)
    ward_name = serializers.CharField(source="ward.name", read_only=True)
    province_code = serializers.CharField(source="ward.local_municipality.district.province.code", read_only=True)
    suppressed = serializers.SerializerMethodField()

    class Meta:
        model = WardSurveySummary
        fields = "__all__"

    def get_suppressed(self, obj):
        return obj.households < self.context.get("min_n", 5)

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if data["suppressed"]:
            for f in ("mean_size", "main_income", "support_pct", "willing_pct"):
                data[f] = None
        return data


class JobRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobRecord
        fields = "__all__"


class GrievanceSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)

    class Meta:
        model = Grievance
        fields = "__all__"


class CarbonRightsSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)
    tenure = serializers.CharField(source="site.tenure", read_only=True)
    province_code = serializers.CharField(source="site.province.code", read_only=True, default=None)
    issuance_blocked = serializers.BooleanField(read_only=True)

    class Meta:
        model = CarbonRightsAgreement
        fields = "__all__"


class BenefitSharingContractSerializer(serializers.ModelSerializer):
    site_code = serializers.CharField(source="site.code", read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True)

    class Meta:
        model = BenefitSharingContract
        fields = "__all__"

    def validate(self, d):
        keys = ("community_pct", "landholder_pct", "implementer_pct", "admin_pct")
        total = sum(d.get(k, getattr(self.instance, k, 0) or 0) for k in keys)
        if abs(total - 100) > 0.01:
            raise serializers.ValidationError(f"Shares must add up to 100% (now {total}%).")
        return d


class PaymentSerializer(serializers.ModelSerializer):
    ward_name = serializers.CharField(source="ward.name", read_only=True)

    class Meta:
        model = Payment
        fields = "__all__"


class LivestockWardSerializer(serializers.ModelSerializer):
    ward_name = serializers.CharField(source="ward.name", read_only=True)
    province_code = serializers.CharField(source="ward.local_municipality.district.province.code", read_only=True)
    stocking_ratio = serializers.FloatField(read_only=True)

    class Meta:
        model = LivestockWard
        fields = "__all__"


class PIIFieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = PIIField
        fields = "__all__"
