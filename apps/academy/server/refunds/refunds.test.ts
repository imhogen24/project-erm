import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  closingShareAsks,
  notifications,
  personProjectRoles,
} from "@/db/schema"
import { changeMessages } from "@/lib/phase-changes"
import { refundMessages } from "@/lib/refunds"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { refused } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"

import { markPaidBack } from "./mark-paid-back"
import { takeVoucherBack } from "./take-voucher-back"
import { createRefundWorld, minutes, REASON } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createRefundWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const read = ({ id }: { id: string }, actor: string) =>
  readClosingFee({ ctx: ctx(actor), input: { projectId: id } })

const arriveAt = (reference: string, now: Date) =>
  world
    .provider()
    .answerRefund(reference, { state: "refunded", refundedAt: now })

const { recordRefundsOf } = await import("./record-refund")

// The provider sent it, and says so.
async function arrived(charge: { id: string; reference: string }, now: Date) {
  const [last] = (await world.refundsOf(charge.id)).slice(-1)

  arriveAt(last!.reference, now)
  await recordRefundsOf(
    { database, provider: world.provider(), now },
    charge.reference
  )
}

const bellOf = async (kind: "closing_fee_refunded" | "refund_failed") =>
  database.select().from(notifications).where(eq(notifications.kind, kind))

// A refund by finance staff that the provider refused.
async function failedRefund(team: { finance: string }, chargeId: string) {
  world.provider().refuseRefunds("refused")
  await refused(world.refund(team.finance, chargeId))
  world.provider().refuseRefunds(undefined)

  return (await world.refundsOf(chargeId)).at(-1)!
}

describe("refunding one charge", () => {
  it("gives back all of a part-paid share, which then waits again", async () => {
    const team = await world.setUp()

    await world.start(team, { bought: "project", how: "split" })

    const esi = await world.arrive(team, team.esi, 6667)

    await world.arrive(team, team.abena, 6667)
    expect(await read(team, team.esi)).toMatchObject({
      paid: "GHS 133.34",
      shares: { heading: "2 of 3 shares paid" },
    })

    const transport = createFakeTransport()

    await world.refund(team.finance, esi.id, {}, transport)

    const view = await read(team, team.esi)

    expect(view).toMatchObject({
      state: "part_paid",
      paid: "GHS 66.67",
      left: "GHS 133.33",
      own: "GHS 66.66",
      shares: { heading: "1 of 3 shares paid" },
    })
    expect(view.payments!.find(({ id }) => id === esi.id)!.refunds).toEqual([
      "GHS 66.67 on its way back",
    ])
    expect(world.provider().refunds).toMatchObject([
      { chargeReference: esi.reference, amount: 6667, currency: "GHS" },
    ])

    // The payer gets the only email, and every student a line.
    expect(transport.sent).toHaveLength(1)
    expect(transport.sent[0]).toMatchObject({
      to: "design.lead@university.example",
      subject: "GHS 66.67 is on its way back to you",
    })
    expect(transport.sent[0]!.text).not.toContain(REASON)
    expect(
      (await bellOf("closing_fee_refunded"))
        .map(({ personId }) => personId)
        .toSorted()
    ).toEqual([team.kwaku, team.esi, team.abena].toSorted())

    // Two days from now, and not from when they were first asked.
    expect(
      await database
        .select()
        .from(closingShareAsks)
        .where(eq(closingShareAsks.personId, team.esi))
    ).toMatchObject([{ askedAt: minutes(1), remindedAt: null }])

    await arrived(esi, new Date("2027-05-02T10:00:00Z"))
    expect(
      (await read(team, team.lecturer)).payments!.find(
        ({ id }) => id === esi.id
      )!.refunds
    ).toEqual(["GHS 66.67 refunded 2 May 2027"])
    expect(
      (await world.openAs(team.finance, team.id)).payments[0]
    ).toMatchObject({ received: "GHS 133.34", refunded: "GHS 66.67" })
  })

  it("gives back only what was too much of a settled fee, and changes nothing else", async () => {
    const team = await world.setUp()

    await world.start(team)
    await world.arrive(team, team.esi, 15_000)

    const last = await world.arrive(team, team.abena, 5000, 5000)

    await world.refund(team.finance, last.id)
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "paid",
      paid: "GHS 200",
    })
    expect(await hasThesisWatermark(database, team.id)).toBe(false)
    expect(await world.refundsOf(last.id)).toMatchObject([
      { amount: 5000, reason: REASON, createdBy: team.finance },
    ])

    const lines = await database
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.projectId, team.id),
          eq(auditLog.field, "closing_refund")
        )
      )

    expect(lines).toMatchObject([{ actorId: team.finance, reason: REASON }])
  })

  it("has no button for money that settled the fee, and asks for a reason", async () => {
    const team = await world.setUp()

    await world.start(team)

    const all = await world.arrive(team, team.esi, 20_000)

    expect(await refused(world.refund(team.finance, all.id))).toBe(
      refundMessages.onlyWhole
    )
    expect(
      await refused(world.refund(team.finance, all.id, { reason: " " }))
    ).toBe("Write a reason.")
    expect(
      (await world.openAs(team.finance, team.id)).charges[0]!.mayRefund
    ).toBeUndefined()
  })
})

describe("refunding the whole fee", () => {
  it("makes one refund for each charge, and takes back what it unlocked", async () => {
    const team = await world.setUp()

    await world.start(team)

    const first = await world.arrive(team, team.esi, 15_000)
    const last = await world.arrive(team, team.abena, 5000, 5000)

    await world.approveLast(team)
    await world.share(team)
    expect(await world.sharedAt(team.id)).toBeInstanceOf(Date)

    const payment = await world.paymentOf(team.id)

    expect((await world.openAs(team.finance, team.id)).whole).toMatchObject({
      kind: "money",
      amount: "GHS 250",
      payers: expect.arrayContaining([expect.any(String)]),
    })

    const transport = createFakeTransport()

    await world.refundWhole(team.finance, payment.id, {}, transport)

    expect(await world.refundsOf(first.id)).toMatchObject([{ amount: 15_000 }])
    expect(await world.refundsOf(last.id)).toMatchObject([{ amount: 10_000 }])
    expect(transport.sent.map(({ to }) => to)).toHaveLength(2)
    expect(await hasThesisWatermark(database, team.id)).toBe(true)
    expect(await world.sharedAt(team.id)).toBeNull()
    expect(await world.statusOf(team.id)).toBe("completed")
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "refunded",
      refunded: "GHS 250, 24 Apr 2027",
      mayStart: true,
      mayUseVoucher: true,
    })
    expect(
      (await bellOf("closing_fee_refunded"))
        .map(({ personId }) => personId)
        .toSorted()
    ).toEqual([team.kwaku, team.esi, team.abena, team.lecturer].toSorted())

    // Sharing waits for a new payment, which works as the first did.
    expect(await refused(world.share(team))).toBe(changeMessages.closingFeeOwed)
    await world.start(team, undefined, minutes(9))
    expect((await read(team, team.kwaku)).state).toBe("not_paid")
    await world.arrive(team, team.esi, 20_000, 0, minutes(10))
    await world.share(team)
    expect(await world.sharedAt(team.id)).toBeInstanceOf(Date)

    const opened = await world.openAs(team.finance, team.id)

    expect(opened.payments).toHaveLength(2)
    expect(opened.payments[1]).toMatchObject({ takenBackAt: minutes(1) })
    expect(opened.charges).toHaveLength(3)
  })

  it("holds the final approval back again when it was not given yet", async () => {
    const team = await world.setUp()

    await world.start(team)
    await world.arrive(team, team.esi, 20_000)
    await world.refundWhole(team.finance, (await world.paymentOf(team.id)).id)
    expect(await refused(world.approveLast(team))).toBe(
      "The closing fee is not settled yet."
    )
  })

  it("comes after what was too much, and waits while that is on its way", async () => {
    const team = await world.setUp()

    await world.start(team)

    const first = await world.arrive(team, team.esi, 15_000)
    const last = await world.arrive(team, team.abena, 5000, 5000)
    const { id } = await world.paymentOf(team.id)

    await world.refund(team.finance, last.id)
    expect(
      await refused(world.refundWhole(team.finance, id, { now: minutes(2) }))
    ).toBe("A refund is still on its way. Try again when it has arrived.")
    expect((await world.paymentOf(team.id)).id).toBe(id)

    await arrived(last, minutes(3))
    await world.refundWhole(team.finance, id, { now: minutes(4) })
    expect(await world.refundsOf(first.id)).toMatchObject([{ amount: 15_000 }])
    expect(await world.refundsOf(last.id)).toMatchObject([
      { amount: 5000, state: "refunded" },
      { amount: 5000, state: "on_its_way" },
    ])
    expect(
      (await world.openAs(team.finance, team.id)).charges.find(
        (charge) => charge.id === last.id
      )!.refunds
    ).toHaveLength(2)
    expect(await refused(world.refundWhole(team.second, id))).toBe(
      "This was refunded already."
    )
  })

  it.each([false, true])(
    "never lets an older charge settle or unlock anything (new payment: %s)",
    async (startsAgain) => {
      const team = await world.setUp()

      await world.start(team)

      const older = await world.open(team, team.esi)

      await world.arrive(team, team.abena, 20_000)
      await world.refundWhole(team.finance, (await world.paymentOf(team.id)).id)

      if (startsAgain) {
        await world.start(team, undefined, minutes(2))
      }

      world.provider().pay(older)
      await world.record(older, minutes(3))

      expect(await world.chargeOf(older)).toMatchObject({
        counted: 0,
        tooMuch: 20_000,
      })
      expect(await read(team, team.kwaku)).toMatchObject({
        state: startsAgain ? "not_paid" : "refunded",
        settledAt: null,
      })
      expect(await hasThesisWatermark(database, team.id)).toBe(true)
      expect(
        (await world.list(team.finance, "to_refund")).map(
          ({ projectId, toRefund }) => [projectId, toRefund]
        )
      ).toEqual([[team.id, "GHS 200"]])

      await world.refund(team.finance, (await world.chargeOf(older)).id, {
        now: minutes(4),
      })
      expect(await world.list(team.finance, "to_refund")).toEqual([])
    }
  )
})

describe("who may", () => {
  it("answers everyone but finance staff as if there were nothing", async () => {
    const team = await world.setUp()

    await world.start(team)

    const charge = await world.arrive(team, team.esi, 5000)
    const { id: paymentId } = await world.paymentOf(team.id)

    // A real refund that failed, so only the role can be what refuses them.
    const failed = await failedRefund(team, charge.id)

    for (const actor of [
      team.kwaku,
      team.esi,
      team.lecturer,
      team.observer,
      team.mentor,
      team.staff,
      team.outsider,
    ]) {
      const tried = [
        world.refund(actor, charge.id),
        world.refundWhole(actor, paymentId),
        world.retry(actor, failed.id),
        markPaidBack({
          ctx: ctx(actor),
          input: {
            refundId: failed.id,
            how: "cash",
            reference: "1",
            paidOn: "2027-04-24",
          },
        }),
        world.list(actor),
        world.openAs(actor, team.id),
      ]

      expect(await Promise.all(tried.map(refused))).toEqual(
        tried.map(() => "Page not found")
      )
    }

    expect(await world.refundsOf(charge.id)).toMatchObject([
      { id: failed.id, state: "failed" },
    ])
  })

  it("refuses finance staff who are on the project, and shows them no button", async () => {
    const team = await world.setUp()

    await world.start(team)

    const charge = await world.arrive(team, team.esi, 20_000, 5000)
    const failed = await failedRefund(team, charge.id)

    await database.insert(personProjectRoles).values({
      projectId: team.id,
      personId: team.finance,
      role: "Observer",
    })

    const { id } = await world.paymentOf(team.id)

    expect(await refused(world.refund(team.finance, charge.id))).toBe(
      refundMessages.ownProject
    )
    expect(await refused(world.refundWhole(team.finance, id))).toBe(
      refundMessages.ownProject
    )

    expect(await refused(world.retry(team.finance, failed.id))).toBe(
      refundMessages.ownProject
    )
    expect(
      await refused(
        markPaidBack({
          ctx: ctx(team.finance),
          input: {
            refundId: failed.id,
            how: "cash",
            reference: "1",
            paidOn: "2027-04-24",
          },
        })
      )
    ).toBe(refundMessages.ownProject)

    const opened = await world.openAs(team.finance, team.id)

    expect(opened.isOwn).toBe(true)
    expect(opened.whole).toBeUndefined()
    await world.refund(team.second, charge.id)
  })

  it("refuses to take a voucher back for finance staff who are on the project", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)
    await world.use(team)
    await database.insert(personProjectRoles).values({
      projectId: team.id,
      personId: team.finance,
      role: "Observer",
    })

    const { id: paymentId } = await world.paymentOf(team.id)

    const takeBack = (actor: string) =>
      takeVoucherBack({ ctx: ctx(actor), input: { paymentId, reason: REASON } })

    expect(await refused(takeBack(team.finance))).toBe(
      refundMessages.ownProject
    )
    expect((await world.paymentOf(team.id)).endedAt).toBeNull()
    await takeBack(team.second)
    expect(await world.paymentOf(team.id)).toBeUndefined()
  })

  it("answers an address that is no project with nothing", async () => {
    const team = await world.setUp()

    for (const id of ["nothing", team.finance, team.id]) {
      expect(await refused(world.openAs(team.finance, id))).toBe(
        "Page not found"
      )
    }
  })
})

describe("the list", () => {
  it("shows what the team paid, and finds it by project, payer and reference", async () => {
    const team = await world.setUp()

    await world.start(team)
    await world.arrive(team, team.esi, 10_000)

    const twice = await world.arrive(team, team.esi, 0, 5000)
    const { name, requestId } = await world.projectOf(team.id)

    expect(await world.list(team.finance)).toEqual([
      {
        requestId,
        projectId: team.id,
        title: name,
        bought: "One project",
        paidWith: "Money",
        fee: "GHS 200",
        received: "GHS 150",
        toRefund: "GHS 50",
        state: "part_paid",
      },
    ])

    for (const search of [
      requestId.toLowerCase(),
      name,
      "design.lead@",
      twice.reference,
    ]) {
      expect(await world.list(team.finance, "all", search)).toHaveLength(1)
    }

    expect(await world.list(team.finance, "all", "nothing here")).toEqual([])

    for (const [state, count] of [
      ["part_paid", 1],
      ["to_refund", 1],
      ["paid", 0],
      ["refunded", 0],
    ] as const) {
      expect(await world.list(team.finance, state)).toHaveLength(count)
    }
  })

  it("has the last changed project first", async () => {
    const team = await world.setUp()
    const other = await world.another(team, "Second Peeler")

    await world.start(team, undefined, minutes(1))
    await world.start(other, undefined, minutes(2))

    const order = async () =>
      (await world.list(team.finance)).map(({ projectId }) => projectId)

    expect(await order()).toEqual([other.id, team.id])
    await world.arrive(team, team.esi, 5000, 0, minutes(3))
    expect(await order()).toEqual([team.id, other.id])
  })

  it("has what a closed project received, and what a plan no longer asks for", async () => {
    const team = await world.setUp()

    await world.start(team)
    await world.arrive(team, team.esi, 5000)
    expect((await world.rowOf(team.finance, team.id))!.toRefund).toBeUndefined()

    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    expect((await world.rowOf(team.finance, team.id))!.toRefund).toBe("GHS 50")

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The semester ended." },
      now: minutes(5),
    })
    expect((await world.rowOf(team.finance, team.id))!.toRefund).toBe("GHS 50")
  })

  it("owes nothing back to a finished project that paid, also on another plan", async () => {
    const team = await world.setUp()

    await world.start(team)
    await world.arrive(team, team.esi, 20_000)
    await world.approveLast(team)
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    expect(await world.rowOf(team.finance, team.id)).toMatchObject({
      state: "paid",
      paidWith: "Money",
    })
    expect(await world.list(team.finance, "to_refund")).toEqual([])
  })
})
