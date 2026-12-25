"""Check rendered config wiring with no Kubernetes connection."""
from pathlib import Path
import yaml


def check(objects, workloads):
    assert len(objects) == 15
    assert all(o["metadata"]["namespace"] == "sitewatch-demo" for o in objects)
    resources = {(o["kind"], o["metadata"]["name"]): o for o in objects}
    for name in ("prometheus", "loki", "alloy"):
        pod = resources["Deployment", name]["spec"]["template"]["spec"]
        config = resources["ConfigMap", pod["volumes"][0]["configMap"]["name"]]
        filename, content = list(config["data"].items())[0]
        assert Path("ops/monitoring", filename).read_text().strip() == content.strip()
        assert "/config/" + filename in " ".join(pod["containers"][0]["args"])
        if name == "loki":
            assert not pod["automountServiceAccountToken"]
            assert yaml.safe_load(content)["schema_config"]["configs"][0]["schema"] == "v13"
            continue
        assert pod["serviceAccountName"] == name
        assert resources["RoleBinding", name]["subjects"][0]["name"] == name
        rules = resources["Role", name]["rules"]
        assert [r["resources"] for r in rules] == ([["pods"], ["pods/log"]] if name == "alloy" else [["pods"]])
        assert all(set(r["verbs"]) <= {"get", "list", "watch"} for r in rules)
        if name == "prometheus":
            job = yaml.safe_load(content)["scrape_configs"][0]
            assert job["kubernetes_sd_configs"][0]["namespaces"]["names"] == ["sitewatch-demo"]
            assert job["relabel_configs"][1]["regex"] == "rainfall|traffic|gis|mcp"
        else:
            assert 'names = ["sitewatch-demo"]' in content and 'http://loki:3100/loki/api/v1/push' in content
            assert 'regex = "rainfall|traffic|gis|mcp"' in content
    for obj in workloads:
        if obj["kind"] != "Deployment" or obj["metadata"]["name"] == "web":
            continue
        template = obj["spec"]["template"]
        assert template["metadata"]["annotations"]["prometheus.io/scrape"] == "true"
        assert template["spec"]["containers"][0]["ports"][0]["name"] == "http"
    assert resources["NetworkPolicy", "protect-observers"]["spec"]["ingress"][0]["ports"][0]["port"] == 3100
    print("PASS 15 monitoring resources, namespace, labels, bindings and config mounts")
