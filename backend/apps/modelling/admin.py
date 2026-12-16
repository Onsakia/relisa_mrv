from django.contrib import admin

from .models import BufferEvent, GHGCategory, MCParameter, ModelRun, Snapshot


@admin.register(MCParameter)
class MCParameterAdmin(admin.ModelAdmin):
    list_display = ("key", "label", "dist", "a", "b", "c", "active")
    list_editable = ("a", "b", "c", "active")


@admin.register(ModelRun)
class ModelRunAdmin(admin.ModelAdmin):
    list_display = ("id", "model", "snapshot", "status", "started", "finished")
    list_filter = ("model", "status")


admin.site.register([Snapshot, GHGCategory, BufferEvent])
