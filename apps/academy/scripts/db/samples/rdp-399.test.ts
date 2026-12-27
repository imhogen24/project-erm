import { and, asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  people,
  phaseSubmissions,
  projectLimits,
  projects,
  phaseTestExplanations,
  toolRecords,
} from "@/db/schema"
import { readPhase } from "@/server/phases/read-phase"
import { readThesis } from "@/server/thesis/read-thesis"

import { seed } from "../seed-users"

vi.setConfig({ testTimeout: 60_000 })

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

it("writes the thesis of IGA-2026-399 after its phases went through the app's steps, once", async () => {
  await seed(testDatabaseUrl())

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, "IGA-2026-399"))

  const [yaa] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, "thesis.lead@university.example"))

  const projectId = project!.id
  const ctx = { database, actor: yaa!.id }

  const read = async () => ({
    submissions: await database
      .select({
        workbook: phaseSubmissions.workbook,
        decision: phaseSubmissions.decision,
        isThesisOnly: phaseSubmissions.isThesisOnly,
        decidedAt: phaseSubmissions.decidedAt,
      })
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.projectId, projectId))
      .orderBy(asc(phaseSubmissions.submittedAt)),
    records: await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, projectId))
      .orderBy(asc(toolRecords.toolId)),
    limits: await database
      .select({ limit: projectLimits.limit, value: projectLimits.value })
      .from(projectLimits)
      .where(eq(projectLimits.projectId, projectId))
      .orderBy(asc(projectLimits.limit)),
    texts: await database
      .select()
      .from(phaseTestExplanations)
      .where(eq(phaseTestExplanations.projectId, projectId)),
  })

  const first = await read()

  expect(
    first.submissions.map(({ workbook, decision, isThesisOnly, decidedAt }) => [
      workbook,
      decision,
      isThesisOnly,
      decidedAt?.toISOString().slice(0, 10),
    ])
  ).toEqual([
    ["02A", "approved", false, "2026-10-01"],
    ["02B", "approved", false, "2026-10-16"],
    ["02F", "approved", true, "2026-12-16"],
  ])
  expect(first.limits.map(({ value }) => Number(value))).toEqual([4200, 65])
  expect(first.texts).toHaveLength(1)

  const { chapters, totals, standing } = await readThesis({
    ctx,
    input: { projectId },
  })

  expect(standing.state).toBe("open")
  expect(totals).toEqual({ chapters: 10, started: 3, pages: 20 })
  expect(
    chapters.flatMap(({ id, sections }) =>
      sections.map(({ heading }) => [id, heading])
    )
  ).toEqual([
    ["CH-02", "Summary"],
    ["CH-03", "What the machine must do"],
    ["CH-03", "Where the system ends"],
    ["CH-04", "Comparing the concepts"],
  ])

  // What was picked, as the version in force has it.
  expect(
    chapters.flatMap(({ id, sections }) =>
      sections.flatMap(({ approved }) =>
        approved.map((part) => [
          id,
          part.isRemoved ? "Removed" : `${part.name}, version ${part.version}`,
        ])
      )
    )
  ).toEqual([
    [
      "CH-03",
      "P1.6 Master Design Spec: Master design specification, version 1",
    ],
    ["CH-03", expect.stringMatching(/^P1.1 Design Brief: .*, version 1$/)],
    ["CH-04", "P4.3 Believe & Pugh: Weighted Pugh matrix, version 1"],
  ])

  // The last phase lists the test that still failed.
  const { limitations } = await readPhase({
    ctx,
    input: { projectId, workbook: "02G" },
  })

  expect(limitations.flatMap(({ tests }) => tests.map(({ id }) => id))).toEqual(
    ["TST-06"]
  )

  await seed(testDatabaseUrl())
  expect(await read()).toEqual(first)

  // Its first two phases hold what those of IGA-2026-008 hold.
  const answersOf = async (requestId: string, toolId: string) =>
    (
      await database
        .select({ payload: toolRecords.payload })
        .from(toolRecords)
        .innerJoin(projects, eq(projects.id, toolRecords.projectId))
        .where(
          and(eq(projects.requestId, requestId), eq(toolRecords.toolId, toolId))
        )
    )[0]?.payload

  for (const toolId of ["02A-P1.2", "02A-P1.6", "02B-P3b"]) {
    // Each project has its own files of a drawing.
    const { blockDiagram, ...own } = (await answersOf("IGA-2026-399", toolId))!

    expect(blockDiagram === undefined).toBe(toolId !== "02B-P3b")
    expect(await answersOf("IGA-2026-008", toolId)).toMatchObject(own)
  }
})
