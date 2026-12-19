#!/bin/sh
# Deploys one commit of the branch. Run on the server by the GitHub Action's deploy key,
# which is locked to this script (a "forced command" in ~ubuntu/.ssh/authorized_keys):
# the key can do nothing else. The commit to deploy arrives as the SSH command.
set -eu

sha="${SSH_ORIGINAL_COMMAND:-}"

case "$sha" in
  ""|*[!0-9a-f]*) echo "Expected a commit sha" >&2; exit 2 ;;
esac

if [ "${#sha}" -ne 40 ]; then
  echo "Expected a full 40-character commit sha" >&2
  exit 2
fi

cd /opt/higher-or-lower
git fetch -q origin redesign/card-table-ui

# Only commits that are on the branch, and only forward
git merge-base --is-ancestor "$sha" origin/redesign/card-table-ui || { echo "$sha is not on the branch" >&2; exit 3; }
git merge -q --ff-only "$sha"

cd deploy
sudo docker compose up -d --build --wait --wait-timeout 240
sudo docker image prune -f >/dev/null
echo "Deployed $(git log --oneline -1)"
