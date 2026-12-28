import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  people,
  personProjectRoles,
  phaseSignatures,
  projects,
  toolRecords,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"

import { withSamples } from "./all-samples"
import { seed as seedWith } from "./seed-users"

// Each test seeds a whole database, which is slow on a machine that runs other
// tests beside it.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 })

// The first samples alone, so a new sample never makes these tests slower.
const seed = (url: string) => seedWith(url, withSamples([]))

// Each test seeds every sample, which takes longer with each sample added. One that ran
// out of time went on seeding into the next test's empty tables.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

async function sample() {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.name, "Cassava Flash-Drying Kinetics"))

  const [ama] = await database
    .select()
    .from(people)
    .where(eq(people.email, "dryer.lead@university.example"))

  return { project: project!, ama: ama! }
}

describe("the sample of the first research phase", () => {
  it("is filled in and ready to sign, by Ama alone", async () => {
    await seed(testDatabaseUrl())

    const { project, ama } = await sample()

    const roles = await database
      .select({ role: personProjectRoles.role })
      .from(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, project.id),
          eq(personProjectRoles.personId, ama.id)
        )
      )

    expect(roles.map(({ role }) => role).toSorted()).toEqual(["AN", "DE", "PL"])

    const phase = await readPhase({
      ctx: { database, actor: ama.id },
      input: { projectId: project.id, workbook: "04A" },
    })

    expect(phase).toMatchObject({ state: "open" })
    expect(phase.targetDate).toBeDefined()
    expect(phase.screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [PROBLEM_FILTER, 0],
      [STAKEHOLDER_CONTEXT, 0],
      [RESEARCH_AIMS, 0],
      [RESEARCH_BRIEF, 0],
    ])
    expect(
      phase.checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["CHK-01", "4 of 4 problems, 4 of 4 gaps", undefined],
      ["CHK-02", "5 of 5 stakeholders, 4 of 4 boundaries", undefined],
      ["CHK-03", "4 of 4 objectives, 5 of 5 questions", undefined],
      ["CHK-04", "3 of 3 closed", undefined],
    ])
    expect(phase.releases.map(({ id, isChecked }) => [id, isChecked])).toEqual([
      ["REL-01", true],
      ["REL-02", true],
      ["REL-03", true],
      ["REL-04", true],
    ])
    expect(
      await database
        .select()
        .from(phaseSignatures)
        .where(eq(phaseSignatures.projectId, project.id))
    ).toEqual([])
  })

  it.each(["IGA-2026-012", "IGA-2026-013"])(
    "says nothing was checked in the first phase of %s, approved without answers",
    async (requestId) => {
      await seed(testDatabaseUrl())

      const [project] = await database
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.requestId, requestId))

      const [kwesi] = await database
        .select({ id: people.id })
        .from(people)
        .where(eq(people.email, "research.lead@university.example"))

      const read = (workbook: string) =>
        readPhase({
          ctx: { database, actor: kwesi!.id },
          input: { projectId: project!.id, workbook },
        })

      expect(await read("04A")).toMatchObject({
        state: "approved",
        wasChecked: false,
      })
      expect(await read("04E")).toMatchObject({ wasChecked: true })
    }
  )

  it("does not change when it is seeded again", async () => {
    const records = async () =>
      database
        .select()
        .from(toolRecords)
        .where(eq(toolRecords.projectId, (await sample()).project.id))
        .orderBy(toolRecords.toolId)

    await seed(testDatabaseUrl())

    const first = await records()

    await seed(testDatabaseUrl())

    expect(first).toHaveLength(4)
    expect(await records()).toEqual(first)
  })
})
