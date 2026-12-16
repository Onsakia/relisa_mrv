from django.contrib.gis import admin

from .models import (AcousticDeployment, DroughtIndex, FireHotspot, LeakageBelt, NDVIObservation, SpeciesDetection,
                     SpeciesRecord, WaterPoint)

admin.site.register([FireHotspot, LeakageBelt, WaterPoint, SpeciesRecord], admin.GISModelAdmin)
admin.site.register([DroughtIndex, NDVIObservation, AcousticDeployment, SpeciesDetection])
