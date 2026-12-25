"""Render a standalone, digest-pinned demo from the five application manifests."""
import json
import os
import re
import subprocess
import sys

import yaml

APPS = ("web", "rainfall", "traffic", "gis", "mcp")
KINDS = {"ServiceAccount", "Service", "Deployment"}


def render(repository, digests):
    if not re.fullmatch(r"[a-z0-9-]+/[a-z0-9][a-z0-9._-]*", repository):
        raise ValueError("Expected lowercase owner/repository")
    if not isinstance(digests, dict) or set(digests) != set(APPS):
        raise ValueError("Exactly five digests are required")
    raw = subprocess.check_output(["kubectl", "kustomize", "ops/aks"], text=True)
    result = []
    for obj in yaml.safe_load_all(raw):
        kind = obj["kind"]
        meta = obj["metadata"]
        name = meta["name"]
        if name not in APPS or meta.get("namespace") != "sitewatch-demo":
            raise ValueError("Unexpected destination or component")
        if kind == "HorizontalPodAutoscaler":
            continue
        if kind not in KINDS:
            raise ValueError("Unexpected resource type")
        if kind == "Deployment":
            digest = digests[name]
            if not re.fullmatch("sha256:[0-9a-f]{64}", digest) or digest.endswith("0" * 64):
                raise ValueError("Invalid digest for " + name)
            obj["spec"]["replicas"] = 1
            pod = obj["spec"]["template"]["spec"]
            container, = pod["containers"]
            if container["name"] != name or pod.get("initContainers"):
                raise ValueError("Unexpected container")
            container["image"] = f"ghcr.io/{repository}-{name}@{digest}"
            if name in ("rainfall", "traffic", "gis"):
                env = container.setdefault("env", [])
                env.extend([
                    {"name": "PGHOST", "value": "postgis.sitewatch.svc.cluster.local"},
                    {"name": "PGPORT", "value": "5432"},
                    {"name": "PGDATABASE", "value": "sitewatch"},
                    {"name": "PGUSER", "value": "sw_" + name},
                    {"name": "PGPASSWORD", "valueFrom": {"secretKeyRef": {
                        "name": "sitewatch-db-" + name, "key": "password"}}}
                ])
            pod["imagePullSecrets"] = [{"name": "sitewatch-ghcr"}]
        result.append(obj)
    expected = {(kind, name) for kind in KINDS for name in APPS}
    if len(result) != 15 or {(o["kind"], o["metadata"]["name"]) for o in result} != expected:
        raise ValueError("Incomplete resource set")
    return yaml.safe_dump_all(result, sort_keys=False)


if __name__ == "__main__":
    sys.stdout.write(render(os.environ["GITHUB_REPOSITORY"].lower(), json.loads(os.environ["DIGESTS"])))
