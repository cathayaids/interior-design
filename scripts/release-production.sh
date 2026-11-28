#!/bin/sh
# Release one approved commit of main to production on Vercel, by hand, from the releaser's own computer.
#
# Why by hand: the repository is private, and Vercel's Hobby plan does not deploy a private repository of a GitHub
# organisation from Git. A deploy token in GitHub could not be kept away from pull request builds on the current
# GitHub plan (no enforced environment approvals or branch rules), so no Vercel credential is stored in GitHub at
# all. The releaser uses their own Vercel login (`vercel login`), or VERCEL_TOKEN in their own shell.
#
#   sh scripts/release-production.sh <full commit sha>                 release
#   sh scripts/release-production.sh --verify-only <full commit sha>   everything except the Vercel steps
#
# It refuses unless the sha is the full 40 characters and is the current head of origin/main, builds in a clean
# checkout of exactly that commit (never the working tree), and checks main again right before it deploys, so an
# older approval cannot replace a newer main.
set -eu

VERCEL_CLI="vercel@68.0.0"            # Node 26 prebuilt functions need 65.8.0 or later
VERCEL_ORG_ID="${VERCEL_ORG_ID:-team_ViCI8epwWdoI7dNwyWiNjeuX}"
VERCEL_PROJECT_ID="${VERCEL_PROJECT_ID:-prj_V4TlBP3ssovsvLdHFHzRRyRj1P3W}"
PRODUCTION_URL="https://interior-design-gules-pi.vercel.app/"
export VERCEL_ORG_ID VERCEL_PROJECT_ID VERCEL_TELEMETRY_DISABLED=1

verify_only=false
if [ "${1:-}" = "--verify-only" ]; then verify_only=true; shift; fi
sha="${1:-}"
fail() { echo "release: $1" >&2; exit 1; }

case "$sha" in
  *[!0-9a-f]*|"") fail "give the full commit sha that was approved (40 hexadecimal characters)";;
esac
[ "${#sha}" -eq 40 ] || fail "give the full commit sha that was approved (40 characters, got ${#sha})"

root=$(git rev-parse --show-toplevel)
main_head() { git -C "$root" fetch --quiet origin main && git -C "$root" rev-parse origin/main; }
head=$(main_head) || fail "cannot read origin/main"
[ "$head" = "$sha" ] || fail "$sha is not the head of origin/main (that is $head). Only the current main is released."

work=$(mktemp -d "${TMPDIR:-/tmp}/interior-design-release.XXXXXX")
cleanup() { git -C "$root" worktree remove --force "$work" >/dev/null 2>&1 || rm -rf "$work"; }
trap cleanup EXIT INT TERM
git -C "$root" worktree add --quiet --detach "$work" "$sha"
cd "$work"
[ "$(git rev-parse HEAD)" = "$sha" ] || fail "the clean checkout is not $sha"

echo "release: building $sha in a clean checkout"
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 5)) { console.error("release: Node 22.5 or later is needed (node:sqlite); this is " + process.versions.node); process.exit(1); }'
# The same commands as installCommand and buildCommand in vercel.json.
npm ci --include=dev --no-audit --no-fund >/dev/null
node scripts/seed-demo-catalog.mjs >/dev/null
sh scripts/build-site.sh >/dev/null
[ -f dist/index.html ] || fail "the build made no dist/index.html"
[ -f dist/oak.js ] || fail "the build made no dist/oak.js"
echo "release: build of $sha is complete (dist/, $(find dist -type f | wc -l | tr -d ' ') files)"

if $verify_only; then
  echo "release: --verify-only: stopped before any Vercel step. Nothing was deployed."
  exit 0
fi

token_arg=""
[ -n "${VERCEL_TOKEN:-}" ] && token_arg="--token=$VERCEL_TOKEN"
vercel() { npx --yes "$VERCEL_CLI" "$@" $token_arg; }
vercel whoami >/dev/null 2>&1 || fail "not signed in to Vercel. Run: npx $VERCEL_CLI login (or set VERCEL_TOKEN in this shell)"

vercel pull --yes --environment=production
vercel build --prod
# Main may have moved while this built. An older approval must not replace a newer main.
head=$(main_head) || fail "cannot read origin/main; nothing was deployed"
[ "$head" = "$sha" ] || fail "origin/main moved to $head while building; nothing was deployed. Release the new head instead."
url=$(vercel deploy --prebuilt --prod)
case "$url" in https://*) ;; *) fail "vercel deploy printed no deployment address";; esac
echo "release: deployed $sha"
echo "release: deployment $url"
status=$(curl -s -o /dev/null -w '%{http_code}' "$PRODUCTION_URL" || true)
echo "release: $PRODUCTION_URL answers HTTP $status"
[ "$status" = 200 ] || fail "production does not answer 200; check the deployment in Vercel"
