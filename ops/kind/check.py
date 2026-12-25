"""Offline contract tests. No Git, registry, cluster or Azure credentials."""
from pathlib import Path
import yaml
from render import APPS, KINDS, render

if not __debug__:
    raise SystemExit("Run without -O")

workflow = yaml.safe_load(Path(".github/workflows/sitewatch.yml").read_text())
jobs = workflow["jobs"]
images = jobs["kind-images"]
delivery = jobs["kind-manifest"]
assert images["needs"] == "verify" and delivery["needs"] == ["verify", "kind-images"]
assert images["permissions"] == {"contents": "read", "packages": "write"}
assert delivery["permissions"] == {"contents": "write"}
assert workflow["on"]["push"]["branches"] == ["main"]
for job in (images, delivery):
    assert "refs/heads/main" in job["if"] and "github.repository == 'somin-s/Traffic-safety' && (vars.ENABLE_KIND_GITOPS == '' || vars.ENABLE_KIND_GITOPS == 'true')" in job["if"]
    assert job["environment"].startswith("sitewatch-kind-")
assert "ops/kind/check.py" in str(jobs["verify"])
project, app = yaml.safe_load_all(Path("ops/kind/argo.yaml").read_text())
p, a = project["spec"], app["spec"]
assert project["metadata"]["name"] == a["project"] == app["metadata"]["name"] == "sitewatch-kind"
assert project["metadata"]["namespace"] == app["metadata"]["namespace"] == "argocd"
assert a["source"]["repoURL"] == "https://github.com/somin-s/Traffic-safety.git"
assert p["sourceRepos"] == [a["source"]["repoURL"]] and "*" not in str(p)
assert p["destinations"] == [a["destination"]]
assert a["destination"] == {"namespace": "sitewatch-demo", "server": "https://kubernetes.default.svc"}
assert p["clusterResourceWhitelist"] == []
assert {x["kind"] for x in p["namespaceResourceWhitelist"]} == KINDS
assert a["syncPolicy"] == {"syncOptions": ["FailOnSharedResource=true"]}
assert a["source"]["targetRevision"] == "sitewatch-kind" and a["source"]["path"] == "demo"
assert a["source"]["directory"] == {"include": "sitewatch.yaml"}
digests = {name: "sha256:" + str(i) * 64 for i, name in enumerate(APPS, 1)}
repo = "example/sitewatch"
raw = render(repo, digests)
assert ".invalid" not in raw
objects = list(yaml.safe_load_all(raw))
assert len(objects) == 15
for obj in objects:
    assert obj["metadata"]["namespace"] == "sitewatch-demo"
    name = obj["metadata"]["name"]
    if obj["kind"] == "Deployment":
        pod = obj["spec"]["template"]["spec"]
        assert obj["spec"]["replicas"] == 1 and not pod["automountServiceAccountToken"]
        env = {e["name"]: e for e in pod["containers"][0].get("env", [])}
        if name in ("gis", "traffic", "rainfall"):
            assert env["PGUSER"]["value"] == "sw_" + name
            assert env["PGPASSWORD"]["valueFrom"]["secretKeyRef"] == {
                "name": "sitewatch-db-" + name, "key": "password"}
            assert env["PGHOST"]["value"] == "postgis.sitewatch.svc.cluster.local"
        else:
            assert not any(k.startswith("PG") for k in env)
        assert pod["imagePullSecrets"] == [{"name": "sitewatch-ghcr"}]
        assert pod["containers"][0]["image"] == f"ghcr.io/{repo}-{name}@{digests[name]}"
    if obj["kind"] == "Service":
        assert obj["spec"].get("type", "ClusterIP") == "ClusterIP"
for owner, data in [(repo, {}), (repo, dict(digests, web="latest")),
                    (repo, dict(digests, gis="sha256:" + "0"*64)),
                    ("bad/repo/path", digests)]:
    try:
        render(owner, data)
    except ValueError:
        continue
    raise AssertionError("Unexpected release input accepted")
print("PASS kind gates, Argo scope, 15 resources, 5 immutable images and 4 negative tests")
