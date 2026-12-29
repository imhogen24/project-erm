import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  phaseSubmissions,
  projectPhases,
  projects,
  workspaceMembers,
} from "@/db/schema"
import { planPath } from "@/lib/plan-page"
import { PROJECTS_PATH } from "@/lib/project-paths"
import { refused } from "@/server/phases/testing"
import { cancelPurchase } from "@/server/plans/cancel-purchase"
import { createPlanWorld, DAY, SPLIT, WHOLE } from "@/server/plans/testing"
import { addStaff } from "@/server/staff/staff"

import { refundCharge } from "./make-refund"
import { openPayment } from "./read-payments"

const world = createPlanWorld()

const { database, ctx } = world

let team: Awaited<ReturnType<typeof world.begin>>

let finance: string

beforeEach(async () => {
  team = await world.begin()
  finance = await world.addPerson("Finance One", "fin1@imhogen.example")
  await addStaff(database, "fin1@imhogen.example", "Finance")
})

afterAll(async () => {
  await database.pool.end()
})

const leave = (personId: string) =>
  database
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, team.id),
        eq(workspaceMembers.personId, personId)
      )
    )

const bells = async () =>
  new Map(
    (
      await database
        .select({
          personId: notifications.personId,
          path: notifications.path,
        })
        .from(notifications)
        .where(eq(notifications.kind, "plan_refunded"))
    ).map(({ personId, path }) => [personId, path])
  )

const cancel = (purchaseId: string) =>
  cancelPurchase({
    ctx: ctx(team.abla),
    input: { workspaceId: team.id, purchaseId },
    provider: world.provider(),
    now: DAY,
  })

const refund = async (reference: string) =>
  refundCharge({
    ctx: ctx(finance),
    input: {
      chargeId: (await world.chargeOf(reference)).id,
      reason: "Paid twice",
    },
    provider: world.provider(),
    now: DAY,
  })

describe("cancelling a purchase", () => {
  it("promises a refund only to those who are still owed one, and leads who left to their projects", async () => {
    await world.start(team, SPLIT, { now: DAY })
    await world.settle(team, team.abla, { what: "share", now: DAY })
    await world.settle(team, team.yaw, { what: "share", now: DAY })

    // What Kwame paid is on its way back before the purchase is cancelled.
    const first = await world.open(team, team.kwame, {
      what: "share",
      now: DAY,
    })

    world.provider().pay(first)
    await world.record(first, DAY)

    const { id } = await world.purchaseOf(team.id)

    await refund(first)
    await leave(team.yaw)
    await world.quiet()
    await cancel(id)

    expect(await bells()).toEqual(
      new Map([
        [team.abla, planPath(team.id)],
        [team.yaw, PROJECTS_PATH],
      ])
    )
  })

  it("does not find a purchase by an ID that is none", async () => {
    await world.start(team, SPLIT, { now: DAY })
    expect(await refused(cancel("abc"))).toBe(
      await refused(cancel(crypto.randomUUID()))
    )
  })
})

it("leads a payer who left to their projects from the line about one refund", async () => {
  await world.start(team, WHOLE, { now: DAY })

  const counted = await world.open(team, team.abla, { now: DAY })
  const tooMuch = await world.open(team, team.yaw, { now: DAY })

  for (const reference of [counted, tooMuch]) {
    world.provider().pay(reference)
    await world.record(reference, DAY)
  }

  await leave(team.yaw)
  await refund(tooMuch)

  const told = await bells()

  expect(told.get(team.yaw)).toBe(PROJECTS_PATH)
  expect(told.get(team.abla)).toBe(planPath(team.id))
})

it("counts a project as finished on a plan only up to its last day, and names what is refunded", async () => {
  await world.start(team, WHOLE, { now: DAY })
  await world.settle(team, team.abla, { now: DAY })

  // The plan ends on 25 Apr 2027.
  const finish = async (submittedAt: string, decidedAt: string) => {
    const projectId = await world.startProject(team.abla, team.id)

    await database.insert(projectPhases).values({
      projectId,
      workbook: "02G",
      state: "approved",
      openedAt: DAY,
      approvedAt: new Date(decidedAt),
    })
    await database.insert(phaseSubmissions).values({
      projectId,
      workbook: "02G",
      submittedBy: team.abla,
      submittedAt: new Date(submittedAt),
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: new Date(decidedAt),
      checkResults: [],
      limitValues: {},
    })
    await database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, projectId))
  }

  const seen = async () => {
    const opened = await openPayment({
      ctx: ctx(finance),
      input: { projectId: team.id },
      now: new Date("2027-08-01T10:00:00Z"),
    })

    if (!("workspaceId" in opened)) {
      throw new Error("It is not the workspace's payment")
    }

    return opened
  }

  await finish("2027-07-01T10:00:00Z", "2027-07-02T10:00:00Z")
  expect((await seen()).payments[0]?.projectsFinished).toBe(0)

  // Submitted on the last day and approved after it.
  await finish("2027-04-25T20:00:00Z", "2027-05-03T10:00:00Z")
  await finish("2027-02-01T10:00:00Z", "2027-02-02T10:00:00Z")
  expect((await seen()).payments[0]?.projectsFinished).toBe(2)
  expect((await seen()).whole).toMatchObject({
    kind: "plan",
    pass: "Capstone Pro, 16 weeks",
    amount: "GHS 400",
  })
})
