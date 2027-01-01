"""Summarize static module requests from Elasticsearch Slurm accounting records."""
import logging
import os
import re
import shlex
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta, timezone
from itertools import islice
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.http import require_GET
from elasticsearch import Elasticsearch, ElasticsearchException
from elasticsearch.helpers import scan

from .spack_updates import add_spack_updates

logger = logging.getLogger(__name__)
SCRIPT_FIELDS = ("job_script", "script", "command", "command_line")
JOB_FIELDS = ("cluster", "jobid", "@submit", "array_job_id", "array_task_id", "het_job_id", "het_job_offset")
MODULE_NAME = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.+/-]*")
COMPILERS = {
    "aocc", "arm-compiler", "armclang", "cce", "clang", "craype", "gcc", "gcccore",
    "gnu", "gfortran", "hipcc", "icc", "icx", "ifort", "ifx", "intel",
    "intel-compilers", "intel-oneapi-compilers", "llvm", "nvidia-hpc-sdk",
    "nvhpc", "nvhpc-nompi", "oneapi", "pgi", "xl", "xlc",
}
SHELL_SEPARATORS = frozenset(";&|()")
ML_SUBCOMMANDS = {
    "avail", "depchk", "help", "is-avail", "is-loaded", "keyword", "list", "overview",
    "purge", "refresh", "reset", "restore", "save", "show", "spider", "swap",
    "savelist", "tablelist", "try-load", "unload", "update", "use", "whatis", "unuse",
}
MAX_RECORDS = 5000
DAILY_LIMIT = 1000
TIMELINE_DAYS = 14
USAGE_ZONE = ZoneInfo("America/Detroit")


def requested_modules(script):
    """Recognize literal module load/add and Lmod ml requests without evaluating shell code."""
    modules = set()
    for line in re.sub(r"\\\r?\n", " ", script).splitlines():
        lexer = shlex.shlex(line, posix=True, punctuation_chars=";&|()<>")
        lexer.whitespace_split = True
        try:
            tokens = list(lexer)
        except ValueError:
            continue
        command = []
        redirected = False
        for token in [*tokens, ";"]:
            if token and set(token) <= SHELL_SEPARATORS:
                if command[:1] in (["then"], ["do"], ["else"]):
                    command = command[1:]
                if command[:2] in (["module", "load"], ["module", "add"], ["ml", "load"], ["ml", "add"]):
                    names = command[2:]
                elif len(command) > 1 and command[0] == "ml" and command[1] not in ML_SUBCOMMANDS:
                    names = command[1:]
                else:
                    names = []
                # shlex splits a redirect like 2>&1 into a numeric token and an operator.
                modules.update(name for name in names if MODULE_NAME.fullmatch(name) and not name.isdecimal())
                command = []
                redirected = False
            elif "<" in token or ">" in token:
                redirected = True
            elif not redirected:
                command.append(token)
    return modules


def summarize(hits):
    jobs = {}
    usernames = {}
    for hit in hits:
        record = hit["_source"]
        cluster = record.get("cluster") or hit["_index"]
        identity = (cluster, *(record.get(field) for field in JOB_FIELDS[1:]))
        if not record.get("jobid") or not record.get("@submit"):
            identity = (hit["_index"], hit["_id"])
        modules = jobs.setdefault(identity, set())
        username = record.get("username")
        if isinstance(username, str) and username.strip():
            usernames.setdefault(identity, username.strip())
        # Prefer the stored script. Command fields are fallbacks for records without it.
        script = next((record[field] for field in SCRIPT_FIELDS
                       if isinstance(record.get(field), str) and record[field].strip()), "")
        modules.update(requested_modules(script))

    user_jobs = Counter()
    user_modules = defaultdict(set)
    for identity, username in usernames.items():
        user_jobs[username] += 1
        user_modules[username].update(jobs[identity])

    module_counts = Counter(module for modules in jobs.values() for module in modules)
    compiler_counts = {
        module: count for module, count in module_counts.items()
        if module.split("/", 1)[0].lower() in COMPILERS
    }

    def rank(counts):
        return [{"name": name, "jobs": count} for name, count in
                sorted(counts.items(), key=lambda item: (-item[1], item[0].casefold(), item[0]))[:12]]

    return {
        "jobsScanned": len(jobs),
        "moduleLoads": sum(module_counts.values()),
        "uniqnames": [
            {"uniqname": username, "jobs": user_jobs[username], "distinctModules": len(user_modules[username])}
            for username in sorted(user_jobs)
        ],
        "jobsWithLoads": sum(bool(modules) for modules in jobs.values()),
        "modules": rank(module_counts),
        "compilers": rank(compiler_counts),
    }


def calendar_bounds(first, last):
    return (datetime.combine(first, time.min, USAGE_ZONE),
            datetime.combine(last + timedelta(days=1), time.min, USAGE_ZONE))


def fetch_usage(days, *, limit=None):
    limit = MAX_RECORDS if limit is None else limit
    url = os.getenv("ES_URL") or os.getenv("LICENSE_ES_URL") or "https://es.arc-ts.umich.edu"
    api_key = os.getenv("ES_API_KEY") or os.getenv("LICENSE_ES_API_KEY")
    options = {"headers": {"accept": "application/vnd.elasticsearch+json; compatible-with=7",
                           "content-type": "application/vnd.elasticsearch+json; compatible-with=7"}}
    if api_key:
        options["api_key"] = api_key
    elif os.getenv("ES_USERNAME"):
        options["http_auth"] = (os.environ["ES_USERNAME"], os.getenv("ES_PASSWORD", ""))
    end = datetime.now(timezone.utc)
    if isinstance(days, tuple):
        start, end = calendar_bounds(*days)
    else:
        start = end - timedelta(days=days)
    query = {
        "_source": [*SCRIPT_FIELDS, *JOB_FIELDS, "username"],
        "sort": [{"@end": "desc"}],
        "query": {"bool": {
            "filter": [{"range": {"@end": {"gte": start.isoformat(), "lt": end.isoformat()}}}],
            "should": [{"exists": {"field": field}} for field in SCRIPT_FIELDS],
            "minimum_should_match": 1,
        }},
    }
    client = Elasticsearch(url, timeout=15, **options)
    records = scan(client, index=os.getenv("ES_INDICES", "slurm,slurm_greatlakes,slurm_lighthouse"),
                   query=query, size=500, preserve_order=True, allow_partial_search_results=False)
    try:
        hits = list(islice(records, limit + 1))
        return {
            **summarize(hits[:limit]),
            "limited": len(hits) > limit,
            "start": start.isoformat(),
            "end": end.isoformat(),
        }
    finally:
        try:
            records.close()
        finally:
            client.close()


def usage_period(request):
    if "start" in request.GET or "end" in request.GET:
        try:
            start = date.fromisoformat(request.GET.get("start", ""))
            end = date.fromisoformat(request.GET.get("end", ""))
        except ValueError:
            return None
        if 0 <= (end - start).days < 30 and end <= datetime.now(USAGE_ZONE).date():
            return start, end
        return None
    period = request.GET.get("days", "7")
    return int(period) if period in {"1", "7", "30"} else None


USAGE_PERIOD_ERROR = "Use days=1, 7, or 30, or an inclusive start/end range of up to 30 calendar days."


def load_usage(days):
    key = ":".join(day.isoformat() for day in days) if isinstance(days, tuple) else str(days)
    return cache.get_or_set(f"reframe-software-usage:v4:{key}", lambda: fetch_usage(days), 300)


def daily_activity(day):
    def load():
        data = fetch_usage((day, day), limit=DAILY_LIMIT)
        return {"date": day.isoformat(), "loads": data["moduleLoads"], "limited": data["limited"]}

    ttl = 300 if day == datetime.now(USAGE_ZONE).date() else 3600
    return cache.get_or_set(f"reframe-daily-module-loads:v2:{day}", load, ttl)


@require_GET
def get_module_activity(request):
    today = datetime.now(USAGE_ZONE).date()
    days = [today - timedelta(days=offset) for offset in reversed(range(TIMELINE_DAYS))]
    try:
        with ThreadPoolExecutor(max_workers=4) as worker:
            activity = list(worker.map(daily_activity, days))
    except (ElasticsearchException, OSError, ValueError):
        logger.exception("Could not query daily Slurm module loads")
        return JsonResponse({"error": "Daily module activity is unavailable."}, status=503)
    return JsonResponse({"activity": activity, "perDayLimit": DAILY_LIMIT})


@require_GET
def get_software_usage(request):
    period = usage_period(request)
    if period is None:
        return JsonResponse({"error": USAGE_PERIOD_ERROR}, status=400)
    try:
        payload = load_usage(period)
    except (ElasticsearchException, OSError, ValueError):
        logger.exception("Could not query Slurm software usage")
        return JsonResponse({"error": "Slurm software usage is unavailable."}, status=503)
    return JsonResponse(add_spack_updates(payload))
