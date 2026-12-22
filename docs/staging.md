# Staging — pb.flowconnect.sbs

A second copy of the app on the same VPS, for the multi-outlet work. Own
containers, database and uploads (`pb-staging`). Behind a password, hidden
from search engines. Live (`/opt/abuandbeyond`) is not touched.

## Once

1. DNS: an A record for `pb.flowconnect.sbs` pointing to the VPS.
2. On the VPS:

```sh
git clone -b multi-outlet https://github.com/Rushvi139/abuandbeyond /opt/pb-staging
cd /opt/pb-staging
cp .env.staging.example .env
openssl passwd -apr1            # choose the browser password
openssl rand -hex 24            # POSTGRES_PASSWORD
openssl rand -hex 32            # SESSION_SECRET
nano .env                       # STAGING_AUTH='name:<hash from above>' and the two secrets
docker compose config | grep -E "^name:|container_name"   # must say pb-staging only
./deploy.sh
sh scripts/staging-copy-config.sh
docker compose run --rm migrate npm run staff -- --name "Rushvi" --username rushvi --role owner --password 'CHOOSE-ONE'
```

If any line of the `config` check says `abuandbeyond-…`, stop: `.env` is wrong.

## Later updates

```sh
cd /opt/pb-staging && ./deploy.sh
```

## Rules

- Never copy the live `.env` to staging.
- PayU test keys only; WhatsApp stays blank.
- The copy script wipes staging's test orders, stock entries and spend.
- Take it down (keeps its data): `cd /opt/pb-staging && docker compose down`.
