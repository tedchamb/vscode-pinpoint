#!/usr/bin/env bash
set -euo pipefail

# Prints the version to release, or nothing if nothing that ships has changed since the
# last release. Comparing with the release, not the last push, means a build that failed
# or never ran is picked up by the next one.
#
# New files count by default. The VSIX contains no npm packages, so the lockfile doesn't.
inputs=(. ':!*.md' ':!images/icon.svg' ':!src/test' ':!scripts' ':!package-lock.json'
  ':!.github' ':!.vscode' ':!.gitignore')

# Start from HEAD^ so that re-running a released build gives the same version again.
tag=$(git describe --tags --first-parent --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' --exclude '*-*' HEAD^)
if [[ ! $tag =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "Expected a stable Pinpoint version tag, got $tag" >&2
  exit 1
fi
prefix="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
patch=${BASH_REMATCH[3]}

# Count mainline changes, not individual commits on a merged branch. Two merges that
# finish CI out of order must not both choose the same patch.
count=$(git rev-list --count --first-parent "$tag..HEAD" -- "${inputs[@]}")
if ((count > 0)); then
  echo "$prefix.$((patch + count))"
fi
