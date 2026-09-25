#!/usr/bin/env bash
# Update the server to the latest main and restart what changed.
# Run by GitHub Actions over SSH on every push to main (.github/workflows/deploy.yml);
# the CI key in ~/.ssh/authorized_keys can only run this script. Also fine to run by hand.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

echo "==> Pulling latest code"
git pull --ff-only origin main
git log --oneline -1

echo "==> Building and restarting (database updates run when the backend starts)"
# If a build fails, the running containers are left as they are.
docker compose -f docker-compose.prod.yml up -d --build --remove-orphans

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
docker compose -f docker-compose.prod.yml logs --tail=50 backend
exit 1
