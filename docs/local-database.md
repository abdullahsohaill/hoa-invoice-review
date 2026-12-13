# Local Supabase checks

`supabase/config.jsonc` and `supabase/migrations/` define the local schema. The sample rows are loaded separately from processed case data so migration resets do not alter the source dataset.

From the repository root:

- `pnpm db:start` starts local Postgres.
- `pnpm db:reset` rebuilds it from migrations.
- `pnpm db:test` runs the pgTAP access and audit tests.
- `pnpm db:seed` loads the case data through PostgREST. It needs Auth and PostgREST too; start those local services with `pnpm exec supabase start --exclude studio,imgproxy,realtime,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta` and put the local values in `.env.local`.
- The seed script refuses non-local URLs by default. To seed a hosted project, first confirm the URL and key, then use `ALLOW_REMOTE_SEED=1 pnpm db:seed`. Do not commit or paste the secret key into source control.
- `pnpm exec supabase stop` stops the local services when you are done.

To replay the migration against an already-created local database:

```sh
docker exec -i supabase_db_hoa-invoice-review psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/migrations/202612130001_initial_schema.sql
```

The local stack does not connect to a hosted Supabase project.
