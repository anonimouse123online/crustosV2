#!/usr/bin/env bash
set -euo pipefail

test_image='crustos-backend:cloud-build-test'
postgres_container='crustos-cloudbuild-temporary-postgres'
api_container='crustos-cloudbuild-temporary-api'
postgres_alias='crustos-cloudbuild-temporary-postgres'
database_user='postgres'
test_identifiers="$(docker run --rm --network=cloudbuild --entrypoint=node "$test_image" -e "const crypto = require('node:crypto'); const hex = bytes => crypto.randomBytes(bytes).toString('hex'); console.log([hex(6), hex(32), hex(32) + '0123456789abcdef'].join(':'))")"
IFS=: read -r database_suffix test_database_password test_jwt_secret <<< "$test_identifiers"
database_name="crustos_v2_acceptance_test_${database_suffix}"
test_database_url="postgresql://${database_user}:${test_database_password}@${postgres_alias}:5432/${database_name}?schema=public"

cleanup() {
  docker rm --force "$api_container" "$postgres_container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run --detach \
  --name "$postgres_container" \
  --network=cloudbuild \
  --network-alias "$postgres_alias" \
  --env "POSTGRES_DB=${database_name}" \
  --env "POSTGRES_USER=${database_user}" \
  --env "POSTGRES_PASSWORD=${test_database_password}" \
  postgres:18-alpine >/dev/null

postgres_ready=false
for attempt in {1..60}; do
  if docker exec "$postgres_container" pg_isready -U "$database_user" -d "$database_name" >/dev/null 2>&1; then
    postgres_ready=true
    break
  fi
  sleep 1
done

if [[ "$postgres_ready" != true ]]; then
  docker logs "$postgres_container"
  echo 'Temporary PostgreSQL did not become ready within 60 seconds.' >&2
  exit 1
fi

docker run --rm --network=cloudbuild \
  --env NODE_ENV=production \
  --env "DATABASE_URL=${test_database_url}" \
  --env CRUSTOS_CONFIRM_MIGRATIONS=YES \
  "$test_image" npm run db:deploy:production

docker run --rm --network=cloudbuild \
  --env "DATABASE_URL=${test_database_url}" \
  "$test_image" npm exec -- prisma migrate status

migration_count="$(docker exec "$postgres_container" psql -U "$database_user" -d "$database_name" -Atqc \
  'SELECT COUNT(*) FROM public."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;')"
if [[ ! "$migration_count" =~ ^[0-9]+$ ]] || (( migration_count == 0 )); then
  echo 'The temporary PostgreSQL database has no successfully applied migrations.' >&2
  exit 1
fi
echo "Successfully applied migration count: ${migration_count}"

docker run --detach \
  --name "$api_container" \
  --network=cloudbuild \
  --env NODE_ENV=production \
  --env "DATABASE_URL=${test_database_url}" \
  --env "JWT_SECRET=${test_jwt_secret}" \
  --env FRONTEND_ORIGIN=https://cloud-build.crustos.invalid \
  --env PORT=8080 \
  "$test_image" >/dev/null

api_ready=false
for attempt in {1..30}; do
  if docker exec "$api_container" node -e "fetch('http://127.0.0.1:8080/api/health').then(async response => { const body = await response.json(); process.exit(response.ok && body.database === 'ready' ? 0 : 1); }).catch(() => process.exit(1))" >/dev/null 2>&1; then
    api_ready=true
    break
  fi
  sleep 1
done
if [[ "$api_ready" != true ]]; then
  docker logs "$api_container"
  echo 'The production API container did not become healthy against temporary PostgreSQL.' >&2
  exit 1
fi
echo 'Production API health check passed against temporary PostgreSQL.'

docker run --rm --network=cloudbuild \
  --env NODE_ENV=test \
  --env "DATABASE_URL=${test_database_url}" \
  --env CRUSTOS_RUN_DATABASE_ACCEPTANCE=false \
  "$test_image" npm test
