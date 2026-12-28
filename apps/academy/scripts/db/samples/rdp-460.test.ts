import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  closingCharges,
  closingPayments,
  closingShareAsks,
  emailLog,
  notifications,
  people,
  projectDetails,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readPlan } from "@/server/plans/read-plan"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { PLAN_PROJECT, planSample } from "./rdp-460"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([planSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function planAs(email: string) {
  const [details] = await database
    .select({ workspaceId: projectDetails.workspaceId })
    .from(projectDetails)
    .innerJoin(projects, eq(projects.id, projectDetails.projectId))
    .where(eq(projects.requestId, PLAN_PROJECT))

  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, email))

  return readPlan({
    ctx: { database, actor: person!.id },
    input: { workspaceId: details!.workspaceId },
  })
}

it("has Capstone Pro split between four, and two of them have paid", async () => {
  expect(await planAs("plan.lead@university.example")).toMatchObject({
    inForce: "academy_free",
    activeProjects: "1 of 1",
    purchase: {
      isFor: "Capstone Pro, 16 weeks",
      state: "part_paid",
      paid: "GHS 200",
      left: "GHS 200",
      shares: { heading: "2 of 4 shares paid" },
    },
    payments: ["Yaw Tetteh", "Abla Mensah"].map((paidBy) => ({
      paidBy,
      isFor: "Capstone Pro, 16 weeks",
    })),
  })

  for (const student of ["third", "fourth"]) {
    expect(
      (await planAs(`plan.${student}@university.example`)).purchase
    ).toMatchObject({ own: "GHS 100", mayPay: true })
  }
})

it("sends no email, and changes nothing when it is seeded again", async () => {
  const snapshot = async () => ({
    payments: await database
      .select()
      .from(closingPayments)
      .orderBy(asc(closingPayments.id)),
    charges: await database
      .select()
      .from(closingCharges)
      .orderBy(asc(closingCharges.id)),
    asks: await database
      .select()
      .from(closingShareAsks)
      .orderBy(asc(closingShareAsks.id)),
    emails: (await database.select().from(emailLog)).length,
    told: (await database.select().from(notifications)).length,
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
  expect(
    (await database.select().from(emailLog)).filter(
      ({ kind }) => kind === "closing_fee_asked"
    )
  ).toEqual([])
})
