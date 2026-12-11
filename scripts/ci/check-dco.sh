#!/usr/bin/env bash
# Every non-merge commit of a pull request carries a "Signed-off-by:" line (Developer Certificate of
# Origin, https://developercertificate.org/). Commit messages are only searched, never executed.
# Usage: scripts/ci/check-dco.sh <base-sha> <head-sha>
set -euo pipefail
base="${1:?base sha}"; head="${2:?head sha}"
case "$base$head" in *[!0-9a-f]*) echo "expected commit ids" >&2; exit 2 ;; esac

missing=0
for sha in $(git rev-list --no-merges "$base..$head"); do
  if ! git show -s --format=%B "$sha" | grep -qiE '^Signed-off-by: .+ <.+>$'; then
    echo "missing sign-off: $(git show -s --format='%h %s' "$sha")"
    missing=1
  fi
done

if [ "$missing" -ne 0 ]; then
  echo
  echo "Add a sign-off to each commit, for example: git rebase --signoff $base && git push --force-with-lease"
  exit 1
fi
echo "All commits are signed off."
