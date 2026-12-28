import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { closingPayments, people, projects, voucherUses } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { createFakeProvider } from "@/server/payments/fake"
import { applyVoucher } from "@/server/vouchers/apply-voucher"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { VOUCHER_PROJECT, voucherLead, voucherSample } from "./rdp-450"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([voucherSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

it("has nothing paid, twice seeded, and takes the seeded voucher of its department", async () => {
  await seed(testDatabaseUrl(), all)

  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, VOUCHER_PROJECT))

  const [leader] = await database
    .select()
    .from(people)
    .where(eq(people.email, voucherLead.email))

  const projectId = project!.id
  const ctx = { database, actor: leader!.id }
  const read = () => readClosingFee({ ctx, input: { projectId } })

  expect(await read()).toMatchObject({
    state: "not_paid",
    mayStart: true,
    mayUseVoucher: true,
    payments: [],
  })
  expect(
    await database
      .select()
      .from(closingPayments)
      .where(eq(closingPayments.projectId, projectId))
  ).toHaveLength(0)

  await applyVoucher({
    ctx,
    input: { projectId, code: "k7qw 4mzt 9rxa" },
    provider: createFakeProvider(),
  })

  expect(await read()).toMatchObject({
    state: "paid",
    paidWith: "A voucher from Mechanical, KNUST",
    mayUseVoucher: false,
  })
  expect(await hasThesisWatermark(database, projectId)).toBe(false)

  // The seed runs on every start of the app, and keeps what was done.
  await seed(testDatabaseUrl(), all)
  expect(
    await database
      .select()
      .from(voucherUses)
      .where(eq(voucherUses.projectId, projectId))
  ).toHaveLength(1)
})
