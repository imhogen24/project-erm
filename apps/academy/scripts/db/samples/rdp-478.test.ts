import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { meetingMinutes, people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readMinutes } from "@/server/minutes/read-minutes"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import { HUDDLE, suggestedTasks } from "./rdp-478"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([suggestedTasks])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function huddleFor(email: string) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  const [draft] = await database
    .select({ id: meetingMinutes.id, projectId: meetingMinutes.projectId })
    .from(meetingMinutes)
    .innerJoin(projects, eq(projects.id, meetingMinutes.projectId))
    .where(
      and(
        eq(projects.requestId, "IGA-2026-478"),
        eq(meetingMinutes.title, HUDDLE)
      )
    )

  return readMinutes({
    ctx: { database, actor: person!.id },
    input: { projectId: draft!.projectId, minutesId: draft!.id },
  })
}

const lead = () => huddleFor("suggest.lead@university.example")

it("has a draft with three suggestions that wait", async () => {
  const { state, maySuggest, suggestions, values } = await lead()

  expect({ state, maySuggest }).toEqual({ state: "draft", maySuggest: true })
  expect(values.decisions).toEqual([])
  expect(
    suggestions.map(({ title, cells, quote }) => ({ title, cells, quote }))
  ).toEqual([
    {
      title: "New task",
      cells: [
        { label: "Action Description", now: "Weigh the drum" },
        { label: "Assignee", now: "Ama Serwaa" },
        { label: "Due Date", now: "18 Dec 2026" },
        { label: "Priority", now: "" },
      ],
      quote: "Ama will weigh the drum by 18 December",
    },
    {
      title: "New decision",
      cells: [
        { label: "Decision", now: "Use 2 mm punched sheet" },
        { label: "Why", now: "It is in stock" },
      ],
      quote: "We go with the 2 mm punched sheet",
    },
    {
      title: "Change to ACT-01",
      cells: [{ label: "Due Date", now: "21 Dec 2026", was: "" }],
      quote: "Order the bearing by Monday the 21st",
    },
  ])
})

it("lets the supervisor read them, and not ask", async () => {
  const { maySuggest, suggestions, me } = await huddleFor(mensahBonsu.email)

  expect({ maySuggest, isStudent: me.isStudent }).toEqual({
    maySuggest: false,
    isStudent: false,
  })
  expect(suggestions).toHaveLength(3)
})

it("stays the same when it is seeded again", async () => {
  const first = await lead()

  await seed(testDatabaseUrl(), all)
  expect(await lead()).toEqual(first)
})
