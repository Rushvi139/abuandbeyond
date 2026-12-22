#!/bin/sh
# Finishes the staging setup at pb.flowconnect.sbs. Asks for the two
# passwords (they are typed here, never stored in the repo), then builds,
# copies the live menu in, adds Pushkar & Beyond and its veg menu, and makes
# your owner login. Safe to run again.
#
#   cd /opt/pb-staging && sh scripts/staging-finish.sh
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo ".env is missing — see docs/staging.md"; exit 1; }
docker compose config | grep -q '^name: pb-staging' || { echo "This .env is not the staging one. Stopping."; exit 1; }

if ! grep -q "^STAGING_AUTH='[^']" .env; then
  echo "Choose the password for the whole staging site (the browser asks for it)."
  printf "Site username [staff]: "; read -r gu; gu=${gu:-staff}
  hash=$(openssl passwd -apr1)
  # Single quotes in .env keep the $ signs of the hash as they are.
  sed -i "s|^STAGING_AUTH=.*|STAGING_AUTH='$gu:$hash'|" .env
  echo "Site password saved."
fi

./deploy.sh
sh scripts/staging-copy-config.sh
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q' < scripts/outlets/add-pushkar.sql
docker compose run --rm migrate
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q' < scripts/outlets/copy-menu-to-pushkar.sql
docker compose restart app >/dev/null

if [ "$(docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select count(*) from public.staff_users where role = '"'"'owner'"'"'"')" = "0" ]; then
  echo
  echo "Now your owner login for staging admin."
  printf "Your name: "; read -r name
  printf "Username: "; read -r uname
  stty -echo; printf "Password (8+ characters): "; read -r pw; stty echo; echo
  docker compose run --rm migrate npm run staff -- --name "$name" --username "$uname" --role owner --password "$pw"
fi
echo
echo "Done. Open https://pb.flowconnect.sbs (Pushkar & Beyond). Admin: https://pb.flowconnect.sbs/admin — switch between the two kitchens there."
