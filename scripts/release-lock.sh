# Shared by scripts/release-production.sh and its test. Source it: . scripts/release-lock.sh
#
# The release lock is one ref in the official repository, refs/release-lock/production. Creating it is atomic on
# the server (the push says "this ref must not exist"), so two releasers on two computers cannot both hold it.
# Every acquisition pushes an object of its own (the lock id), also when two releasers release the same commit, so
# only the one whose push created the ref holds the lock, and only that id can remove it.
# It needs the releaser's own git access to the repository and nothing else; no credential is stored anywhere.

RELEASE_LOCK_REF="refs/release-lock/production"
RELEASE_LOCK_ID=""        # set while this process holds the lock
RELEASE_LOCK_REPO=""
RELEASE_LOCK_DIR=""
RELEASE_SWITCHING=0       # 1 from the moment the production switch is sent
RELEASE_CONFIRMED=0       # 1 once production was read back and serves the released commit

# main of <repo> as the server has it now (never a local remote-tracking ref). Prints 40 hex characters.
release_main_head() {
  _line=$(git ls-remote "$1" refs/heads/main) || return 1
  _found=${_line%%[!0-9a-f]*}
  [ "${#_found}" -eq 40 ] || return 1
  echo "$_found"
}

# The id of the lock that is held now (empty when free). Fails when the server cannot be read.
release_lock_read() {
  _line=$(git ls-remote "$1" "$RELEASE_LOCK_REF" 2>/dev/null) || return 1
  echo "${_line%%[!0-9a-f]*}"
}
# The same for messages and comparisons: nothing when it is free or cannot be read.
release_lock_holder() { release_lock_read "$1" || true; }

# Take the lock in <repo> to release <sha>, pushing from the git directory <dir>. Sets RELEASE_LOCK_ID.
# Fails when anyone holds it, the same commit included.
release_lock_acquire() {
  _nonce="$(date +%s)-$$-$(od -An -N8 -tx1 /dev/urandom 2>/dev/null | tr -d ' \n')"
  _tree=$(git -C "$3" hash-object -t tree -w /dev/null) || return 1
  _id=$(printf 'release lock\n\nreleasing %s\nnonce %s\n' "$2" "$_nonce" | GIT_AUTHOR_NAME=release GIT_AUTHOR_EMAIL=release@invalid \
    GIT_COMMITTER_NAME=release GIT_COMMITTER_EMAIL=release@invalid git -C "$3" commit-tree "$_tree") || return 1
  # This acquisition is registered before anything is pushed, so every way out below (and the EXIT trap) knows
  # exactly which lock may be ours. It is only ever removed by this id.
  RELEASE_LOCK_ID=$_id; RELEASE_LOCK_REPO=$1; RELEASE_LOCK_DIR=$3
  if ! git -C "$3" push --quiet "$1" "$_id:$RELEASE_LOCK_REF" --force-with-lease="$RELEASE_LOCK_REF:" >/dev/null 2>&1; then
    # Refused (someone holds the lock), or the answer was lost. Removing by our id is a no-op unless the ref is ours.
    release_lock_remove "$1" "$_id" "$3" || true
    _now=$(release_lock_holder "$1")
    RELEASE_LOCK_ID=""
    [ "$_now" != "$_id" ] || { RELEASE_LOCK_ID=$_id; release_lock_abandon; }
    return 1
  fi
  if [ "$(release_lock_holder "$1")" != "$_id" ]; then
    # The push went through but the server could not be read back: give this acquisition up, by its id only.
    release_lock_abandon
    return 1
  fi
}

# Give up an acquisition that could not be confirmed: remove the lock if it is this id, and if even that cannot be
# done (the network is gone), say which id it is and how to remove it, so the next releaser is not stuck guessing.
release_lock_abandon() {
  if release_lock_remove "$RELEASE_LOCK_REPO" "$RELEASE_LOCK_ID" "$RELEASE_LOCK_DIR"; then RELEASE_LOCK_ID=""; return 0; fi
  if _seen=$(release_lock_read "$RELEASE_LOCK_REPO") && [ "$_seen" != "$RELEASE_LOCK_ID" ]; then
    RELEASE_LOCK_ID=""; return 0     # the server answered and the lock is not this id: nothing of ours is left
  fi
  echo "release: could not confirm or remove this release's lock. It may still be in the repository as $RELEASE_LOCK_ID." >&2
  echo "release: if $RELEASE_LOCK_REF is that id, nothing was switched; remove it with:" >&2
  echo "release:   git push $RELEASE_LOCK_REPO :$RELEASE_LOCK_REF --force-with-lease=$RELEASE_LOCK_REF:$RELEASE_LOCK_ID" >&2
  RELEASE_LOCK_ID=""
  return 1
}

# Remove the lock <id> from <repo>. Only works while the ref still is that id.
release_lock_remove() {
  git -C "$3" push --quiet "$1" ":$RELEASE_LOCK_REF" --force-with-lease="$RELEASE_LOCK_REF:$2" >/dev/null 2>&1
}

# For the EXIT trap. Gives back the lock this process created, except when the production switch was sent and its
# result is not known: then the lock stays, so nobody releases over an unverified production.
release_on_exit() {
  [ -n "$RELEASE_LOCK_ID" ] || return 0
  if [ "$RELEASE_SWITCHING" = 1 ] && [ "$RELEASE_CONFIRMED" != 1 ]; then
    echo "release: the production switch was sent and its result is not confirmed. The release lock is KEPT ($RELEASE_LOCK_ID)." >&2
    echo "release: check the deployment and the production address, then remove the lock:" >&2
    echo "release:   git push $RELEASE_LOCK_REPO :$RELEASE_LOCK_REF --force-with-lease=$RELEASE_LOCK_REF:$RELEASE_LOCK_ID" >&2
    return 0
  fi
  release_lock_remove "$RELEASE_LOCK_REPO" "$RELEASE_LOCK_ID" "$RELEASE_LOCK_DIR" \
    || echo "release: could not give the release lock back; remove $RELEASE_LOCK_REF ($RELEASE_LOCK_ID) by hand" >&2
  RELEASE_LOCK_ID=""
}

# A signal ends the release. `exit` runs the EXIT trap; without it the shell would go on after the handler.
release_stop_on_signals() {
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
}
