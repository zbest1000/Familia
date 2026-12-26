# @familia/seed-tool

Seeds the local dev database with the 6 primary personas from [docs/01_PERSONAS.md](../../docs/01_PERSONAS.md). Idempotent — safe to run repeatedly.

## Safety

Refuses to run unless `MIGRATION_DATABASE_URL` contains `familia_dev` or `familia_test`. For a development database with another name, such as Neon's default `neondb`, set `FAMILIA_SEED_OK=1`. **Never set it for production**: nothing else stops the tool.

## Run

```bash
pnpm dev:seed
# or directly:
pnpm --filter @familia/seed-tool seed
```
