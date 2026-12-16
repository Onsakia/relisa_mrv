from django.contrib import admin

from .models import (BenefitSharingContract, CarbonRightsAgreement, Grievance, Household, JobRecord, LivestockWard,
                     Payment, PIIField, WardSurveySummary)


@admin.register(Household)
class HouseholdAdmin(admin.ModelAdmin):
    list_display = ("id", "ward", "consent", "size", "main_income")
    exclude = ("phone",)
    readonly_fields = ("phone_hash",)


admin.site.register([WardSurveySummary, JobRecord, Grievance, CarbonRightsAgreement, BenefitSharingContract, Payment,
                     LivestockWard, PIIField])
