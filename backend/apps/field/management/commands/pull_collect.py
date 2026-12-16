"""Pull new surveys from ReLISA Collect. Schedule it (cron or a systemd timer) every CollectConnection.schedule_minutes:

    */15 * * * *  cd /app && python manage.py pull_collect

Or import an export file:  python manage.py pull_collect --file surveys.json
"""
import json

from django.core.management.base import BaseCommand, CommandError

from apps.field.collect import import_surveys, pull_from_api
from apps.field.models import CollectConnection


class Command(BaseCommand):
    help = "Pull surveys from ReLISA Collect (API) or import a JSON export"

    def add_arguments(self, parser):
        parser.add_argument("--file", help="JSON file exported from the field app")

    def handle(self, *args, **opts):
        if opts["file"]:
            try:
                with open(opts["file"], encoding="utf-8") as f:
                    data = json.load(f)
            except (OSError, ValueError) as e:
                raise CommandError(f"Could not read {opts['file']}: {e}")
            items = data.get("results", data.get("surveys", [])) if isinstance(data, dict) else data
            pull = import_surveys(items, trigger="Command", source="File")
        else:
            if not CollectConnection.get().enabled:
                self.stdout.write("Pulling is switched off in the connection settings.")
                return
            pull = pull_from_api(trigger="Schedule")
        self.stdout.write(f"{pull.status}: {pull.created} new, {pull.updated} updated, {pull.skipped} skipped, {pull.errors} errors. {pull.message}")
