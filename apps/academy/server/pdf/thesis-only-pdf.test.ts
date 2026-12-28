import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  createResearchWorld,
  FEASIBLE,
  NOT_FEASIBLE,
} from "@/server/phases/testing-research"
import { phaseStatesOf } from "@/server/phases/phase-states"
import type { Team } from "@/server/phases/testing"

import { screenContent } from "./screen-pdf"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createResearchWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

async function contentOf(toolId: string, version?: string) {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  const { content } = await screenContent({
    ctx: ctx(team.kwaku),
    input: { recordId, ...(version !== undefined && { version }) },
  })

  return content
}

const stateOf = async (toolId: string, version?: string) =>
  (await contentOf(toolId, version)).state

describe("the state line after a bad result", () => {
  it("says thesis only, now and in the earlier version", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await world.thesisOnly(2)
    expect(await stateOf("04E-P5.4")).toBe("Approved, thesis only, version 1")

    await world.changeP5(FEASIBLE, 10)

    expect(await stateOf("04E-P5.4")).toBe("Approved, version 2")
    expect(await stateOf("04E-P5.4", "1")).toBe(
      "Version 1, approved 10 Dec 2026, thesis only"
    )
  })

  it("says Skipped for a screen that was started, with what it held", async () => {
    // P6 opens and its screen is started, then P5 ends with a thesis-only pass.
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.test("Supported")
    expect(await stateOf("04F-P6.4")).toBe("Draft")

    const held = (await contentOf("04F-P6.4")).sections

    await world.reopenAt(3)
    await world.submitP5(NOT_FEASIBLE, 5)
    await world.thesisOnly(6)

    const skipped = await contentOf("04F-P6.4")

    expect(skipped.state).toBe("Skipped")
    expect(JSON.stringify(held)).toContain("Idea supported")
    expect(skipped.sections).toEqual(held)
  })

  it("still gives a skipped screen that waits on the road again", async () => {
    // P7 has not opened here, so P6 stands in for a phase that waits: it was skipped, and
    // the approval in force before it is an ordinary one again.
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.test("Supported")
    await world.putPhase("04F", "skipped", 3)

    const standing = (await phaseStatesOf(database, [team.id])).find(
      ({ workbook }) => workbook === "04F"
    )

    expect(standing?.state).toBe("not_open")
    expect(await stateOf("04F-P6.4")).toBe("Not open yet")
  })
})
