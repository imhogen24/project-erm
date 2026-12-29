import { eq } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import { closingPayments } from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { changeMessages } from "@/lib/phase-changes"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { refundFee } from "@/server/refunds/make-refund"
import { refused, type Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { leaveProject } from "@/server/projects/change-people"
import { addStaff } from "@/server/staff/staff"

import { ALONE, BOTH, createResearchDesignWorld } from "./testing-research"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createResearchDesignWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const feeOf = (team: Team, projectId: string) =>
  readClosingFee({ ctx: ctx(team.kwaku), input: { projectId } })

const paidLine = async (team: Team, actor = team.kwaku) =>
  (await world.listOf(team, actor)).paidDesign

describe("research that paid GHS 320", () => {
  it.each([
    ["a product design", "HND-01"],
    ["a new line", "HND-02"],
  ])(
    "covers %s started from it, and not the second one",
    async (_name, resultId) => {
      const team = await world.proven()

      await world.finish(team, { choice: BOTH })
      expect(await paidLine(team)).toEqual({})

      const design = await world.start(team, resultId)
      const approve = await world.bringToLastPhase(team, design)

      expect(await refused(approve())).toBe(changeMessages.closingFeeOwed)
      expect(await feeOf(team, design)).toMatchObject({
        state: "not_paid",
        mayUseDesign: true,
      })
      expect(await paidLine(team)).toEqual({})

      await world.takePaid(team, design)

      const { requestId } = await world.projectOf(design)

      expect(await paidLine(team)).toEqual({
        usedBy: { code: requestId, projectId: design },
      })
      expect(await feeOf(team, design)).toMatchObject({
        state: "paid",
        isCovered: true,
        mayStart: false,
        mayPay: false,
      })

      await approve()
      expect(await world.statusOf(design)).toBe("completed")

      // The next one owes a fee of its own.
      const other = resultId === "HND-01" ? "HND-02" : "HND-01"
      const second = await world.start(team, other)
      const approveSecond = await world.bringToLastPhase(team, second)

      expect(await refused(world.takePaid(team, second))).toBe(
        closingFeeMessages.designUsed
      )
      expect(await feeOf(team, second)).toMatchObject({
        state: "not_paid",
        fee: "GHS 200",
        mayUseDesign: false,
      })
      expect(await refused(approveSecond())).toBe(changeMessages.closingFeeOwed)
      await world.pay({ id: second, kwaku: team.kwaku }, ALONE)
      await approveSecond()
      expect(await world.statusOf(second)).toBe("completed")
    }
  )

  it("says nothing of it once it was refunded, and gives its address only to someone on it", async () => {
    const team = await world.proven()

    await world.finish(team, { choice: BOTH })

    const design = await world.start(team, "HND-01")

    await world.bringToLastPhase(team, design)
    await world.takePaid(team, design)
    await leaveProject({ ctx: ctx(team.esi), input: { projectId: design } })

    const { requestId } = await world.projectOf(design)

    expect(await paidLine(team, team.esi)).toEqual({
      usedBy: { code: requestId },
    })

    const finance = await world.addPerson("Efua Sackey", "finance@x.example")

    await addStaff(database, "finance@x.example", "Finance")

    const [payment] = await database
      .select()
      .from(closingPayments)
      .where(eq(closingPayments.projectId, team.id))

    await refundFee({
      ctx: ctx(finance),
      input: { paymentId: payment!.id, reason: "Paid twice by mistake" },
      provider: world.provider,
      now: at(35),
    })
    expect(await paidLine(team)).toBeUndefined()
    expect((await world.listOf(team)).rows).toHaveLength(2)
  })
})
