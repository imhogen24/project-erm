<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


IMPORTANT RULES: 
- This is a monorepo (`docs/MONOREPO/_.md`). The ERM is in `apps/erm` and Academy in `apps/academy`; shared code goes in `packages/`. `bun install`, `dev`, `lint`, `typecheck`, `build` and `test` run from the root; an app's own commands (`db:*`, `test:e2e`, `accounts:doc`) run inside its folder. An app never imports another app.
- Read environment variables from the app's `env.ts` (`import { env } from "@/env"`), never `process.env`; a new variable goes into its schema first.
- A table every app shares goes in `packages/engine/src/db/schema/`; a table, role or list only one app needs goes in that app's `db/schema/`. Migrations are made in the app (`bun run db:generate` in `apps/erm`).
- Every dependency's version lives in the catalog in the root `package.json` (`workspaces.catalog`); an app or package lists it as `"name": "catalog:"`.
- Put all docs in the `docs/` directory. 
- All `.md` naming conventions should follow `docs/[name]/_.md`. 
- Always run the neccesary linters and typecheckers before committing.
- Run `coderabbit review` before committing your changes.
- NEVER push directly to the main branch.
- always use `bun` instead of `npm` or `pnpm`.
- when implementing a new feature, check if the skill needed to complete the task is available.
- In documentation, avoid phase 1, phase 2, and avoid indicating timelines on project stages.
- When a task builds or changes a screen, add it to `apps/erm/scripts/db/preview.ts` (who to log in as, the route, what should be there), then run `bun run accounts:doc` in `apps/erm` so `docs/TEST_ACCOUNTS/_.md` lists it (a test fails if the doc is out of date). For an Academy screen, use `apps/academy/scripts/db/preview.ts` and run `bun run accounts:doc` in `apps/academy`, which writes `docs/ACADEMY_TEST_ACCOUNTS/_.md`. End the task by telling the user the same: who to log in as and which route to visit.
- Do NOT add `Co-Authored-By`, `Claude-Session`, "Generated with Claude Code", or any similar AI-attribution trailer or line to commit messages or PR bodies. Keep commit messages simple, eg. "feat(db): write db schema".


Within one agent session, do not begin a second workstream's branch before the previous one is merged. This applies per session, not repo-wide: different engineers and their agents work in parallel on separate branches.

## Workbook tools
- Before choosing field types for a workbook tool, read `docs/SHEET_COLOUR_CODES/_.md`.
- To colour-code a workbook's tabs in Google Sheets, follow `docs/SHEET_COLOUR_CODING/_.md`.

## UI Rules
- `docs/UI_CONTEXT/_.md` is the single record of how screens look and behave. Read all of it before building or changing any screen or shared component, and load the `frontend-design` skill. Follow its rules exactly; when a rule there and anything else disagree, the file wins.
- Every UI decision goes into `docs/UI_CONTEXT/_.md` in the same change that makes it: a choice the user makes, a correction they give, or a new shared pattern. Write the rule and the code it lives in, and change or remove any rule it replaces. A decision that is only in code or in chat is not made.
- Before saying UI work is done, run the file's checklist (section 8) and check every screen the change touches against it.
- Use stritcly shadcn ui components.
- Use mobile first approach.
- Never mark a page (`apps/*/app/**/page.tsx`) as a Client Component. Pages stay Server Components; push `"use client"` down into the specific leaf component that actually needs interactivity.
