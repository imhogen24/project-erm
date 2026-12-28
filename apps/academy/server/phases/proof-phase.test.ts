import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles, toolRecords, type Role } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  INSTRUMENT_LOG,
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { fillProof } from "@/scripts/db/seed-proof"
import { withNumber } from "@/samples/test-data"
import { readLimits } from "@/server/limits/read-limits"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { createResearchWorld } from "./testing-research"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createResearchWorld()

const { database, ctx, page } = world

const SCREENS = [
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  PRE_TRIAL,
  TRIAL_LOG,
  POC_EVAL,
]

let team: Team

// A project whose seventh phase is open, with nothing filled in.
beforeEach(async () => {
  team = await world.begin()
  await world.putPhase("04E", "approved", 1)
  await world.putPhase("04F", "approved", 2)
  await world.putPhase("04G", "open", 3)
})

afterAll(async () => {
  await database.pool.end()
})

const fill = (except: string[] = []) =>
  fillProof({
    database,
    projectId: team.id,
    save: async (toolId, values) =>
      except.includes(toolId)
        ? (await world.records(team))[0]!
        : world.save(team, team.kwaku, toolId, values),
  })

const shown = async (toolId: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId },
  }))!

async function personAs(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role}@x.example`.toLowerCase()
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: team.id, role })

  return personId
}

const change = (toolId: string, table: string, id: string, cells: JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: tableOf(payload, table).map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  }))

const failed = async () =>
  (await page("04G")).checks.flatMap(({ id, problem }) =>
    problem === undefined ? [] : [[id, problem]]
  )

describe("the proof of concept", () => {
  it("is handed in once every check passes, and its supervisor approves it", async () => {
    await world.submitP7(10)
    await world.approveAt(11, "04G")
    expect((await page("04G")).state).toBe("approved")
    expect((await page("04H")).state).toBe("open")
  })

  it("asks the supervisor for the budget, and follows it once it is set", async () => {
    await fill()
    expect(await failed()).toEqual([
      ["CHK-05", "The PoC budget is not set. Ask your supervisor to set it."],
    ])
    await world.setLimit(team, "max_poc_budget", "11000")
    expect(await failed()).toEqual([
      ["CHK-05", "The rig costs GHS 11,800, GHS 800 over the PoC budget."],
    ])
    expect((await shown(RIG_AND_BOM)).worked.budgetLeft).toBe("GHS 800 over")
    await world.setLimit(team, "max_poc_budget", "11800")
    expect(await failed()).toEqual([])
  })

  it("holds the trials on P7.3 for what the two screens before it say", async () => {
    await fill()
    expect((await shown(PRE_TRIAL)).worked.trials).toBe("Cleared for trials")
    await change(PROOF_AND_BOUNDARY, "criteria", "DEM-02", { locked: "No" })
    await change(RIG_AND_BOM, "parts", "POC-04", { procured: "No" })
    expect((await shown(PRE_TRIAL)).worked.trials).toBe(
      "Hold trial execution. Not locked: DEM-02. Not procured: POC-04."
    )
  })

  it("knows every calibration before P7.3 was ever saved, and follows a certificate that changes", async () => {
    await fill([PRE_TRIAL, TRIAL_LOG, POC_EVAL])

    const { around } = await shown(PRE_TRIAL)

    expect(tableOf(around.records[PRE_TRIAL], "register")).toHaveLength(5)

    await fill([PROOF_AND_BOUNDARY, RIG_AND_BOM, TRIAL_LOG, POC_EVAL])

    const [log] = await database
      .select()
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, INSTRUMENT_LOG)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...log!.payload,
          instruments: tableOf(log!.payload, "instruments").map((row) =>
            row.id === "INS-03" ? { ...row, interval: 30 } : row
          ),
        },
      })
      .where(eq(toolRecords.id, log!.id))

    expect((await shown(PRE_TRIAL)).worked.trials).toBe(
      "Hold trial execution. Not cleared: INSP-04."
    )
  })

  it("refuses what nobody types, in a request made by hand", async () => {
    await fill()

    const SYSTEM = "Filled in by the system, so it cannot be written"

    expect(
      await refused(change(RIG_AND_BOM, "parts", "POC-01", { totalCost: 1 }))
    ).toContain(`totalCost: ${SYSTEM}`)
    expect(
      await refused(
        change(PRE_TRIAL, "inspections", "INSP-03", { gateAction: "Cleared" })
      )
    ).toContain(`gateAction: ${SYSTEM}`)

    for (const key of ["trials", "inspectionsCleared"]) {
      expect(
        await refused(
          world.edit(team, team.kwaku, PRE_TRIAL, (payload) => ({
            ...payload,
            [key]: "Cleared for trials",
          }))
        )
      ).toContain(`${key}: ${SYSTEM}`)
    }
  })

  it("keeps a wrong answer as a draft, and counts it on the phase page", async () => {
    await fill()
    await change(RIG_AND_BOM, "architecture", "ARC-01", { targetTrl: 5 })

    const { screens } = await page("04G")

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong > 0])).toEqual([
      [PROOF_AND_BOUNDARY, false],
      [RIG_AND_BOM, true],
      [PRE_TRIAL, false],
      [TRIAL_LOG, false],
      [POC_EVAL, false],
    ])
  })

  it("refuses saving locked columns or grids on P7.4 while P7.3 is on hold, while scenarios still save", async () => {
    await fill()
    await change(PRE_TRIAL, "inspections", "INSP-03", { result: "Pending" })

    const NOT_CLEARED =
      "The rig is not cleared for trials. Finish P7.1 to P7.3 first."

    expect(
      await refused(change(TRIAL_LOG, "trials", "TRL-01", { ran: "Not run" }))
    ).toBe(NOT_CLEARED)

    expect(
      await refused(
        world.edit(team, team.kwaku, TRIAL_LOG, (payload) =>
          withNumber(payload, "readings", "DEM-02", "TRL-04", 12.6)
        )
      )
    ).toBe(NOT_CLEARED)

    // Planning (scenario) is still editable while on hold.
    expect(
      await refused(
        change(TRIAL_LOG, "trials", "TRL-01", {
          scenario: "Baseline Steady Hybrid (updated plan)",
        })
      )
    ).toBe("it was not refused")
  })

  it("lets the supervisor set Maximum open issues to 2 and back to 0, while refusing 0 for budget", async () => {
    await world.setLimit(team, "max_open_poc_issues", "2")

    const afterTwo = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    expect(
      afterTwo.limits.find(({ key }) => key === "max_open_poc_issues")?.value
    ).toBe(2)

    await world.setLimit(team, "max_open_poc_issues", "0")

    const afterZero = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    expect(
      afterZero.limits.find(({ key }) => key === "max_open_poc_issues")?.value
    ).toBe(0)

    expect(
      await refused(world.setLimit(team, "max_poc_budget", "0"))
    ).toContain("above 0")
  })

  it("is read by everybody on the project, and written by its students alone", async () => {
    await fill()

    const same = (actor: string, toolId: string) =>
      world.edit(team, actor, toolId, (payload) => payload)

    const readers = [
      team.lecturer,
      await personAs("Observer"),
      await personAs("Mentor"),
    ]

    for (const reader of readers) {
      for (const toolId of SCREENS) {
        const { worked } = await shown(toolId, reader)

        expect(Object.keys(worked).length).toBeGreaterThan(3)
        // The same save goes through for a student below, so only their role stops it.
        expect(await refused(same(reader, toolId))).toContain("write")
      }
    }

    for (const toolId of SCREENS) {
      expect(await refused(same(team.esi, toolId))).toBe("it was not refused")
    }
  })
})
