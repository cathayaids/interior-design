# shellcheck shell=bash
# AD-119: helpers that .github/workflows/fly-test-deploy.yml sources to look at and change the furniture catalogue on
# the Fly machine. Needs APP and FLY_API_TOKEN in the environment. Nothing here prints the token.

# Wake the machine (it stops when idle) and wait until /health answers.
fly_wake() {
  curl -fsS --retry 12 --retry-delay 5 --retry-all-errors --max-time 10 "https://$APP.fly.dev/health" >/dev/null
}

# fly_try_wake: like fly_wake, but carries on when /health fails (a broken new release still answers SSH, and the
# rollback must still read the schema).
fly_try_wake() {
  fly_wake || echo "::warning::/health did not answer; trying SSH anyway." >&2
}

# fly_put <local file> <remote path>: sftp never overwrites, so callers pass a path unique to this run and attempt.
fly_put() {
  fly_try_wake
  flyctl ssh sftp put -a "$APP" "$1" "$2" >/dev/null
}

# fly_run <command>: runs the command as node (the owner of /data) in /app, with the [env] of fly.toml. Prints its
# output without carriage returns and returns its exit code. SSH does not count as traffic for Fly's auto-stop, so a
# background loop calls /health every 20 s while the command runs.
fly_run() {
  local out rc=0 keepalive
  fly_try_wake
  ( while sleep 20; do curl -fsS -o /dev/null --max-time 10 "https://$APP.fly.dev/health" || true; done ) >/dev/null 2>&1 &
  keepalive=$!
  out=$(flyctl ssh console -a "$APP" -q -u node -C "$1" 2>&1) || rc=$?
  kill "$keepalive" 2>/dev/null || true
  wait "$keepalive" 2>/dev/null || true
  printf '%s\n' "${out//$'\r'/}"
  return "$rc"
}

# fly_line <marker> <output>: prints what follows the last "<marker> " line, or fails.
fly_line() {
  local line
  line=$(printf '%s\n' "$2" | grep -E "^$1 " | tail -n 1) || { echo "::error::no $1 line in the output" >&2; return 1; }
  printf '%s\n' "${line#"$1 "}"
}

# fly_newer_or_same: fails when Fly runs a commit that this commit does not contain (a newer push, or another branch
# line), so a late or re-run job never puts older code or an older plan over newer work. An image tag that is not a
# commit here (the first deploy) passes with a notice. Needs the full history (checkout fetch-depth: 0).
fly_newer_or_same() {
  local tag
  tag=$(flyctl image show -a "$APP" --json | jq -r '.[0].Tag // ""')
  fly_is_older "$tag" "$GITHUB_SHA"
}

# fly_is_older <running tag> <this commit>: the check behind fly_newer_or_same, without Fly.
fly_is_older() {
  if ! printf '%s' "$1" | grep -Eq '^[0-9a-f]{7,40}$' || ! git cat-file -e "$1^{commit}" 2>/dev/null; then
    echo "::notice::Fly runs image '$1', which is not a commit of this branch; not comparing."
    return 0
  fi
  git merge-base --is-ancestor "$1" "$2" && return 0
  echo "::error::Fly already runs $1, which this commit (${2::7}) does not contain. This run is older or from another line; nothing was changed. Re-run the newest push instead." >&2
  return 1
}

# fly_inventory <helper path on the machine>: prints the CATALOG_INVENTORY JSON (schema, revision, published, sizes).
fly_inventory() {
  local out
  out=$(fly_run "node --no-warnings $1 inventory --db /data/catalog.sqlite") || { printf '%s\n' "$out" >&2; return 1; }
  fly_line CATALOG_INVENTORY "$out"
}

# fly_pending <inventory JSON>: compares this commit's files with Fly and prints shell assignments:
#   repo_schema  how many catalogue migrations this commit has
#   fly_schema   how many have run on Fly
#   migrations   true when this commit has migrations Fly has not run
#   changes      the change files (catalog/changes/*.json) not yet published on Fly, comma separated
fly_pending() {
  local repo fly published files pending
  repo=$(find catalog/migrations -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')
  # Anything but a well-formed inventory is an error, never "nothing pending" or "everything pending".
  jq -e '(.schema | type == "number" and . >= 0 and floor == .) and (.published | type == "array" and all(type == "string"))' \
    <<<"$1" >/dev/null 2>&1 || { echo "::error::Could not read Fly's catalogue inventory." >&2; return 1; }
  fly=$(jq -r '.schema' <<<"$1")
  published=$(jq -r '.published[]' <<<"$1" | sort)
  files=""
  if [ -d catalog/changes ]; then files=$(find catalog/changes -maxdepth 1 -name '*.json' -exec basename {} \; | sort); fi
  # The output is sourced and the names go into a command on the machine: allow only NNNN-lowercase-words.json.
  local bad
  bad=$(printf '%s\n' "$files" | sed '/^$/d' | grep -Ev '^[0-9]{4}-[a-z0-9-]{1,48}\.json$' || true)
  if [ -n "$bad" ]; then
    echo "::error::Change file names must look like 0001-short-name.json (digits, lowercase letters, -): $(printf '%s' "$bad" | head -3 | tr '\n' ' ')" >&2
    return 1
  fi
  pending=$(comm -23 <(printf '%s\n' "$files" | sed '/^$/d') <(printf '%s\n' "$published" | sed '/^$/d') | paste -sd, -)
  if [ "$fly" -gt "$repo" ]; then
    echo "::error::Fly's catalogue has $fly migrations but this commit has only $repo; the server would refuse writes. Find the commit that added the others." >&2
    return 1
  fi
  echo "repo_schema=$repo"
  echo "fly_schema=$fly"
  echo "migrations=$([ "$repo" -gt "$fly" ] && echo true || echo false)"
  echo "changes=$pending"
}
