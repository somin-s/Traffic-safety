#!/usr/bin/env bash
set -euo pipefail
: "${REGISTRY:?}" "${BEFORE:?}" "${GITHUB_SHA:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_RUN_ATTEMPT:?}" "${GITHUB_STEP_SUMMARY:?}"
[[ "$REGISTRY" =~ ^[a-zA-Z0-9]{5,50}$ ]]
changed='M01/'
if git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
  changed=$(git diff --no-renames --name-only "$BEFORE" "$GITHUB_SHA")
fi
for component in web rainfall traffic gis mcp; do
  pattern="^(M01/|\.dockerignore$|ops/$component\.Dockerfile$)"
  if [[ "$component" = web ]]; then
    pattern="$pattern|^web/"
  else
    pattern="$pattern|^services/($component/|[^/]+$)"
  fi
  grep -Eq "$pattern" <<< "$changed" || continue
  tag="sitewatch/$component:$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  context=$(mktemp -d)
  mkdir -p "$context/ops"
  cp .dockerignore "$context/"
  cp "ops/$component.Dockerfile" "$context/ops/"
  cp -r M01 "$context/"
  if [[ "$component" = web ]]; then
    cp -r web "$context/"
  else
    mkdir "$context/services"
    cp -r services/*.mjs "services/$component" "$context/services/"
  fi
  (cd "$context" && az acr build -r "$REGISTRY" -t "$tag" -f "ops/$component.Dockerfile" .)
  digest=$(az acr manifest show-metadata -r "$REGISTRY" -n "$tag" --query digest -o tsv)
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
  echo "- $REGISTRY $tag @$digest" >> "$GITHUB_STEP_SUMMARY"
done
