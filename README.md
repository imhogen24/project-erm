# IMHOGEN ERM

This repository holds IMHOGEN's apps and the code they share. The ERM, in `apps/erm`, is the web app version of IMHOGEN's engineering SOP — the process that currently lives in a stack of spreadsheets and takes a project from "someone emailed us about a machine" all the way through design, fabrication, QA, delivery, and post-delivery support.

If you haven't read the process itself yet, start there before touching code:

- `docs/dev_docs/README.md` — the SOP/QMS overview, the 13 workbooks, how a project moves through them
- `docs/dev_docs/CRITICAL_DATA_STRUCTURE/` — the permissions matrix (who can touch what), the SSOT fields, and the metadata schema every record in the system is built from

Those docs describe the business. This README is about the codebase.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16, React 19 |
| UI | Tailwind v4, shadcn/ui |
| Hosting | Vercel |
| Database | Postgres (Neon) |
| ORM | Drizzle |
| Auth | Better-Auth |
| File storage | Cloudflare R2 |
| Email | Resend |
| Background jobs | Inngest |
| Data fetching | Server Actions + RSC |
| Forms | Zod, React Hook Form |
| PDFs | React-PDF, pdf-lib |
| Contract signing | Internal approve/sign flow |
| Testing | Vitest, Playwright |
| Linting | ESLint, Prettier, Oxlint, @shadcn/lint |
| Env vars | dotenvx (`.env.development`, encrypted) |
| Git hooks | Lefthook |
| CI | GitHub Actions |
| Observability | Sentry |
| Package manager | bun (workspaces) |
| Monorepo tasks | Turborepo |

## Repository layout

```
apps/erm/           the ERM app (WB01 to WB14)
apps/academy/       IMHOGEN Academy Studios, for student project teams
packages/engine/    the engine every app shares: the shared tables, audit log, numbers, email, file storage
packages/ui/        shared UI: shadcn, shared components, the design system's CSS
packages/tsconfig/  shared TypeScript settings
docs/               all docs, for every app
tools/              the oxlint plugin
scripts/            repo scripts (git filter, migration check, sheet colour-coding)
```

The plan for the monorepo, and for the apps still to come, is in `docs/MONOREPO/_.md`.

## Running it locally

Requires [Docker](https://docs.docker.com/get-docker/) and [bun](https://bun.sh).

```bash
bun install   # once, at the repository root
bun run dev   # starts the database, applies new migrations, runs the ERM
```

The ERM opens at http://localhost:3000. `bun run dev:academy`, also from the root, does the same for Academy, at http://localhost:3001. Both can run at once, each in its own terminal.

`bun run lint`, `typecheck`, `build` and `test` also run from the root, for every app. Each app's own commands run inside its folder.

The app uses a Postgres database in Docker. `bun dev` starts it if needed, applies any new migrations, and runs the seed script. Production uses Neon. The database runs on port 5433 so it does not clash with a Postgres you already have.

| Command (in `apps/erm`) | What it does |
|---|---|
| `bun run db:down` | Stop the Docker database (`bun dev` starts it) |
| `bun run db:generate` | Generate a migration from schema changes |
| `bun run db:migrate` | Apply migrations to `erm_dev` |
| `bun run db:seed` | Run the seed script |
| `bun run db:reset` | Wipe `erm_dev`, add empty local copies of the website tables, then migrate and seed it again |
| `bun run test` | Run the tests against `erm_test` |
| `bun run test:e2e` | Run the Playwright browser tests |

The same commands work in `apps/academy`, on Academy's own databases, `academy_dev` and `academy_test`. They are on the same Postgres server. `bun run dev:academy` creates them when they are missing (`db:create`), so a computer that already ran the ERM needs nothing extra. Its seeded people, all with the password `password`, and its screens to check are in `docs/ACADEMY_TEST_ACCOUNTS/_.md`.

### Seed users

The seed script adds a project named "Demo Project" and one person per role, each holding only that role on it. Every account uses the password `password`. This is for local development only: the script refuses to run against a database that is not on localhost. Running it again adds back only the users that are missing.

| Role | Email |
|---|---|
| Client | `client@example.com` |
| OM | `om@example.com` |
| PM | `pm@example.com` |
| LE | `le@example.com` |
| AE | `ae@example.com` |
| LD | `ld@example.com` |
| FO | `fo@example.com` |
| CA | `ca@example.com` |
| HE | `he@example.com` |
| PO | `po@example.com` |
| IO | `io@example.com` |
| WS | `ws@example.com` |
| T | `t@example.com` |
| QA | `qa@example.com` |
| LFE | `lfe@example.com` |
| LO | `lo@example.com` |
| CR | `cr@example.com` |
| IT/Admin | `it-admin@example.com` |
| MKT | `mkt@example.com` |

`.env.development` is encrypted and safe to have in git. To decrypt it locally you need the private key — ask a teammate for it (it's not in git) and either let dotenvx store it in your OS keychain on first use, or drop it into a local `apps/erm/.env.keys` file as `DOTENV_PRIVATE_KEY_DEVELOPMENT=...`. Academy's `.env.development` is encrypted with the same key and reads it from the same place, so there is no second key to set up.

## The first IT/Admin in production

A new production system has nobody who can invite staff. Make the first IT/Admin once with `bun run admin:create` in `apps/erm`; how and when is in `docs/DEPLOYMENT/_.md`.

## Before you open a PR

- `bun run lint`
- `bun run typecheck`
- `bun run build`
- `bun run test`
- `bun run test:e2e` (in `apps/erm` or `apps/academy`, for the app you changed)
- `coderabbit review`

The full set of rules for how we work in this repo — docs conventions, what "always use bun" actually means, how skills get picked up, branch/commit rules — lives in `AGENTS.md`. Read it. It's short and it's enforced.

One thing worth repeating here because it trips people up: this Next.js build has breaking changes from what you've seen before. Check `node_modules/next/dist/docs/` before you write anything that touches routing, data fetching, or caching — don't assume it works the way it used to.
