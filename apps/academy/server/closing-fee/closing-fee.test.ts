import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  closingCharges,
  closingPayments,
  notifications,
  people,
  projectPhases,
} from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { changeMessages } from "@/lib/phase-changes"
import { chargePath, closingFeePath } from "@/lib/project-paths"
import { refusals } from "@/lib/screen-refusals"
import { refused } from "@/server/phases/testing"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { closeProject } from "@/server/projects/close-project"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"

import { askAboutCharges } from "./ask-about-charges"
import { checkCharge } from "./check-charge"
import { payFee } from "./pay-fee"
import { practise, readPractice } from "./practise"
import { closingFeeLinkOf, readClosingFee } from "./read-closing-fee"
import { createClosingFeeWorld, PAID_AT } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createClosingFeeWorld()

const { database, ctx } = world

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterAll(async () => {
  await database.pool.end()
})

const FEE = 20_000

const LEADER_ONLY = "Only the Project Lead can do this."

const NOT_THERE = "Page not found"

const HOUR_MS = 60 * 60 * 1000

const after = (hours: number) => new Date(PAID_AT.getTime() + hours * HOUR_MS)

const read = ({ id }: { id: string }, actor: string, reference?: string) =>
  readClosingFee({ ctx: ctx(actor), input: { projectId: id, reference } })

// A supervisor who has to prove their email again is not confirmed.
const unconfirm = (personId: string) =>
  database
    .update(people)
    .set({ emailVerified: false })
    .where(eq(people.id, personId))

const bell = () =>
  database
    .select()
    .from(notifications)
    .where(eq(notifications.kind, "closing_fee_paid"))

// The live app with IMHOGEN's account connected.
function connectAccount() {
  vi.stubEnv("VERCEL_ENV", "production")
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_abc123")
}

// The live app before that.
function goLiveWithout(key?: string) {
  vi.stubEnv("VERCEL_ENV", "production")
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("PAYSTACK_SECRET_KEY", key)
  vi.spyOn(console, "error").mockImplementation(() => {})
}

describe("starting the payment", () => {
  it("is only for the leader, on the price of today, once", async () => {
    const team = await world.begin()

    for (const actor of [team.esi, team.lecturer, team.observer]) {
      expect(await refused(world.start(team, actor))).toBe(LEADER_ONLY)
    }

    expect(await refused(world.start(team, team.staff))).toBe(NOT_THERE)
    expect(await world.paymentsOf(team.id)).toHaveLength(0)

    await Promise.all([world.start(team), world.start(team)])

    expect(await world.paymentsOf(team.id)).toMatchObject([
      {
        bought: "project",
        amount: FEE,
        startedBy: team.kwaku,
        settledAt: null,
      },
    ])
  })

  it("is refused with another choice once it is started, and quiet with the same", async () => {
    const team = await world.begin()
    const split = { bought: "project", how: "split" } as const

    await world.start(team, team.kwaku, split)
    await world.start(team, team.kwaku, split)
    expect(
      await refused(
        world.start(team, team.kwaku, { bought: "project", how: "one" })
      )
    ).toBe("The payment was started already. Reload the page to change it.")
    expect(await world.paymentsOf(team.id)).toMatchObject([{ isSplit: true }])
  })

  it("is refused where nothing is owed and on a closed project", async () => {
    const team = await world.begin()

    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    expect(await refused(world.start(team))).toBe(
      closingFeeMessages.nothingOwed
    )

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team changed its topic." },
    })
    expect(await refused(world.start(team))).toBe(refusals.projectClosed)
    expect(await world.paymentsOf(team.id)).toHaveLength(0)
  })
})

describe("opening a payment page", () => {
  it("is for any student once the leader has started, and sends only what the provider needs", async () => {
    const team = await world.begin()

    expect(await refused(world.pay(team, team.esi))).toBe(
      closingFeeMessages.notStarted
    )

    await world.start(team)

    for (const actor of [team.lecturer, team.observer, team.mentor]) {
      expect(await refused(world.pay(team, actor))).toBe(
        closingFeeMessages.studentsOnly
      )
    }

    expect(await refused(world.pay(team, team.staff))).toBe(NOT_THERE)
    expect(world.provider().pages).toHaveLength(0)

    const { url } = await world.pay(team, team.esi)
    const [page] = world.provider().pages

    expect(url).toContain(page!.reference)
    expect(page).toEqual({
      email: "design.lead@university.example",
      amount: FEE,
      currency: "GHS",
      reference: page!.reference,
      returnTo: expect.stringContaining(chargePath(team.id, page!.reference)),
    })
    expect(await world.chargeOf(page!.reference)).toMatchObject({
      personId: team.esi,
      amount: FEE,
      state: "open",
      counted: null,
    })
  })

  it("takes no amount from a caller", async () => {
    const team = await world.begun()

    // As a changed browser would send it.
    const input = { projectId: team.id, amount: 1 }

    await payFee({
      ctx: ctx(team.esi),
      input,
      provider: world.provider(),
    })

    expect(world.provider().pages[0]!.amount).toBe(FEE)
  })

  it("pays nothing when the page showed another amount than is asked for now", async () => {
    const team = await world.begun()

    const press = (shown: string) =>
      payFee({
        ctx: ctx(team.esi),
        input: { projectId: team.id, shown },
        provider: world.provider(),
      })

    expect(await refused(press("GHS 100"))).toBe(
      closingFeeMessages.amountChanged
    )
    expect(world.provider().pages).toHaveLength(0)
    await press("GHS 200")
    expect(world.provider().pages).toHaveLength(1)
  })

  it("finds first what was paid on an earlier page, and then opens none", async () => {
    const team = await world.begun()
    const earlier = await world.open(team, team.esi)

    world.provider().pay(earlier)

    expect(await refused(world.pay(team, team.abena))).toBe(
      closingFeeMessages.paidAlready
    )
    expect(world.provider().pages).toHaveLength(1)
    expect(await world.chargeOf(earlier)).toMatchObject({ counted: FEE })
  })

  it("pays nothing when the amount left changed meanwhile", async () => {
    const team = await world.begun()
    const earlier = await world.open(team, team.esi)

    // A part of the fee, as when a team splits it.
    await database
      .update(closingCharges)
      .set({ amount: 5_000 })
      .where(eq(closingCharges.reference, earlier))
    world.provider().pay(earlier, { amount: 5_000 })

    expect(await refused(world.pay(team, team.abena))).toBe(
      closingFeeMessages.amountChanged
    )
    expect(world.provider().pages).toHaveLength(1)
    expect(await read(team, team.abena)).toMatchObject({
      state: "part_paid",
      paid: "GHS 50",
      left: "GHS 150",
    })

    await world.pay(team, team.abena)
    expect(world.provider().pages.at(-1)!.amount).toBe(15_000)
  })

  it("says so when the provider does not answer, and the next try works", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})

    const team = await world.begun()

    world.provider().setDown(true)
    expect(await refused(world.pay(team, team.esi))).toBe(
      closingFeeMessages.notOpened
    )

    const [charge] = await database.select().from(closingCharges)

    expect(charge).toMatchObject({ state: "failed", errorCode: "timeout" })

    world.provider().setDown(false)
    expect((await world.pay(team, team.esi)).url).toContain("https://")
  })
})

describe("recording money", () => {
  it("settles the fee, unlocks the clean copy, writes it down and tells the team and the supervisor", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    expect(await hasThesisWatermark(database, team.id)).toBe(true)

    world.provider().pay(reference)
    expect(await world.record(reference)).toBe("paid")

    expect(await world.chargeOf(reference)).toMatchObject({
      state: "paid",
      counted: FEE,
      tooMuch: 0,
      currency: "GHS",
      method: "mobile_money",
      recordedAt: PAID_AT,
    })
    expect(await world.paymentsOf(team.id)).toMatchObject([
      { settledHow: "paid", settledAt: PAID_AT, endedAt: null },
    ])
    expect(await world.unlockedAt(team.id)).toEqual(PAID_AT)
    expect(await hasThesisWatermark(database, team.id)).toBe(false)
    // The final approval stays the supervisor's.
    expect(await world.statusOf(team.id)).toBe("active")

    const told = await bell()

    expect(told.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
    )
    expect(told[0]).toMatchObject({
      title: "The closing fee of Peeler is paid",
      path: closingFeePath(team.id),
    })
    expect(
      await database
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.projectId, team.id),
            eq(auditLog.field, "closing_fee")
          )
        )
    ).toMatchObject([{ actorId: team.esi, newValue: "paid" }])
  })

  it("does not tell a supervisor who is not confirmed any more", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    await unconfirm(team.lecturer)
    world.provider().pay(reference)
    await world.record(reference)

    expect((await bell()).map(({ personId }) => personId)).not.toContain(
      team.lecturer
    )
  })

  it("counts the same message once, also ten at the same time", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    world.provider().pay(reference)
    await Promise.all(Array.from({ length: 10 }, () => world.record(reference)))
    await world.record(reference, after(1))

    expect(await world.chargeOf(reference)).toMatchObject({
      counted: FEE,
      tooMuch: 0,
      recordedAt: PAID_AT,
    })
    expect(await bell()).toHaveLength(4)
  })

  it("settles once when two people pay at once, and the rest is paid too much", async () => {
    const team = await world.begun()
    const first = await world.open(team, team.esi)
    const second = await world.open(team, team.abena)

    world.provider().pay(first)
    world.provider().pay(second)
    await Promise.all([world.record(first), world.record(second)])

    const charges = [await world.chargeOf(first), await world.chargeOf(second)]

    expect(charges.map(({ counted }) => counted).toSorted()).toEqual([0, FEE])
    expect(charges.map(({ tooMuch }) => tooMuch).toSorted()).toEqual([0, FEE])
    expect(await bell()).toHaveLength(4)

    const { payments, state } = await read(team, team.kwaku)

    expect(state).toBe("paid")
    expect(
      payments!.flatMap(({ tooMuch }) => (tooMuch ? [tooMuch] : []))
    ).toEqual(["GHS 200 paid too much. IMHOGEN will refund it."])
  })

  it.each([
    ["a wrong amount", { amount: 100, currency: "GHS" }, "GHS 1"],
    ["more than was asked for", { amount: 30_000, currency: "GHS" }, "GHS 300"],
    ["a wrong currency", { amount: FEE, currency: "NGN" }, "NGN 200.00"],
  ])("counts nothing of %s, and reports it", async (_name, paid, amount) => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {})
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    world.provider().pay(reference, paid)
    expect(await world.record(reference)).toBe("paid")

    expect(await world.chargeOf(reference)).toMatchObject({
      counted: 0,
      tooMuch: paid.amount,
    })
    expect(report).toHaveBeenCalledTimes(1)
    expect(await world.unlockedAt(team.id)).toBeNull()
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "not_paid",
      left: "GHS 200",
      payments: [
        {
          amount,
          tooMuch: `${amount} paid too much. IMHOGEN will refund it.`,
        },
      ],
    })
  })

  it.each([
    [
      "an ended payment",
      (team: { id: string }) =>
        database
          .update(closingPayments)
          .set({ endedAt: PAID_AT })
          .where(eq(closingPayments.projectId, team.id)),
    ],
    [
      "a project that was closed early",
      (team: { id: string; kwaku: string }) =>
        closeProject({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, reason: "The team changed its topic." },
        }),
    ],
    [
      "a plan that owes no fee now",
      (team: { workspace: string }) =>
        world.setWorkspace(team.workspace, { plan: "capstone_pro" }),
    ],
  ])("is kept for %s, and unlocks nothing", async (_name, change) => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    await change(team)
    world.provider().pay(reference)
    expect(await world.record(reference)).toBe("paid")

    expect(await world.chargeOf(reference)).toMatchObject({
      counted: 0,
      tooMuch: FEE,
    })
    expect((await world.paymentsOf(team.id))[0]!.settledAt).toBeNull()
    expect(await world.unlockedAt(team.id)).toBeNull()
    expect(await bell()).toHaveLength(0)
  })

  it("keeps the line of money for good, and lets a line without any go", async () => {
    const team = await world.begun()
    const left = await world.open(team, team.esi)
    const paid = await world.open(team, team.abena)

    world.provider().pay(paid)
    await world.record(paid)

    for (const change of [
      "DELETE FROM closing_charges WHERE reference = $1",
      "UPDATE closing_charges SET counted = 1 WHERE reference = $1",
      "UPDATE closing_charges SET too_much = 1 WHERE reference = $1",
      "UPDATE closing_charges SET amount = 1 WHERE reference = $1",
    ]) {
      await expect(database.pool.query(change, [paid])).rejects.toThrow(
        /that brought in money cannot be/
      )
    }

    await database.pool.query(
      "DELETE FROM closing_charges WHERE reference = $1",
      [left]
    )
    expect(await world.chargeOf(left)).toBeUndefined()
  })

  it("lets a project have one payment that has not ended", async () => {
    const team = await world.begun()

    const another = () =>
      database.insert(closingPayments).values({
        projectId: team.id,
        bought: "project",
        amount: FEE,
        startedBy: team.kwaku,
        startedAt: PAID_AT,
      })

    await expect(another()).rejects.toThrow()
    await database.update(closingPayments).set({ endedAt: PAID_AT })
    await another()
    expect(await world.paymentsOf(team.id)).toHaveLength(2)
  })
})

describe("coming back from the payment page", () => {
  const back = (team: { id: string }, actor: string, reference: string) =>
    checkCharge({
      ctx: ctx(actor),
      input: { projectId: team.id, reference },
      provider: world.provider(),
      now: PAID_AT,
    })

  it("says that it did not go through, that it is on its way, and nothing once it arrived", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)
    const lastTry = async () => (await read(team, team.esi, reference)).lastTry

    expect(await back(team, team.esi, reference)).toBe("open")
    expect(await lastTry()).toBe("not_through")

    world.provider().answer(reference, { state: "waiting" })
    expect(await back(team, team.esi, reference)).toBe("waiting")
    expect(await lastTry()).toBe("waiting")

    world
      .provider()
      .answer(reference, { state: "failed", errorCode: "Declined" })
    expect(await back(team, team.esi, reference)).toBe("failed")
    expect(await lastTry()).toBe("not_through")
    expect(await world.chargeOf(reference)).toMatchObject({
      errorCode: "Declined",
    })

    // Paid on the same page after all.
    world.provider().pay(reference)
    expect(await back(team, team.esi, reference)).toBe("paid")
    expect(await lastTry()).toBeUndefined()
    expect((await read(team, team.esi)).state).toBe("paid")
  })

  it("never says that nothing was taken while the provider does not answer", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    world.provider().setDown(true)
    expect(await back(team, team.esi, reference)).toBe("waiting")
    expect((await read(team, team.esi, reference)).lastTry).toBe("waiting")
  })

  it("does not say so of one that failed before either, as it may have been paid since", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    world
      .provider()
      .answer(reference, { state: "failed", errorCode: "Declined" })
    expect(await back(team, team.esi, reference)).toBe("failed")

    world.provider().setDown(true)
    expect(await back(team, team.esi, reference)).toBe("waiting")
    expect((await read(team, team.esi, reference)).lastTry).toBe("waiting")

    world.provider().setDown(false)
    world.provider().pay(reference)
    expect(await back(team, team.esi, reference)).toBe("paid")
  })

  it("is not there for others, nor for a reference of another project", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    for (const actor of [team.lecturer, team.observer, team.staff]) {
      expect(await refused(back(team, actor, reference))).toBe(NOT_THERE)
    }

    expect(await refused(back(team, team.esi, "acf-unknown"))).toBe(NOT_THERE)
  })
})

describe("the hourly job", () => {
  const ask = (now: Date) =>
    askAboutCharges({ database, provider: world.provider(), now })

  it("asks after 15 minutes, expires a charge after 72 hours, and still records its money", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    expect(await ask(after(0.2))).toEqual({ paid: 0, expired: 0, failed: [] })
    expect(world.provider().lookedUp).toHaveLength(0)

    expect(await ask(after(1))).toEqual({ paid: 0, expired: 0, failed: [] })
    expect(world.provider().lookedUp).toEqual([reference])

    expect(await ask(after(71.9))).toMatchObject({ expired: 0 })
    expect(await ask(after(72))).toMatchObject({ expired: 1 })
    expect(await world.chargeOf(reference)).toMatchObject({ state: "expired" })

    // The last time.
    const asked = world.provider().lookedUp.length

    await ask(after(80))
    expect(world.provider().lookedUp).toHaveLength(asked)

    world.provider().pay(reference)
    expect(await world.record(reference, after(100))).toBe("paid")
    expect(await world.chargeOf(reference)).toMatchObject({ counted: FEE })
    expect(await world.unlockedAt(team.id)).toEqual(after(100))
  })

  it("asks a last time about a charge that failed, also when nobody asked for days", async () => {
    const team = await world.begun()
    const paid = await world.open(team, team.esi)
    const failed = await world.open(team, team.kwaku)
    const declined = { state: "failed", errorCode: "Declined" } as const

    world.provider().answer(paid, declined)
    world.provider().answer(failed, declined)
    expect(await ask(after(1))).toEqual({ paid: 0, expired: 0, failed: [] })
    expect(await world.chargeOf(paid)).toMatchObject({ state: "failed" })

    // Paid on the same page just before the 72 hours were over, and nobody said so.
    world.provider().pay(paid)
    expect(await ask(after(72.5))).toEqual({ paid: 1, expired: 1, failed: [] })
    expect(await world.chargeOf(paid)).toMatchObject({ state: "paid" })
    expect(await world.chargeOf(failed)).toMatchObject({
      state: "expired",
      errorCode: "Declined",
    })

    const asked = world.provider().lookedUp.length

    await ask(after(80))
    expect(world.provider().lookedUp).toHaveLength(asked)
  })

  it("writes down each change of a charge once, by its ID and never its reference", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)
    const { id } = await world.chargeOf(reference)

    const lines = async () =>
      (
        await database
          .select()
          .from(auditLog)
          .where(eq(auditLog.field, `closing_charge ${id}`))
          .orderBy(auditLog.createdAt)
      ).map(({ projectId, actorId, oldValue, newValue }) => ({
        isOfTeam: projectId === team.id,
        by: actorId === systemActor ? "the app" : actorId,
        oldValue,
        newValue,
      }))

    world
      .provider()
      .answer(reference, { state: "failed", errorCode: "Declined" })
    await ask(after(1))
    // The same answer changes nothing.
    await ask(after(2))
    expect(await lines()).toEqual([
      {
        isOfTeam: true,
        by: "the app",
        oldValue: "open",
        newValue: "failed, Declined",
      },
    ])

    world.provider().pay(reference)
    await ask(after(3))

    const [, money, ...more] = await lines()

    expect(more).toEqual([])
    expect(money).toEqual({
      isOfTeam: true,
      by: team.esi,
      oldValue: "failed, Declined",
      newValue: `paid, counted ${FEE}, too much 0, GHS, mobile_money`,
    })
    expect(JSON.stringify(await lines())).not.toContain(reference)
  })

  it("records what nobody told Academy, and one that fails stops no other", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {})
    const team = await world.begun()
    const broken = await world.open(team, team.kwaku)
    const paid = await world.open(team, team.esi)
    const provider = world.provider()

    provider.pay(paid)

    const answer = await askAboutCharges({
      database,
      now: after(1),
      provider: {
        ...provider,
        lookUp: (reference) =>
          reference === broken
            ? Promise.reject(new Error(`secret ${reference}`))
            : provider.lookUp(reference),
      },
    })

    expect(answer).toEqual({
      paid: 1,
      expired: 0,
      failed: [(await world.chargeOf(broken)).id],
    })
    expect(JSON.stringify(report.mock.calls)).not.toContain("secret")
    expect(await askAboutCharges({ database, provider: undefined })).toEqual({
      paid: 0,
      expired: 0,
      failed: [],
    })
  })
})

describe("who reads the page", () => {
  it("shows the buttons to whoever may press them, and an observer only the fee", async () => {
    const team = await world.begin()

    expect(await read(team, team.kwaku)).toMatchObject({
      state: "not_paid",
      fee: "GHS 200",
      paid: "GHS 0",
      left: "GHS 200",
      settledAt: null,
      payments: [],
      mayStart: true,
      mayPay: false,
    })
    expect(await read(team, team.esi)).toMatchObject({
      mayStart: false,
      mayPay: false,
    })

    await world.start(team)

    for (const actor of [team.kwaku, team.esi]) {
      expect(await read(team, actor)).toMatchObject({
        mayStart: false,
        mayPay: true,
      })
    }

    expect(await read(team, team.lecturer)).toMatchObject({
      payments: [],
      mayStart: false,
      mayPay: false,
    })

    for (const actor of [team.observer, team.mentor]) {
      const view = await read(team, actor)

      expect(view).toMatchObject({ mayStart: false, mayPay: false })
      expect(view.payments).toBeUndefined()
    }

    for (const actor of [team.staff, team.outsider]) {
      expect(await refused(read(team, actor))).toBe(NOT_THERE)
    }

    // A supervisor who is not confirmed.
    await unconfirm(team.lecturer)
    expect(await refused(read(team, team.lecturer))).toBe(NOT_THERE)
  })

  it("is there from the day the last phase opens, and the menu agrees", async () => {
    const team = await world.early()
    const project = await world.projectOf(team.id)

    const link = () =>
      closingFeeLinkOf(ctx(team.esi), { project, roles: ["DE"] })

    expect(await link()).toEqual({ isThere: false, isOwed: false })
    expect(await refused(read(team, team.esi))).toBe(NOT_THERE)
    expect(await refused(world.start(team))).toBe(NOT_THERE)

    await database
      .insert(projectPhases)
      .values({ projectId: team.id, workbook: "02G", openedAt: PAID_AT })

    expect(await link()).toEqual({ isThere: true, isOwed: true })
    expect((await read(team, team.esi)).state).toBe("not_paid")
  })

  it.each([
    [{ plan: "capstone_pro" }, "Capstone Pro includes the closing fee."],
    [{ plan: "studio_ai" }, "Studio AI includes the closing fee."],
    [
      { ownLimits: { paysClosingFee: false } },
      "No closing fee for this workspace.",
    ],
  ] as const)("says why nothing is owed: %o", async (workspace, line) => {
    const team = await world.begin()

    await world.setWorkspace(team.workspace, workspace)
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "nothing",
      freeOf: line,
      mayStart: false,
      mayPay: false,
    })
  })

  it("says that a project closed early owes nothing", async () => {
    const team = await world.begun()

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team changed its topic." },
    })
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "nothing",
      freeOf: "This project is closed and owes no closing fee.",
      mayStart: false,
      mayPay: false,
    })
  })

  it("keeps a paid fee paid when the plan changes later", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    world.provider().pay(reference)
    await world.record(reference)
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const view = await read(team, team.kwaku)

    expect(view).toMatchObject({
      state: "paid",
      paid: "GHS 200",
      left: "GHS 0",
    })
    expect(view.freeOf).toBeUndefined()
  })
})

describe("what the fee holds back", () => {
  it("refuses the final approval and sharing until it is settled", async () => {
    const team = await world.begun()

    expect(await refused(world.approveLast(team))).toBe(
      changeMessages.closingFeeOwed
    )

    const reference = await world.open(team, team.esi)

    world.provider().pay(reference)
    await world.record(reference)
    await world.approveLast(team)
    expect(await world.statusOf(team.id)).toBe("completed")

    await sharePortfolio({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })
    expect((await world.portfolioOf(team.id))?.sharedAt).not.toBeNull()
  })
})

describe("the live app", () => {
  it.each([
    ["without a key", undefined],
    ["with a test key", "sk_test_abc123"],
  ])("%s asks for no fee and opens no page", async (_name, key) => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    goLiveWithout(key)

    const by = { ctx: ctx(team.esi), input: { projectId: team.id } }

    expect(await refused(payFee(by))).toBe(NOT_THERE)
    expect(await refused(payFee({ ...by, provider: world.provider() }))).toBe(
      NOT_THERE
    )
    expect(await refused(world.start(team))).toBe(NOT_THERE)
    expect(await refused(read(team, team.kwaku))).toBe(NOT_THERE)
    expect(world.provider().pages).toHaveLength(1)

    // Nor is there a practice page, and it settles nothing.
    expect(
      await refused(readPractice({ ctx: ctx(team.esi), input: { reference } }))
    ).toBe(NOT_THERE)
    expect(
      await refused(
        practise({ ctx: ctx(team.esi), input: { reference, result: "pay" } })
      )
    ).toBe(NOT_THERE)
    expect(await world.unlockedAt(team.id)).toBeNull()

    // The final approval goes on.
    await world.approveLast(team)
    expect(await world.statusOf(team.id)).toBe("completed")
  })

  it("has no practice page with a live key either", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    connectAccount()
    expect(
      await refused(
        practise({ ctx: ctx(team.esi), input: { reference, result: "pay" } })
      )
    ).toBe(NOT_THERE)
  })

  it("leaves a project that finished before the account was connected as it is, and lets it pay", async () => {
    const team = await world.begin()

    goLiveWithout()
    await world.approveLast(team)
    await sharePortfolio({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    const told = await database.select().from(notifications)

    connectAccount()

    expect(await world.statusOf(team.id)).toBe("completed")
    expect((await world.portfolioOf(team.id))?.sharedAt).not.toBeNull()
    expect(await hasThesisWatermark(database, team.id)).toBe(true)
    expect(await read(team, team.kwaku)).toMatchObject({
      state: "not_paid",
      mayStart: true,
    })
    expect(await database.select().from(notifications)).toHaveLength(
      told.length
    )

    await world.start(team)

    const reference = await world.open(team, team.esi)

    world.provider().pay(reference)
    await world.record(reference)
    expect(await hasThesisWatermark(database, team.id)).toBe(false)
    expect(await world.statusOf(team.id)).toBe("completed")
  })
})

describe("the practice page", () => {
  it("is there for whoever pressed Pay, and its buttons say how it went", async () => {
    const team = await world.begun()

    const { url } = await payFee({
      ctx: ctx(team.esi),
      input: { projectId: team.id },
    })

    const reference = url.split("/").at(-1)!

    const press = (result: "pay" | "fail" | "leave", actor = team.esi) =>
      practise({ ctx: ctx(actor), input: { reference, result } })

    const back = () =>
      checkCharge({
        ctx: ctx(team.esi),
        input: { projectId: team.id, reference },
      })

    expect(url).toBe(`/practice-payment/${reference}`)
    expect(await refused(press("pay", team.abena))).toBe(NOT_THERE)

    await press("fail")
    expect(await back()).toBe("failed")
    await press("leave")
    expect(await back()).toBe("waiting")
    expect(await world.unlockedAt(team.id)).toBeNull()
    await press("pay")
    expect(await back()).toBe("paid")
    expect(await world.unlockedAt(team.id)).not.toBeNull()
  })
})
