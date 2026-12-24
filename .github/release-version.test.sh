#!/usr/bin/env bash
# Tests release-version.sh against throwaway repositories.
set -euo pipefail

# Git hooks and `git rebase --exec` set variables such as GIT_DIR, which would send the
# commits and tags below to the real repository.
git_variables=$(git rev-parse --local-env-vars)
while read -r name; do
  unset "$name"
done <<< "$git_variables"

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
script="$root/.github/release-version.sh"
failed=0
repo=$(mktemp -d)
errors=$(mktemp)
trap 'rm -rf "$repo" "$errors"' EXIT

# Expects a version, nothing, or "error" if the script should fail.
expect() {
  local actual
  actual=$(bash "$script" 2> "$errors" || echo error)
  if [[ $actual == "$2" ]]; then
    echo "ok: $1"
  else
    echo "FAILED: $1: expected '$2', got '$actual'"
    cat "$errors"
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
# The script searches the history for this exact text.
if ! grep -qF "\"version\": \"$manifest\"" "$root/package.json"; then
  echo "FAILED: package.json must contain \"version\": \"$manifest\", with one space"
  failed=1
fi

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

commit() {
  tick
  git add -A
  git commit -qm "$1"
}

change() {
  local file
  for file in "$@"; do
    mkdir -p "$(dirname "$file")"
    echo "$RANDOM$RANDOM" >> "$file"
    commit "Change $file"
  done
}

# Takes the version and, optionally, more package.json lines.
set_version() {
  printf '{\n  "version": "%s"%s\n}\n' "$1" "${2-}" > package.json
  commit "Set version $1"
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
change .vscodeignore images/new.png tsconfig.json NEW-FILE
set_version 0.1.0 ', "main": "./out/extension.js"'
expect 'five shipping changes, including new files and package.json' 0.1.6

git checkout -qb feature
change src/b.ts src/b.ts
stray=$(git rev-parse HEAD)
git checkout -q main
tick
git merge -q --no-ff -m 'Merge feature' feature
expect 'merged branch counts once' 0.1.7
git tag v0.2.0-beta.1
git tag v1
git tag nightly
git tag v9.9.9 "$stray"
change src/a.ts
expect 'pre-release, partial, unrelated and off-main tags ignored' 0.1.8

set_version 0.2.0
bump=$(git rev-parse HEAD)
expect 'new minor version' 0.2.0
change README.md
expect 'docs change before it is released' 0.2.0
set_version 0.2.0 ', "dependencies": { "other": "0.2.0" }'
expect 'dependency at the same version, before it is released' 0.2.1
echo '{ "version": "0.2.0" }' > package-lock.json
commit 'Change package-lock.json'
expect 'lockfile at the same version, before it is released' 0.2.1
git tag v0.2.0 "$bump"
expect 'the same changes once it is released' 0.2.1
git checkout -q "$bump"
expect 'new minor version run again' 0.2.0
git checkout -q main
git tag v0.2.1

git checkout -qb next
set_version 0.10.0
change src/b.ts
git checkout -q main
change src/c.ts
tick
git merge -q --no-ff -m 'Merge next' next
expect 'new version in a merged branch, after main moved on' 0.10.0
set_version 1.0.0-beta.1
expect 'pre-release version' error
echo '{"version":"2.0.0"}' > package.json
commit 'Remove the space before the version'
expect 'version formatted in a way the script cannot find' error

exit "$failed"
