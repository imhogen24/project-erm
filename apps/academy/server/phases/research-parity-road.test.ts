import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { BEING_CHANGED, PASS, PENDING, VERIFIED } from "@/lib/phase-audit"
import {
  NOT_NEEDED,
  passingResearchAnswers,
  SKIPPED,
} from "@/lib/research-parity"
import { RESEARCH_PARITY } from "@/lib/tool-id"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"

import { readShownScreen } from "./shown-screen"
import type { Team } from "./testing"
import {
  createResearchWorld,
  FEASIBLE,
  NOT_FEASIBLE,
  REASON,
} from "./testing-research"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createResearchWorld()

const { database, ctx, thesisOnly } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const shown = async () =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId: RESEARCH_PARITY },
  }))!.worked

const cells = async (table: "phases" | "audits", column: string) =>
  tableOf(await shown(), table).map((row) => row[column])

const YES = "Yes"

describe("the audits of P8.1 follow the road", () => {
  it("after an idea that is not feasible, P6 and P7 are skipped and two audits are not needed", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await thesisOnly()

    const why = `P5: The idea is not feasible. ${REASON}`

    expect((await cells("phases", "status")).slice(4)).toEqual([
      "Verified, thesis only",
      SKIPPED,
      SKIPPED,
    ])
    expect((await cells("phases", "whySkipped")).slice(4)).toEqual([
      "-",
      why,
      why,
    ])
    expect(await cells("audits", "needed")).toEqual([
      YES,
      YES,
      NOT_NEEDED,
      NOT_NEEDED,
      YES,
    ])
  })

  it("needs QA-04 again, on Pending, once P6 is approved in full and P7 after it", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Refuted", 3)
    await thesisOnly(4, { workbook: "04F", usedUp: [] })

    // Answered while P7 was skipped.
    await world.save(
      team,
      team.kwaku,
      RESEARCH_PARITY,
      passingResearchAnswers(
        await approvedWorkForLastPhase(database, { id: team.id })
      )
    )
    expect((await cells("audits", "result"))[3]).toBe(NOT_NEEDED)
    expect((await cells("audits", "check"))[3]).toBeUndefined()

    await world.reopenAt(10, "04F")
    await world.hand("04F", 12)
    await world.approveAt(13, "04F")
    // Needed as soon as P7 is on the road again.
    expect((await cells("phases", "status"))[6]).toBe(BEING_CHANGED)

    await world.submitP7(14)
    await world.approveAt(15, "04G")

    expect((await cells("phases", "status")).slice(5)).toEqual([
      VERIFIED,
      VERIFIED,
    ])
    expect(tableOf(await shown(), "audits")[3]).toMatchObject({
      needed: YES,
      check: PENDING,
      result: PENDING,
    })
    // What was typed in the others is still there.
    expect((await cells("audits", "check"))[0]).toBe(PASS)
  })
})
