# Parts Studio

Internal Family Systems (IFS) mapping workspace — Next.js 15, Prisma, Postgres, NextAuth.

## Run it locally

Goal: clone → one setup command → log in with a seeded user and explore a sample map. No Google, OpenAI, PostHog, or production secrets required.

### Prerequisites

- Node.js 20+
- [pnpm](https://pnpm.io/installation)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for local Postgres)

### Steps

```bash
pnpm setup:local   # starts Postgres, writes .env, migrates, seeds
pnpm dev           # http://localhost:3000
```

`setup:local` will:

1. Copy `.env.example` → `.env` if you don’t already have one
2. Start Postgres via `docker compose`
3. Install dependencies
4. Apply migrations and sync the schema
5. Seed a demo user and sample map

### How to log in

Open [http://localhost:3000/login](http://localhost:3000/login):

| Field    | Value              |
|----------|--------------------|
| Email    | `local@parts.studio` |
| Password | `localdev123`        |

You should land on the dashboard with **Sample IFS Map — Critic & Protector**. Open it to see parts, a tension, impressions, and journal entries.

Google sign-in only appears if `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Tension-session AI uses a local stub when the selected provider key is missing, so local setup does not need OpenAI. Other AI routes still need `OPENAI_API_KEY`. Without `NEXT_PUBLIC_POSTHOG_KEY`, analytics is skipped.

### Tension-session AI

“Get the story” and “Work toward resolution” use the tuned guide prompts in `src/lib/ai/prompts/`. The OpenAI adapter calls the Responses API.

| Variable | Production value |
|----------|------------------|
| `AI_PROVIDER` | `openai` |
| `AI_MODEL` | `gpt-6.2-sol` |
| `OPENAI_API_KEY` | Your OpenAI key |

If `AI_PROVIDER=openai` is set and `OPENAI_API_KEY` is missing, the app falls back to the stub so local development still works. Anthropic and xAI stay available through `AI_PROVIDER` plus their own keys.

### Useful scripts

| Script | What it does |
|--------|----------------|
| `pnpm setup:local` | First-time (or re) setup |
| `pnpm dev` | Dev server (Turbopack) |
| `pnpm db:up` / `pnpm db:down` | Start / stop Postgres |
| `pnpm db:migrate` | `migrate deploy` + `db push` (local schema sync) |
| `pnpm db:seed` | Re-seed demo user + map |
| `pnpm db:reset` | Wipe DB volume, migrate, re-seed |

### Reset the database

```bash
pnpm db:reset
```

That removes the Docker volume, brings Postgres back, migrates, and re-seeds. Your `.env` is left alone.

### Troubleshooting

| Problem | Fix |
|---------|-----|
| `Docker is installed but not running` | Open Docker Desktop, wait until it’s ready, re-run `pnpm setup:local` |
| Port 5432 already in use | Stop the other Postgres, or change the host port in `docker-compose.yml` and `DATABASE_URL` |
| Login fails after schema changes | `pnpm db:reset` then try `local@parts.studio` / `localdev123` again |
| `NEXTAUTH` / session weirdness | Confirm `NEXTAUTH_URL=http://localhost:3000` and restart `pnpm dev` |
| Tension-session AI uses stub replies | Expected without a provider key. Set `AI_PROVIDER=openai`, `AI_MODEL=gpt-6.2-sol`, and `OPENAI_API_KEY` to call OpenAI. |
| Other AI features fail | Expected without `OPENAI_API_KEY` — add a key to `.env` only if you need them |

See `.env.example` for every variable and which ones are required locally.

### Encryption (local)

`setup:local` ensures a `VAULT_KMS_KEY` is present so Tier 1 Standard encryption works without AWS. If an older local `.env` is missing that key, local/dev falls back to `NEXTAUTH_SECRET` automatically — no re-run of setup required after pulling. Account → **Privacy & Encryption** shows the current vault tier and the opt-in Zero-Knowledge Vault flow. Never commit real KMS keys.
