import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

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
import { PROBLEM_FILTER, STAKEHOLDER_CONTEXT } from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"

import { seed } from "./seed-users"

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
    ])
    expect(
      phase.checks
        .slice(0, 2)
        .map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["CHK-01", "4 of 4 problems, 4 of 4 gaps", undefined],
      ["CHK-02", "5 of 5 stakeholders, 4 of 4 boundaries", undefined],
    ])
    expect(
      phase.releases.slice(0, 2).map(({ id, isChecked }) => [id, isChecked])
    ).toEqual([
      ["REL-01", true],
      ["REL-02", true],
    ])
    expect(
      await database
        .select()
        .from(phaseSignatures)
        .where(eq(phaseSignatures.projectId, project.id))
    ).toEqual([])
  })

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

    expect(first).toHaveLength(2)
    expect(await records()).toEqual(first)
  })
})
