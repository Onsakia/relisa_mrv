from django.contrib.gis import admin

from .models import ActivityLog, BiocharBatch, FollowUp, GrazingCamp, Intervention, RestorationOption, StateClearingPolygon


@admin.register(Intervention)
class InterventionAdmin(admin.GISModelAdmin):
    list_display = ("code", "option", "site", "area_ha", "funding", "additionality", "status")
    list_filter = ("status", "funding", "additionality", "option")


@admin.register(BiocharBatch)
class BiocharAdmin(admin.ModelAdmin):
    list_display = ("code", "feedstock", "pyrolysis_temp_c", "tonnes", "gross_tco2e", "net_tco2e")


admin.site.register([RestorationOption, ActivityLog, FollowUp])
admin.site.register(GrazingCamp, admin.GISModelAdmin)
admin.site.register(StateClearingPolygon, admin.GISModelAdmin)
