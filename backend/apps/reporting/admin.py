from django.contrib import admin

from .models import ComplianceItem, Report

admin.site.register([ComplianceItem, Report])
