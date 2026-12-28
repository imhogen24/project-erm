import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  closingCharges,
  closingPayments,
  notifications,
  people,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  FINISHED_PROJECT,
  FOOT_PEDAL_PROJECT,
  finalApprovalSample,
} from "./rdp-410"
import { CLOSING_FEE_PROJECT, closingFeeSample } from "./rdp-447"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([finalApprovalSample, closingFeeSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function feeOf(requestId: string, email: string) {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, requestId))

  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, email))

  return readClosingFee({
    ctx: { database, actor: person!.id },
    input: { projectId: project!.id },
  })
}

it("has a project whose last phase is open and whose payment nobody started", async () => {
  expect(
    await feeOf(CLOSING_FEE_PROJECT, "fee.lead@university.example")
  ).toMatchObject({
    state: "not_paid",
    left: "GHS 200",
    payments: [],
    mayStart: true,
  })

  for (const student of ["second", "third", "fourth"]) {
    expect(
      await feeOf(CLOSING_FEE_PROJECT, `fee.${student}@university.example`)
    ).toMatchObject({ mayStart: false, mayPay: false })
  }
})

it("has the fee of both finished graters paid by one person", async () => {
  for (const [requestId, paidBy] of [
    [FINISHED_PROJECT, "Adjoa Sarpong"],
    [FOOT_PEDAL_PROJECT, "Kojo Asare"],
  ] as const) {
    expect(
      await feeOf(requestId, "supervisor.cl3@university.example")
    ).toMatchObject({
      state: "paid",
      payments: [{ paidBy, amount: "GHS 200", method: "Mobile Money" }],
    })
  }
})

it("changes nothing when it is seeded again", async () => {
  const snapshot = async () => ({
    payments: await database
      .select()
      .from(closingPayments)
      .orderBy(asc(closingPayments.id)),
    charges: await database
      .select()
      .from(closingCharges)
      .orderBy(asc(closingCharges.id)),
    told: (await database.select().from(notifications)).length,
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
})
