"""Aggregate Slurm software usage by U-M executive area."""
import logging
import os
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import requests
from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.http import require_GET
from elasticsearch import ElasticsearchException

from .software_usage import USAGE_PERIOD_ERROR, load_usage, usage_period

logger = logging.getLogger(__name__)
GATEWAY = "https://gw.api.it.umich.edu/um"
UNIQNAME = re.compile(r"[a-zA-Z][a-zA-Z0-9_-]{0,31}")
WORKERS = 8


def executive_areas(payload):
    areas = set()
    pending = [payload]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            for field, item in value.items():
                if field.upper() == "EXECUTIVE_AREA" and isinstance(item, str) and item.strip():
                    areas.add(" ".join(item.split()))
                elif isinstance(item, (list, dict)):
                    pending.append(item)
        elif isinstance(value, list):
            pending.extend(value)
    return tuple(sorted(areas))


def access_token(key, secret, scope):
    cache_key = f"reframe-um-token:{key}:{scope}"
    token = cache.get(cache_key)
    if token:
        return token
    reply = requests.post(
        f"{GATEWAY}/oauth2/token",
        data={"grant_type": "client_credentials", "client_id": key,
              "client_secret": secret, "scope": scope},
        timeout=(3, 8),
    )
    reply.raise_for_status()
    payload = reply.json()
    token = payload["access_token"]
    if not isinstance(token, str) or not token:
        raise ValueError("U-M gateway returned an invalid token")
    cache.set(cache_key, token, max(0, int(payload.get("expires_in", 3600)) - 60))
    return token


def fetch_areas(uniqname, token):
    reply = requests.get(
        f"{GATEWAY}/UMRelationship/{quote(uniqname, safe='')}",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        timeout=(3, 8),
    )
    if reply.status_code in (204, 404):
        return ()
    reply.raise_for_status()
    return executive_areas(reply.json())


def get_affiliations(uniqnames, key, secret, scope):
    areas = {}
    uncached = []
    for uniqname in uniqnames:
        if not UNIQNAME.fullmatch(uniqname):
            continue
        cache_key = f"reframe-um-areas:{key}:{scope}:{uniqname}"
        stored = cache.get(cache_key)
        if stored is None:
            uncached.append((uniqname, cache_key))
        else:
            areas[uniqname] = stored
    if not uncached:
        return areas, 0

    token = access_token(key, secret, scope)

    def lookup(entry):
        uniqname, cache_key = entry
        try:
            stored = fetch_areas(uniqname, token)
        except requests.HTTPError as error:
            return uniqname, None, error.response.status_code in (401, 403, 429)
        except (requests.RequestException, ValueError):
            return uniqname, None, False
        cache.set(cache_key, stored, 86400 if stored else 3600)
        return uniqname, stored, False

    failed = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as workers:
        for start in range(0, len(uncached), WORKERS):
            stop_requests = False
            for uniqname, stored, stop in workers.map(lookup, uncached[start:start + WORKERS]):
                stop_requests |= stop
                if stored is None:
                    failed += 1
                else:
                    areas[uniqname] = stored
            if stop_requests:
                failed += max(0, len(uncached) - start - WORKERS)
                break
    return areas, failed


def summarize_schools(points, affiliations):
    totals = defaultdict(lambda: {"users": 0, "jobs": 0, "moduleSum": 0})
    matched = 0
    for point in points:
        areas = affiliations.get(point["uniqname"], ())
        matched += bool(areas)
        for area in areas:
            group = totals[area]
            group["users"] += 1
            group["jobs"] += point["jobs"]
            group["moduleSum"] += point["distinctModules"]
    schools = [
        {"name": name, "users": group["users"], "jobs": group["jobs"],
         "averageModules": round(group["moduleSum"] / group["users"], 2)}
        for name, group in totals.items()
    ]
    return sorted(schools, key=lambda group: (-group["users"], group["name"])), matched


@require_GET
def get_school_usage(request):
    period = usage_period(request)
    if period is None:
        return JsonResponse({"error": USAGE_PERIOD_ERROR}, status=400)
    key = os.getenv("MCOMM_KEY")
    secret = os.getenv("MCOMM_SECRET")
    if not key or not secret:
        return JsonResponse({"error": "School usage is unavailable because U-M credentials are missing."}, status=503)
    scope = os.getenv("MCOMM_SCOPE") or "umrelationship"
    try:
        usage = load_usage(period)
        points = usage["uniqnames"]
        affiliations, failed = get_affiliations([row["uniqname"] for row in points], key, secret, scope)
    except (requests.RequestException, ElasticsearchException, OSError, ValueError, KeyError) as error:
        logger.warning("Could not load school usage: %s", type(error).__name__)
        return JsonResponse({"error": "Could not load school usage from U-M."}, status=503)
    if failed and not affiliations:
        return JsonResponse({"error": "U-M executive-area lookups are unavailable."}, status=503)
    schools, matched = summarize_schools(points, affiliations)
    return JsonResponse({
        "schools": schools, "matchedUsers": matched, "sampledUsers": len(points),
        "failedLookups": failed, "limited": usage["limited"],
    })
