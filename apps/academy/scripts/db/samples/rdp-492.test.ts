import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { aiSuggestions, people, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  DES_SIMULATION,
  DESIGN_BASIS,
  ENERGY_BALANCE,
  LAYOUT_TRADE_OFF,
  MASS_BALANCE,
  MEB_SUMMARY,
  PROCESS_SEQUENCE,
  SPACE_SLP,
  STAKEHOLDER_REVIEW,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import "@/lib/tools"
import { boxOf } from "@/server/ai-check/testing-screens"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  DOUBTFUL_TIMES,
  HIDDEN_WAITS,
  processAiSample,
  ROUGH_SIMULATION,
  WATER_GAP,
} from "./rdp-492"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([processAiSample])

const lead = "flowstudio.lead@university.example"

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function screenOf(requestId: string, toolId: string) {
  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return { projectId: project!.id, toolId }
}

async function boxFor(requestId: string, toolId: string, email = lead) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return boxOf(
    { database, actor: person!.id },
    await screenOf(requestId, toolId)
  )
}

const screens: [requestId: string, toolId: string, titles: string[]][] = [
  [
    HIDDEN_WAITS,
    PROCESS_SEQUENCE,
    ["no_waiting_time", "moved_as_value", "longest_waits"],
  ],
  [
    DOUBTFUL_TIMES,
    TIME_STUDY,
    ["no_setup_time", "no_batch_lost", "weakest_station"],
  ],
  [
    DOUBTFUL_TIMES,
    TAKT_AND_TOC,
    ["over_takt_unexplained", "not_a_constraint", "This is a symptom"],
  ],
  [WATER_GAP, DESIGN_BASIS, ["No room between batch and steady flow"]],
  [
    WATER_GAP,
    MASS_BALANCE,
    [
      "same_gap",
      "mass_not_balanced",
      "mass_not_balanced",
      "Wet and dry basis",
    ],
  ],
  [WATER_GAP, ENERGY_BALANCE, ["no_loss", "energy_not_balanced"]],
  [
    ROUGH_SIMULATION,
    DES_SIMULATION,
    ["simulation_off", "Baseline was not measured"],
  ],
]

describe("the sample of process design with AI", () => {
  it.each(screens)("%s, %s waits with %j", async (requestId, toolId, said) => {
    const box = await boxFor(requestId, toolId)

    expect(box).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
    expect(
      box.stored
        .map((each) => (each.entryKind === "warning" ? each.kind : each.title))
        .toSorted()
    ).toEqual(said.toSorted())

    // Each written piece of advice passes the app's own checks.
    for (const each of box.stored) {
      expect(each.entryKind === "warning" ? each.advice : each.why).not.toBe(
        null
      )
    }
  })

  it("has the advice and the quote the issue names", async () => {
    const { stored } = await boxFor(ROUGH_SIMULATION, DES_SIMULATION)

    expect(stored).toContainEqual(
      expect.objectContaining({
        sentence: "CAL-03 is 14.29% off. The limit is 5%.",
        advice:
          "Count how many batches wait at the press in the model, and compare the buffer there.",
      })
    )
    expect(stored).toContainEqual(
      expect.objectContaining({ quote: "A guess by the shift leader" })
    )
  })

  it.each([
    [HIDDEN_WAITS, STAKEHOLDER_REVIEW],
    [DOUBTFUL_TIMES, CAPACITY_BASIS],
    [DOUBTFUL_TIMES, CONSTRAINT_REPORT],
    [WATER_GAP, MEB_SUMMARY],
    [ROUGH_SIMULATION, SPACE_SLP],
    [ROUGH_SIMULATION, LAYOUT_TRADE_OFF],
  ])("has no button in %s on %s", async (requestId, toolId) => {
    expect(await boxFor(requestId, toolId)).toMatchObject({
      mayAsk: false,
      stored: [],
    })
  })

  it("lets the supervisor read the boxes without buttons", async () => {
    for (const [requestId, toolId, said] of screens) {
      const box = await boxFor(requestId, toolId, mensahBonsu.email)

      expect(box).toMatchObject({
        mayAsk: false,
        maySee: true,
        mayDecide: false,
      })
      expect(box.stored).toHaveLength(said.length)
    }
  })

  it("stays the same when seeded again, and changed no cell", async () => {
    const { projectId, toolId } = await screenOf(WATER_GAP, MASS_BALANCE)

    const now = async () => ({
      box: await boxFor(WATER_GAP, MASS_BALANCE),
      record: await database
        .select()
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            eq(toolRecords.toolId, toolId)
          )
        ),
      modes: await database
        .selectDistinct({ mode: aiSuggestions.mode })
        .from(aiSuggestions),
    })

    const before = await now()

    await seed(testDatabaseUrl(), all)

    expect(await now()).toEqual(before)
    expect(before.modes).toEqual([{ mode: "note" }])
  })
})
