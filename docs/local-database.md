# Local Supabase checks

`supabase/config.jsonc` and `supabase/migrations/` define the local schema. The sample rows are loaded separately from processed case data so migration resets do not alter the source dataset.

From the repository root:

- `pnpm db:start` starts local Postgres.
- `pnpm db:reset` rebuilds it from migrations.
- `pnpm db:test` runs the pgTAP access and audit tests.
- `pnpm db:seed` loads the case data through PostgREST. It needs Auth and PostgREST too; start those local services with `pnpm exec supabase start --exclude studio,imgproxy,realtime,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta` and put the local values in `.env.local`.

To replay the migration against an already-created local database:

```sh
docker exec -i supabase_db_hoa-invoice-review psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/migrations/202612130001_initial_schema.sql
```

The local stack does not connect to a hosted Supabase project.
