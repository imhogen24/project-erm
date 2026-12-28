import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import {
  HAZARDS,
  HIGH,
  IN_REVIEW,
  NOT_YET,
  PASSED,
  PENDING,
  PHASE_SUMMARY,
  SIS_LAYERS,
} from "@/lib/hazop"
import { INSTRUMENTS } from "@/lib/instruments"
import {
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"
import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"
import { changeRoles } from "@/server/projects/change-people"

import { readVersion } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { refused, withCell, type Team } from "./testing"

// Each test takes a project through two approvals.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PHASE = "03E"

const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

const filled = world.once(async () => {
  const made = await world.approvedLine()

  await fillScreens(
    database,
    {
      projectId: made.id,
      requestId: made.id,
      records: controlPhaseRecords(writer),
    },
    async () => made.kwaku
  )

  return made
})

let team: Team

beforeEach(async () => {
  team = await filled()
})

afterAll(async () => {
  await database.pool.end()
})

const page = () => world.view(team, team.kwaku, PHASE)

const shown = async (
  toolId: string,
  actor = team.kwaku,
  version?: string
) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const problemOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)?.problem

const wrongOf = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)?.wrong

const edit = (
  toolId: string,
  change: (payload: JsonObject) => JsonObject
) => world.edit(team, team.kwaku, toolId, change)

async function handIn(minute: number) {
  await changeRoles({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, personId: team.esi, roles: ["AN", "CA"] },
  })
  await world.tickAll(team, team.kwaku, PHASE)
  await world.sign(team, team.kwaku, "PL", { workbook: PHASE })
  await world.sign(team, team.esi, "AN", { workbook: PHASE })
  await world.sign(team, team.esi, "CA", { workbook: PHASE })
  await world.submit(team, team.kwaku, world.minutes(minute), PHASE)
}

describe("HAZOP and safety closure in phase 5", () => {
  it("passes all eight checks with the complete answers and brings REL-04", async () => {
    const view = await page()

    expect(view.screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      ["03E-P5.1", 0],
      ["03E-P5.2", 0],
      ["03E-P5.3", 0],
      ["03E-P5.4", 0],
    ])
    expect(view.checks.filter(({ problem }) => problem)).toEqual([])
    expect(view.checks.find(({ id }) => id === "CHK-07")?.found).toBe(
      "0 left, 8 of 8 closed"
    )
    expect(view.checks.find(({ id }) => id === "CHK-08")?.found).toBe(
      "6 of 6 verified, 5 of 5 hazards covered"
    )
    expect(view.releases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "REL-04",
          deliverable: "P5.3 5x5 IEC 61882 HAZOP Register & Safeguards",
          owner: "AN",
        }),
      ])
    )
  })

  it("saves with a high residual risk or unclosed hazard, but blocks submission", async () => {
    await world.tickAll(team, team.kwaku, PHASE)
    expect((await page()).isComplete).toBe(true)

    await edit(HAZOP_MATRIX, (payload) =>
      withCell(payload, HAZARDS, 4, { resL: "3" })
    )

    expect(await wrongOf(HAZOP_MATRIX)).toBe(1)
    expect(await problemOf("CHK-07")).toBe(
      "Still High or Critical: HAZ-05 (12)."
    )
    expect((await page()).isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, world.minutes(1), PHASE))
    ).toBe("This phase cannot be submitted yet.")

    await edit(HAZOP_MATRIX, (payload) =>
      withCell(withCell(payload, HAZARDS, 4, { resL: "1" }), HAZARDS, 5, {
        status: IN_REVIEW,
      })
    )

    expect(await wrongOf(HAZOP_MATRIX)).toBe(0)
    expect(await problemOf("CHK-07")).toBe("Not closed: HAZ-06.")
  })

  it("tracks uncovered hazards and broken tag picks on P5.4", async () => {
    await world.tickAll(team, team.kwaku, PHASE)
    expect((await page()).isComplete).toBe(true)

    await edit(SAFETY_CLOSURE, (payload) =>
      withCell(payload, SIS_LAYERS, 5, { status: PENDING })
    )

    expect((await shown(SAFETY_CLOSURE)).worked.uncoveredHazards).toBe(
      "HAZ-03, HAZ-08"
    )
    expect(await problemOf("CHK-08")).toBe(
      "Not verified: SIS-06. No verified safety layer: HAZ-03, HAZ-08."
    )
    expect((await page()).isComplete).toBe(false)
    expect(
      await refused(world.submit(team, team.kwaku, world.minutes(1), PHASE))
    ).toBe("This phase cannot be submitted yet.")

    await edit(SAFETY_CLOSURE, (payload) =>
      withCell(payload, SIS_LAYERS, 5, { status: "Verified" })
    )
    await edit(INSTRUMENT_PID, (payload) =>
      withCell(payload, INSTRUMENTS, 5, { tag: "PT-509" })
    )

    expect(await wrongOf(SAFETY_CLOSURE)).toBe(1)
    expect(await problemOf("CHK-08")).toBe("Not complete: SIS-05.")
  })

  it("approves P5 to open P6, and keeps version 1 risks and summary after an approved change", async () => {
    await handIn(1)
    await world.approve(team, team.lecturer, {
      workbook: PHASE,
      now: world.minutes(2),
    })

    expect((await page()).state).toBe("approved")
    expect((await world.view(team, team.kwaku, "03F")).state).toBe("open")

    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      now: world.minutes(3),
      screens: [HAZOP_MATRIX, SAFETY_CLOSURE],
    })
    await world.reopen(team, team.lecturer, world.minutes(4))

    await edit(HAZOP_MATRIX, (payload) =>
      withCell(payload, HAZARDS, 4, { resL: "3" })
    )

    // Reopened screens show the new high residual risk and Not yet summary.
    const liveHazop = (await shown(HAZOP_MATRIX)).worked
    const liveClosure = (await shown(SAFETY_CLOSURE)).worked

    expect(tableOf(liveHazop, HAZARDS)[4]).toMatchObject({
      resRisk: "12",
      resTier: HIGH,
    })
    expect(tableOf(liveClosure, PHASE_SUMMARY)[2]).toMatchObject({
      outcome: "High or critical left: 1, not closed: 0",
      status: NOT_YET,
    })

    // Version 1 keeps its original approved risks, totals and Passed summary.
    const first = await readVersion({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: PHASE, version: "1" },
    })

    const firstChk07 = first.checks.find(({ id }) => id === "CHK-07")

    expect(firstChk07).toMatchObject({
      found: "0 left, 8 of 8 closed",
    })
    expect(firstChk07?.problem).toBeUndefined()

    const keptHazop = (await shown(HAZOP_MATRIX, team.kwaku, "1")).worked
    const keptClosure = (await shown(SAFETY_CLOSURE, team.kwaku, "1")).worked

    expect(keptHazop).toMatchObject({
      hazardsCount: "8",
      resHighCritical: "0",
    })
    expect(tableOf(keptHazop, HAZARDS)[4]).toMatchObject({
      resRisk: "4",
      resTier: "Low",
    })
    expect(tableOf(keptClosure, PHASE_SUMMARY)[2]).toMatchObject({
      outcome: "High or critical left: 0, not closed: 0",
      status: PASSED,
    })
  })
})

describe("access control and PDF export for P5.3 and P5.4", () => {
  it("lets the supervisor read only and hides both screens from strangers", async () => {
    for (const toolId of [HAZOP_MATRIX, SAFETY_CLOSURE]) {
      expect((await shown(toolId, team.lecturer)).recordId).toBeDefined()
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => ({ ...payload }))
        )
      ).toMatch(/may not write/)

      for (const stranger of [team.abena, team.ama]) {
        await expect(shown(toolId, stranger)).rejects.toMatchObject({
          code: "NOT_FOUND",
        })
      }
    }
  })

  it("prints worked-out cells in the PDF of both screens", async () => {
    const hazopPdf = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await shown(HAZOP_MATRIX)).recordId! },
    })

    const hazopText = JSON.stringify(hazopPdf.content.sections)

    for (const words of [
      "Risk scoring reference",
      "Critical",
      "High or critical at first",
      "Highest severity left",
    ]) {
      expect(hazopText).toContain(words)
    }

    const closurePdf = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await shown(SAFETY_CLOSURE)).recordId! },
    })

    const closureText = JSON.stringify(closurePdf.content.sections)

    for (const words of [
      "Jam Overload Trip & Power-Loss Hold",
      "High or critical hazards with no verified layer",
      "Phase summary",
      "Limits: 8 of 8, interlocks: 5 of 5",
    ]) {
      expect(closureText).toContain(words)
    }
  })
})
