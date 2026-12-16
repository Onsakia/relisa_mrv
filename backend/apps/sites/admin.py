from django.contrib.gis import admin

from .models import FencePair, Plot, Site, Stratum


@admin.register(Site)
class SiteAdmin(admin.GISModelAdmin):
    list_display = ("code", "name", "province", "biome", "status", "area_ha")
    list_filter = ("status", "province", "biome")
    search_fields = ("code", "name")


@admin.register(Plot)
class PlotAdmin(admin.GISModelAdmin):
    list_display = ("code", "site", "treatment", "tco2_ha", "status", "gps_accuracy_m")
    list_filter = ("treatment", "status", "province", "biome")
    search_fields = ("code",)


admin.site.register(Stratum)
admin.site.register(FencePair, admin.GISModelAdmin)
