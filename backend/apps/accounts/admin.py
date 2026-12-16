from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "role", "scope_province", "is_active")
    list_filter = ("role", "scope_province", "is_active")
    fieldsets = BaseUserAdmin.fieldsets + (("Platform access", {"fields": ("role", "scope_province", "organisation")}),)
