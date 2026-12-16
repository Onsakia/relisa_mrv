from django.contrib import admin

from .models import CustodyEvent, Device, FormVersion, LabBatch, Photo, SoilSample, Submission


class CustodyInline(admin.TabularInline):
    model = CustodyEvent
    extra = 0


@admin.register(SoilSample)
class SoilSampleAdmin(admin.ModelAdmin):
    list_display = ("barcode", "plot", "depth", "status", "batch", "soc_pct", "stock_tc_ha")
    list_filter = ("status", "depth", "batch")
    search_fields = ("barcode",)
    inlines = [CustodyInline]


@admin.register(Submission)
class SubmissionAdmin(admin.ModelAdmin):
    list_display = ("id", "form", "plot", "enumerator", "status", "submitted_at")
    list_filter = ("status", "form")


admin.site.register([FormVersion, Device, LabBatch, Photo])
