import { shownDay } from "@imhogen/engine/fields/shown-day"
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  closingCharges,
  closingPayments,
  emailLog,
  notifications,
  people,
  projectDetails,
  projects,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { dayOf, plus } from "@/lib/project-calendar"
import { readPlan } from "@/server/plans/read-plan"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  ENDING_PLAN_PROJECT,
  ENDING_PLAN_WORKSPACE,
  endingPlanSample,
} from "./rdp-461"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([endingPlanSample])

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
    .where(eq(projects.requestId, ENDING_PLAN_PROJECT))

  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, email))

  return readPlan({
    ctx: { database, actor: person!.id },
    input: { workspaceId: details!.workspaceId },
  })
}

it("has Capstone Pro ending 10 days after seeding, with Add weeks for the leader and not the second student", async () => {
  const expectedEndsOn = plus(dayOf(new Date()), 10)
  const expectedDay = shownDay(expectedEndsOn)

  const lead = await planAs("ending.lead@university.example")
  const second = await planAs("ending.second@university.example")

  expect(lead).toMatchObject({
    inForce: "capstone_pro",
    until: expectedDay,
    endNote: {
      kind: "ending",
      text: `Capstone Pro ends on ${expectedDay}.`,
    },
    activeProjects: "1 of 3",
    closingFee: "Included",
  })
  expect(lead.offers.some(({ how }) => how === "add_weeks")).toBe(true)

  expect(second).toMatchObject({
    inForce: "capstone_pro",
    until: expectedDay,
    endNote: {
      kind: "ending",
      text: `Capstone Pro ends on ${expectedDay}.`,
    },
    offers: [],
  })
})

it("sends no email and changes nothing when seeded again, including the last day", async () => {
  const snapshot = async () => ({
    workspace: await database
      .select({
        plan: workspaces.plan,
        planEndsOn: workspaces.planEndsOn,
      })
      .from(workspaces)
      .where(eq(workspaces.name, ENDING_PLAN_WORKSPACE)),
    payments: await database
      .select()
      .from(closingPayments)
      .orderBy(asc(closingPayments.id)),
    charges: await database
      .select()
      .from(closingCharges)
      .orderBy(asc(closingCharges.id)),
    emails: (await database.select().from(emailLog)).length,
    told: (await database.select().from(notifications)).length,
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
  expect(
    (await database.select().from(emailLog)).filter(({ kind }) =>
      ["plan_started", "plan_ending", "plan_ended", "plan_refunded"].includes(
        kind
      )
    )
  ).toEqual([])
})
