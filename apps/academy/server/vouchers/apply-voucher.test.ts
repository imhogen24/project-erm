import { eq } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  notifications,
  voucherHistory,
  voucherUses,
} from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { voucherMessages } from "@/lib/voucher-fields"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { refused } from "@/server/phases/testing"
import { takeVoucherBack } from "@/server/refunds/take-voucher-back"
import { createRefundWorld, minutes, REASON } from "@/server/refunds/testing"
import { addContact } from "@/server/supervisors/change-contacts"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { createFakeTransport } from "@imhogen/engine/email"

import { applyVoucher } from "./apply-voucher"
import { listContactVouchers, listVouchers, openVoucher } from "./read-vouchers"
import { stopVoucher } from "./save-voucher"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createRefundWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const LAST_DAY = new Date("2027-08-31T22:00:00Z")

const read = ({ id }: { id: string }, actor: string) =>
  readClosingFee({ ctx: ctx(actor), input: { projectId: id } })

const takeBack = (actor: string, paymentId: string, now = minutes(5)) =>
  takeVoucherBack({
    ctx: ctx(actor),
    input: { paymentId, reason: REASON },
    now,
  })

const usesOf = (projectId: string) =>
  database
    .select()
    .from(voucherUses)
    .where(eq(voucherUses.projectId, projectId))

const stop = (actor: string, voucherId: string) =>
  stopVoucher({
    ctx: ctx(actor),
    input: { voucherId, reason: "Asked for" },
    now: minutes(0),
  })

describe("whether a voucher may be used", () => {
  it("gives the same words for no such code, another department, none and a stopped one", async () => {
    const team = await world.setUp()

    expect(voucherMessages.doesNotWork).toBe(
      "This code does not work for this project. Check it with your department contact."
    )
    expect(await refused(world.use(team))).toBe(voucherMessages.doesNotWork)

    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.putIn(team.id, team.agricultural)
    expect(await refused(world.use(team))).toBe(voucherMessages.doesNotWork)
    await world.putIn(team.id, null)
    expect(await refused(world.use(team))).toBe(voucherMessages.doesNotWork)

    await world.putIn(team.id, team.mechanical)
    await stop(team.finance, voucherId)
    expect(await refused(world.use(team))).toBe(voucherMessages.doesNotWork)
    expect(await usesOf(team.id)).toHaveLength(0)
  })

  it("works on its last day for the last team, and not the day after", async () => {
    const team = await world.setUp()
    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.useUp(voucherId, team.kwaku, 9)

    expect(
      await refused(world.use(team, { now: new Date("2027-09-01T00:00:00Z") }))
    ).toBe("This voucher ran out on 31 Aug 2027.")

    await world.use(team, { code: " k7qw 4mzt-9rxa ", now: LAST_DAY })
    expect(await world.paymentsOf(team.id)).toMatchObject([
      { settledHow: "voucher", settledAt: LAST_DAY, bought: "project" },
    ])
    expect(
      await openVoucher({
        ctx: ctx(team.finance),
        input: { voucherId },
        now: LAST_DAY,
      })
    ).toMatchObject({ state: "used_up", used: 10 })
  })

  it("is refused when all places are used, and says to ask the contact", async () => {
    const team = await world.setUp()
    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.useUp(voucherId, team.kwaku, 10)
    expect(await refused(world.use(team))).toBe(
      "All teams of this voucher are used. Ask your department contact."
    )
  })

  it("is refused once money counted, though nobody came back from the payment page", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)
    await world.start(team, { bought: "project", how: "split" })

    const reference = await world.open(team, team.esi, undefined, "share")

    world.provider().pay(reference)
    expect(await refused(world.use(team))).toBe(
      "Part of the fee is paid already. Pay what is left."
    )
    expect((await read(team, team.kwaku)).mayUseVoucher).toBe(false)
  })

  it("asks for a code, and refuses a fee that is settled", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)
    expect(await refused(world.use(team, { code: "  " }))).toBe(
      "Type the voucher code."
    )
    await world.use(team)
    expect(await refused(world.use(team))).toBe(
      "The closing fee is paid already."
    )
    expect(await usesOf(team.id)).toHaveLength(1)
  })

  it("is only for the leader, and changes nothing while the provider is silent", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)

    for (const actor of [team.esi, team.lecturer, team.observer, team.mentor]) {
      expect(await refused(world.use(team, { actor }))).toBe(
        "Only the Project Lead can do this."
      )
      expect((await read(team, actor)).mayUseVoucher).toBe(false)
    }

    for (const actor of [team.finance, team.staff, team.outsider]) {
      expect(await refused(world.use(team, { actor }))).toBe("Page not found")
    }

    await world.start(team)
    await world.open(team, team.esi)
    world.provider().setDown(true)
    expect(await refused(world.use(team))).toBe(closingFeeMessages.notChecked)
    expect(await usesOf(team.id)).toHaveLength(0)
  })

  it("is not there on the live app without a payment account", async () => {
    const team = await world.setUp()

    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("PAYSTACK_SECRET_KEY", undefined)

    try {
      expect(
        await refused(
          applyVoucher({
            ctx: ctx(team.kwaku),
            input: { projectId: team.id, code: "K7QW" },
          })
        )
      ).toBe("Page not found")
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe("using a voucher", () => {
  it("settles the fee, unlocks the thesis, tells everyone and shows no code", async () => {
    const team = await world.setUp()
    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.start(team)
    await world.use(team, { now: minutes(1) })

    const view = await read(team, team.esi)

    expect(view).toMatchObject({
      state: "paid",
      isFor: "This project",
      paidWith: "A voucher from Mechanical, KNUST",
      isCovered: true,
      mayStart: false,
      mayPay: false,
    })
    expect(JSON.stringify(view)).not.toMatch(/K7QW/)
    expect(await hasThesisWatermark(database, team.id)).toBe(false)

    const told = await database
      .select()
      .from(notifications)
      .where(eq(notifications.kind, "closing_fee_paid"))

    expect(told.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
    )

    const lines = await database
      .select()
      .from(auditLog)
      .where(eq(auditLog.projectId, team.id))

    expect(lines).toContainEqual(
      expect.objectContaining({
        field: "closing_fee",
        newValue: "voucher",
        actorId: team.kwaku,
      })
    )

    const history = await database
      .select()
      .from(voucherHistory)
      .where(eq(voucherHistory.voucherId, voucherId))

    expect(history).toContainEqual(
      expect.objectContaining({
        action: "used",
        projectId: team.id,
        actorId: team.kwaku,
      })
    )
  })

  it("lets one of two teams have the last place", async () => {
    const team = await world.setUp()
    const other = await world.another(team, "Second Peeler")

    await world.putIn(other.id, team.mechanical)

    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.useUp(voucherId, team.kwaku, 9)

    const answers = await Promise.all([
      refused(world.use(team)),
      refused(world.use(other)),
    ])

    expect(answers.toSorted()).toEqual(
      ["it was not refused", voucherMessages.usedUp].toSorted()
    )
    expect(
      (await usesOf(team.id)).length + (await usesOf(other.id)).length
    ).toBe(1)
  })

  it("counts money that arrives afterwards as paid too much", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)
    await world.start(team)

    const reference = await world.open(team, team.esi)

    await world.use(team)
    world.provider().pay(reference)
    await world.record(reference, minutes(2))
    expect(await world.chargeOf(reference)).toMatchObject({
      counted: 0,
      tooMuch: 20_000,
    })
    expect(await world.rowOf(team.finance, team.id)).toMatchObject({
      paidWith: "Voucher",
      state: "paid",
      toRefund: "GHS 200",
    })
  })

  it("shows finance who used it, and the contact what is left", async () => {
    const team = await world.setUp()
    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    const contact = await world.addPerson(
      "Akua Contact",
      "akua@mechanical.example"
    )

    await addContact({
      ctx: { ...ctx(team.staff), transport: createFakeTransport() },
      input: {
        groupId: team.mechanical,
        email: "akua@mechanical.example",
        position: "department_contact",
        name: "Akua Contact",
        howChecked: "Called the office",
      },
    })
    await world.use(team, { now: minutes(1) })

    const input = { groupId: team.mechanical }
    const { name, requestId } = await world.projectOf(team.id)

    expect(
      await openVoucher({
        ctx: ctx(team.finance),
        input: { voucherId },
        now: minutes(2),
      })
    ).toMatchObject({
      used: 1,
      state: "active",
      projects: [
        { requestId, title: name, projectId: team.id, usedAt: minutes(1) },
      ],
    })
    expect(
      await listVouchers({
        ctx: ctx(team.finance),
        input: { search: "" },
        now: minutes(2),
      })
    ).toMatchObject([{ id: voucherId, used: 1, teams: 10 }])

    const box = await listContactVouchers({
      ctx: ctx(contact),
      input,
      now: minutes(2),
    })

    expect(box).toMatchObject([{ used: 1, teams: 10 }])
    expect(JSON.stringify(box)).not.toContain(requestId)
  })
})

describe("taking a voucher back", () => {
  it("frees its place, also once it was stopped, and locks what it unlocked", async () => {
    const team = await world.setUp()
    const voucherId = await world.voucherFor(team.finance, team.mechanical)

    await world.use(team)
    await world.approveLast(team)
    await world.share(team)
    await stop(team.finance, voucherId)

    const payment = await world.paymentOf(team.id)

    for (const actor of [team.kwaku, team.staff, team.lecturer]) {
      expect(await refused(takeBack(actor, payment.id))).toBe("Page not found")
    }

    expect(
      await refused(
        takeVoucherBack({
          ctx: ctx(team.finance),
          input: { paymentId: payment.id, reason: " " },
        })
      )
    ).toBe("Write a reason.")

    await takeBack(team.finance, payment.id)

    expect(await read(team, team.kwaku)).toMatchObject({
      state: "refunded",
      refunded: "The voucher from Mechanical, KNUST, 24 Apr 2027",
      mayStart: true,
      mayUseVoucher: true,
    })
    // An observer reads only the state.
    expect((await read(team, team.observer)).refunded).toBeUndefined()
    expect(await hasThesisWatermark(database, team.id)).toBe(true)
    expect(await world.sharedAt(team.id)).toBeNull()
    expect(await world.statusOf(team.id)).toBe("completed")
    expect(
      await openVoucher({ ctx: ctx(team.finance), input: { voucherId } })
    ).toMatchObject({ used: 0, state: "stopped", projects: [] })
    expect(
      (
        await database
          .select()
          .from(voucherHistory)
          .where(eq(voucherHistory.voucherId, voucherId))
      ).find(({ action }) => action === "taken_back")
    ).toMatchObject({ projectId: team.id, reason: REASON })
    expect(await refused(takeBack(team.second, payment.id))).toBe(
      "This was refunded already."
    )
  })

  it("lets the same team use one again, and money of an older payment stays too much", async () => {
    const team = await world.setUp()

    await world.voucherFor(team.finance, team.mechanical)
    await world.start(team)

    const older = await world.open(team, team.esi)

    await world.use(team)
    await takeBack(team.finance, (await world.paymentOf(team.id)).id)
    world.provider().pay(older)
    await world.record(older, minutes(10))

    expect(await read(team, team.kwaku)).toMatchObject({ state: "refunded" })
    expect(await hasThesisWatermark(database, team.id)).toBe(true)
    expect(await world.rowOf(team.finance, team.id)).toMatchObject({
      state: "refunded",
      toRefund: "GHS 200",
    })

    await world.use(team, { now: minutes(20) })
    expect((await read(team, team.kwaku)).state).toBe("paid")
  })
})
