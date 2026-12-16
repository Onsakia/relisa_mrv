from rest_framework import viewsets
from rest_framework.response import Response

from apps.common.viewsets import module_api

from . import serializers as s
from .models import (Alert, AuditLog, CodeList, CodeValue, DataSharingAgreement, HandoverComponent, Milestone,
                     SystemConfig, Task)


@module_api("config", ["GET", "PATCH"])
def config_view(request):
    """Everyone signed in can read settings; only admins change them."""
    cfg = SystemConfig.get()
    if request.method == "PATCH":
        if request.user.effective_role != "ADMIN":
            return Response({"detail": "Only admins can change settings."}, status=403)
        ser = s.SystemConfigSerializer(cfg, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
    return Response(s.SystemConfigSerializer(cfg).data)


class AdminViewSet(viewsets.ModelViewSet):
    module = None  # admin only


class CodeListViewSet(viewsets.ModelViewSet):
    module = "config"
    queryset = CodeList.objects.prefetch_related("values")
    serializer_class = s.CodeListSerializer
    pagination_class = None


class CodeValueViewSet(AdminViewSet):
    queryset = CodeValue.objects.select_related("code_list")
    serializer_class = s.CodeValueSerializer
    filterset_fields = {"code_list__name": ["exact"]}


class DataSharingAgreementViewSet(AdminViewSet):
    queryset = DataSharingAgreement.objects.all()
    serializer_class = s.DataSharingAgreementSerializer


class HandoverComponentViewSet(AdminViewSet):
    queryset = HandoverComponent.objects.all()
    serializer_class = s.HandoverComponentSerializer


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    module = None
    queryset = AuditLog.objects.select_related("user")
    serializer_class = s.AuditLogSerializer
    search_fields = ["path", "user__username"]


class TaskViewSet(viewsets.ModelViewSet):
    module = "home"
    serializer_class = s.TaskSerializer

    def get_queryset(self):
        return Task.objects.filter(owner__isnull=True) | Task.objects.filter(owner=self.request.user)


class AlertViewSet(viewsets.ModelViewSet):
    module = "home"
    queryset = Alert.objects.all()
    serializer_class = s.AlertSerializer
    filterset_fields = ["open", "severity"]


class MilestoneViewSet(viewsets.ModelViewSet):
    module = "home"
    queryset = Milestone.objects.all()
    serializer_class = s.MilestoneSerializer
