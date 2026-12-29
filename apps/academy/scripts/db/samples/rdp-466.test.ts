import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { problemsOf } from "@/lib/project-emails/rules"
import { listEmails, readEmail } from "@/server/project-emails/read-emails"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { emailsSample } from "./rdp-466"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([emailsSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function as(email: string) {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = $1 AND projects.request_id = 'IGA-2026-466'`,
    [email]
  )

  const { actor, id: projectId } = rows[0]!

  return { ctx: { database, actor }, projectId }
}

it("has one draft, which only lacks its date, and one sent email", async () => {
  const { ctx, projectId } = await as("emails.lead@university.example")
  const { drafts, sent } = await listEmails({ ctx, input: { projectId } })

  expect(drafts).toMatchObject([
    {
      subject: "Request to visit Asante Palm Oil Mill",
      by: "Efua Lamptey",
      state: "draft",
    },
  ])
  expect(sent).toMatchObject([
    {
      subject: "Request for a quotation: drum shaft",
      recipientName: "Mr. Kwame Boakye",
    },
  ])

  const draft = await readEmail({
    ctx,
    input: { projectId, emailId: drafts![0]!.id },
  })

  expect(
    draft.kind === "draft" && problemsOf(draft.values).map(({ line }) => line)
  ).toEqual(["Replace [Date] in the message."])
})

it("shows its observer only what was sent, and changes nothing when it runs again", async () => {
  const { ctx, projectId } = await as("emails.observer@university.example")
  const before = await listEmails({ ctx, input: { projectId } })

  expect(before.drafts).toBeUndefined()
  expect(before.sent).toHaveLength(1)

  const rowsNow = async () =>
    (await database.pool.query("SELECT * FROM project_emails ORDER BY id")).rows

  const rows = await rowsNow()

  await seed(testDatabaseUrl(), all)
  expect(await rowsNow()).toEqual(rows)
})
