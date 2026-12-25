#!/usr/bin/env bash
# GitHub-hosted runner only. Never check out or execute the delivery branch.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REF:-} == refs/heads/main ]]
[[ ${GITHUB_SHA:?} =~ ^[a-f0-9]{40}$ && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
branch=sitewatch-kind
target="refs/heads/$branch"
refs=$(git ls-remote --heads origin refs/heads/main "$target")
head=$(awk '$2=="refs/heads/main" {print $1}' <<< "$refs")
[[ $head == "$GITHUB_SHA" ]] || { echo 'main changed, refusing stale promotion'; exit 1; }
previous=$(awk -v ref="$target" '$2==ref {print $1}' <<< "$refs")
parents=()
if [[ -n $previous ]]; then
  git fetch --no-tags origin "$target"
  [[ $(git rev-parse FETCH_HEAD) == "$previous" ]]
  [[ $(git ls-tree -r --name-only "$previous") == demo/sitewatch.yaml ]] || {
    echo 'Unexpected delivery branch contents'; exit 1;
  }
  parents=(-p "$previous")
fi
manifest="$RUNNER_TEMP/sitewatch.yaml"
python3 ops/kind/render.py > "$manifest"
export GIT_INDEX_FILE="$RUNNER_TEMP/sitewatch-index"
git read-tree --empty
git update-index --add --cacheinfo "100644,$(git hash-object -w "$manifest"),demo/sitewatch.yaml"
tree=$(git write-tree)
candidate=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "${parents[@]}" -m "Sitewatch kind from $GITHUB_SHA" \
  -m 'Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>')
[[ $(git ls-remote --heads origin refs/heads/main | cut -f1) == "$GITHUB_SHA" ]]
git push origin "$candidate:$target"
echo "Manual sync candidate: $candidate from $GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
