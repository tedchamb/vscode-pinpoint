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
base=$(git describe --tags --first-parent --abbrev=0 --match 'v[0-9]*.[0-9]*.[0-9]*' --exclude '*-*' HEAD^)
version=${base#v}

# A higher version in package.json starts a new minor or major release. Count from the
# change that set it.
manifest=$(jq -r .version package.json)
if [[ $manifest != "$version" && $(printf '%s\n' "$version" "$manifest" | sort -V | tail -1) == "$manifest" ]]; then
  base=$(git log -1 --first-parent --format=%H -S"\"version\": \"$manifest\"" -- package.json)
  version=$manifest
fi
if [[ -z $base || ! $version =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "Expected a stable Pinpoint version, got $version" >&2
  exit 1
fi
prefix="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
patch=${BASH_REMATCH[3]}

# Count mainline changes, not individual commits on a merged branch. Two merges that
# finish CI out of order must not both choose the same patch.
count=$(git rev-list --count --first-parent "$base..HEAD" -- "${inputs[@]}")
if ((count > 0)) || [[ $base != v* ]]; then
  echo "$prefix.$((patch + count))"
fi
