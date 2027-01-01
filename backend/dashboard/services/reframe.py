"""Read ReFrame sessions from the external results database."""
import json
import logging
import math
import os
import sqlite3
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

logger = logging.getLogger(__name__)


def numeric(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0
    return number if math.isfinite(number) else 0


def test_case(test):
    return {
        "id": test.get("uuid") or "",
        "name": test.get("display_name") or test.get("name") or "Unnamed test",
        "description": test.get("descr") or "",
        "result": str(test.get("result") or "unknown").lower(),
        "system": test.get("system") or "",
        "partition": test.get("partition") or "",
        "environment": test.get("environ") or "",
        "jobId": test.get("jobid") or "",
        "hashCode": test.get("hashcode") or "",
        "outputDir": test.get("outputdir") or "",
        "failReason": test.get("fail_reason") or "",
        "perfValues": test.get("perfvalues") or {},
    }


def session(row):
    run_id, started, ended, blob = row
    report = json.loads(blob)
    info = report.get("session_info") or {}
    return {
        "id": run_id,
        "startedAt": numeric(started),
        "endedAt": numeric(ended),
        "duration": numeric(info.get("time_elapsed")),
        "hostname": info.get("hostname") or "",
        "version": info.get("version") or "",
        "tests": [
            test_case(test)
            for run in report.get("runs") or []
            for test in run.get("testcases") or []
        ],
    }


def load_sessions(database_path):
    uri = Path(database_path).resolve().as_uri()
    with closing(sqlite3.connect(f"{uri}?mode=ro", uri=True)) as database:
        rows = database.execute(
            """SELECT uuid, session_start_unix, session_end_unix, json_blob
               FROM sessions
               ORDER BY session_start_unix DESC, uuid DESC"""
        )
        return [session(row) for row in rows]


@never_cache
@require_GET
def get_reframe(request):
    database = os.getenv("RESULTS_DB") or settings.BASE_DIR / "data" / "reframe" / "results.db"
    try:
        return JsonResponse({"sessions": load_sessions(database)}, json_dumps_params={"allow_nan": False})
    except (sqlite3.Error, OSError, ValueError, TypeError, AttributeError):
        logger.exception("Unable to read ReFrame results")
        return JsonResponse({"error": "The ReFrame results database is unavailable."}, status=503)
