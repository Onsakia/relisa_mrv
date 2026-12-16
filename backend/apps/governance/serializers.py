from rest_framework import serializers

from .models import (Alert, AuditLog, CodeList, CodeValue, DataSharingAgreement, HandoverComponent, Milestone,
                     SystemConfig, Task)


class SystemConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemConfig
        exclude = ["id"]


class CodeValueSerializer(serializers.ModelSerializer):
    list_name = serializers.CharField(source="code_list.name", read_only=True)

    class Meta:
        model = CodeValue
        fields = "__all__"


class CodeListSerializer(serializers.ModelSerializer):
    values = CodeValueSerializer(many=True, read_only=True)

    class Meta:
        model = CodeList
        fields = "__all__"


class DataSharingAgreementSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataSharingAgreement
        fields = "__all__"


class HandoverComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = HandoverComponent
        fields = "__all__"


class AuditLogSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = "__all__"


class TaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = Task
        fields = "__all__"


class AlertSerializer(serializers.ModelSerializer):
    class Meta:
        model = Alert
        fields = "__all__"


class MilestoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = Milestone
        fields = "__all__"
