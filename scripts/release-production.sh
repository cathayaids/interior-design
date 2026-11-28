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
# One release at a time, on any computer: see scripts/release-lock.sh and its test.
# It refuses unless the sha is the full 40 characters and is, right now, refs/heads/main of the official repository
# (asked from GitHub each time, never from a local remote-tracking ref). It builds in a clean checkout of exactly that
# commit, uploads the build WITHOUT the production domain, asks GitHub for main once more, and only then moves the
# production domain to it. Last it reads the released commit back from the production address: an HTTP 200 alone
# proves nothing about which version answers.
# The Vercel team and project are fixed here; values from the environment are ignored.
set -eu

VERCEL_CLI="vercel@68.0.0"            # Node 26 prebuilt functions need 65.8.0 or later
VERCEL_ORG_ID="team_ViCI8epwWdoI7dNwyWiNjeuX"        # fixed: this script releases this project only
VERCEL_PROJECT_ID="prj_V4TlBP3ssovsvLdHFHzRRyRj1P3W"
PRODUCTION_URL="https://interior-design-gules-pi.vercel.app/"
OFFICIAL_REPO="https://github.com/Cathay-AI/interior-design.git"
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
. "$root/scripts/release-lock.sh"
# main as GitHub has it at this moment. A local origin/main can be stale (a narrow fetch refspec, another remote URL).
main_head() { release_main_head "$OFFICIAL_REPO"; }
head=$(main_head) || fail "cannot read refs/heads/main of $OFFICIAL_REPO"
[ "$head" = "$sha" ] || fail "$sha is not main of the official repository (that is $head). Only the current main is released."
git -C "$root" cat-file -e "$sha^{commit}" 2>/dev/null || git -C "$root" fetch --quiet "$OFFICIAL_REPO" refs/heads/main || fail "cannot fetch $sha"

work=$(mktemp -d "${TMPDIR:-/tmp}/interior-design-release.XXXXXX")
cleanup() {
  release_on_exit    # gives the lock back, or keeps it when the production switch is not confirmed
  git -C "$root" worktree remove --force "$work" >/dev/null 2>&1 || rm -rf "$work"
}
trap cleanup EXIT
release_stop_on_signals    # INT, TERM and HUP end the release here; the EXIT trap still runs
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

# Project-scoped tokens can read this project even when the account lookup returns 404.
# The CLI accepts VERCEL_TOKEN from the environment and also supports a saved CLI login.
vercel() { npx --yes "$VERCEL_CLI" "$@"; }
vercel pull --yes --environment=production || fail "could not pull production settings for the fixed Vercel project"

# The settings that were pulled must be this project's, whatever the releaser's own Vercel setup says.
grep -q "\"projectId\": *\"$VERCEL_PROJECT_ID\"" .vercel/project.json && grep -q "\"orgId\": *\"$VERCEL_ORG_ID\"" .vercel/project.json \
  || fail "vercel pull returned another team or project than the fixed one; nothing was deployed"
vercel build --prod
# The released commit travels with the build, so production can be asked which commit it serves.
[ -d .vercel/output/static ] || fail "vercel build made no .vercel/output/static"
printf '{"sha":"%s"}\n' "$sha" > .vercel/output/static/release.json

# Step 1: upload the build without touching the production domain.
url=$(vercel deploy --prebuilt --prod --skip-domain)
case "$url" in https://*) ;; *) fail "vercel deploy printed no deployment address";; esac
served=$(curl -fsS "$url/release.json" 2>/dev/null | tr -d ' \n' || true)
[ "$served" = "{\"sha\":\"$sha\"}" ] || fail "the new deployment $url does not report $sha; the production domain was not changed"

# Step 2: one releaser at a time, on any computer. The lock is a ref in the official repository; it is held from
# here until production has been read back, so nobody else can switch production in between.
release_lock_acquire "$OFFICIAL_REPO" "$sha" "$root" \
  || fail "another release holds the lock ($RELEASE_LOCK_REF, lock $(release_lock_holder "$OFFICIAL_REPO")); the production domain was not changed. If no release is running, check production and remove that ref."
# main may have moved while this built. An older approval must not replace a newer main.
head=$(main_head) || fail "cannot read main of the official repository; the production domain was not changed ($url stays unused)"
[ "$head" = "$sha" ] || fail "main moved to $head while building; the production domain was not changed. Release the new main instead."

# Step 3: move the production domain to this deployment, then ask production which commit it serves.
RELEASE_SWITCHING=1     # from here the lock is only given back after production was read back
vercel promote "$url" --yes
tries=0
while :; do
  served=$(curl -fsS "${PRODUCTION_URL}release.json?t=$(date +%s)" 2>/dev/null | tr -d ' \n' || true)
  if [ "$served" = "{\"sha\":\"$sha\"}" ]; then RELEASE_CONFIRMED=1; break; fi
  tries=$((tries + 1))
  [ "$tries" -lt 12 ] || fail "production does not report $sha (it reports: ${served:-nothing}). Another release may have replaced it, or the promotion did not finish; check the project in Vercel."
  sleep 5
done
echo "release: deployment $url"
echo "release: $PRODUCTION_URL serves $sha"
