# Shared by scripts/release-production.sh and its test. Source it: . scripts/release-lock.sh
#
# The release lock is one ref in the official repository, refs/release-lock/production. Creating it is atomic on
# the server (the push says "this ref must not exist"), so two releasers on two computers cannot both hold it.
# It needs the releaser's own git access to the repository and nothing else; no credential is stored anywhere.

RELEASE_LOCK_REF="refs/release-lock/production"

# main of <repo> as the server has it now (never a local remote-tracking ref). Prints 40 hex characters.
release_main_head() {
  _line=$(git ls-remote "$1" refs/heads/main) || return 1
  _found=${_line%%[!0-9a-f]*}
  [ "${#_found}" -eq 40 ] || return 1
  echo "$_found"
}

# Take the lock for <sha> in <repo>, pushing from the git directory <dir>. Fails when someone holds it.
release_lock_acquire() {
  git -C "$3" push --quiet "$1" "$2:$RELEASE_LOCK_REF" --force-with-lease="$RELEASE_LOCK_REF:" >/dev/null 2>&1
}

# The commit the current holder is releasing, or nothing.
release_lock_holder() {
  _line=$(git ls-remote "$1" "$RELEASE_LOCK_REF" 2>/dev/null) || return 0
  echo "${_line%%[!0-9a-f]*}"
}

# Give the lock back. Only the holder of <sha> can: the push says "the ref must still be <sha>".
release_lock_release() {
  git -C "$3" push --quiet "$1" ":$RELEASE_LOCK_REF" --force-with-lease="$RELEASE_LOCK_REF:$2" >/dev/null 2>&1
}
