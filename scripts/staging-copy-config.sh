#!/bin/sh
# Copy the live menu, recipes and settings into STAGING. No customers, orders,
# staff, vendors or money. Live is only read. Replaces those tables in staging
# and wipes staging's own test orders, stock entries and spend.
#
# Run on the server, after staging is up and migrated:
#   sh scripts/staging-copy-config.sh
set -eu

LIVE_DB_CONTAINER=abuandbeyond-db
STG_DB_CONTAINER=pb-staging-db
LIVE_APP_CONTAINER=abuandbeyond-app
STG_APP_CONTAINER=pb-staging-app

TABLES="orders categories stations pack_kits menu_items option_groups options addons menu_item_addons ingredients recipe_lines recipes recipe_photos expense_categories settings"

# overridable so the copy can be tested without Docker
: "${DUMP_LIVE:=docker exec $LIVE_DB_CONTAINER sh -c 'exec pg_dump -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" \"\$@\"' --}"
: "${PSQL_STG:=docker exec -i $STG_DB_CONTAINER sh -c 'exec psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" \"\$@\"' --}"

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

flags=""
for t in $TABLES; do flags="$flags -t public.$t"; done

# dump first: if reading live fails, staging is left as it was
{
  echo "set session_replication_role = replica;"
  echo "truncate $(echo $TABLES | tr ' ' ',') cascade;"
  eval "$DUMP_LIVE --data-only --no-owner ${flags# -t public.orders}"
  # no live payment address on a test site, and no staff ids that don't exist here
  echo "delete from public.settings where key in ('upi', 'upi_id', 'kitchen_override');"
  echo "update public.recipes set updated_by = null;"
} > "$tmp"

eval "$PSQL_STG -v ON_ERROR_STOP=1 --single-transaction -q" < "$tmp" > /dev/null

if [ "${SKIP_FILES:-0}" != "1" ]; then
  # dish and recipe photos only; bills and customer uploads stay on live
  for d in menu recipes; do
    if docker exec "$LIVE_APP_CONTAINER" test -d "/data/uploads/$d"; then
      docker exec "$LIVE_APP_CONTAINER" tar cf - -C /data/uploads "$d" \
        | docker exec -i "$STG_APP_CONTAINER" tar xf - -C /data/uploads
    fi
  done
fi
echo "staging now has the live menu, recipes and settings"
