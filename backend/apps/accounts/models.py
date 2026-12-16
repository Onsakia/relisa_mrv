from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        ANALYST = "ANALYST", "Analyst"
        ENUMERATOR = "ENUMERATOR", "Enumerator"
        LAB = "LAB", "Lab"
        VIEWER = "VIEWER", "Viewer"
        PUBLIC = "PUBLIC", "Public"

    role = models.CharField(max_length=12, choices=Role.choices, default=Role.VIEWER)
    scope_province = models.ForeignKey(
        "geo.Province", null=True, blank=True, on_delete=models.SET_NULL, related_name="users",
        help_text="Leave empty for national access.",
    )
    organisation = models.CharField(max_length=120, blank=True)

    @property
    def effective_role(self):
        return self.Role.ADMIN if self.is_superuser else self.role
