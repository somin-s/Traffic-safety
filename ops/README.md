# Sitewatch demo delivery | TS-12 to TS-15

See [the learning lab](../infrastructure/README.md) for installation, validation, queries and cleanup. Run from the repository root. These are local fixtures for KP01, 12 March 2026 NZDT. No sensors, database credentials or Foundry connection are required. The assistant uses local MCP tools. The cloud templates intentionally contain invalid destinations and zero digests.

## Run without Docker

Use Node 22.12+ and Python 3.9+ with assertions. Use npm.cmd on Windows if PowerShell restricts npm scripts.

```sh
python M01/verify.py
npm ci --prefix web
npm run check --prefix web
npm run build --prefix web
node ops/demo.mjs
```

The test owns loopback ports 5320–5324 for its child processes. Start with these ports free. It checks the dashboard HTTP response, direct API, parcel, assistant and R10 citation. It sends 40 reads in groups of eight, stops only its own MCP process, expects assistant HTTP 503 and unchanged direct reads, then restores MCP. A separate denied site query should produce HTTP 403, a matching JSON log ID and an increased traffic error counter. Child processes exit after testing. This does not exercise a browser or measure cloud capacity.

## Compose alternative

Requires a Linux container engine. Check that the sitewatch-local Compose project name is unused first. Set SITEWATCH_PORT to override the default 5300 in the same shell for all commands. Only web is published on loopback. Service names resolve on the private Compose network. Fixtures are mounted read only.

```sh
docker compose config -q
docker compose up --build --wait
node ops/demo.mjs online
docker compose ps
docker compose stop mcp
node ops/demo.mjs degraded
docker compose up --wait --no-deps mcp
node ops/demo.mjs online
docker compose ps
```

Restore MCP even if the degraded check fails. Compare the other four container IDs and start times. At http://127.0.0.1:5300 select both gates and 10:00–11:00. Confirm 6 mm, 6 entries and 8 exits. Ask about the wettest hour. Repeat with MCP stopped and confirm the dashboard still reads directly. Stop this isolated project with `docker compose stop` when finished.

## Build and approval controls

- Require protected main, reviewed changes and passing verify checks. Pull requests have read access only. The integration job rebuilds all five images on an ephemeral runner. Main pushes submit affected components to ACR when enabled. A protected main workflow dispatch requests a full rebuild. Shared service code affects all four backends. Fixture changes affect all five.
- Leave ENABLE_ACR unset until budget and registry approval. Protect the sitewatch-build environment with reviewers and main-only access. Bind its GitHub OIDC subject to a dedicated Azure identity scoped to queue builds and read image metadata on that registry. Configure AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID and ACR_NAME as variables. Give the ACR task identity only required repository write access. Never grant the workflow cluster access. Record the Actions run, commit, ACR run from the build output and immutable digest. No release is automatic.
- For AKS, confirm budget, subscription, cluster and proposed sitewatch-demo namespace first. A platform administrator must provision the isolated namespace, an Argo connection restricted to this project and namespace and pull access for the AKS kubelet identity on the approved repositories. Each pod has a distinct service account with token mounting disabled. No cloud API privileges are needed for fixture mode. Keep PostGIS and Foundry external. Any future credentials require separate review and workload-specific Key Vault access. Never commit secret values.
- Replace each registry.invalid reference with the approved login server and recorded digest. Review all five references, including retained versions. Merge the manifest change only with owner approval. In a separate Argo configuration change replace both repository and cluster placeholders and pin targetRevision to that reviewed manifest commit. Verify the pinned tree matches the reviewed files. Restrict manual sync permission to the demo operator. Do not enable automated sync, automatic namespace creation or broad pruning.
- Run `python ops/validate.py` with PyYAML, kubectl and Compose installed. Add `--release` to reject placeholders. This checks structure only. Require cluster-side validation, verified tests, review and explicit owner approval for the exact build and target before any deployment. Inspect the Argo diff and sync only that revision. Require Synced and Healthy and verify each rollout, ready count, restart count and running image digest. Use an authorised loopback port forward to web service port 3000 for the online test. No public ingress is included.

## Observe, recover and retire

Use Azure Monitor for CPU, restarts and replica counts. Verify the metrics API is available for each independent CPU autoscaler (65% of requested CPU, one to three pods). Record counts before, during and after an approved `node ops/demo.mjs burst` against the port forward. A short burst may leave replicas unchanged. Report observed counts only.

Use the ops/monitoring Prometheus collector to scrape the four backend /metrics endpoints using pod annotations, with namespace and app labels. Forward JSON stdout to Loki with the same labels. Inspect error increases and mean request duration by service in the same time window as the test. Use the x-request-id response header to match request_id and ms in logs. Counters include health and metrics calls. Per-request latency comes from logs.

```promql
sum by (app) (rate(sitewatch_duration_seconds_sum{namespace="sitewatch-demo"}[5m]))
/ sum by (app) (rate(sitewatch_requests_total{namespace="sitewatch-demo"}[5m]))
```

```logql
{namespace="sitewatch-demo"} | json | request_id="REPLACE_WITH_OBSERVED_ID"
```

If readiness, totals or recovery fail, halt promotion. Preserve evidence and revert the manifest change in Git to the previously approved digests. Review and approve the recovery revision and target, pin Argo to that revision, sync manually and repeat rollout and sample checks. Database changes require their own recovery plan.

For retirement, obtain removal approval, inventory only this application's resources, stop sync, remove the application with controlled cascading cleanup and verify its deployments, autoscalers, services and service accounts are gone. Remove only dedicated grants and monitoring configuration. Retain shared infrastructure, data and prior images unless separately approved.

Record UTC time, source commit, build runs, image digests, manifest revision, target, owner approval, Argo health, restarts, CPU and replicas, sample totals, chat outage and recovery, request ID, log timing, metric window and recovery revision together.
