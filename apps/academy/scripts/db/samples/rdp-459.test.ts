import { asc, eq, inArray } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"

import {
  closingPayments,
  emailLog,
  people,
  projectLinks,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import "@/lib/tools"
import { tableOf } from "@/lib/gate"
import { DESIGN_BASIS, RESEARCH_VAULT } from "@/lib/tool-id"
import { readLinked } from "@/server/linked/read-linked"
import { startingValues } from "@/server/phases/starting-values"
import { readShownScreen } from "@/server/phases/shown-screen"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { FINISHED_RESEARCH, finishedLead, finishedResearch } from "./rdp-459"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 60_000 })

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

it("seeds finished research and the line started from it, and changes nothing the second time", async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const all = withSamples([finishedResearch])

  await seed(testDatabaseUrl(), all)

  const [research] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, FINISHED_RESEARCH))

  const [link] = await database
    .select()
    .from(projectLinks)
    .where(eq(projectLinks.sourceProjectId, research!.id))

  const ids = [research!.id, link!.projectId]

  const everything = async () => ({
    projects: await database
      .select()
      .from(projects)
      .where(inArray(projects.id, ids))
      .orderBy(asc(projects.id)),
    count: await database.$count(projects),
    phases: await database
      .select()
      .from(projectPhases)
      .where(inArray(projectPhases.projectId, ids))
      .orderBy(asc(projectPhases.projectId), asc(projectPhases.workbook)),
    records: await database
      .select()
      .from(toolRecords)
      .where(inArray(toolRecords.projectId, ids))
      .orderBy(asc(toolRecords.id)),
    payments: await database.select().from(closingPayments),
    // Each through a transport that sends nothing.
    emails: await database.$count(emailLog),
  })

  const first = await everything()

  expect(research).toMatchObject({ status: "completed" })
  expect(first.payments).toMatchObject([
    { bought: "research_with_design", settledHow: "paid", isSplit: false },
  ])
  expect(first.records.filter(({ projectId }) => projectId !== research!.id))
    // The first phase of the line is open, and nothing is saved in it.
    .toEqual([])
  expect(
    first.phases
      .filter(({ projectId }) => projectId === link!.projectId)
      .map(({ workbook, state }) => [workbook, state])
  ).toEqual([["03C", "open"]])

  const [leader] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, finishedLead.email))

  const ctx = { database, actor: leader!.id }

  const { rows, whyNone, paidDesign } = await readLinked({
    ctx,
    input: { projectId: research!.id },
  })

  expect(rows.map(({ result, status }) => [result.id, status])).toEqual([
    ["HND-01", "waiting"],
    ["HND-02", "started"],
  ])
  expect(whyNone).toBe("Academy Free allows 1 active project.")
  expect(paidDesign).toEqual({})

  const { worked } = (await readShownScreen({
    ctx,
    input: { projectId: research!.id, toolId: RESEARCH_VAULT },
  }))!

  const line = first.projects.find(({ id }) => id === link!.projectId)!

  expect(tableOf(worked, "handoffs").map(({ status }) => status)).toEqual([
    "Ready to start",
    `Started, ${line.requestId}`,
    "No project",
  ])
  expect(
    tableOf(
      await startingValues(ctx, { projectId: line.id, toolId: DESIGN_BASIS }),
      "designBasis"
    ).map(({ value }) => value)
  ).toEqual([1000, 42, 12, undefined, undefined, undefined])

  await seed(testDatabaseUrl(), all)
  expect(await everything()).toEqual(first)
})
