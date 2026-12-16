"""Give the demo surveys (survey IDs RC-4101 …) full answers in the field app's format, with GPS points per sample.

Only demo surveys whose answers are not yet in that format are changed; nothing else in the database is touched.

    python manage.py collect_demo_surveys
"""
import random

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.field import xform
from apps.field.collect import save_points
from apps.field.models import Submission
from apps.geo.management.commands.seed_demo import demo_survey


class Command(BaseCommand):
    help = "Upgrade demo surveys to the field app's format and create their GPS points"

    @transaction.atomic
    def handle(self, *args, **opts):
        rnd = random.Random(20261216)
        n = 0
        qs = Submission.objects.filter(survey_uid__startswith="RC-", plot__isnull=False).select_related(
            "plot__site", "plot__province", "plot__biome", "plot__enumerator")
        for sub in qs:
            if xform.is_xform(sub.payload):
                continue
            sub.payload = demo_survey(sub.plot, sub.modules or [], rnd)
            sub.save(update_fields=["payload"])
            save_points(sub, sub.payload)
            n += 1
        self.stdout.write(self.style.SUCCESS(f"{n} demo surveys upgraded."))
