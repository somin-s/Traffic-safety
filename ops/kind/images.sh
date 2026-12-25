#!/usr/bin/env bash
set -euo pipefail
: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}" "${GITHUB_OUTPUT:?}" "${RUNNER_TEMP:?}"
prefix="ghcr.io/${GITHUB_REPOSITORY,,}"
digests='{}'
for app in web rainfall traffic gis mcp; do
  metadata="$RUNNER_TEMP/$app.json"
  docker buildx build --platform linux/amd64 --push --metadata-file "$metadata" \
    --label "org.opencontainers.image.source=https://github.com/$GITHUB_REPOSITORY" \
    --label "org.opencontainers.image.revision=$GITHUB_SHA" \
    --tag "$prefix-$app:$GITHUB_SHA" --file "ops/$app.Dockerfile" .
  digest=$(jq -er '."containerimage.digest"' "$metadata")
  [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]]
  digests=$(jq -c --arg app "$app" --arg digest "$digest" '.[$app]=$digest' <<< "$digests")
  echo "- $prefix-$app@$digest" >> "$GITHUB_STEP_SUMMARY"
done
echo "digests=$digests" >> "$GITHUB_OUTPUT"
