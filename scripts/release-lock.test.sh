#!/bin/sh
# No credentials, no Vercel: releasers on separate clones of a throwaway repository.
#   sh scripts/release-lock.test.sh
set -eu
lib="$(cd "$(dirname "$0")" && pwd)/release-lock.sh"
. "$lib"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/release-lock-test.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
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

# One releaser in its own process, with the script's traps and order: lock, ask for main again, switch, read back.
#   releaser <who> <sha> <mode>    mode: go | pause-before-switch | pause-after-switch | unknown-switch
# It writes what happened to $tmp/<who>.log and, when pausing, waits for $tmp/<who>.resume.
releaser() {
  sh -c '
    set -eu
    . "$1"; official=$2; dir=$3; sha=$4; mode=$5; log=$6; production=$7
    echo $$ > "$log.pid"
    trap release_on_exit EXIT
    release_stop_on_signals
    # Fault injection for this test only: the first read of the lock fails; optionally removing fails too.
    if [ "$mode" = push-response-lost ]; then
      git() {
        command git "$@" || return 1
        case " $* " in *" push "*) return 1;; esac
      }
      release_lock_read() { return 1; }
      release_lock_remove() { return 1; }
    fi
    case "$mode" in read-fails*)
      real_read() { _line=$(git ls-remote "$1" "$RELEASE_LOCK_REF" 2>/dev/null) || return 1; echo "${_line%%[!0-9a-f]*}"; }
      release_lock_read() { if [ ! -e "$log.read" ]; then : > "$log.read"; return 1; fi; real_read "$1"; }
      if [ "$mode" = read-fails-offline ]; then release_lock_read() { return 1; }; release_lock_remove() { return 1; }; fi
    esac
    if ! release_lock_acquire "$official" "$sha" "$dir"; then echo locked >> "$log"; exit 3; fi
    echo "holding $RELEASE_LOCK_ID" >> "$log"
    if [ "$mode" = pause-before-switch ]; then while [ ! -e "$log.resume" ]; do sleep 0.1; done; fi
    if [ "$(release_main_head "$official")" != "$sha" ]; then echo main-moved >> "$log"; exit 4; fi
    RELEASE_SWITCHING=1
    echo "$sha" > "$production"
    if [ "$mode" = pause-after-switch ]; then while [ ! -e "$log.resume" ]; do sleep 0.1; done; fi
    if [ "$mode" = unknown-switch ]; then echo unknown >> "$log"; exit 5; fi     # the read-back never confirmed
    RELEASE_CONFIRMED=1
    echo released >> "$log"
  ' releaser "$lib" "$official" "$tmp/$1" "$2" "$3" "$tmp/$1.log" "$production" 2>>"$tmp/$1.err"
}
last() { tail -n 1 "$tmp/$1.log" 2>/dev/null || true; }
wait_for() { n=0; until grep -q "$2" "$tmp/$1.log" 2>/dev/null; do n=$((n + 1)); [ "$n" -lt 100 ] || fail "$1 never reached: $2"; sleep 0.1; done; }
reset() { rm -f "$tmp"/*.log "$tmp"/*.resume "$tmp"/*.err "$tmp"/*.pid; }
# Send <signal> to releaser <who> once it logged <text>. The releaser itself runs in the foreground: a shell ignores
# INT in the jobs it starts in the background, so a background releaser could not show what INT does.
signal_when() { ( n=0; until grep -q "$3" "$tmp/$1.log" 2>/dev/null; do n=$((n + 1)); [ "$n" -lt 100 ] || exit 1; sleep 0.1; done; sleep 0.3; kill -"$2" "$(cat "$tmp/$1.log.pid")" ) & }
unlocked() { [ -z "$(release_lock_holder "$official")" ]; }

# 1. An older release cannot put itself over a newer one.
releaser A "$c1" pause-before-switch & pidA=$!
wait_for A holding
c2=$(commit B two)                                   # main moves while A is paused
releaser B "$c2" go && fail "B switched production while A held the lock"
[ "$(last B)" = locked ] && [ ! -s "$production" ] || fail "B was not kept out"
ok "B (newer main) cannot switch production while A holds the lock"
: > "$tmp/A.log.resume"; wait "$pidA" && fail "A released the older commit"
[ "$(last A)" = main-moved ] && [ ! -s "$production" ] && unlocked || fail "A did not stop cleanly: $(last A)"
ok "A resumes, sees main moved, switches nothing and gives the lock back"
releaser B "$c2" go || fail "B could not release the newer main"
[ "$(cat "$production")" = "$c2" ] && unlocked || fail "B did not finish"
releaser A "$c1" go && fail "an older release was accepted after the newer one"
[ "$(cat "$production")" = "$c2" ] && unlocked || fail "the older commit replaced the newer one"
ok "B releases c2; a late A that still wants c1 is refused; production stays on c2"
reset

# 2. Two releasers of the SAME commit: one holds the lock, and the other leaving does not free it.
git -C "$tmp/A" pull --quiet origin main
releaser A "$c2" pause-before-switch & pidA=$!
wait_for A holding
idA=$(release_lock_holder "$official")
releaser B "$c2" go && fail "B entered with the same commit while A held the lock"
[ "$(last B)" = locked ] || fail "B was not refused: $(last B)"
[ "$(release_lock_holder "$official")" = "$idA" ] || fail "B leaving removed A's lock"
ok "same commit: B is refused, and B leaving leaves A's lock in place"
: > "$tmp/A.log.resume"; wait "$pidA" || fail "A could not finish"
[ "$(last A)" = released ] && unlocked || fail "A did not release: $(last A)"
release_lock_acquire "$official" "$c2" "$tmp/B" || fail "the free lock could not be taken"
idB=$RELEASE_LOCK_ID
[ "$idB" != "$idA" ] || fail "two acquisitions for the same commit share one lock id"
release_lock_remove "$official" "$idA" "$tmp/A" && fail "an old lock id removed the current lock"
[ "$(release_lock_holder "$official")" = "$idB" ] || fail "the lock is gone"
release_lock_remove "$official" "$idB" "$tmp/B" || fail "the holder could not remove its lock"
RELEASE_LOCK_ID=""
ok "every acquisition has its own id; only that id removes the lock"
reset

# 3. A signal ends the release for good.
for signal in INT TERM; do
  before=$(cat "$production")
  signal_when A "$signal" holding
  releaser A "$c2" pause-before-switch && fail "$signal: the release reported success"
  : > "$tmp/A.log.resume"; sleep 0.3
  [ "$(last A)" != released ] && [ "$(cat "$production")" = "$before" ] || fail "$signal: the release went on after the signal"
  unlocked || fail "$signal before the switch: the lock was not given back"
  ok "$signal before the switch: the release stops, nothing is switched, the lock is given back"
  reset
done

# 4. The switch was sent and its result is unknown (no confirmation, or a signal after it): the lock stays.
releaser A "$c2" unknown-switch && fail "an unconfirmed switch reported success"
held=$(release_lock_holder "$official")
[ -n "$held" ] || fail "the lock was given back although the switch is unconfirmed"
grep -q "KEPT" "$tmp/A.err" || fail "the releaser was not told that the lock is kept"
releaser B "$c2" go && fail "B released over an unverified production"
[ "$(last B)" = locked ] || fail "B was not kept out"
ok "unknown switch result: the lock is kept and the next release is refused"
release_lock_remove "$official" "$held" "$tmp/A" || fail "the kept lock could not be removed after checking"
reset
signal_when A TERM holding
releaser A "$c2" pause-after-switch && fail "a release killed after the switch reported success"
held=$(release_lock_holder "$official")
[ -n "$held" ] || fail "TERM after the switch: the lock was given back"
ok "TERM after the switch was sent: the release stops and the lock is kept"
release_lock_remove "$official" "$held" "$tmp/A"
releaser B "$c2" go || fail "after the kept lock was removed by hand the next release must work"
ok "after checking and removing the kept lock, the next release works"
reset

# 5. The lock was created but the first read-back failed: nothing of it may be left for the next releaser.
releaser A "$c2" read-fails && fail "a release went on without confirming its lock"
[ "$(last A)" = locked ] || fail "A did not stop: $(last A)"
unlocked || fail "an unconfirmed acquisition left its lock behind"
releaser B "$c2" go || fail "the next releaser could not take over"
ok "read-back fails once after the lock was created: the lock is removed by its id and the next releaser takes over"
reset; rm -f "$tmp"/*.read
# ...and it never removes somebody else's lock: B holds it, A's attempt (with the failing read) must leave it alone.
release_lock_acquire "$official" "$c2" "$tmp/B" || fail "B could not take the lock"
idB=$RELEASE_LOCK_ID; RELEASE_LOCK_ID=""
releaser A "$c2" read-fails && fail "A entered while B held the lock"
[ "$(release_lock_holder "$official")" = "$idB" ] || fail "A's failed attempt removed B's lock"
ok "a failed attempt never removes another releaser's lock"
release_lock_remove "$official" "$idB" "$tmp/B"
reset; rm -f "$tmp"/*.read
# With no way to read or remove (the network is gone) the releaser is told the id and how to recover.
releaser A "$c2" read-fails-offline && fail "an unconfirmed release went on"
left=$(release_lock_holder "$official")
[ -n "$left" ] && grep -q "$left" "$tmp/A.err" && grep -q "force-with-lease" "$tmp/A.err" || fail "the releaser was not told which lock is left and how to remove it"
release_lock_remove "$official" "$left" "$tmp/A" || fail "the printed recovery did not remove the lock"
releaser B "$c2" go || fail "after the recovery the next release must work"
ok "offline after creating the lock: the id and the recovery command are printed, and the recovery works"
reset
releaser A "$c2" push-response-lost && fail "unconfirmed push entered release"
left=$(release_lock_holder "$official")
[ -n "$left" ] && grep -Fq "$left" "$tmp/A.err" && grep -Fq -- "--force-with-lease=$RELEASE_LOCK_REF:$left" "$tmp/A.err" || fail "lost push response: recovery id or lease missing"
release_lock_remove "$official" "$left" "$tmp/A" || fail "recovery failed"
releaser B "$c2" go || fail "next release blocked"
ok "lost push response and offline cleanup: recovery identifies the exact lock"
echo "all passed"
