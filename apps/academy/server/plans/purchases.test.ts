import { and, eq, isNull } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import {
  closingPayments,
  closingShareAsks,
  notifications,
  projects,
} from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { planChargePath, planMessages, type PlanChoice } from "@/lib/plan-page"
import { plansOnSale } from "@/lib/plan-prices"
import { checkCharge } from "@/server/closing-fee/check-charge"
import { practise, readPractice } from "@/server/closing-fee/practise"
import { remindShares } from "@/server/closing-fee/remind-shares"
import { refused } from "@/server/phases/testing"
import { hasWatermark } from "@/server/workspaces/watermark"

import { createPlanWorld, DAY, SPLIT, WHOLE } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

const { database, ctx } = world

const NOT_THERE = "Page not found"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  plansOnSale.capstone_pro = false
})

afterAll(async () => {
  await database.pool.end()
})

// The live app with IMHOGEN's account connected.
function goLive() {
  vi.stubEnv("VERCEL_ENV", "production")
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_abc123")
}

type Team = Awaited<ReturnType<typeof world.begin>>

async function begun(choice: PlanChoice = WHOLE) {
  const team = await world.begin()

  await world.start(team, choice)

  return team
}

const unreadAsks = () =>
  database
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.kind, "closing_fee_asked"),
        isNull(notifications.readAt)
      )
    )

// Kwame leads a project in the workspace that Abla owns.
async function kwameLeads(team: Team) {
  const id = await world.startProject(team.kwame, team.id)

  return id
}

describe("starting a purchase", () => {
  it("is for the owner and a leader of an active project, once, on the price of today", async () => {
    const team = await world.begin()

    for (const actor of [team.yaw, team.kwame]) {
      expect(await refused(world.start(team, WHOLE, { actor }))).toBe(
        planMessages.mayNotStart
      )
    }

    expect(
      await refused(world.start(team, WHOLE, { actor: team.lecturer }))
    ).toBe(NOT_THERE)

    const project = await kwameLeads(team)

    await Promise.all([
      world.start(team, WHOLE, { actor: team.kwame }),
      world.start(team, WHOLE, { actor: team.kwame }),
    ])
    expect(await world.purchasesOf(team.id)).toMatchObject([
      {
        projectId: null,
        bought: "capstone_pro_16",
        amount: 40_000,
        isSplit: false,
        startedBy: team.kwame,
      },
    ])
    expect(await world.logOf(team.id, "purchase_started")).toMatchObject([
      { actorId: team.kwame, newValue: "Capstone Pro, 16 weeks, GHS 400" },
    ])

    // Somebody else's is refused, the same choice too.
    expect(await refused(world.start(team))).toBe(planMessages.startedAlready)

    // A project that ended gives its leader no say.
    await database
      .update(projects)
      .set({ status: "closed" })
      .where(eq(projects.id, project))
    expect(await refused(world.start(team, WHOLE, { actor: team.kwame }))).toBe(
      planMessages.mayNotStart
    )
  })

  it("asks for each answer, and takes no price from the browser", async () => {
    const team = await world.begin()

    // SAFETY: what somebody sends who does not use the form.
    const sent = (choice: Record<string, string | number>) =>
      choice as PlanChoice

    expect(await refused(world.start(team, sent({ how: "one" })))).toBe(
      planMessages.chooseOne
    )
    expect(await refused(world.start(team, sent({ weeks: "16" })))).toBe(
      planMessages.chooseOne
    )
    expect(
      await refused(world.start(team, WHOLE, { plan: "academy_free" }))
    ).toBe(planMessages.cannotBuy)

    await world.start(team, sent({ ...WHOLE, amount: 1, price: 1 }))
    expect(await world.purchaseOf(team.id)).toMatchObject({ amount: 40_000 })
  })

  it("is refused where the plan in force has nothing to buy", async () => {
    const team = await world.begin()

    await world.put(team.id, { plan: "capstone_pro", planEndsOn: null })

    for (const plan of ["capstone_pro", "studio_ai"]) {
      expect(await refused(world.start(team, WHOLE, { plan }))).toBe(
        planMessages.cannotBuy
      )
    }

    await world.put(team.id, { plan: "studio_ai", planEndsOn: "2027-04-25" })
    expect(await refused(world.start(team))).toBe(planMessages.cannotBuy)
    await world.start(team, WHOLE, { plan: "studio_ai" })
  })

  it("sells on the live app only what is on sale, also when it is called directly", async () => {
    const team = await world.begin()

    goLive()
    expect(await refused(world.start(team))).toBe(planMessages.cannotBuy)
    expect(await world.read(team, team.abla)).toMatchObject({
      sold: [],
      offers: [],
    })

    plansOnSale.capstone_pro = true
    expect(await refused(world.start(team, WHOLE, { plan: "studio_ai" }))).toBe(
      planMessages.cannotBuy
    )
    await world.start(team)
    expect(
      await refused(world.change(team, WHOLE, { plan: "studio_ai" }))
    ).toBe(planMessages.cannotBuy)

    // Taken off sale again, nobody pays for it any more.
    plansOnSale.capstone_pro = false
    expect(await refused(world.pay(team, team.yaw))).toBe(
      planMessages.cannotBuy
    )
    expect(world.provider().pages).toEqual([])
  })

  it("is refused while no payment can be taken", async () => {
    const team = await world.begin()

    vi.stubEnv("NODE_ENV", "production")
    expect(await refused(world.start(team))).toBe(planMessages.cannotBuy)
  })

  it("can neither belong to a project as well, nor to nobody", async () => {
    const team = await begun()
    const projectId = await world.startProject(team.abla, team.id)
    const { id } = await world.purchaseOf(team.id)

    for (const wrong of [
      { projectId },
      { workspaceId: null },
      { bought: "project" as const },
      { settledAt: DAY, settledHow: "paid" as const },
    ]) {
      await expect(
        database
          .update(closingPayments)
          .set(wrong)
          .where(eq(closingPayments.id, id))
      ).rejects.toThrow()
    }
  })
})

describe("changing a purchase", () => {
  it("keeps the payment, takes the price of today and is in the log", async () => {
    const team = await begun()
    const before = await world.purchaseOf(team.id)

    expect(await refused(world.change(team, SPLIT, { actor: team.yaw }))).toBe(
      planMessages.mayNotStart
    )

    await world.change(
      team,
      { weeks: "32", how: "split" },
      { plan: "studio_ai" }
    )
    expect(await world.purchasesOf(team.id)).toMatchObject([
      {
        id: before.id,
        bought: "studio_ai_32",
        amount: 140_000,
        isSplit: true,
      },
    ])
    expect(await world.logOf(team.id, "purchase_changed")).toMatchObject([
      {
        oldValue: "Capstone Pro, 16 weeks, GHS 400",
        newValue: "Studio AI, 32 weeks, GHS 1,400, split",
      },
    ])
    expect(await unreadAsks()).toHaveLength(3)

    await world.change(team, WHOLE)
    expect(await unreadAsks()).toHaveLength(0)
    expect(await database.select().from(closingShareAsks)).toHaveLength(0)
  })

  it("is refused once money has counted, also money nobody had recorded yet", async () => {
    const team = await begun(SPLIT)
    const reference = await world.open(team, team.yaw, { what: "share" })

    world.provider().pay(reference)
    expect(await refused(world.change(team, WHOLE))).toBe(planMessages.partPaid)
    expect((await world.chargeOf(reference)).counted).toBe(10_000)

    const view = await world.read(team, team.abla)

    expect(view.purchase!.mayChange).toBeUndefined()
    expect(view.offers).toEqual([])
  })

  it("is refused while the provider does not answer, and once it is settled", async () => {
    const team = await begun()

    await world.open(team, team.yaw)
    world.provider().setDown(true)
    expect(await refused(world.change(team, SPLIT))).toBe(
      closingFeeMessages.notChecked
    )
    world.provider().setDown(false)
    await world.settle(team, team.yaw)
    expect(await refused(world.change(team, SPLIT))).toBe(
      planMessages.paidAlready
    )
  })
})

describe("paying", () => {
  it("opens a page for a share or for all that is left, and comes back to the workspace", async () => {
    const team = await begun(SPLIT)

    await world.pay(team, team.yaw, { what: "share", shown: "GHS 100" })
    await world.pay(team, team.adjoa, { shown: "GHS 400" })

    const { pages } = world.provider()

    expect(pages.map(({ amount }) => amount)).toEqual([10_000, 40_000])
    expect(Object.keys(pages[0]!).toSorted()).toEqual([
      "amount",
      "currency",
      "email",
      "reference",
      "returnTo",
    ])
    expect(pages[0]!.returnTo).toContain(
      planChargePath(team.id, pages[0]!.reference)
    )
    expect(
      await refused(world.pay(team, team.lecturer, { what: "share" }))
    ).toBe(NOT_THERE)
  })

  it("is refused when the amount changed since the page was read", async () => {
    const team = await begun(SPLIT)

    await world.settle(team, team.yaw, { what: "share" })
    expect(
      await refused(world.pay(team, team.kwame, { shown: "GHS 400" }))
    ).toBe(closingFeeMessages.amountChanged)
    expect(await refused(world.pay(team, team.yaw, { what: "share" }))).toBe(
      closingFeeMessages.noShare
    )
  })

  it("says so when the payment page cannot be opened, and nothing is paid", async () => {
    const team = await begun()

    world.provider().setDown(true)
    expect(await refused(world.pay(team, team.yaw))).toBe(
      closingFeeMessages.notOpened
    )
    world.provider().setDown(false)
    expect((await world.read(team, team.yaw)).purchase).toMatchObject({
      state: "not_paid",
      left: "GHS 400",
    })
  })

  it("is for a lecturer who is a member too, who has no share", async () => {
    const team = await world.begin()

    await world.join(team, team.lecturer)
    await world.start(team, SPLIT)
    expect((await world.read(team, team.lecturer)).purchase).toMatchObject({
      shares: { heading: "0 of 4 shares paid" },
      mayPay: true,
    })
    expect(
      await refused(world.pay(team, team.lecturer, { what: "share" }))
    ).toBe(closingFeeMessages.noShare)
    await world.settle(team, team.lecturer)
    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "capstone_pro",
    })
  })

  it("is refused for another workspace's purchase", async () => {
    const team = await begun()
    const other = await world.addWorkspace(team.yaw, "Dryers")

    await world.start({ id: other, abla: team.yaw })

    const { payPurchase } = await import("./pay-purchase")
    const { id: purchaseId } = await world.purchaseOf(other)

    expect(
      await refused(
        payPurchase({
          ctx: ctx(team.abla),
          input: { workspaceId: team.id, purchaseId },
          provider: world.provider(),
          now: DAY,
        })
      )
    ).toBe(NOT_THERE)
  })
})

describe("settling", () => {
  it("puts the workspace on the plan, keeps before and after, and tells every member", async () => {
    const team = await begun(SPLIT)

    await world.settle(team, team.abla, { what: "share" })
    await world.settle(team, team.yaw, { what: "share" })
    expect((await world.read(team, team.adjoa)).purchase).toMatchObject({
      state: "part_paid",
      isFor: "Capstone Pro, 16 weeks",
      price: "GHS 400",
      paid: "GHS 200",
      left: "GHS 200",
      own: "GHS 100",
      shares: { heading: "2 of 4 shares paid" },
    })
    expect((await world.workspaceOf(team.id)).plan).toBe("academy_free")

    await world.settle(team, team.adjoa)

    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "capstone_pro",
      planEndsOn: "2027-04-25",
    })
    expect(await world.purchaseOf(team.id)).toMatchObject({
      settledAt: DAY,
      settledHow: "paid",
      planBefore: "academy_free",
      planEndsOnBefore: null,
      planAfter: "capstone_pro",
      planEndsOnAfter: "2027-04-25",
    })
    expect(await world.logOf(team.id, "plan_changed")).toHaveLength(1)

    const told = await world.bell("plan_started")

    expect(told.map(({ personId }) => personId).toSorted()).toEqual(
      [team.abla, team.yaw, team.adjoa, team.kwame].toSorted()
    )
    expect(new Set(told.map(({ title }) => title))).toEqual(
      new Set(["Cassava Washer Team 2026 is on Capstone Pro until 25 Apr 2027"])
    )
    expect(await unreadAsks()).toHaveLength(0)

    const view = await world.read(team, team.abla)

    expect(view).toMatchObject({
      inForce: "capstone_pro",
      until: "25 Apr 2027",
      activeProjects: "0 of 3",
      closingFee: "Included",
      offers: [
        { how: "add_weeks", offer: { plan: "capstone_pro" } },
        {
          how: "buy",
          offer: {
            plan: "studio_ai",
            losing:
              "Capstone Pro ends when this is paid. Its days until 25 Apr 2027 are not paid back.",
          },
        },
      ],
    })
    expect(view.purchase).toBeUndefined()
    expect(view.payments).toHaveLength(3)
  })

  it("opens the plan's limits at once", async () => {
    const team = await begun()
    const projectId = await world.startProject(team.abla, team.id)

    expect(await hasWatermark(database, projectId)).toBe(true)
    expect(
      await refused(world.startProject(team.abla, team.id, { title: "Dryer" }))
    ).toBe("Academy Free allows 1 active project.")

    await world.settle(team, team.yaw)
    await world.startProject(team.abla, team.id, { title: "Dryer" })
    expect(await hasWatermark(database, projectId)).toBe(false)
  })

  it("adds weeks to the last day, and starts a larger plan at once", async () => {
    const team = await begun()

    await world.settle(team, team.yaw)
    await world.start(team, { weeks: "32", how: "one" })
    await world.settle(team, team.yaw)
    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "capstone_pro",
      planEndsOn: "2027-12-05",
    })

    await world.start(team, WHOLE, { plan: "studio_ai" })
    await world.settle(team, team.yaw)
    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "studio_ai",
      planEndsOn: "2027-04-25",
    })
    expect(await world.purchasesOf(team.id)).toHaveLength(3)
  })

  it("happens once when two people pay everything at once", async () => {
    const team = await begun()

    const [one, other] = [
      await world.open(team, team.yaw),
      await world.open(team, team.kwame),
    ]

    world.provider().pay(one)
    world.provider().pay(other)
    await Promise.all([world.record(one), world.record(other)])

    const charges = [await world.chargeOf(one), await world.chargeOf(other)]

    expect(charges.map(({ counted }) => counted).toSorted()).toEqual([
      0, 40_000,
    ])
    expect(charges.map(({ tooMuch }) => tooMuch).toSorted()).toEqual([
      0, 40_000,
    ])
    expect(await world.logOf(team.id, "plan_changed")).toHaveLength(1)
    expect(await world.bell("plan_started")).toHaveLength(4)
    expect((await world.workspaceOf(team.id)).planEndsOn).toBe("2027-04-25")
    expect(
      (await world.read(team, team.yaw)).payments.filter(
        ({ tooMuch }) => tooMuch
      )
    ).toMatchObject([
      { tooMuch: "GHS 400 paid too much. IMHOGEN will refund it." },
    ])
  })

  it("counts the same message once, however often it comes", async () => {
    const team = await begun(SPLIT)
    const reference = await world.open(team, team.yaw, { what: "share" })

    world.provider().pay(reference)
    await Promise.all([1, 2, 3].map(() => world.record(reference)))
    await world.record(reference)
    expect((await world.read(team, team.yaw)).purchase!.paid).toBe("GHS 100")
  })

  it("counts nothing of a wrong amount or another currency", async () => {
    const team = await begun()

    vi.spyOn(console, "error").mockImplementation(() => {})

    for (const wrong of [{ amount: 100 }, { currency: "NGN" }]) {
      const reference = await world.open(team, team.yaw)

      world.provider().pay(reference, wrong)
      await world.record(reference)
      expect(await world.chargeOf(reference)).toMatchObject({ counted: 0 })
    }

    expect((await world.workspaceOf(team.id)).plan).toBe("academy_free")
  })

  it("counts nothing for a purchase that is settled, has ended or is allowed no longer", async () => {
    const team = await begun()
    const late = await world.open(team, team.kwame)

    await world.settle(team, team.yaw)
    world.provider().pay(late)
    await world.record(late)
    expect(await world.chargeOf(late)).toMatchObject({
      counted: 0,
      tooMuch: 40_000,
    })
    expect((await world.workspaceOf(team.id)).planEndsOn).toBe("2027-04-25")

    // IMHOGEN put the workspace on a plan without a last day meanwhile.
    await world.start(team)

    const overtaken = await world.open(team, team.yaw)

    await world.put(team.id, { plan: "studio_ai", planEndsOn: null })
    world.provider().pay(overtaken)
    await world.record(overtaken)
    expect(await world.chargeOf(overtaken)).toMatchObject({ counted: 0 })
    expect(await refused(world.pay(team, team.yaw))).toBe(
      planMessages.cannotBuy
    )

    await world.put(team.id, { plan: "capstone_pro", planEndsOn: "2027-04-25" })

    const ended = await world.open(team, team.yaw)

    await database
      .update(closingPayments)
      .set({ endedAt: DAY })
      .where(eq(closingPayments.id, (await world.purchaseOf(team.id)).id))
    world.provider().pay(ended)
    await world.record(ended)
    expect(await world.chargeOf(ended)).toMatchObject({ counted: 0 })
    expect(await world.workspaceOf(team.id)).toMatchObject({
      plan: "capstone_pro",
      planEndsOn: "2027-04-25",
    })
  })
})

describe("coming back from the payment page", () => {
  it("is answered for members alone", async () => {
    const team = await begun()
    const reference = await world.open(team, team.yaw)

    const check = (actor: string) =>
      checkCharge({
        ctx: ctx(actor),
        input: { workspaceId: team.id, reference },
        provider: world.provider(),
        now: DAY,
      })

    expect(await refused(check(team.lecturer))).toBe(NOT_THERE)
    world.provider().answer(reference, { state: "waiting" })
    expect(await check(team.yaw)).toBe("waiting")
    expect((await world.read(team, team.yaw, { reference })).lastTry).toBe(
      "waiting"
    )
    world.provider().answer(reference, { state: "failed", errorCode: "x" })
    expect(await check(team.yaw)).toBe("failed")
    expect((await world.read(team, team.yaw, { reference })).lastTry).toBe(
      "not_through"
    )
    expect(
      (await world.read(team, team.abla, { reference })).lastTry
    ).toBeUndefined()
    expect(await check(team.abla)).toBe("failed")
  })

  it("works from the practice page, which names the workspace", async () => {
    const team = await begun()
    const reference = await world.open(team, team.yaw)
    const input = { reference }

    expect(await readPractice({ ctx: ctx(team.yaw), input })).toMatchObject({
      amount: 40_000,
      projectName: null,
      workspaceName: "Cassava Washer Team 2026",
    })
    expect(await refused(readPractice({ ctx: ctx(team.abla), input }))).toBe(
      NOT_THERE
    )
    expect(
      await practise({ ctx: ctx(team.yaw), input: { ...input, result: "pay" } })
    ).toEqual({ path: planChargePath(team.id, reference) })
  })
})

describe("the shares", () => {
  it("are asked for in the bell and by email, but not of who started it", async () => {
    const team = await world.begin()

    world.transport().sent.length = 0
    await world.start(team, SPLIT)

    expect(
      (await world.bell("closing_fee_asked")).map((line) => [
        line.personId,
        line.projectId,
        line.title,
      ])
    ).toEqual(
      expect.arrayContaining(
        [team.yaw, team.adjoa, team.kwame].map((id) => [
          id,
          null,
          "Your share of Capstone Pro, 16 weeks for Cassava Washer Team 2026 is GHS 100",
        ])
      )
    )
    expect(world.transport().sent).toHaveLength(3)
    expect(world.transport().sent[0]!.text).toContain(`/w/${team.id}/plan`)
  })

  it("follow a fifth student, who is asked as they join a project", async () => {
    const team = await world.begin()

    await world.put(team.id, { ownLimits: { studentsInTeam: 6 } })
    await world.start(team, SPLIT)
    await world.settle(team, team.abla, { what: "share" })
    await world.settle(team, team.yaw, { what: "share" })

    const projectId = await world.startProject(team.abla, team.id)

    const ama = await world.addPerson(
      "Ama Fifth",
      "ama@plan.example",
      "student"
    )

    await world.joinProject(projectId, team.abla, ama)
    await world.joinProject(projectId, team.abla, team.kwame, ["TE"])

    const rows = (await world.read(team, ama)).purchase!.shares!.rows

    expect(rows.map(({ student, share }) => [student, share])).toEqual([
      ["Abla Mensah", "GHS 100"],
      ["Adjoa Darko", "GHS 66.67"],
      ["Ama Fifth", "GHS 66.67"],
      ["Kwame Ofori", "GHS 66.66"],
      ["Yaw Tetteh", "GHS 100"],
    ])

    const asked = await world.bell("closing_fee_asked")

    expect(asked.filter(({ personId }) => personId === ama)).toHaveLength(1)
    // Asked already, as a member.
    expect(
      asked.filter(({ personId }) => personId === team.kwame)
    ).toHaveLength(1)
  })

  it("are reminded of once after 48 hours, and never for a plan nobody can buy now", async () => {
    const team = await begun(SPLIT)

    await world.settle(team, team.yaw, { what: "share" })

    const remind = async (now: string) => {
      world.transport().sent.length = 0

      const { failed } = await remindShares({
        ctx: { database, transport: world.transport() },
        now: new Date(now),
      })

      expect(failed).toEqual([])

      return world
        .transport()
        .sent.map(({ to }) => to)
        .toSorted()
    }

    expect(await remind("2027-01-06T09:00:00Z")).toEqual([])
    await world.put(team.id, { plan: "studio_ai", planEndsOn: null })
    expect(await remind("2027-01-06T10:00:00Z")).toEqual([])
    await world.put(team.id, { plan: "academy_free", planEndsOn: null })
    expect(await remind("2027-01-06T10:00:00Z")).toEqual([
      "abla@plan.example",
      "adjoa@plan.example",
      "kwame@plan.example",
    ])
    expect(await remind("2027-01-07T10:00:00Z")).toEqual([])
  })
})

describe("the page Plan", () => {
  it("reads everything to every member, and offers a purchase to who may start one", async () => {
    const team = await world.begin()

    expect(await world.read(team, team.yaw)).toMatchObject({
      inForce: "academy_free",
      activeProjects: "0 of 1",
      closingFee: "GHS 200 for each project",
      sold: ["capstone_pro", "studio_ai"],
      offers: [],
      payments: [],
    })
    expect((await world.read(team, team.yaw)).until).toBeUndefined()

    const { offers, students } = await world.read(team, team.abla)

    expect(students).toBe(4)
    expect(offers[0]).toEqual({
      how: "buy",
      offer: {
        plan: "capstone_pro",
        name: "Capstone Pro",
        lengths: [
          { weeks: 16, price: 40_000, until: "25 Apr 2027" },
          { weeks: 32, price: 70_000, until: "15 Aug 2027" },
        ],
      },
    })
    expect(await refused(world.read(team, team.lecturer))).toBe(NOT_THERE)
  })

  it("says No end date for a plan without one, and no limit as a number alone", async () => {
    const team = await world.begin()

    await world.put(team.id, { plan: "studio_ai", planEndsOn: null })
    expect(await world.read(team, team.abla)).toMatchObject({
      until: "No end date",
      activeProjects: "0",
      offers: [],
    })
  })
})
