import { and, eq } from "drizzle-orm"
import { afterAll, describe, expect, it } from "vitest"

import { createFakeTransport } from "@imhogen/engine/email"
import {
  closingCharges,
  closingRefunds,
  notifications,
  phaseSubmissions,
  projectDetails,
  projectPhases,
  projects,
  workspaceLog,
} from "@/db/schema"
import { cancelPurchase } from "@/server/plans/cancel-purchase"
import { createPlanWorld, DAY, SPLIT, WHOLE } from "@/server/plans/testing"
import { addStaff } from "@/server/staff/staff"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import {
  hasThesisWatermark,
  unlockCleanCopy,
} from "@/server/workspaces/clean-copy"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { refundCharge, retryRefund } from "./make-refund"
import { markPaidBack } from "./mark-paid-back"
import { listPayments, openPayment } from "./read-payments"
import { refundPlan } from "./refund-plan"

const world = createPlanWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const at = (day: string, hour = 10) =>
  new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`)

async function makeFinance(
  name = "Finance One",
  email = "fin1@imhogen.example"
) {
  const id = await world.addPerson(name, email)

  await addStaff(database, email, "Finance")

  return id
}

describe("cancelling a plan purchase", () => {
  it("cancels a part-paid purchase, notifies payers, lists money in To refund, ignores late arrivals, and lets a new purchase start", async () => {
    const team = await world.begin()
    const finance = await makeFinance()
    const ops = await world.addPerson("Ops Staff", "ops@imhogen.example")

    await addStaff(database, "ops@imhogen.example")

    await world.start(team, SPLIT, { now: DAY })

    // Two students pay GHS 100 each; a third opens a payment page and leaves it unfinished.
    await world.settle(team, team.abla, { what: "share", now: DAY })
    await world.settle(team, team.yaw, { what: "share", now: DAY })

    const lateRef = await world.open(team, team.adjoa, {
      what: "share",
      now: DAY,
    })

    const purchase = await world.purchaseOf(team.id)

    // Non-owner, non-PL member, lecturer, ops, finance cannot cancel.
    for (const actor of [team.yaw, team.lecturer, ops, finance]) {
      await expect(
        cancelPurchase({
          ctx: ctx(actor),
          input: { workspaceId: team.id, purchaseId: purchase.id },
          provider: world.provider(),
          now: DAY,
        })
      ).rejects.toThrow()
    }

    // Owner cancels.
    await cancelPurchase({
      ctx: ctx(team.abla),
      input: { workspaceId: team.id, purchaseId: purchase.id },
      provider: world.provider(),
      now: at("2027-01-05"),
    })

    // Workspace stays on Academy Free, purchase is ended, workspace log records it.
    expect((await world.workspaceOf(team.id)).plan).toBe("academy_free")
    expect((await world.purchaseOf(team.id)).endedAt).not.toBeNull()

    const logs = await database
      .select()
      .from(workspaceLog)
      .where(
        and(
          eq(workspaceLog.workspaceId, team.id),
          eq(workspaceLog.action, "purchase_cancelled")
        )
      )

    expect(logs).toHaveLength(1)

    // Everybody who paid gets a plan_refunded bell line.
    const bells = await database
      .select()
      .from(notifications)
      .where(eq(notifications.kind, "plan_refunded"))

    expect(bells.map(({ personId }) => personId).toSorted()).toEqual(
      [team.abla, team.yaw].toSorted()
    )

    // Finance sees GHS 200 in To refund under filter Plans.
    const listed = await listPayments({
      ctx: ctx(finance),
      input: { search: "", state: "to_refund", forWhat: "plans" },
      now: at("2027-01-05"),
    })

    expect(listed).toEqual([
      expect.objectContaining({
        workspaceId: team.id,
        title: "Cassava Washer Team 2026",
        toRefund: "GHS 200",
      }),
    ])

    // Money arriving later for the cancelled purchase counts nothing and adds to To refund!
    world.provider().pay(lateRef)
    await world.record(lateRef, at("2027-01-06"))
    expect(await world.chargeOf(lateRef)).toMatchObject({
      counted: 0,
      tooMuch: 10_000,
    })

    const listedAfterLate = await listPayments({
      ctx: ctx(finance),
      input: { search: "Cassava Washer", state: "to_refund", forWhat: "plans" },
      now: at("2027-01-06"),
    })

    expect(listedAfterLate[0]?.toRefund).toBe("GHS 300")

    // A new purchase can start at once!
    await world.start(team, WHOLE, { now: at("2027-01-06") })
    const fresh = await world.purchaseOf(team.id)

    expect(fresh.id).not.toBe(purchase.id)
    expect(fresh.endedAt).toBeNull()
  })

  it("refuses to cancel when an unfinished charge settled the purchase meanwhile", async () => {
    const team = await world.begin()

    await world.start(team, WHOLE, { now: DAY })
    const ref = await world.open(team, team.abla, { now: DAY })
    const purchase = await world.purchaseOf(team.id)

    // Provider already paid it, but Academy hasn't recorded it yet.
    world.provider().pay(ref)

    await expect(
      cancelPurchase({
        ctx: ctx(team.abla),
        input: { workspaceId: team.id, purchaseId: purchase.id },
        provider: world.provider(),
        now: DAY,
      })
    ).rejects.toThrow("This plan is paid already.")

    expect((await world.workspaceOf(team.id)).plan).toBe("capstone_pro")
  })
})

describe("refunding a plan", () => {
  it("enforces roles, newest-first order, concurrency, plan restoration, notifications, emails, and keeps finished projects clean", async () => {
    const team = await world.begin()
    const finance1 = await makeFinance("Finance One", "fin1@imhogen.example")
    const finance2 = await makeFinance("Finance Two", "fin2@imhogen.example")
    const ops = await world.addPerson("Ops Staff", "ops@imhogen.example")

    await addStaff(database, "ops@imhogen.example")

    // Also add a finance staff member to the workspace to test "never for a workspace
    // they are a member of".
    const memberFinance = await makeFinance(
      "Member Finance",
      "memberfin@imhogen.example"
    )

    await addWorkspaceMember({
      ctx: ctx(team.abla),
      input: { workspaceId: team.id, personId: memberFinance },
    })

    const transport = createFakeTransport()
    const ctxWith = (actor: string) => ({ database, actor, transport })

    // Purchase 1: Capstone Pro 16w on 4 Jan -> ends 25 Apr 2027.
    await world.start(team, WHOLE, { now: at("2027-01-04") })
    await world.settle(team, team.abla, { now: at("2027-01-04") })
    const first = await world.purchaseOf(team.id)

    // Record a project that finished (final approval + clean copy unlocked) during Purchase 1.
    const projectId = await world.startProject(team.abla, team.id)

    await database.insert(projectPhases).values({
      projectId,
      workbook: "02G",
      state: "approved",
      openedAt: at("2027-01-05"),
      approvedAt: at("2027-02-02"),
    })
    await database.insert(phaseSubmissions).values({
      projectId,
      workbook: "02G",
      submittedBy: team.abla,
      submittedAt: at("2027-02-01"),
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: at("2027-02-02"),
      checkResults: [],
      limitValues: {},
    })
    await database.transaction((tx) =>
      unlockCleanCopy(tx, projectId, at("2027-02-02"))
    )
    await database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, projectId))
    expect(projectDetails).toBeTruthy()

    // Purchase 2: Add 16 more weeks on 10 Mar -> ends 15 Aug 2027.
    await world.start(team, WHOLE, { now: at("2027-03-10") })
    await world.settle(team, team.yaw, { now: at("2027-03-10") })
    const second = await world.purchaseOf(team.id)

    // Verify openPayment reports Projects finished meanwhile = 1 on Purchase 1, 0 on Purchase 2.
    const opened = await openPayment({
      ctx: ctx(finance1),
      input: { projectId: team.id },
      now: at("2027-04-20"),
    })

    expect("workspaceId" in opened && opened.payments).toMatchObject([
      { id: second.id, projectsFinished: 0 },
      { id: first.id, projectsFinished: 1 },
    ])

    // Every non-finance role AND a finance person who is a workspace member are refused.
    for (const actor of [team.yaw, team.lecturer, ops, memberFinance]) {
      await expect(
        refundPlan({
          ctx: ctx(actor),
          input: { paymentId: second.id, reason: "Wrong plan" },
          provider: world.provider(),
          now: at("2027-04-20"),
        })
      ).rejects.toThrow()
    }

    // No reason -> "Write a reason."
    await expect(
      refundPlan({
        ctx: ctx(finance1),
        input: { paymentId: second.id, reason: "   " },
        provider: world.provider(),
        now: at("2027-04-20"),
      })
    ).rejects.toThrow("Write a reason.")

    // Trying to refund the older purchase first -> "Refund the later purchase first."
    await expect(
      refundPlan({
        ctx: ctx(finance1),
        input: { paymentId: first.id, reason: "Older one" },
        provider: world.provider(),
        now: at("2027-04-20"),
      })
    ).rejects.toThrow("Refund the later purchase first.")

    // Two finance staff refunding the newer purchase at once -> exactly ONE succeeds!
    const results = await Promise.allSettled([
      refundPlan({
        ctx: ctxWith(finance1),
        input: { paymentId: second.id, reason: "Duplicate extension" },
        provider: world.provider(),
        now: at("2027-04-20"),
      }),
      refundPlan({
        ctx: ctxWith(finance2),
        input: { paymentId: second.id, reason: "Duplicate extension" },
        provider: world.provider(),
        now: at("2027-04-20"),
      }),
    ])

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1
    )
    expect(
      results.flatMap((result) =>
        result.status === "rejected" ? result.reason.message : []
      )
    ).toEqual(["This was refunded already."])

    // The money went back once.
    expect(
      await database
        .select({ id: closingRefunds.id })
        .from(closingRefunds)
        .innerJoin(
          closingCharges,
          eq(closingCharges.id, closingRefunds.chargeId)
        )
        .where(eq(closingCharges.paymentId, second.id))
    ).toHaveLength(1)

    // Workspace went back to Purchase 1's Capstone Pro until 25 Apr 2027!
    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "capstone_pro",
      planEndsOn: "2027-04-25",
    })

    // Now refund Purchase 1 -> goes back to Academy Free!
    await refundPlan({
      ctx: ctxWith(finance1),
      input: { paymentId: first.id, reason: "Full refund requested" },
      provider: world.provider(),
      now: at("2027-04-20"),
    })

    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "academy_free",
      planEndsOn: null,
    })

    // Project finished meanwhile keeps its clean thesis and settled status!
    expect(await hasThesisWatermark(database, projectId)).toBe(false)
    expect(await closingFeeOf(database, projectId)).toBe("settled")

    // Every member got plan_refunded bell lines, and payers got emails!
    const bells = await database
      .select()
      .from(notifications)
      .where(eq(notifications.kind, "plan_refunded"))

    expect(bells.length).toBeGreaterThanOrEqual(4)
    expect(transport.sent.map(({ to }) => to)).toEqual(
      expect.arrayContaining(["yaw@plan.example", "abla@plan.example"])
    )

    // Workspace log recorded both refunds with reason.
    const logs = await database
      .select()
      .from(workspaceLog)
      .where(
        and(
          eq(workspaceLog.workspaceId, team.id),
          eq(workspaceLog.action, "plan_refunded")
        )
      )

    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          newValue: expect.objectContaining({
            reason: "Full refund requested",
          }),
        }),
      ])
    )
  })

  it("refunds overpayment alone without changing the plan, and refuses plan refund while a charge refund is on its way", async () => {
    const team = await world.begin()
    const finance = await makeFinance()

    await world.start(team, WHOLE, { now: DAY })
    const ref1 = await world.open(team, team.abla, { now: DAY })
    const ref2 = await world.open(team, team.yaw, { now: DAY })

    world.provider().pay(ref1)
    world.provider().pay(ref2)
    await world.record(ref1, DAY)
    await world.record(ref2, DAY)

    const purchase = await world.purchaseOf(team.id)
    const overCharge = await world.chargeOf(ref2)

    expect(overCharge.tooMuch).toBe(40_000)

    // Default fake provider leaves refunds waiting (on_its_way).
    await refundCharge({
      ctx: ctx(finance),
      input: { chargeId: overCharge.id, reason: "Paid twice" },
      provider: world.provider(),
      now: DAY,
    })

    // Plan stays Capstone Pro!
    expect((await world.workspaceOf(team.id)).plan).toBe("capstone_pro")

    // Whole plan refund is refused while a charge refund is on its way.
    await expect(
      refundPlan({
        ctx: ctx(finance),
        input: { paymentId: purchase.id, reason: "Cancel all" },
        provider: world.provider(),
        now: DAY,
      })
    ).rejects.toThrow(
      "A refund is still on its way. Try again when it has arrived."
    )

    // Simulate failed refund -> retry and markPaidBack work on workspace charges too!
    world.provider().refuseRefunds("Declined")

    const [refundRow] = await database
      .select()
      .from(closingRefunds)
      .where(eq(closingRefunds.chargeId, overCharge.id))

    await database
      .update(closingRefunds)
      .set({ state: "failed", finishedAt: DAY })
      .where(eq(closingRefunds.id, refundRow!.id))

    await expect(
      retryRefund({
        ctx: ctx(finance),
        input: { refundId: refundRow!.id },
        provider: world.provider(),
        now: at("2027-01-05"),
      })
    ).rejects.toThrow(/did not go through/)
    world.provider().refuseRefunds(undefined)

    const allRefunds = await database
      .select()
      .from(closingRefunds)
      .where(eq(closingRefunds.chargeId, overCharge.id))

    const failedSecond = allRefunds.find(({ id }) => id !== refundRow!.id)!

    await markPaidBack({
      ctx: ctx(finance),
      input: {
        refundId: failedSecond.id,
        how: "cash",
        reference: "CASH-12",
        paidOn: "2027-01-05",
      },
      now: at("2027-01-05"),
    })

    const [paidBack] = await database
      .select()
      .from(closingRefunds)
      .where(eq(closingRefunds.id, failedSecond.id))

    expect(paidBack).toMatchObject({
      state: "by_hand",
      handHow: "cash",
      handReference: "CASH-12",
      handPaidOn: "2027-01-05",
      handBy: finance,
      finishedAt: at("2027-01-05"),
    })

    const lines = await database
      .select()
      .from(workspaceLog)
      .where(eq(workspaceLog.workspaceId, team.id))

    expect(
      lines.filter(
        ({ action, oldValue }) =>
          action === "plan_refunded" && oldValue === "failed"
      )
    ).toMatchObject([
      {
        actorId: finance,
        newValue: {
          summary: `GHS 400 of ${overCharge.reference} paid back by hand, Cash, CASH-12`,
          reason: "Paid twice",
        },
      },
    ])
  })
})
