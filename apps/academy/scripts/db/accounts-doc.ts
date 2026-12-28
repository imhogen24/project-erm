import path from "node:path"

import { format, resolveConfig } from "prettier"

import { docsFolder } from "@/lib/docs-folder"

import { plans } from "@/db/plans"
import { personaNames } from "@/lib/account-details"

import { withSamples } from "./all-samples"
import { previews } from "./preview"
import { SEED_PASSWORD, type SeedPerson } from "./seed-data"

const all = withSamples()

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

function whoIs({ isStaff, isFinance, details }: SeedPerson) {
  if (isStaff) {
    return "IMHOGEN staff"
  }

  if (isFinance) {
    return "Finance staff"
  }

  return details ? personaNames[details.persona] : "Not set up yet"
}

function accountsTable() {
  return [
    "| Name | Email | Who |",
    "| ---- | ----- | --- |",
    ...all.people.map(
      (person) => `| ${person.name} | ${person.email} | ${whoIs(person)} |`
    ),
  ].join("\n")
}

function workspacesTable() {
  return [
    "| Workspace | Plan | Owner | Members |",
    "| --------- | ---- | ----- | ------- |",
    ...all.workspaces.map(
      ({ name, plan, owner, members }) =>
        `| ${name} | ${plans[plan].name} | ${owner.name} | ${members.map((member) => member.name).join(", ")} |`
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

Written by \`bun run accounts:doc\` (in \`apps/academy\`) from \`preview.ts\`, \`seed-data.ts\` and \`samples/\` in \`apps/academy/scripts/db/\`; do not edit it by hand.

## Accounts

Sign in at http://localhost:3001/sign-in. Every account's password is \`${SEED_PASSWORD}\`, and every email is already confirmed. Nothing sent to these addresses reaches a real inbox.

${accountsTable()}

## Workspaces

A person signs in to the workspace they joined first, and joins their own before anyone else's. A database seeded before these workspaces keeps its old ones too: run \`bun run db:reset\` in \`apps/academy\` to start again.

${workspacesTable()}

## Screens to check

${screens()}
`
}
