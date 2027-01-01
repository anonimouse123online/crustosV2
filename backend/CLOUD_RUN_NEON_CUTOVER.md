# Neon database connection handoff

## Verified destination

- Neon database: `crustos_v2_copy_20261220_108c30df`
- The existing `neondb` was non-empty and was left unchanged.
- The imported database matched the local source across all 33 public tables, row fingerprints, columns, constraints, indexes, extensions, Prisma migration records, and sequence definitions and current values.

## Secret values to prepare

Store connection strings in Secret Manager. Do not put them in source files, command arguments, build uploads, or Cloud Run plain environment variables.

- API and spreadsheet worker `DATABASE_URL`: use the Neon pooled endpoint (hostname retains `-pooler`) and set its database path to `/crustos_v2_copy_20261220_108c30df`.
- A production migration job `DATABASE_URL`, when a future release needs migrations: use the direct endpoint (remove `-pooler`) with the same database path. The data copy already includes the source Prisma migration history, so no migration job was run for this copy.

The existing DPAPI-protected URL supplied for this task points to `neondb`; do not reuse it as either target secret without changing its database path.

## Stage a service revision after supplying project details

The `gcloud` CLI is not installed on this laptop, and the repository does not identify the Cloud Run project, region, or service names. Once those values and the Secret Manager secret/version are known, stage each service with no traffic:

```powershell
gcloud run services update API_SERVICE `
  --project=PROJECT_ID --region=REGION --no-traffic `
  --update-secrets=DATABASE_URL=CRUSTOS_NEON_RUNTIME_DATABASE_URL:VERSION

gcloud run services update WORKER_SERVICE `
  --project=PROJECT_ID --region=REGION --no-traffic `
  --update-secrets=DATABASE_URL=CRUSTOS_NEON_RUNTIME_DATABASE_URL:VERSION
```

Keep the existing `JWT_SECRET`, `FRONTEND_ORIGIN`, and other service settings. Validate the staged revision against the imported database, including the deployed application version's schema compatibility, before changing traffic. Do not run a migration job unless a later application release requires a schema migration.

No Secret Manager resource, Cloud Run service, job, revision, or traffic setting was changed during this database copy.
