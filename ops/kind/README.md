# Local Sitewatch delivery

GitHub Actions publishes a candidate. Argo CD inside kind-sitewatch reads Git. The runner needs no kubeconfig, inbound tunnel, Azure account or cluster token. This path runs the five fixture services on Linux amd64, one replica each, with no HPA, database, Foundry activation or monitoring installation. The existing AKS manifests and Argo template stay separate.

## Offline checks from repository root

Use Python 3.9+ with PyYAML, kubectl with Kustomize, Docker Compose CLI and Bash. No running engine is required here.

```bash
python -B ops/validate.py
python -B ops/kind/check.py
bash -n ops/kind/images.sh
bash -n ops/kind/promote.sh
```

These commands render synthetic digests and check structure. Do not run the two delivery scripts directly. CI also runs the Node tests and Docker Compose outage and recovery exercise. Images for publication are rebuilt from the verified source revision. Review and smoke-test the resulting digests before deployment.

## Integration checklist for the administrator

1. Protect main and require verify. Reserve a new branch named sitewatch-kind exclusively for generated files. Do not seed it from main. The first successful publication creates an independent history with only demo/sitewatch.yaml. Allow the repository workflow token to create and fast-forward this branch. Disallow force pushes, deletion and unrelated writers. Protect workflow and ops changes with review. The contents write permission is repository-wide, so branch protections matter.
2. Restrict environments sitewatch-kind-build and sitewatch-kind-delivery to main and require trusted reviewers. Allow packages write for the first job and contents write for the second. Confirm GHCR package access for this repository, visibility, Actions usage and package storage budget. Keep ENABLE_ACR unset for local-only delivery. Only somin-s/Traffic-safety publishes by default. Leave ENABLE_KIND_GITOPS unset or set it to true. Other repositories cannot publish through these jobs. Main pushes and manual dispatches on main run verify first. PRs cannot publish. A newer main revision blocks stale promotion. If a race or branch policy prevents publication, review the current main run and retry from main. Partial image uploads do not update Git.
3. GHCR names are ghcr.io/owner/repository-web, -traffic, -rainfall, -gis and -mcp in lowercase. The source SHA tag is for lookup. The generated manifest uses immutable SHA-256 digests. Keep earlier approved digests for recovery. The runner uses only its temporary GitHub token.
4. Argo reads https://github.com/somin-s/Traffic-safety.git publicly on branch sitewatch-kind at demo/sitewatch.yaml. If the repository becomes private, grant Argo read-only access with a repository-scoped GitHub App or equivalent. For private GHCR packages, separately provision a kubernetes.io/dockerconfigjson pull secret named sitewatch-ghcr in sitewatch-demo with package read access for all five images. Use an approved secret manager. Do not commit credentials or reuse a runner token. For public images the reference may cause a missing-secret warning if omitted.
5. Verify the actual Kubernetes context is kind-sitewatch, Argo is installed in argocd there, and the destination namespace sitewatch-demo is dedicated and empty. Have the administrator pre-create it. Stop on existing resources or ownership conflicts. The in-cluster server URL resolves to whichever cluster hosts Argo. Never install this template in another context. Limit sync rights to the designated operator and restrict edits and overrides to administrators. The project allows only Services, ServiceAccounts and Deployments in this namespace.
6. After approval of the connection, register the project and application from the reviewed template. Verify the generated branch exists and Argo resolves the delivery commit in the job summary. Review the full diff, source SHA and all five digests. Obtain explicit approval of the exact revision, digests and local target. Sync manually at that exact delivery SHA with pruning disabled. Stop if the revision changed. No automatic sync, namespace creation or deletion is configured.
7. Require Synced and Healthy. Compare running images with the approved manifests, accounting for platform digests of multi-platform indexes. Forward service web port 3000 to loopback 5300 and run node ops/demo.mjs online from the root. For rollback, review and approve a previous delivery SHA and manually sync that revision. The branch may still show OutOfSync until a reviewed recovery candidate is published. Set the repository variable ENABLE_KIND_GITOPS to false to pause future publications.

References: [GitHub package publication](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images), [Buildx metadata](https://docs.docker.com/reference/cli/docker/buildx/build/), [Argo projects](https://argo-cd.readthedocs.io/en/stable/user-guide/projects/), [Argo sync options](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/).

## PostgreSQL and application metrics on kind-sitewatch

Start with a populated sitewatch database and the sitewatch-demo namespace. Run python ops/kind/db-access.py once with local administrator access. The script creates independent read-only logins for rainfall, traffic and GIS. It skips complete pairs of existing roles and Secrets. Never publish their values. A missing Secret blocks rollout. The web and MCP pods have no database login. Without PGHOST, the local fixture tests continue to work.

With kube-prometheus-stack release monitor in monitoring, run kubectl --context kind-sitewatch apply -f ops/kind/podmonitor.yaml. The four HTTP services expose /metrics. Health and scrape requests are excluded from request counters. The error counter includes 4xx and 5xx. Use sum by (app) (rate(sitewatch_requests_total{namespace="sitewatch-demo"}[5m])) to see application requests per second. The web frontend is outside this monitor.
