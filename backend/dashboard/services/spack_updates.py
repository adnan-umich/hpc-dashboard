"""Find newer stable module versions in a configured Spack binary mirror."""
import gzip
import hashlib
import json
import logging
import os
import re

import requests
from django.core.cache import cache

logger = logging.getLogger(__name__)
DEFAULT_MIRROR = "https://binaries.spack.io/v2026.06.0"
INDEX_MEDIA_TYPE = re.compile(r"application/vnd\.spack\.db\.v(\d+)\+json")
STABLE_VERSION = re.compile(r"v?([0-9]+(?:\.[0-9]+)*)$")


def version_key(version):
    match = STABLE_VERSION.fullmatch(version)
    if not match:
        return ()
    parts = tuple(int(part) for part in match[1].split("."))
    while len(parts) > 1 and parts[-1] == 0:
        parts = parts[:-1]
    return parts


def read_index(mirror):
    with requests.Session() as client:
        manifest = client.get(f"{mirror}/v3/manifests/index/index.manifest.json", timeout=10)
        if manifest.status_code == 404:
            legacy = client.get(f"{mirror}/build_cache/index.json", timeout=15)
            legacy.raise_for_status()
            return legacy.json()
        manifest.raise_for_status()
        entries = [
            (int(match[1]), entry) for entry in manifest.json()["data"]
            if (match := INDEX_MEDIA_TYPE.fullmatch(entry.get("mediaType", "")))
        ]
        if not entries:
            raise ValueError("Spack index manifest has no database entry")
        entry = max(entries, key=lambda pair: pair[0])[1]
        digest = entry["checksum"]
        if entry["checksumAlgorithm"] != "sha256" or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ValueError("Invalid Spack index checksum")
        response = client.get(f"{mirror}/blobs/sha256/{digest[:2]}/{digest}", timeout=15)
        response.raise_for_status()
        data = response.content
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Spack index checksum mismatch")
        compression = entry["compression"]
        if compression == "gzip":
            data = gzip.decompress(data)
        elif compression != "none":
            raise ValueError("Unsupported Spack index compression")
        return json.loads(data)


def latest_versions(index):
    latest = {}
    for record in index["database"]["installs"].values():
        if record.get("installed") is False:
            continue
        spec = record["spec"]
        name, version = spec["name"].casefold(), spec["version"]
        key = version_key(version)
        if key and (name not in latest or key > version_key(latest[name])):
            latest[name] = version
    return latest


def add_spack_updates(payload):
    if os.getenv("REFRAME_SPACK_UPDATES", "").strip().lower() not in {"1", "true", "yes", "on"}:
        return payload
    candidates = {}
    for group in ("modules", "compilers"):
        for row in payload[group]:
            package, _, version = row["name"].partition("/")
            key = version_key(version)
            if key:
                candidates[row["name"]] = (package.casefold(), key)
    if not candidates:
        return payload

    mirror = (os.getenv("REFRAME_SPACK_MIRROR") or DEFAULT_MIRROR).rstrip("/")
    cache_key = "reframe-spack-versions:" + hashlib.sha256(mirror.encode()).hexdigest()
    latest = cache.get(cache_key)
    if latest is None:
        try:
            latest = latest_versions(read_index(mirror))
        except (requests.RequestException, OSError, ValueError, KeyError, TypeError, AttributeError, EOFError):
            logger.warning("Could not read the Spack mirror index for ReFrame", exc_info=True)
            cache.set(cache_key, {}, 60)
            return payload
        cache.set(cache_key, latest, 3600)

    updates = {
        name: latest[package] for name, (package, key) in candidates.items()
        if package in latest and version_key(latest[package]) > key
    }
    return {
        **payload,
        **{
            group: [
                {**row, "updateVersion": updates[row["name"]]} if row["name"] in updates else row
                for row in payload[group]
            ]
            for group in ("modules", "compilers")
        },
    }
