import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  chapterReviews,
  people,
  personProjectRoles,
  phaseSubmissions,
  projectLimits,
  projectPhases,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readPhase } from "@/server/phases/read-phase"
import { listReviews } from "@/server/phases/read-reviews"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { readThesis } from "@/server/thesis/read-thesis"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  FINISHED_PROJECT,
  FOOT_PEDAL_PROJECT,
  finalApprovalSample,
  portfolioLead,
  portfolioMember,
} from "./rdp-410"

vi.setConfig({ testTimeout: 120_000 })

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const all = withSamples([finalApprovalSample])

it("seeds both projects of Grater Portfolio Team 2026 in order, once", async () => {
  await seed(testDatabaseUrl(), all)

  const [finished] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, FINISHED_PROJECT))

  const [waiting] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, FOOT_PEDAL_PROJECT))

  expect(finished).toMatchObject({
    name: "Cassava Grater with Safety Guard",
    status: "completed",
  })
  expect(waiting).toMatchObject({
    name: "Cassava Grater with Foot Pedal",
    status: "active",
  })

  const [adjoa] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, portfolioLead.email))

  const [kojo] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, portfolioMember.email))

  const [kwame] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, "supervisor.cl3@university.example"))

  for (const project of [finished!, waiting!]) {
    const adjoaRoles = await database
      .select({ role: personProjectRoles.role })
      .from(personProjectRoles)
      .where(eq(personProjectRoles.projectId, project.id))

    expect(adjoaRoles.map(({ role }) => role).toSorted()).toEqual([
      "AN",
      "CA",
      "DE",
      "PL",
      "SUP",
      "TE",
    ])

    const limits = await database
      .select({ limit: projectLimits.limit, value: projectLimits.value })
      .from(projectLimits)
      .where(eq(projectLimits.projectId, project.id))
      .orderBy(asc(projectLimits.limit))

    expect(limits.map(({ value }) => Number(value))).toEqual([4200, 65, 4500])

    const earlier = await database
      .select({ workbook: projectPhases.workbook, state: projectPhases.state })
      .from(projectPhases)
      .where(eq(projectPhases.projectId, project.id))
      .orderBy(asc(projectPhases.workbook))

    expect(earlier.filter(({ workbook }) => workbook !== "02G")).toEqual(
      (["02A", "02B", "02C", "02D", "02E", "02F"] as const).map((workbook) => ({
        workbook,
        state: "approved",
      }))
    )

    const reviews = await database
      .select({ decision: chapterReviews.decision })
      .from(chapterReviews)
      .where(eq(chapterReviews.projectId, project.id))

    expect(reviews).toHaveLength(10)
    expect(reviews.every(({ decision }) => decision === "approved")).toBe(true)

    const { chapters } = await readThesis({
      ctx: { database, actor: adjoa!.id },
      input: { projectId: project.id },
    })

    expect(
      chapters.find(({ id }) => id === "CH-03")?.sections[0]?.approved
    ).toHaveLength(1)
    expect(
      chapters.find(({ id }) => id === "CH-04")?.sections[0]?.approved
    ).toHaveLength(1)
  }

  expect(await finalApprovalOf(database, finished!)).toMatchObject({
    by: "Dr. K. Mensah-Bonsu",
  })
  expect(
    (await finalApprovalOf(database, finished!))!.at.toISOString().slice(0, 10)
  ).toBe("2026-12-21")
  expect(await finalApprovalOf(database, waiting!)).toBeUndefined()

  const p7Waiting = await readPhase({
    ctx: { database, actor: kwame!.id },
    input: { projectId: waiting!.id, workbook: "02G" },
  })

  expect(p7Waiting.state).toBe("in_review")
  expect(p7Waiting.may.approve).toBe(true)
  expect(p7Waiting.held).toEqual([])
  expect(p7Waiting.checks.map(({ id, problem }) => [id, problem])).toEqual(
    ["G-7.1", "G-7.2", "G-7.3", "G-7.4", "T-1", "T-2"].map((id) => [
      id,
      undefined,
    ])
  )
  expect(p7Waiting.releases).toHaveLength(5)
  expect(p7Waiting.releases.every(({ isChecked }) => isChecked)).toBe(true)

  const queue = await listReviews({ ctx: { database, actor: kwame!.id } })

  expect(
    queue.waiting.some(
      ({ project: { id }, phase }) =>
        id === waiting!.id && phase.workbook === "02G"
    )
  ).toBe(true)

  expect(kojo).toBeDefined()

  const snapshot = async () => ({
    statuses: await database
      .select({ requestId: projects.requestId, status: projects.status })
      .from(projects)
      .where(eq(projects.requestId, FINISHED_PROJECT)),
    submissions: await database
      .select({
        projectId: phaseSubmissions.projectId,
        workbook: phaseSubmissions.workbook,
        decision: phaseSubmissions.decision,
      })
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.projectId, waiting!.id))
      .orderBy(asc(phaseSubmissions.submittedAt)),
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
})
