import path from "node:path"

import { format, resolveConfig } from "prettier"

import { docsFolder } from "@/lib/docs-folder"

import { previews } from "./preview"
import { SEED_PASSWORD, seedPeople } from "./seed-data/people"

export const ACCOUNTS_DOC = path.join(docsFolder, "ACADEMY_TEST_ACCOUNTS/_.md")

function screens() {
  return previews
    .map((preview) =>
      [
        `### ${preview.screen}`,
        "",
        `- Log in as: ${preview.loginAs ?? "nobody, it is open without signing in"}`,
        `- Go to: \`${preview.path}\``,
        `- You see: ${preview.expect}`,
      ].join("\n")
    )
    .join("\n\n")
}

function accountsTable() {
  return [
    "| Name | Email | Who |",
    "| ---- | ----- | --- |",
    ...seedPeople.map(
      ({ name, email, who }) => `| ${name} | ${email} | ${who} |`
    ),
  ].join("\n")
}

// Academy's local test accounts and the screens to check with them, written
// from the seed and the previews, so it never drifts from them. Formatted as
// the repo formats Markdown.
export async function accountsDoc() {
  const config = await resolveConfig(ACCOUNTS_DOC)

  return format(markdown(), { ...config, parser: "markdown" })
}

function markdown() {
  return `# Academy test accounts

Who to log in as in IMHOGEN Academy Studios on your own computer, and the screens to check. Start it with \`bun run dev:academy\` at the repository root and open http://localhost:3001.

Written by \`bun run accounts:doc\` (in \`apps/academy\`) from \`apps/academy/scripts/db/seed-data/\` and \`apps/academy/scripts/db/preview.ts\`; do not edit it by hand.

## Accounts

Sign in at http://localhost:3001/sign-in. Every account's password is \`${SEED_PASSWORD}\`, and every email is already confirmed. Nothing sent to these addresses reaches a real inbox.

${accountsTable()}

## Screens to check

${screens()}
`
}
