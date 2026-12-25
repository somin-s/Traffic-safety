"""Offline checks. Requires PyYAML, Docker Compose CLI and kubectl. No server calls."""
import json
import re
import subprocess
import sys
from pathlib import Path
import yaml
import observer_checks

def run(*args):
    return subprocess.check_output(args, encoding="utf8")

if not __debug__:
    raise SystemExit("Enable Python assertions")
release = "--release" in sys.argv
ports = dict(web=3000, rainfall=4001, traffic=4002, gis=4003, mcp=4004)
compose = json.loads(run("docker","compose","config","--format","json"))["services"]
assert compose.keys() == ports.keys()
objects = list(yaml.safe_load_all(run("kubectl","kustomize","ops/aks")))
assert len(objects)==20
observer_checks.check(list(yaml.safe_load_all(run("kubectl","kustomize","ops/monitoring"))), objects)
assert all(o["metadata"]["namespace"]=="sitewatch-demo" for o in objects)
for name, port in ports.items():
    service = compose[name]
    file = Path(service["build"]["dockerfile"])
    assert file == Path("ops", name+".Dockerfile")
    assert f"EXPOSE {port}" in file.read_text()
    assert service["read_only"] and service["volumes"][0]["read_only"]
    assert bool(service.get("ports")) == (name=="web")
    if name=="web":
        assert service["ports"][0]["host_ip"]=="127.0.0.1"
    items = {x["kind"]:x for x in objects if x["metadata"]["name"]==name}
    assert len(items)==4
    assert items["Service"]["spec"]["ports"][0]["port"]==port
    assert items["HorizontalPodAutoscaler"]["spec"]["scaleTargetRef"]["name"]==name
    assert not items["ServiceAccount"]["automountServiceAccountToken"]
    pod=items["Deployment"]["spec"]["template"]["spec"]
    assert pod["serviceAccountName"]==name
    c=pod["containers"][0]
    assert c["ports"][0]["containerPort"]==port
    assert c["readinessProbe"]["httpGet"]["path"]=="/health"
    assert c["resources"]["limits"]["cpu"]
    assert {x["name"]:x["value"] for x in c.get("env",[])}==service.get("environment",{})
    assert re.fullmatch(r"[a-z0-9.-]+/sitewatch/"+name+r"@sha256:[a-f0-9]{64}",c["image"])
    if release:
        assert ".invalid" not in c["image"] and not c["image"].endswith("0"*64),name
project,app = list(yaml.safe_load_all(Path("ops/argo.yaml").read_text()))
spec=app["spec"]
assert spec["source"]["path"] == "ops/aks"
assert project["metadata"]["name"]==spec["project"]
assert project["spec"]["destinations"]==[spec["destination"]]
assert spec["destination"]["namespace"]=="sitewatch-demo"
assert project["spec"]["sourceRepos"]==[spec["source"]["repoURL"]]
assert not project["spec"]["clusterResourceWhitelist"]
assert spec["syncPolicy"] == {"syncOptions": ["FailOnSharedResource=true"]}
if release:
    assert ".invalid" not in str(spec)
    assert re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]+)?",spec["destination"]["server"])
    assert re.fullmatch(r"https://[a-zA-Z0-9.-]+/[a-zA-Z0-9._/-]+",spec["source"]["repoURL"])
    assert re.fullmatch("[a-f0-9]{40}",spec["source"]["targetRevision"])
workflow=yaml.safe_load(Path(".github/workflows/sitewatch.yml").read_text())
assert workflow["jobs"]["package"]["needs"]=="verify"
assert workflow["permissions"]=={"contents":"read"}
assert "refs/heads/main" in workflow["jobs"]["package"]["if"]
assert "ENABLE_ACR" in workflow["jobs"]["package"]["if"]
assert workflow["jobs"]["package"]["environment"]=="sitewatch-build"
print("PASS five Compose services, 20 rendered resources, Argo scope and workflow structure", "release format only" if release else "template mode")
