#!/usr/bin/env bash
# Puts this checkout's committed code online on this machine (the homelab), without risking what runs:
#   1. checks the stack's .env before touching anything;
#   2. dumps the database (the new site may migrate it when it starts);
#   3. swaps the code in $KAPAS_HOME/app for this commit's;
#   4. rebuilds and restarts the stack, waits until the site is healthy and checks every container stays up;
#   5. if that fails, puts the previous code back, restarts it, and fails.
# The deploy job of .github/workflows/ci.yml runs it on KaNas; it can also be run by hand from any clone.
#
# On the homelab, $KAPAS_HOME (~/kapas by default) holds:
#   .env       the stack's variables (from .env.example), written by hand and never touched here
#   app/       the code that runs: a copy of the last deployed commit, with .env linked in
#   backups/   a database dump from before each deploy (the 14 latest)
set -euo pipefail

SRC=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
STACK=${KAPAS_HOME:-$HOME/kapas}
APP=$STACK/app
ENV_FILE=$STACK/.env
WAIT=${KAPAS_WAIT_TIMEOUT:-300}
KEEP=${KAPAS_KEEP_BACKUPS:-14}
COMMIT=$(git -C "$SRC" rev-parse HEAD)
SHORT=${COMMIT:0:7}

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\ndeploy: %s\n' "$*" >&2; exit 1; }
compose() { docker compose --project-directory "$APP" -f "$APP/compose.yaml" --env-file "$ENV_FILE" "$@"; }

# --wait only knows "running" for services without a healthcheck (the bot, the tunnel): one that crashes
# a few seconds later on a wrong token would pass. So every container must also stay up, without a
# restart, for $SETTLE seconds.
SETTLE=${KAPAS_SETTLE:-20}
states() {
  docker ps -aq --filter label=com.docker.compose.project=kapas |
    xargs -r docker inspect -f '{{.Name}} running={{.State.Running}} restarts={{.RestartCount}}' | sort
}
settled() {
  local before after
  before=$(states)
  sleep "$SETTLE"
  after=$(states)
  if [ "$before" != "$after" ] || grep -q 'running=false' <<<"$after"; then
    printf 'deploy: not every container stayed up:\n%s\n' "$after" >&2
    return 1
  fi
}
up() { compose up -d --build --remove-orphans --wait --wait-timeout "$WAIT" && settled; }

# 1. Every variable compose.yaml requires (${NAME:?…}; the ${NAME:-} ones are optional) needs a value.
# Compose would refuse too, but one at a time: this lists them all before anything changes.
[ -f "$ENV_FILE" ] || fail "no $ENV_FILE: copy .env.example there and fill it in"
missing=()
for name in $(grep -oE '\$\{[A-Z0-9_]+:\?' "$SRC/compose.yaml" | sed -E 's/^\$\{//; s/:\?$//' | sort -u); do
  grep -Eq "^${name}=.+" "$ENV_FILE" || missing+=("$name")
done
((${#missing[@]} == 0)) || fail "empty or missing in $ENV_FILE: ${missing[*]}"
# The password goes into postgres://kapas:<password>@db:5432/kapas: a / @ # ? : or % would break that address.
grep -Eq '^POSTGRES_PASSWORD=[A-Za-z0-9._~-]+$' "$ENV_FILE" ||
  fail "POSTGRES_PASSWORD may only hold letters, digits and . _ ~ - (generate one with: openssl rand -hex 32)"

# One deploy at a time, even when one is started by hand while the runner deploys.
exec 9>"$STACK/.deploy.lock"
flock -n 9 || fail "another deploy is running"

# 2. A backup, when the database runs (not on the very first deploy).
db=$(docker ps -q --filter label=com.docker.compose.project=kapas \
  --filter label=com.docker.compose.service=db --filter status=running)
if [ -n "$db" ]; then
  step "Database backup"
  mkdir -p "$STACK/backups"
  rm -f "$STACK"/backups/*.part
  dump=$STACK/backups/kapas-$(date +%Y%m%d-%H%M%S)-$SHORT.sql.gz
  docker exec "$db" pg_dump -U kapas --clean --if-exists kapas | gzip >"$dump.part"
  mv "$dump.part" "$dump"
  echo "$dump"
  ls -1t "$STACK"/backups/kapas-*.sql.gz | tail -n +"$((KEEP + 1))" | xargs -r rm -f --
fi

# 3. This commit's code, made ready next to the running one, then swapped in.
step "Code of $SHORT"
rm -rf "$APP.new" "$APP.old"
mkdir -p "$APP.new"
git -C "$SRC" archive --format=tar "$COMMIT" | tar -x -C "$APP.new"
ln -s ../.env "$APP.new/.env"
echo "$COMMIT" >"$APP.new/REVISION"
if [ -d "$APP" ]; then mv "$APP" "$APP.old"; fi
mv "$APP.new" "$APP"

# 4. Build, start, wait. Compose builds before it replaces anything, so a failed build leaves the old containers running.
step "Build and start"
if ! up; then
  # Logs can quote secrets (a database address, for one): shown on the machine, never in GitHub's run logs.
  if [ -z "${GITHUB_ACTIONS:-}" ]; then
    step "Last lines of the site and the bot"
    compose logs --no-color --tail 40 web bot >&2 || true
  else
    step "The site's and the bot's logs are on KaNas: cd ~/kapas/app && docker compose logs --tail 60 web bot"
  fi
  [ -d "$APP.old" ] || fail "first deploy of $SHORT failed: see the messages above and docker compose logs"
  previous=$(cut -c1-7 "$APP.old/REVISION" 2>/dev/null || echo "the previous version")
  step "$SHORT failed: putting $previous back"
  rm -rf "$APP.failed"
  mv "$APP" "$APP.failed"
  mv "$APP.old" "$APP"
  up || printf 'deploy: %s did not come back either: see docker compose logs\n' "$previous" >&2
  fail "deploy of $SHORT failed; $previous runs again (the failed code is in $APP.failed)"
fi

# 5. Tidy up: the previous code, and the images only it used.
rm -rf "$APP.old" "$APP.failed"
docker image prune -f --filter label=com.docker.compose.project=kapas >/dev/null
compose ps
step "Online: $SHORT"
