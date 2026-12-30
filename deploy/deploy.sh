#!/usr/bin/env bash
# Update the server to the latest main and restart what changed.
# Run by GitHub Actions over SSH on every push to main (.github/workflows/deploy.yml);
# the CI key in ~/.ssh/authorized_keys can only run this script.
# GitHub sends two lines on stdin: the version (commit id) whose images it has built, and a
# token to download them that ends with its job. Run by hand there are none, and the server
# builds the images itself: the backup way, which takes about 20 slow minutes.
set -euo pipefail

IMAGES=ghcr.io/adeeshalytics/usecta
NEEDED_MB=3000
COMPOSE="docker compose -f docker-compose.prod.yml"

download() { # version token
  local app free_mb
  free_mb=$(df -Pm /var/lib/docker | awk 'NR == 2 {print $4}')
  if [ "$free_mb" -lt "$NEEDED_MB" ]; then
    echo "!! Only ${free_mb} MB of disk space left, ${NEEDED_MB} needed. The running site was not changed."
    exit 1
  fi
  # A throw-away Docker login, so the token is not kept on the server.
  docker_login=$(mktemp -d)
  trap 'rm -rf "$docker_login"' EXIT
  printf '%s' "$2" | docker --config "$docker_login" login ghcr.io -u github-actions --password-stdin
  # Both first, so a failed download leaves the running site as it is.
  for app in backend frontend; do
    docker --config "$docker_login" pull -q "$IMAGES-$app:$1"
  done
  # The names docker-compose.prod.yml uses, so later restarts by hand keep this version.
  for app in backend frontend; do
    docker tag "$IMAGES-$app:$1" "usecta-prod-$app:latest"
    docker rmi "$IMAGES-$app:$1" >/dev/null
  done
}

main() { # one function, so git pull can replace this file while it runs
  local version="" token=""
  cd "$(dirname "$0")/.."
  set -a; . ./.env; set +a
  [ -t 0 ] || { read -r -t 10 version && read -r -t 10 token; } || true
  if [ -n "$version" ] && { [[ ! $version =~ ^[0-9a-f]{40}$ ]] || [ -z "$token" ]; }; then
    echo "!! Expected a full commit id and a token. Nothing was changed."
    exit 1
  fi

  echo "==> Pulling latest code"
  if [ -n "$token" ]; then # also works when the repository is private
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader \
      GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$token" | base64 -w0)" \
      git pull --ff-only origin main
  else
    git pull --ff-only origin main
  fi
  git log --oneline -1

  # Database updates run when the backend starts.
  if [ -n "$version" ]; then
    echo "==> Downloading version ${version:0:7}"
    download "$version" "$token"
    echo "==> Restarting what changed"
    $COMPOSE up -d --no-build --remove-orphans
  else
    echo "==> Building and restarting"
    # If a build fails, the running containers are left as they are.
    $COMPOSE up -d --build --remove-orphans
  fi

  echo "==> Waiting for the site to answer"
  for _ in $(seq 1 30); do
    if curl -fsS "https://${DOMAIN}/health" >/dev/null 2>&1; then
      echo "==> Live: https://${DOMAIN}"
      docker image prune -f >/dev/null  # drop the replaced images
      exit 0
    fi
    sleep 5
  done
  echo "!! Site did not answer after the update. Recent backend logs:"
  $COMPOSE logs --tail=50 backend
  exit 1
}

main "$@"
