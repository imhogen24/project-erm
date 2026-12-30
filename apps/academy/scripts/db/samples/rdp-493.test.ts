import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  CONTROL_LIMITS,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  PARAMS_AND_SAFETY,
  SCOPE_AND_TWI,
  SITE_UTILITY_BALANCE,
  SOP_RELEASE,
} from "@/lib/tool-id"
import "@/lib/tools"
import { readScreenAi } from "@/server/ai-check/read-box"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  hazardAiSample,
  LOOSE_INSTRUCTIONS,
  OPEN_HAZARD,
  SMALL_MOTOR,
} from "./rdp-493"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([hazardAiSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function boxFor(
  requestId: string,
  toolId: string,
  email: string,
  roles: ("PL" | "SUP")[]
) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return readScreenAi(database, {
    projectId: project!.id,
    toolId,
    actor: person!.id,
    roles,
    isPhaseOpen: true,
    isProjectActive: true,
  })
}

const lead = "hazard.lead@university.example"

it("has what waits on each of the six screens, and nothing on the others", async () => {
  const boxes = [
    [SMALL_MOTOR, EQUIPMENT_SCHEDULE, 3],
    [SMALL_MOTOR, EQUIPMENT_DATASHEETS, 1],
    [OPEN_HAZARD, INSTRUMENT_PID, 2],
    [OPEN_HAZARD, HAZOP_MATRIX, 2],
    [LOOSE_INSTRUCTIONS, SCOPE_AND_TWI, 2],
    [LOOSE_INSTRUCTIONS, PARAMS_AND_SAFETY, 2],
  ] as const

  for (const [requestId, toolId, count] of boxes) {
    const box = await boxFor(requestId, toolId, lead, ["PL"])

    expect(box).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
    expect([toolId, box.stored.length]).toEqual([toolId, count])
  }

  for (const [requestId, toolId] of [
    [SMALL_MOTOR, SITE_UTILITY_BALANCE],
    [OPEN_HAZARD, CONTROL_LIMITS],
    [LOOSE_INSTRUCTIONS, SOP_RELEASE],
  ] as const) {
    const box = await boxFor(requestId, toolId, lead, ["PL"])

    expect(box).toMatchObject({ mayAsk: false, maySee: false })
    expect(box.stored).toEqual([])
  }
})

it("keeps the number of the peak case in the note on the dryer", async () => {
  const { stored } = await boxFor(SMALL_MOTOR, EQUIPMENT_SCHEDULE, lead, ["PL"])

  expect(stored).toContainEqual(
    expect.objectContaining({
      title: "Duty does not match the balance",
      why: "The peak case evaporates 244.732 kg/hr.",
    })
  )
})

it("lets the supervisor read the boxes without buttons", async () => {
  const box = await boxFor(OPEN_HAZARD, HAZOP_MATRIX, mensahBonsu.email, [
    "SUP",
  ])

  expect(box).toMatchObject({ mayAsk: false, maySee: true, mayDecide: false })
  expect(box.stored).toHaveLength(2)
})

it("stays the same when seeded again", async () => {
  const before = await boxFor(OPEN_HAZARD, HAZOP_MATRIX, lead, ["PL"])

  await seed(testDatabaseUrl(), all)

  const after = await boxFor(OPEN_HAZARD, HAZOP_MATRIX, lead, ["PL"])

  expect(after).toEqual(before)
})
