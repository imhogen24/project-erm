import { and, eq, isNull } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import { closingPayments, projectLinks, projectPhases } from "@/db/schema"
import type { ClosingPurchase } from "@/db/closing-lists"
import { closingFeeMessages } from "@/lib/closing-payment"
import { changeMessages } from "@/lib/phase-changes"
import { refused } from "@/server/phases/testing"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { PRODUCT } from "@/lib/design-handoffs"

import { payFee } from "./pay-fee"
import { readClosingFee } from "./read-closing-fee"
import { createClosingFeeWorld, PAID_AT } from "./testing"
import { takePaidDesign } from "./take-paid-design"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createClosingFeeWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

// A design whose last phase waits for its final approval, a second one whose last phase
// is open, and the research both were started from. Kwaku leads all three.
async function linked(bought: ClosingPurchase = "research_with_design") {
  const team = await world.begin()

  await world.setWorkspace(team.workspace, { plan: "studio_ai" })

  const research = await world.startProject(team, {
    title: "Tunnel Dryer",
    output: "research",
    researchFirst: "",
  })

  const second = await world.startProject(team, { title: "Second Peeler" })

  await world.setWorkspace(team.workspace, { plan: "academy_free" })
  await database.insert(projectPhases).values([
    { projectId: research, workbook: "04H", openedAt: NOW },
    { projectId: second, workbook: "02G", openedAt: NOW },
  ])

  for (const projectId of [team.id, second]) {
    await database.insert(projectLinks).values({
      projectId,
      sourceProjectId: research,
      workbook: "04H",
      version: 1,
      resultId: "HND-01",
      carried: {},
      startedBy: team.kwaku,
      startedAt: NOW,
    })
  }

  const source = { id: research, kwaku: team.kwaku }

  await world.nameHandoffs(source, PRODUCT)

  async function payResearch() {
    await world.start(source, team.kwaku, { bought, how: "one" })

    const reference = await world.open(source, team.kwaku)

    world.provider().pay(reference)
    await world.record(reference)
  }

  return {
    team,
    source,
    second: { id: second, kwaku: team.kwaku },
    payResearch,
  }
}

const use = ({ id, kwaku }: { id: string; kwaku: string }, actor = kwaku) =>
  takePaidDesign({
    ctx: ctx(actor),
    input: { projectId: id },
    provider: world.provider(),
    now: PAID_AT,
  })

const read = ({ id }: { id: string }, actor: string) =>
  readClosingFee({ ctx: ctx(actor), input: { projectId: id } })

const closeEarly = ({ id, kwaku }: { id: string; kwaku: string }) =>
  closeProject({
    ctx: ctx(kwaku),
    input: { projectId: id, reason: "The semester ended." },
    now: PAID_AT,
  })

const inForce = ({ id }: { id: string }) =>
  database
    .select()
    .from(closingPayments)
    .where(
      and(eq(closingPayments.projectId, id), isNull(closingPayments.endedAt))
    )

describe("the paid design", () => {
  it("holds the final approval and sharing until it is used, and both work after", async () => {
    const { team, source, payResearch } = await linked()

    expect(await refused(use(team))).toBe(closingFeeMessages.noPaidDesign)
    expect((await read(team, team.kwaku)).paidDesign).toBeUndefined()

    await payResearch()

    const { requestId } = await world.projectOf(source.id)
    const before = await read(team, team.kwaku)

    expect(before.paidDesign).toBe(
      `${requestId} has paid for one linked design project.`
    )
    expect(before).toMatchObject({ mayUseDesign: true, state: "not_paid" })
    expect(await refused(world.approveLast(team))).toBe(
      changeMessages.closingFeeOwed
    )
    expect(
      await refused(
        sharePortfolio({ ctx: ctx(team.kwaku), input: { projectId: team.id } })
      )
    ).not.toBe("it was not refused")

    await use(team)

    const view = await read(team, team.kwaku)

    expect(view).toMatchObject({
      state: "paid",
      isCovered: true,
      mayUseDesign: false,
      mayPay: false,
      settledAt: PAID_AT,
    })
    expect(view.isFor).toBe(`Paid with ${requestId}`)
    expect(view.paidDesign).toBeUndefined()
    expect(await hasThesisWatermark(database, team.id)).toBe(false)

    await world.approveLast(team)
    expect(await world.statusOf(team.id)).toBe("completed")
    await sharePortfolio({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })
    expect((await world.portfolioOf(team.id))?.sharedAt).toBeInstanceOf(Date)
  })

  it("is only for the leader, and an observer hears nothing of it", async () => {
    const { team, payResearch } = await linked()

    await payResearch()

    for (const actor of [team.esi, team.lecturer, team.observer, team.mentor]) {
      expect(await refused(use(team, actor))).toBe(
        "Only the Project Lead can do this."
      )
      expect((await read(team, actor)).mayUseDesign).toBe(false)
    }

    for (const actor of [team.staff, team.outsider]) {
      expect(await refused(use(team, actor))).toBe("Page not found")
    }

    expect((await read(team, team.observer)).paidDesign).toBeUndefined()
    expect(await inForce(team)).toHaveLength(0)
  })

  it("covers one design and not a second", async () => {
    const { team, second, payResearch } = await linked()

    await payResearch()
    await use(team)

    expect(await refused(use(second))).toBe(
      "The paid design is already used by another project."
    )
    expect((await read(second, second.kwaku)).paidDesign).toBeUndefined()
    expect(await refused(use(team))).toBe(closingFeeMessages.paidAlready)
  })

  it("goes to one of two that claim it at once", async () => {
    const { team, second, payResearch } = await linked()

    await payResearch()

    const answers = await Promise.all([
      refused(use(team)),
      refused(use(second)),
    ])

    expect(answers.toSorted()).toEqual(
      [closingFeeMessages.designUsed, "it was not refused"].toSorted()
    )
    expect([...(await inForce(team)), ...(await inForce(second))]).toHaveLength(
      1
    )
  })

  it("is free again once the design that used it is closed early, which keeps what it unlocked", async () => {
    const { team, second, payResearch } = await linked()

    await payResearch()
    await use(team)
    await closeEarly(team)

    expect(await inForce(team)).toHaveLength(0)
    expect(await hasThesisWatermark(database, team.id)).toBe(false)
    await use(second)
    expect(await read(second, second.kwaku)).toMatchObject({ state: "paid" })
  })

  it("is not there for GHS 200", async () => {
    const { team, payResearch } = await linked("project")

    await payResearch()
    expect((await read(team, team.kwaku)).paidDesign).toBeUndefined()
    expect(await refused(use(team))).toBe(
      "No research project has paid for this project."
    )
  })

  it("takes the place of a payment the team had started, whose late money counts nothing", async () => {
    const { team, payResearch } = await linked()

    await payResearch()
    await world.start(team)

    const late = await world.open(team, team.esi)

    await use(team)
    expect(await world.paymentsOf(team.id)).toHaveLength(2)
    expect(await inForce(team)).toMatchObject([{ settledHow: "covered" }])

    world.provider().pay(late)
    await world.record(late)
    expect(await world.chargeOf(late)).toMatchObject({
      counted: 0,
      tooMuch: 20_000,
    })
  })

  it("is refused once money has counted towards a fee of its own", async () => {
    const { team, payResearch } = await linked()

    await payResearch()
    await world.start(team, team.kwaku, { bought: "project", how: "split" })
    await payFee({
      ctx: ctx(team.esi),
      input: { projectId: team.id, what: "share" },
      provider: world.provider(),
      now: PAID_AT,
    })
    // Paid, and nobody told Academy: it asks first.
    world.provider().pay(world.provider().pages.at(-1)!.reference)

    expect(await refused(use(team))).toBe(closingFeeMessages.partPaid)
    expect((await read(team, team.kwaku)).paidDesign).toBeUndefined()
  })

  it("is one payment in force for each covering one, in the database too", async () => {
    const { team, source, second, payResearch } = await linked()

    await payResearch()
    await use(team)

    const [paid] = await inForce(source)

    const add = (values: Partial<typeof closingPayments.$inferInsert>) =>
      database.insert(closingPayments).values({
        projectId: second.id,
        bought: "project",
        amount: 20_000,
        startedBy: team.kwaku,
        startedAt: PAID_AT,
        ...values,
      })

    await expect(add({ coveredBy: paid!.id })).rejects.toThrow()
    // Covered names what covers it.
    await expect(
      add({ settledHow: "covered", settledAt: PAID_AT })
    ).rejects.toThrow()
    await add({ coveredBy: paid!.id, endedAt: PAID_AT })
  })
})
