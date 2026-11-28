#!/bin/sh
# No credentials, no Vercel: two releasers against a throwaway repository.
#   sh scripts/release-lock.test.sh
# Shows that an older release cannot put itself over a newer one:
#   A takes the lock for main = c1 and pauses. main moves to c2. B wants to release c2 and cannot switch production
#   while A holds the lock. A resumes, sees that main moved, switches nothing and gives the lock back. B releases c2.
#   A second A that still wants c1 is refused. "Production" (a file) only ever moves forward.
set -eu
. "$(dirname "$0")/release-lock.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/release-lock-test.XXXXXX")
trap 'rm -rf "$tmp"' EXIT INT TERM
fail() { echo "FAIL: $1" >&2; exit 1; }
ok() { echo "ok - $1"; }

git init --quiet --bare "$tmp/official.git"
official="$tmp/official.git"
for who in A B; do
  git clone --quiet "$official" "$tmp/$who" 2>/dev/null
  git -C "$tmp/$who" config user.email "$who@example.invalid"; git -C "$tmp/$who" config user.name "$who"
done
commit() { echo "$2" > "$tmp/$1/version"; git -C "$tmp/$1" add version; git -C "$tmp/$1" commit --quiet -m "$2"; git -C "$tmp/$1" push --quiet origin HEAD:refs/heads/main; git -C "$tmp/$1" rev-parse HEAD; }
c1=$(commit A one)
git -C "$tmp/B" pull --quiet origin main
production="$tmp/production"; : > "$production"
# The last steps of a release, exactly in the script's order: lock, ask for main again, switch, read back, unlock.
finish() {   # finish <who> <sha>
  release_lock_acquire "$official" "$2" "$tmp/$1" || { echo "locked"; return 0; }
  if [ "$(release_main_head "$official")" != "$2" ]; then release_lock_release "$official" "$2" "$tmp/$1"; echo "main-moved"; return 0; fi
  echo "$2" > "$production"
  [ "$(cat "$production")" = "$2" ] || { echo "readback-failed"; return 0; }
  release_lock_release "$official" "$2" "$tmp/$1"; echo "released"
}

[ "$(release_main_head "$official")" = "$c1" ] || fail "main is not c1"
release_lock_acquire "$official" "$c1" "$tmp/A" || fail "A could not take the free lock"
ok "A holds the lock for c1 and pauses before switching production"
[ "$(release_lock_holder "$official")" = "$c1" ] || fail "the lock does not name c1"

c2=$(commit B two)                                   # main moves while A is paused
[ "$(release_main_head "$official")" = "$c2" ] || fail "main is not c2"
[ "$(finish B "$c2")" = "locked" ] || fail "B switched production while A held the lock"
[ ! -s "$production" ] || fail "production changed while A held the lock"
ok "B (newer main) cannot switch production while A holds the lock"

# A resumes: it already holds the lock, so it continues with the check that follows the lock.
if [ "$(release_main_head "$official")" != "$c1" ]; then release_lock_release "$official" "$c1" "$tmp/A" || fail "A could not give the lock back"; resumed="main-moved"; else echo "$c1" > "$production"; resumed="released"; fi
[ "$resumed" = "main-moved" ] || fail "A switched production to the older commit"
[ ! -s "$production" ] || fail "production holds the older commit"
[ -z "$(release_lock_holder "$official")" ] || fail "the lock was not given back"
ok "A resumes, sees main moved, switches nothing and gives the lock back"

[ "$(finish B "$c2")" = "released" ] || fail "B could not release the newer main"
[ "$(cat "$production")" = "$c2" ] || fail "production is not c2"
ok "B releases c2"

[ "$(finish A "$c1")" = "main-moved" ] || fail "an older release was accepted after the newer one"
[ "$(cat "$production")" = "$c2" ] || fail "the older commit replaced the newer one"
ok "a late A that still wants c1 is refused; production stays on c2"

release_lock_acquire "$official" "$c2" "$tmp/B" || fail "B could not take the lock"
release_lock_release "$official" "$c1" "$tmp/A" && fail "A removed a lock it does not hold"
[ "$(release_lock_holder "$official")" = "$c2" ] || fail "the lock is gone"
ok "only the holder can give the lock back"
echo "all passed"
