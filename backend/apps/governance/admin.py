from django.contrib import admin

from .models import (Alert, AuditLog, CodeList, CodeValue, DataSharingAgreement, HandoverComponent, Milestone,
                     SystemConfig, Task)


class CodeValueInline(admin.TabularInline):
    model = CodeValue
    extra = 1


@admin.register(CodeList)
class CodeListAdmin(admin.ModelAdmin):
    inlines = [CodeValueInline]


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("at", "user", "method", "path", "status")
    list_filter = ("method", "status")
    readonly_fields = [f.name for f in AuditLog._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


admin.site.register([SystemConfig, DataSharingAgreement, HandoverComponent, Task, Alert, Milestone])
