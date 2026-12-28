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
  chapterReviews,
  defenceFeedback,
  phaseSubmissions,
  projectLimits,
  projects,
  phaseTestExplanations,
  toolRecords,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { readPhase } from "@/server/phases/read-phase"
import { listReviews } from "@/server/phases/read-reviews"
import { readThesisReview } from "@/server/thesis/read-review"
import { readThesis } from "@/server/thesis/read-thesis"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { thesisSample } from "./rdp-399"

vi.setConfig({ testTimeout: 60_000 })

const database = createTestDatabase()

const all = withSamples([thesisSample])

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

it("writes the thesis of IGA-2026-399 after its phases went through the app's steps, once", async () => {
  await seed(testDatabaseUrl(), all)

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
    reviews: await database
      .select()
      .from(chapterReviews)
      .where(eq(chapterReviews.projectId, projectId))
      .orderBy(asc(chapterReviews.toolId)),
    feedback: await database
      .select()
      .from(defenceFeedback)
      .where(eq(defenceFeedback.projectId, projectId))
      .orderBy(asc(defenceFeedback.number)),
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
    ["02C", "approved", false, "2026-11-26"],
    ["02D", "approved", false, "2026-11-27"],
    ["02E", "approved", false, "2026-11-30"],
    ["02F", "approved", true, "2026-12-16"],
  ])
  expect(first.limits.map(({ value }) => Number(value))).toEqual([
    4200, 65, 4500,
  ])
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

  // What the supervisor said of it, through the app's steps too.
  const review = await readThesisReview({ ctx, input: { projectId } })

  expect(
    review.chapters
      .filter(({ isStarted }) => isStarted)
      .map(({ id, reviewed }) => [id, reviewed.status, reviewed.review])
  ).toEqual([
    ["CH-02", "drafting", undefined],
    ["CH-03", "ready", "approved"],
    ["CH-04", "ready", "waiting"],
  ])
  expect(
    review.feedback.map(({ code, status, targetDate }) => [
      code,
      status,
      targetDate,
    ])
  ).toEqual([
    ["FB-03", "answered", undefined],
    ["FB-04", "open", undefined],
    ["FB-01", "closed", undefined],
    ["FB-02", "closed", undefined],
  ])

  const [kwame] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, "supervisor.cl3@university.example"))

  const { theses } = await listReviews({
    ctx: { database, actor: kwame!.id },
  })

  expect(
    theses.filter(({ project: { id } }) => id === projectId)
  ).toMatchObject([
    { chapters: ["CH-04"], answers: ["FB-03"], waited: "2 working days" },
  ])

  // The last phase lists the test that still failed.
  const { limitations } = await readPhase({
    ctx,
    input: { projectId, workbook: "02G" },
  })

  expect(limitations.flatMap(({ tests }) => tests.map(({ id }) => id))).toEqual(
    ["TST-06"]
  )

  await seed(testDatabaseUrl(), all)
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

    if (toolId === "02A-P1.6") {
      // And the two its prototype is tested against.
      const specifications = tableOf(own, "specifications")

      expect(specifications.slice(21).map(({ id }) => id)).toEqual([
        "DS-022",
        "DS-023",
      ])
      own.specifications = specifications.slice(0, 21)
      delete own.lastSpecification
    }

    expect(await answersOf("IGA-2026-008", toolId)).toMatchObject(own)
  }
})
