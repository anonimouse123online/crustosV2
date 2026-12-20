# Cloud Run backend setup

## Build-only verification

`cloudbuild.yaml` builds the Dockerfile into a temporary image on the Cloud Build worker. Its smoke script creates a PostgreSQL 18 container with a unique acceptance database and password generated inside the build, runs `prisma migrate deploy`, checks migration status, starts the production API against that database, checks `/api/health`, runs the backend suite, and removes the API and database containers when the test step exits. The existing localhost-only database acceptance test remains skipped; the migration and production API checks use the temporary PostgreSQL container directly. The image is not pushed to Artifact Registry, and this config has no deployment step. `Dockerfile` runs `npm run db:generate` during its build.

The repository-root `.gcloudignore` excludes `.env*` files, credential directories, private-key/certificate files, local dependencies, and generated output from source uploads. `backend/.dockerignore` applies an additional filter to the Docker build context.

Before submitting, inspect the exact upload file list locally, then run the build with your project ID:

```powershell
gcloud meta list-files-for-upload
gcloud builds submit . --project=YOUR_PROJECT_ID --region=us-central1 --config=backend/cloudbuild.yaml
```

If the Cloud Build API is not enabled in the project, enable it once before the submit command:

```powershell
gcloud services enable cloudbuild.googleapis.com --project=YOUR_PROJECT_ID
```

The submit command runs no Cloud Run deployment, does not push to GitHub, does not publish an Artifact Registry image, and does not attach to Cloud SQL or another existing database.

### Cost

The build uses Cloud Build worker time. Google currently lists 2,500 free build-minutes per billing account per month for the default `e2-standard-2` pool, then $0.006 per minute; a 5–15 minute build would be about $0.03–$0.09 if the free allowance is exhausted. Actual time varies with base-image and npm downloads. Standard network-egress and Cloud Logging charges may also apply. This config creates no Cloud SQL instance and stores no image in Artifact Registry.

## Services

The image supports two Cloud Run services:

- **API:** use the image's default command, `node src/server.js`. It reads Cloud Run's `PORT`, binds to `0.0.0.0` in production, and can use minimum zero instances. It does not run the background import queue or cleanup timer in production.
- **Spreadsheet worker:** override the command to `node src/worker-server.js` and set `IMPORT_WORKER_MODE=true`. Keep at least one instance with instance-based billing so CPU remains available outside requests. The worker polls persisted jobs, claims each with an atomic PostgreSQL status update, and recovers processing jobs only after their five-minute heartbeat becomes stale. Multiple worker instances can share the queue safely.

Keep the worker at minimum one instance, set a maximum based on Cloud SQL connection capacity, and use internal ingress. The worker exposes only `/healthz` and `/readyz`. The API can use request-based billing and minimum zero.

## Environment and secrets

Set on both services:

- `NODE_ENV=production`
- `DATABASE_URL` from Secret Manager. For Cloud SQL sockets, Prisma accepts a URL like `postgresql://APP_USER:APP_PASSWORD@localhost/CRUSTOS_DB?host=/cloudsql/PROJECT:REGION:INSTANCE&connection_limit=5&pool_timeout=10&schema=public`. URL-encode reserved characters in credentials.
- `JWT_SECRET` from Secret Manager. Use at least 32 random characters with at least 12 distinct characters; do not use an example or placeholder value.
- `FRONTEND_ORIGIN` as comma-separated exact HTTPS origins without paths or wildcards.
- `IMPORT_JOB_CONCURRENCY=1` to keep each worker instance's import concurrency bounded.
- Container port `8080`. Cloud Run injects `PORT`; explicitly setting `PORT=8080` is optional.
- Attach the Cloud SQL instance and assign the runtime service account the Cloud SQL Client role when using Cloud SQL.

CORS allows only the configured frontend origins. Authentication remains the existing bearer JWT flow, and route role and branch checks are unchanged. CORS does not grant API access.

## Migration procedure

Do not run migrations from API startup. Review the release and confirm a recoverable backup, then execute one Cloud Run Job using the built image and command `npm run db:deploy:production`. Attach the production database and provide `NODE_ENV=production`, `DATABASE_URL`, and `CRUSTOS_CONFIRM_MIGRATIONS=YES` to the job. Run it once before routing traffic to an application revision that requires the new schema. The script invokes `prisma migrate deploy` and does not create migrations.

Existing `db:migrate`, `db:deploy`, admin setup, demo seed, and demo removal commands stay restricted to the local `crustos_v2` database. Demo seeding remains disabled in production. This preparation did not run the production migration procedure or connect to a production database.
