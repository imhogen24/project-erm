import { eq } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"

import { notifications, projectLinks, projectPhases } from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { takePaidDesign } from "@/server/closing-fee/take-paid-design"
import { refused } from "@/server/phases/testing"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { PRODUCT } from "@/lib/design-handoffs"

import { createRefundWorld, minutes } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createRefundWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

// A design whose last phase waits for its final approval, and the research it came from,
// which has paid GHS 320.
async function linked() {
  const team = await world.setUp()

  await world.setWorkspace(team.workspace, { plan: "studio_ai" })

  const id = await world.startProject(team, {
    title: "Tunnel Dryer",
    output: "research",
    researchFirst: "",
  })

  await world.setWorkspace(team.workspace, { plan: "academy_free" })
  await database
    .insert(projectPhases)
    .values({ projectId: id, workbook: "04H", openedAt: minutes(0) })
  await database.insert(projectLinks).values({
    projectId: team.id,
    sourceProjectId: id,
    workbook: "04H",
    version: 1,
    resultId: "HND-01",
    carried: {},
    startedBy: team.kwaku,
    startedAt: minutes(0),
  })

  const research = { id, kwaku: team.kwaku }

  await world.nameHandoffs(research, PRODUCT)
  await world.start(research, { bought: "research_with_design", how: "one" })
  await world.arrive(research, team.kwaku, 32_000)

  return { team, research, payment: await world.paymentOf(id) }
}

const use = (team: { id: string; kwaku: string }) =>
  takePaidDesign({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id },
    provider: world.provider(),
    now: minutes(1),
  })

const stateOf = async ({ id, kwaku }: { id: string; kwaku: string }) =>
  (await readClosingFee({ ctx: ctx(kwaku), input: { projectId: id } })).state

it("refunding GHS 320 takes the linked design's thesis and sharing too, and tells both teams", async () => {
  const { team, research, payment } = await linked()

  expect(
    (await world.openAs(team.finance, research.id)).payments[0]!.linkedDesign
  ).toBeNull()

  await use(team)
  await world.approveLast(team)
  await world.share(team)

  const design = await world.projectOf(team.id)
  const opened = await world.openAs(team.finance, research.id)

  expect(opened.payments[0]!.linkedDesign).toEqual({
    requestId: design.requestId,
    title: design.name,
  })
  expect(opened.whole).toMatchObject({
    amount: "GHS 320",
    design: design.requestId,
  })
  expect((await world.rowOf(team.finance, team.id))!.paidWith).toBe(
    "Another project's payment"
  )

  await world.refundWhole(team.finance, payment.id, { now: minutes(5) })

  for (const project of [team, research]) {
    expect(await stateOf(project)).toBe("refunded")
    expect(await hasThesisWatermark(database, project.id)).toBe(true)
  }

  expect(await world.sharedAt(team.id)).toBeNull()
  expect(await world.statusOf(team.id)).toBe("completed")

  const told = await database
    .select()
    .from(notifications)
    .where(eq(notifications.kind, "closing_fee_refunded"))

  const ofDesign = told.filter(({ projectId }) => projectId === team.id)

  expect(ofDesign.map(({ personId }) => personId).toSorted()).toEqual(
    [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
  )
  expect(ofDesign[0]!.text).toContain(
    (await world.projectOf(research.id)).requestId
  )
  expect(told.some(({ projectId }) => projectId === research.id)).toBe(true)
  expect(await refused(use(team))).toBe(closingFeeMessages.noPaidDesign)
})

it("a design that claims the place during the refund never ends up settled", async () => {
  for (let round = 0; round < 3; round += 1) {
    const { team, research, payment } = await linked()

    await Promise.all([
      refused(use(team)),
      world.refundWhole(team.finance, payment.id, { now: minutes(5) }),
    ])

    expect(await stateOf(research)).toBe("refunded")
    expect(["not_paid", "refunded"]).toContain(await stateOf(team))
    expect(await hasThesisWatermark(database, team.id)).toBe(true)
  }
})
