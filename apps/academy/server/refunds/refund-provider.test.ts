import { createHmac } from "node:crypto"

import { eq } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import { closingRefunds, notifications, type JsonObject } from "@/db/schema"
import { paymentPath } from "@/lib/finance-payments"
import { refundMessages } from "@/lib/refunds"
import { refused } from "@/server/phases/testing"
import { createPaystack } from "@/server/payments/paystack"
import { answerPaymentMessage } from "@/server/payments/webhook"

import { markPaidBack } from "./mark-paid-back"
import { practiseRefund, readPracticeRefund } from "./practise-refund"
import { askAboutRefunds } from "./record-refund"
import { createRefundWorld, minutes } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createRefundWorld()

const { database, ctx } = world

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await database.pool.end()
})

const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {})

// A share of GHS 50 that counts, and as much paid too much.
async function paid() {
  const team = await world.setUp()

  await world.start(team)

  return { team, charge: await world.arrive(team, team.esi, 5000, 5000) }
}

const job = (now: Date) =>
  askAboutRefunds({ database, provider: world.provider(), now })

const KEY = "sk_test_abc123"

const message = (event: string, reference: string, key = KEY) => {
  const body = JSON.stringify({
    event,
    data: { transaction_reference: reference },
  })

  return answerPaymentMessage(
    new Request("https://academy.example/api/webhooks/payments", {
      method: "POST",
      body,
      headers: {
        "x-paystack-signature": createHmac("sha512", key)
          .update(body)
          .digest("hex"),
      },
    }),
    {
      mode: { kind: "paystack", key: KEY },
      provider: world.provider(),
      database: () => database,
    }
  ).then(({ status }) => status)
}

const failures = () =>
  database
    .select()
    .from(notifications)
    .where(eq(notifications.kind, "refund_failed"))

const refuse = { state: "failed", errorCode: "Declined" } as const

describe("sending a refund", () => {
  it("makes one when two finance people press at once", async () => {
    const { team, charge } = await paid()

    const answers = await Promise.all([
      refused(world.refund(team.finance, charge.id)),
      refused(world.refund(team.second, charge.id)),
    ])

    expect(answers.toSorted()).toEqual(
      ["This was refunded already.", "it was not refused"].toSorted()
    )
    expect(world.provider().refunds).toHaveLength(1)
    expect(await world.refundsOf(charge.id)).toHaveLength(1)
  })

  it("makes one set when two refund the whole fee at once", async () => {
    const { team, charge } = await paid()

    await world.arrive(team, team.abena, 15_000)

    const { id } = await world.paymentOf(team.id)

    const answers = await Promise.all([
      refused(world.refundWhole(team.finance, id)),
      refused(world.refundWhole(team.second, id)),
    ])

    expect(answers).toContain("This was refunded already.")
    expect(world.provider().refunds).toHaveLength(2)
    expect(await world.refundsOf(charge.id)).toMatchObject([{ amount: 10_000 }])
  })

  it("is never sent twice when the provider does not answer", async () => {
    quiet()

    const { team, charge } = await paid()

    world.provider().setDown(true)
    await world.refund(team.finance, charge.id)
    expect(await world.refundsOf(charge.id)).toMatchObject([
      { state: "on_its_way" },
    ])
    expect(await refused(world.refund(team.second, charge.id))).toBe(
      refundMessages.already
    )

    // Still silent: nothing is decided, and the next hour asks again.
    const [refund] = await world.refundsOf(charge.id)

    expect(await job(minutes(60))).toMatchObject({ failed: [refund!.id] })
    expect(await refused(world.retry(team.finance, refund!.id))).toBe(
      refundMessages.already
    )

    // It had been sent all the same.
    world.provider().setDown(false)
    world.provider().sentAnyway({
      chargeReference: charge.reference,
      reference: refund!.reference,
      amount: refund!.amount,
      currency: "GHS",
    })
    await job(minutes(120))
    expect((await world.refundsOf(charge.id))[0]!.state).toBe("on_its_way")
    world.provider().answerRefund(refund!.reference, {
      state: "refunded",
      refundedAt: minutes(121),
    })
    expect(await job(minutes(180))).toMatchObject({ refunded: 1, failed: [] })
    expect(world.provider().refunds).toHaveLength(1)
    expect(await world.refundsOf(charge.id)).toMatchObject([
      { state: "refunded", finishedAt: minutes(121) },
    ])
  })

  it("may be tried again once the provider says it never came", async () => {
    quiet()

    const { team, charge } = await paid()

    world.provider().setDown(true)
    await world.refund(team.finance, charge.id)
    world.provider().setDown(false)

    // Too early: the first request may still be under way.
    expect(await job(minutes(10))).toMatchObject({ refundsFailed: 0 })
    expect(await job(minutes(20))).toMatchObject({ refundsFailed: 1 })

    const [refund] = await world.refundsOf(charge.id)

    expect(refund).toMatchObject({ state: "failed", errorCode: "not_received" })
    await world.retry(team.finance, refund!.id)
    expect(world.provider().refunds).toHaveLength(1)
  })

  it("says so when the provider refuses, and keeps what it took back", async () => {
    const { team, charge } = await paid()

    await world.arrive(team, team.abena, 15_000)
    world.provider().refuseRefunds("insufficient_balance")

    const { id } = await world.paymentOf(team.id)

    expect(await refused(world.refundWhole(team.finance, id))).toBe(
      "The refund did not go through. Try again, or pay it back by hand."
    )
    expect((await world.rowOf(team.finance, team.id))!).toMatchObject({
      state: "refunded",
      toRefund: "GHS 250",
    })
    expect(await world.refundsOf(charge.id)).toMatchObject([
      { state: "failed", errorCode: "insufficient_balance" },
    ])
    expect(await failures()).toHaveLength(4)
  })
})

describe("a refund that failed", () => {
  async function failed() {
    const { team, charge } = await paid()

    await world.refund(team.finance, charge.id)

    const [refund] = await world.refundsOf(charge.id)

    world.provider().answerRefund(refund!.reference, refuse)
    expect(await message("refund.failed", charge.reference)).toBe(200)

    return { team, charge, refund: refund! }
  }

  const byHand = (
    actor: string,
    refundId: string,
    change: Partial<{ how: string; reference: string; paidOn: string }> = {}
  ) =>
    markPaidBack({
      ctx: ctx(actor),
      input: {
        refundId,
        how: "bank_transfer",
        reference: "BANK-77",
        paidOn: "2027-04-24",
        ...change,
      },
      now: minutes(60),
    })

  it("tells finance staff once, and shows both ways on", async () => {
    const { team, charge, refund } = await failed()

    expect(await message("refund.failed", charge.reference)).toBe(200)

    const told = await failures()

    expect(told.map(({ personId }) => personId).toSorted()).toEqual(
      [team.finance, team.second].toSorted()
    )
    expect(told[0]).toMatchObject({ path: paymentPath(team.id) })

    const [shown] = (await world.openAs(team.finance, team.id)).charges

    expect(shown!.refunds).toMatchObject([{ id: refund.id, mayRetry: true }])
    // The same money has one button.
    expect(shown!.mayRefund).toBeUndefined()
    // What counted stays taken back.
    expect((await world.rowOf(team.finance, team.id))!).toMatchObject({
      state: "not_paid",
      toRefund: "GHS 100",
    })
  })

  it("is sent again as a new one, once, and never beyond what came in", async () => {
    const { team, charge, refund } = await failed()

    const answers = await Promise.all([
      refused(world.retry(team.finance, refund.id)),
      refused(world.retry(team.second, refund.id)),
    ])

    expect(answers).toContain(refundMessages.already)
    expect(answers).toContain("it was not refused")

    const refunds = await world.refundsOf(charge.id)

    expect(refunds).toMatchObject([
      { state: "failed" },
      { state: "on_its_way", amount: 10_000, reason: refund.reason },
    ])
    expect(refunds[1]!.reference).not.toBe(refund.reference)

    world.provider().answerRefund(refunds[1]!.reference, {
      state: "refunded",
      refundedAt: minutes(40),
    })
    await message("refund.processed", charge.reference)
    expect(await refused(world.retry(team.finance, refund.id))).toBe(
      refundMessages.already
    )
    expect(await refused(byHand(team.finance, refund.id))).toBe(
      refundMessages.already
    )
    expect(
      (await world.openAs(team.finance, team.id)).charges[0]!.refunds.map(
        ({ mayRetry }) => mayRetry
      )
    ).toEqual([false, false])
    expect(await refused(world.refund(team.finance, charge.id))).toBe(
      refundMessages.already
    )
  })

  it("is marked as paid back by hand, with how, the reference and the day", async () => {
    const { team, charge, refund } = await failed()

    expect(
      await refused(byHand(team.finance, refund.id, { reference: " " }))
    ).toBe(refundMessages.reference)
    expect(
      await refused(byHand(team.finance, refund.id, { paidOn: "2027-04-25" }))
    ).toBe(refundMessages.paidLater)

    await byHand(team.finance, refund.id)
    expect(await world.refundsOf(charge.id)).toMatchObject([
      {
        state: "by_hand",
        handHow: "bank_transfer",
        handReference: "BANK-77",
        handPaidOn: "2027-04-24",
        handBy: team.finance,
      },
    ])
    expect(await refused(byHand(team.second, refund.id))).toBe(
      refundMessages.already
    )
    expect(await refused(world.retry(team.second, refund.id))).toBe(
      refundMessages.already
    )
    expect(await world.list(team.finance, "to_refund")).toEqual([])
  })
})

describe("the provider's messages", () => {
  it("count once, need the signature, and are not believed", async () => {
    const { team, charge } = await paid()

    await world.refund(team.finance, charge.id)

    const [refund] = await world.refundsOf(charge.id)

    expect(await message("refund.processed", charge.reference, "wrong")).toBe(
      401
    )
    // The provider itself says it is still under way.
    expect(await message("refund.processed", charge.reference)).toBe(200)
    expect((await world.refundsOf(charge.id))[0]!.state).toBe("on_its_way")

    world.provider().answerRefund(refund!.reference, {
      state: "refunded",
      refundedAt: minutes(5),
    })
    await message("refund.processed", charge.reference)

    const after = await world.refundsOf(charge.id)

    expect(after).toMatchObject([{ state: "refunded" }])
    await message("refund.processed", charge.reference)
    world.provider().answerRefund(refund!.reference, refuse)
    await message("refund.failed", charge.reference)
    expect(await world.refundsOf(charge.id)).toEqual(after)
    expect(await message("refund.processed", "nobody-knows")).toBe(200)
  })

  it("are sent again while the provider cannot be asked", async () => {
    quiet()

    const { team, charge } = await paid()

    await world.refund(team.finance, charge.id)
    world.provider().setDown(true)
    expect(await message("refund.processed", charge.reference)).toBe(500)
  })
})

describe("Paystack", () => {
  const asked = {
    chargeReference: "acf-1",
    reference: "acr-1",
    amount: 5000,
    currency: "GHS",
  }

  const saying = (body: JsonObject, status = 200) => {
    const send = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(body, { status }))
    )

    return { send, provider: createPaystack({ key: KEY, fetch: send }) }
  }

  it("is asked for a refund under Academy's own name for it", async () => {
    const { send, provider } = saying({ status: true, data: {} })

    expect(await provider.refund(asked)).toEqual({ state: "waiting" })
    expect(send.mock.calls[0]![0]).toBe("https://api.paystack.co/refund")
    expect(JSON.parse(String(send.mock.calls[0]![1]!.body))).toEqual({
      transaction: "acf-1",
      amount: 5000,
      currency: "GHS",
      merchant_note: "acr-1",
    })
  })

  it("refuses with its code, and its own trouble decides nothing", async () => {
    expect(
      await saying({ code: "refund_too_large" }, 400).provider.refund(asked)
    ).toEqual({ state: "failed", errorCode: "refund_too_large" })
    await expect(saying({}, 502).provider.refund(asked)).rejects.toThrow()
  })

  it("reads each refund by that name, and one that needs attention still waits", async () => {
    const { provider } = saying({
      data: [
        {
          status: "processed",
          merchant_note: "acr-1",
          refunded_at: "2027-05-02T10:00:00Z",
        },
        { status: "failed", merchant_note: "acr-2" },
        { status: "needs-attention", merchant_note: "acr-3" },
        { status: "pending", merchant_note: null },
      ],
    })

    expect(
      await provider.lookUpRefunds({
        chargeReference: "acf-1",
        since: minutes(0),
      })
    ).toEqual(
      new Map([
        [
          "acr-1",
          { state: "refunded", refundedAt: new Date("2027-05-02T10:00:00Z") },
        ],
        ["acr-2", { state: "failed", errorCode: "failed" }],
        ["acr-3", { state: "waiting" }],
      ])
    )
    await expect(
      saying({}, 500).provider.lookUpRefunds({
        chargeReference: "acf-1",
        since: minutes(0),
      })
    ).rejects.toThrow()
    await expect(
      saying({ data: "no list" }).provider.lookUpRefunds({
        chargeReference: "acf-1",
        since: minutes(0),
      })
    ).rejects.toThrow()
  })
})

it("the practice page is for finance staff, and makes a refund arrive or fail", async () => {
  const { team, charge } = await paid()

  await world.refund(team.finance, charge.id)

  const [refund] = await world.refundsOf(charge.id)
  const input = { reference: refund!.reference }

  for (const actor of [team.esi, team.staff]) {
    expect(await refused(readPracticeRefund({ ctx: ctx(actor), input }))).toBe(
      "Page not found"
    )
  }

  expect(
    await readPracticeRefund({ ctx: ctx(team.finance), input })
  ).toMatchObject({ amount: 10_000 })
  await practiseRefund({
    ctx: ctx(team.finance),
    input: { ...input, result: "fail" },
  })
  expect((await world.refundsOf(charge.id))[0]!.state).toBe("failed")
  expect(
    await refused(readPracticeRefund({ ctx: ctx(team.finance), input }))
  ).toBe("Page not found")
})

it("the database keeps every refund, and allows one on its way for a charge", async () => {
  const { team, charge } = await paid()

  await world.refund(team.finance, charge.id)

  const [refund] = await world.refundsOf(charge.id)
  const at = eq(closingRefunds.id, refund!.id)

  await expect(database.delete(closingRefunds).where(at)).rejects.toThrow()
  await expect(
    database.update(closingRefunds).set({ amount: 1 }).where(at)
  ).rejects.toThrow()
  await expect(
    database.insert(closingRefunds).values({
      chargeId: charge.id,
      amount: 1,
      reference: "acr-other",
      reason: "Again",
      createdBy: team.finance,
      createdAt: minutes(3),
    })
  ).rejects.toThrow()
})
