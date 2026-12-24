#!/usr/bin/env bash
# Tests release-version.sh against throwaway repositories.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
script="$root/.github/release-version.sh"
failed=0

# Prints the version, or "error" if the script fails.
result() {
  bash "$script" 2>/dev/null || echo error
}

expect() {
  local actual
  actual=$(result)
  if [[ $actual == "$2" ]]; then
    echo "ok: $1"
  else
    echo "FAILED: $1: expected '$2', got '$actual'"
    failed=1
  fi
}

# Catch a version CI can't release in the pull request that sets it, not after merging.
manifest=$(jq -r .version "$root/package.json")
if [[ $manifest =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "ok: package.json version $manifest can be released"
else
  echo "FAILED: package.json version '$manifest' must look like 1.2.3"
  failed=1
fi

repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

# Git orders commits by date, so give each one its own second.
clock=1700000000
tick() {
  clock=$((clock + 60))
  export GIT_AUTHOR_DATE="$clock +0000" GIT_COMMITTER_DATE="$clock +0000"
}

change() {
  local file
  for file in "$@"; do
    mkdir -p "$(dirname "$file")"
    echo "$RANDOM$RANDOM" >> "$file"
    git add -A
    tick
    git commit -qm "Change $file"
  done
}

set_version() {
  printf '{\n  "name": "pinpoint",\n  "version": "%s"\n}\n' "$1" > package.json
  git add -A
  tick
  git commit -qm "Set version $1"
}

git init -qb main
set_version 0.1.0
change src/a.ts
expect 'no release yet' error

git tag v0.1.0
change README.md docs/a.md src/test/a.ts scripts/a.cjs package-lock.json .github/a.yml \
  .vscode/a.json images/icon.svg .gitignore
expect 'nothing that ships changed' ''
change src/a.ts
expect 'source changed' 0.1.1
build=$(git rev-parse HEAD)
change README.md
expect 'docs change after a build that was not released' 0.1.1
git tag v0.1.1 "$build"
expect 'the same docs change once it is released' ''
git checkout -q "$build"
expect 'released build run again' 0.1.1
git checkout -q main
change .vscodeignore images/new.png
expect 'two shipping changes' 0.1.3

git checkout -qb feature
change src/b.ts src/b.ts
stray=$(git rev-parse HEAD)
git checkout -q main
tick
git merge -q --no-ff -m 'Merge feature' feature
expect 'merged branch counts once' 0.1.4
git tag v0.2.0-beta.1
git tag v9.9.9 "$stray"
change src/a.ts
expect 'pre-release and off-main tags ignored' 0.1.5

set_version 0.2.0
bump=$(git rev-parse HEAD)
expect 'new minor version' 0.2.0
change README.md
expect 'docs change before it is released' 0.2.0
change src/a.ts
expect 'source change before it is released' 0.2.1
git tag v0.2.0 "$bump"
expect 'the same source change once it is released' 0.2.1
git checkout -q "$bump"
expect 'new minor version run again' 0.2.0
git checkout -q main
git tag v0.2.1

git checkout -qb next
set_version 0.10.0
change src/b.ts
git checkout -q main
tick
git merge -q --no-ff -m 'Merge next' next
expect 'new version in a merged branch, 0.10 after 0.2' 0.10.0
set_version 1.0.0-beta.1
expect 'pre-release version' error

exit "$failed"
