#!/usr/bin/env bash
set -euo pipefail
cd ops/monitoring
# Use the same versions as the rendered deployments.
image() { awk '/^ +image:/ {print $2}' "$1.yaml"; }
opts=(--rm --network none -v "$PWD:/config:ro")
docker run "${opts[@]}" --entrypoint /bin/promtool "$(image prometheus)" check config --syntax-only /config/prometheus.yml
docker run "${opts[@]}" "$(image loki)" -config.file=/config/loki.yml -verify-config=true
docker run "${opts[@]}" "$(image alloy)" validate /config/config.alloy
