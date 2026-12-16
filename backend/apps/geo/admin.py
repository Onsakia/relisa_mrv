from django.contrib.gis import admin

from .models import HRU, BaselineLayer, Biome, Catchment, District, LocalMunicipality, Province, Ward

for m in (Province, District, LocalMunicipality, Ward, Biome, Catchment, HRU):
    admin.site.register(m, admin.GISModelAdmin)
admin.site.register(BaselineLayer)
