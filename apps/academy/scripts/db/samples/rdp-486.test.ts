import { createFakeTransport } from "@imhogen/engine/email"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import { missingToSubmit } from "@/lib/phase-missing"
import { MASTER_SPEC } from "@/lib/tool-id"
import { sampleSpec } from "@/samples/spec"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { tickRelease } from "@/server/phases/sign-phase"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { GATE_PROJECT, gateLead, missingSample } from "./rdp-486"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([missingSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function opened() {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, GATE_PROJECT))

  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, gateLead.email))

  return {
    of: { projectId: project!.id, workbook: "02A" } as const,
    ctx: {
      database,
      actor: person!.id,
      // Never a real email.
      transport: createFakeTransport(),
    },
  }
}

async function missing() {
  const { of, ctx } = await opened()

  return missingToSubmit(of, await readPhase({ ctx, input: of })).map(
    ({ what, detail }) => [what, detail]
  )
}

const REASONS = [
  [
    "P1.6 Master Design Spec",
    "1 answer missing: Master design specification, DS-004, Unit",
  ],
  ["1 check fails", "G-1.3 Zero TBD / missing values in the specification"],
  ["1 document is not ticked", "REL-03"],
  [
    "Nobody is AN Analysis & Simulation Engineer",
    "The project lead can give someone the role",
  ],
  ["1 signature no longer counts, as the work changed", "PL Project Lead"],
  ["1 signature is missing", "DE Design Lead"],
]

it("misses one thing of every kind, and still does when it is seeded again", async () => {
  expect(await missing()).toEqual(REASONS)

  await seed(testDatabaseUrl(), all)

  expect(await missing()).toEqual(REASONS)
})

it("keeps what somebody put right by hand when it is seeded again", async () => {
  const { of, ctx } = await opened()
  const recordId = await currentRecordId(database, of.projectId, MASTER_SPEC)

  const read = async () => {
    const [record] = await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.id, recordId!))

    return record!
  }

  const { payload, updatedAt } = await read()

  await saveScreen({
    ctx,
    input: {
      projectId: of.projectId,
      toolId: MASTER_SPEC,
      values: {
        ...Object.fromEntries(
          Object.keys(sampleSpec).map((key) => [key, payload[key]!])
        ),
        specifications: tableOf(payload, "specifications").map((row) =>
          row.id === "DS-004" ? { ...row, unit: "mm" } : row
        ),
      },
      expectedUpdatedAt: updatedAt,
    },
  })
  await tickRelease({ ctx, input: { ...of, item: "REL-03", isChecked: true } })

  const left = await missing()

  // The signature is outdated, and everything else is there.
  expect(left).toEqual(REASONS.slice(3))

  await seed(testDatabaseUrl(), all)

  expect(await missing()).toEqual(left)
})
