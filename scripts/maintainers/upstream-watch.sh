#!/usr/bin/env bash
# Read-only review helper for code that comes from other repositories (the original Nootion, the
# borotj fork, other forks). It never checks out, installs, builds or runs fetched code: it only
# fetches into bare mirror repositories outside this working copy and writes a review bundle
# (commit list, diff, and a list of changes that need extra care).
#
# Usage:
#   scripts/maintainers/upstream-watch.sh fetch               # update every mirror listed in upstreams.json
#   scripts/maintainers/upstream-watch.sh report <name>       # review bundle since the last reviewed commit
#   scripts/maintainers/upstream-watch.sh forks <owner/repo>  # list forks pushed in the last 60 days (needs gh)
#   scripts/maintainers/upstream-watch.sh mark <name> <sha>   # record <sha> as reviewed (edit upstreams.json)
#
# Mirrors live in $WHISPMIND_MIRRORS (default: ../whispmind-mirrors next to this repository).
# Review bundles go to $WHISPMIND_REVIEWS (default: ../whispmind-reviews). Neither is committed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIST="$ROOT/docs/project/upstreams.json"
MIRRORS="${WHISPMIND_MIRRORS:-$ROOT/../whispmind-mirrors}"
REVIEWS="${WHISPMIND_REVIEWS:-$ROOT/../whispmind-reviews}"

# Git, hardened for foreign repositories: no hooks, no fsmonitor, no local-file or ext transports,
# no submodule recursion, no pager. Every diff below passes --no-ext-diff --no-textconv, so no external
# diff or textconv program configured on this machine runs on foreign files.
g() {
  env -u GIT_EXTERNAL_DIFF git -c core.hooksPath=/dev/null -c core.fsmonitor=false -c protocol.file.allow=never \
      -c protocol.ext.allow=never -c submodule.recurse=false -c fetch.recurseSubmodules=false \
      -c core.pager=cat -c transfer.fsckObjects=true "$@"
}

need() { command -v "$1" >/dev/null || { echo "missing tool: $1" >&2; exit 1; }; }
need git
need python3

# upstreams.json is read as UTF-8 and answers are printed with Unix line ends, on every platform. Python's
# defaults on Windows are the system's code page, which cannot read every character a note may hold, and
# "\r\n", whose carriage return stayed on the names: no upstream was found ("refusing non-GitHub URL").
list_py() { python3 -I -c 'import json,sys; sys.stdout.reconfigure(encoding="utf-8", newline="\n"); ups=json.load(open(sys.argv[1], encoding="utf-8"))["upstreams"]; '"$1" "$LIST" "${@:2}"; }
field() { list_py 'u=[x for x in ups if x["name"]==sys.argv[2]]; print(u[0][sys.argv[3]] if u else "")' "$1" "$2"; }
names() { list_py '[print(x["name"]) for x in ups]'; }

cmd_fetch() {
  mkdir -p "$MIRRORS"
  for name in $(names); do
    url="$(field "$name" url)"; branch="$(field "$name" branch)"
    case "$url" in https://github.com/*) ;; *) echo "refusing non-GitHub URL for $name: $url" >&2; continue ;; esac
    dir="$MIRRORS/$name.git"
    [ -d "$dir" ] || g init -q --bare "$dir"
    echo "== $name ($url $branch)"
    g -C "$dir" fetch --quiet --no-tags --prune "$url" "+refs/heads/$branch:refs/heads/$branch"
    g -C "$dir" log -1 --format='   head %h %ad %an: %s' --date=short "$branch"
  done
}

cmd_report() {
  name="$1"; url="$(field "$name" url)"; branch="$(field "$name" branch)"; since="$(field "$name" reviewed)"
  [ -n "$url" ] || { echo "unknown upstream: $name" >&2; exit 1; }
  dir="$MIRRORS/$name.git"; [ -d "$dir" ] || { echo "run fetch first" >&2; exit 1; }
  head="$(g -C "$dir" rev-parse "$branch")"
  out="$REVIEWS/$name-${head:0:12}"; mkdir -p "$out"
  range="$since..$head"
  g -C "$dir" log --no-merges --reverse --format='%h %ad %an <%ae>%n    %s' --date=short "$range" > "$out/commits.txt"
  g -C "$dir" diff --no-ext-diff --no-textconv --stat=200 "$range" > "$out/diffstat.txt"
  g -C "$dir" diff --no-ext-diff --no-textconv "$range" > "$out/full.diff"
  {
    echo "# Changes that need extra care ($name, $range)"
    echo
    echo "## CI, build, packaging and scripts (can run code on CI or developer machines)"
    g -C "$dir" diff --no-ext-diff --no-textconv --name-status "$range" -- .github docker scripts '*.sh' '*.mjs' '*/build.mjs' \
      'package.json' '*/package.json' pnpm-lock.yaml pnpm-workspace.yaml .npmrc '*/Cargo.toml' '*/Cargo.lock' \
      '*/tauri.conf.json' '*/capabilities/*' || true
    echo
    echo "## Install-time hooks added or changed in package.json files"
    g -C "$dir" diff --no-ext-diff --no-textconv "$range" -- 'package.json' '*/package.json' | grep -E '^\+.*"(pre|post)?install"|^\+.*"prepare"|onlyBuiltDependencies' || echo "(none)"
    echo
    echo "## Lines added to pnpm-workspace.yaml (pnpm 11 settings: allowBuilds, overrides, release age)"
    g -C "$dir" diff --no-ext-diff --no-textconv "$range" -- pnpm-workspace.yaml | grep -E '^\+[^+]' || echo "(none)"
    echo
    echo "## Binary, minified or generated files"
    g -C "$dir" diff --no-ext-diff --no-textconv --numstat "$range" | awk '$1=="-" {print "binary: " $3}'
    g -C "$dir" diff --no-ext-diff --no-textconv --name-only "$range" | grep -E '\.min\.(js|css)$|\.wasm$|\.node$|\.exe$|\.dll$|\.so$' || true
    echo
    echo "## Added lines with dangerous APIs or new network destinations"
    g -C "$dir" diff --no-ext-diff --no-textconv -U0 "$range" -- '*.ts' '*.tsx' '*.js' '*.mjs' '*.rs' |
      grep -nE '^\+.*(child_process|execSync|execFile|spawn\(|\beval\(|new Function\(|vm\.run|fs\.(rm|unlink|writeFile)|process\.env|https?://[a-zA-Z0-9.-]+|fetch\(|XMLHttpRequest|WebSocket\(|dangerouslySetInnerHTML|innerHTML\s*=|atob\(|Buffer\.from\([^)]*base64)' |
      grep -vE 'https?://(localhost|127\.0\.0\.1|example\.(com|org))' | head -400 || true
    echo
    echo "## Authorship of the range (new names deserve a closer look)"
    g -C "$dir" shortlog -sne "$range"
  } > "$out/attention.md"
  echo "Review bundle: $out"
  echo "  commits.txt   $(wc -l < "$out/commits.txt") lines"
  echo "  attention.md  start here"
  echo "  full.diff     $(wc -l < "$out/full.diff") lines"
}

cmd_forks() {
  need gh
  repo="$1"
  gh api --paginate "repos/$repo/forks?sort=newest&per_page=100" \
    --jq '.[] | select(.pushed_at > (now - 60*86400 | todate)) | "\(.pushed_at[0:10])  \(.full_name)  stars=\(.stargazers_count)"' | sort -r
}

cmd_mark() {
  name="$1"; sha="$2"
  python3 -I - "$LIST" "$name" "$sha" <<'PY'
import json, sys
path, name, sha = sys.argv[1:]
with open(path, encoding="utf-8") as f:
    d = json.load(f)
for u in d["upstreams"]:
    if u["name"] == name:
        u["reviewed"] = sha
        break
else:
    sys.exit("unknown upstream: " + name)
# Written as it was read: UTF-8, characters as they are (no \u escapes), Unix line ends.
with open(path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(d, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY
  echo "$name reviewed up to $sha — commit docs/project/upstreams.json with a note in UPSTREAM-LOG"
}

case "${1:-}" in
  fetch) cmd_fetch ;;
  report) cmd_report "${2:?name}" ;;
  forks) cmd_forks "${2:?owner/repo}" ;;
  mark) cmd_mark "${2:?name}" "${3:?sha}" ;;
  *) sed -n '2,15p' "$0"; exit 1 ;;
esac
