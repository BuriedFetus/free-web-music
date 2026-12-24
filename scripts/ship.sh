#!/usr/bin/env bash
# Merge a pull request into main, then tidy up, in one command that cannot delete unmerged work.
#
#   npm run ship 35              merge PR #35, check it really is in main, delete its branch, update this checkout
#   npm run ship -- 35 --dry-run say what it would do, change nothing
#
# Order, and why: a branch is deleted ONLY after GitHub reports the PR as merged AND git confirms that every commit
# of the branch is in origin/main. If either check fails, the script stops before deleting anything.
# (2026-11-29: a delete was nearly run before a merge; see docs/LESSONS.md, "guarantees in the code".)
set -euo pipefail

PR="" DRY=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    [0-9]*) PR="$a" ;;
    *) echo "ship: unknown argument '$a'" >&2; exit 2 ;;
  esac
done
[[ "$PR" =~ ^[0-9]+$ ]] || { echo "usage: npm run ship <PR number> [-- --dry-run]" >&2; exit 2; }

say() { printf '%s\n' "$*"; }
did() { if ((DRY)); then say "   (dry run) would have: $*"; else say "   $*"; fi; }
run() { # run a command, or only show it in dry-run mode
  if ((DRY)); then say "  (dry run) would run: $*"; else "$@"; fi
}
stop() { say "STOP: $*"; say "Nothing was deleted."; exit 1; }

cd "$(git rev-parse --show-toplevel)"

info() { gh pr view "$PR" --json state,headRefName,baseRefName,isCrossRepository,title --jq "$1"; }
STATE=$(info .state) HEAD=$(info .headRefName) BASE=$(info .baseRefName) FORK=$(info .isCrossRepository) TITLE=$(info .title)
say "PR #$PR: $TITLE"
say "  branch '$HEAD' → '$BASE', state $STATE"

[[ "$BASE" == "main" ]] || stop "this PR goes into '$BASE', not main."
[[ "$FORK" == "false" ]] || stop "this PR comes from a fork; merge it on GitHub."
case "$HEAD" in main|master) stop "refusing to touch the '$HEAD' branch." ;; esac

# 1. merge (if it isn't already)
case "$STATE" in
  OPEN) say "1. Merging…"; run gh pr merge "$PR" --merge ;;
  MERGED) say "1. Already merged." ;;
  *) stop "the PR is $STATE (closed without merging): its branch may hold work that is not in main." ;;
esac

# 2. check, twice: GitHub says merged, and git sees every commit of the branch in origin/main
if ((DRY)) && [[ "$STATE" == OPEN ]]; then
  say "2. (dry run) after a real merge it would check: GitHub says MERGED, and the branch's commits are in origin/main."
  say "3. (dry run) then: delete '$HEAD' on GitHub and locally, and update main here."
  exit 0
fi
for i in 1 2 3 4 5; do
  STATE=$(info .state); [[ "$STATE" == MERGED ]] && break; sleep 2
done
[[ "$STATE" == MERGED ]] || stop "GitHub does not report PR #$PR as merged (state $STATE)."
git fetch -q origin
REMOTE=0
if git rev-parse -q --verify "refs/remotes/origin/$HEAD" >/dev/null; then
  REMOTE=1
  git merge-base --is-ancestor "origin/$HEAD" origin/main || stop "origin/$HEAD has commits that are not in origin/main."
fi
if git rev-parse -q --verify "refs/heads/$HEAD" >/dev/null; then
  git merge-base --is-ancestor "$HEAD" origin/main || stop "your local '$HEAD' has commits that are not in origin/main (not pushed?)."
fi
say "2. Checked: merged on GitHub, and every commit of '$HEAD' is in main."

# 3. tidy up: only reached when both checks passed
say "3. Tidying up…"
if ((REMOTE)); then run git push -q origin --delete "$HEAD"; did "deleted '$HEAD' on GitHub"; else say "   '$HEAD' already gone on GitHub"; fi
CUR=$(git branch --show-current)
if [[ "$CUR" == "$HEAD" ]]; then run git checkout -q main; CUR=main; fi
if git rev-parse -q --verify "refs/heads/$HEAD" >/dev/null; then
  # -D, not -d: -d compares with this folder's HEAD (an old main, or another branch) and refuses merged work.
  # Step 2 already proved every commit is in origin/main. git still refuses a branch another work folder has open.
  if ERR=$(run git branch -q -D "$HEAD" 2>&1); then [[ -n "$ERR" ]] && say "$ERR"; did "deleted '$HEAD' here"
  else say "   kept '$HEAD' here: $ERR"; fi
fi
if [[ "$CUR" == "main" ]]; then run git pull -q --ff-only; did "updated main here"
else say "   this folder is on '$CUR'; run 'git checkout main && git pull' when you want main"; fi
git fetch -q --prune origin
say "Done."
