import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { MOST_SCREEN_CHECKS_IN_A_DAY } from "@/lib/ai-check"
import {
  ANALYSIS_AND_NCR,
  DATA_REPORT,
  DOE_PLAN,
  FIELD_LOG,
  INSTRUMENT_LOG,
  POC_EVAL,
  PRE_TEST,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RAW_TEST_DATA,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import "@/lib/tools"
import { boxOf } from "@/server/ai-check/testing-screens"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  FAILED_TRIAL,
  ODD_READING,
  readingAiSample,
  RUN_LEFT_OUT,
} from "./rdp-495"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 })

const database = createTestDatabase()

const all = withSamples([readingAiSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function boxFor(requestId: string, toolId: string, email = lead) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return boxOf(
    { database, actor: person!.id },
    { projectId: project!.id, toolId }
  )
}

const lead = "reading.lead@university.example"

const waiting = [
  [ODD_READING, INSTRUMENT_LOG, 1],
  [ODD_READING, FIELD_LOG, 2],
  [RUN_LEFT_OUT, PRE_TEST, 2],
  [RUN_LEFT_OUT, RAW_TEST_DATA, 2],
  [FAILED_TRIAL, PROOF_AND_BOUNDARY, 1],
  [FAILED_TRIAL, TRIAL_LOG, 2],
] as const

it("has what waits on each of the six screens, far from the daily limit", async () => {
  for (const [requestId, toolId, count] of waiting) {
    const box = await boxFor(requestId, toolId)

    expect(box).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
    expect([toolId, box.stored.length]).toEqual([toolId, count])
  }

  expect(waiting.length).toBeLessThan(MOST_SCREEN_CHECKS_IN_A_DAY)
})

it("has no helper on the screens the app judges in full", async () => {
  for (const [requestId, toolId] of [
    [ODD_READING, DATA_REPORT],
    [RUN_LEFT_OUT, DOE_PLAN],
    [RUN_LEFT_OUT, ANALYSIS_AND_NCR],
    [FAILED_TRIAL, RIG_AND_BOM],
    [FAILED_TRIAL, PRE_TRIAL],
    [FAILED_TRIAL, POC_EVAL],
  ] as const) {
    expect(await boxFor(requestId, toolId)).toMatchObject({
      mayAsk: false,
      maySee: false,
      stored: [],
    })
  }
})

it("keeps the sentences and the advice", async () => {
  const { stored: field } = await boxFor(ODD_READING, FIELD_LOG)
  const { stored: trials } = await boxFor(FAILED_TRIAL, TRIAL_LOG)

  expect(field).toContainEqual(
    expect.objectContaining({
      title: "Outside what it can measure",
      why: "INS-02 goes up to 30 m/s.",
      quote: "(0–30 m/s)",
    })
  )
  expect(trials).toContainEqual(
    expect.objectContaining({
      sentence: "TRL-04 does not meet DEM-02: 13.1 % WB, at most 12.5.",
      advice:
        "The feed was 38.5 kg/hr in this trial. Check whether mash bridged at the feeder.",
    })
  )
})

it("lets the supervisor read the boxes without buttons", async () => {
  for (const [requestId, toolId, count] of waiting) {
    const box = await boxFor(requestId, toolId, mensahBonsu.email)

    expect(box).toMatchObject({ mayAsk: false, maySee: true, mayDecide: false })
    expect(box.stored).toHaveLength(count)
  }
})

it("stays the same when seeded again", async () => {
  const before = await boxFor(FAILED_TRIAL, TRIAL_LOG)

  await seed(testDatabaseUrl(), all)

  expect(await boxFor(FAILED_TRIAL, TRIAL_LOG)).toEqual(before)
})
