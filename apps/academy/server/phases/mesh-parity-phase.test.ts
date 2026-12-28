import type { JsonObject } from "@imhogen/engine/db/schema"
import { withoutInherited } from "@imhogen/engine/records/inherited"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles, toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  MESH_PARITY,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { fillScreens } from "@/scripts/db/seed-screens"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"

import { answerMark } from "./decide-mark"
import { phasesOf } from "./read-phases"
import { readVersion } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

const P3 = "02C"

const P4 = "02D"

const CLOSED = "Closed — Pass"

const byStudent = {
  name: "Kwaku",
  email: "kwaku@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

// A team whose P1, P2 and P3 were really submitted and approved (so P3 can undergo
// approved change requests) and whose P4 (02D) is open with all three screens filled
// and OPT-03 closed + all five releases ready to submit.
const readyInP4 = world.once(async () => {
  const made = await world.setUp()

  // world.setUp() gives kwaku PL, esi DE, abena AN. Give abena CA too for P3.
  await database
    .insert(personProjectRoles)
    .values({ projectId: made.id, personId: made.abena, role: "CA" })

  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.fillConcepts(made)
  await world.signAll(made, "02B")
  await world.submit(made, made.kwaku, at(2), "02B")
  await world.approve(made, made.lecturer, { workbook: "02B", now: at(3) })

  await fillScreens(
    database,
    {
      projectId: made.id,
      requestId: made.id,
      records: [
        { by: byStudent, toolId: CONSTR_REQS, values: sampleConstrReqs },
        { by: byStudent, toolId: MATH_GROUPS, values: sampleMathGroups },
        {
          by: byStudent,
          toolId: PRELIM_LAYOUT,
          values: samplePrelimLayout,
          drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
        },
        {
          by: byStudent,
          toolId: DEFINITIVE_SPEC,
          values: sampleDefinitiveSpecSettled,
          drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
        },
        { by: byStudent, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
      ],
    },
    async () => made.kwaku
  )

  await world.tickAll(made, made.kwaku, P3)
  await world.sign(made, made.esi, "DE", { workbook: P3 })
  await world.sign(made, made.abena, "AN", { workbook: P3 })
  await world.sign(made, made.abena, "CA", { workbook: P3 })
  await world.submit(made, made.kwaku, at(4), P3)
  await world.approve(made, made.lecturer, { workbook: P3, now: at(5) })

  // P4 is now open automatically after P3 approval.
  await fillScreens(
    database,
    {
      projectId: made.id,
      requestId: made.id,
      records: [
        { by: byStudent, toolId: VV_CHARTER, values: sampleCharter },
        {
          by: byStudent,
          toolId: MESH_PARITY,
          values: sampleMeshParity,
          drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
        },
        {
          by: byStudent,
          toolId: FEA_RESULTS,
          values: {
            ...sampleResults,
            hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
              ...row,
              status: CLOSED,
            })),
          },
          drawings: [{ field: "contourPlots", picture: "fea-contours" }],
        },
      ],
    },
    async () => made.kwaku
  )

  await world.tickAll(made, made.kwaku, P4)

  return made
})

let team: Team

beforeEach(async () => {
  team = await readyInP4()
})

afterAll(async () => {
  await database.pool.end()
})

const shown = async (toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  }))!

const recordIdOf = async (toolId: string) => {
  const [record] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, team.id), eq(toolRecords.toolId, toolId))
    )

  return record!.id
}

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) =>
    withoutInherited(toolId, change(payload))
  )

const signAndSubmit = async (
  workbook: "02C" | "02D",
  roles: readonly ("PL" | "DE" | "AN" | "CA")[],
  now: Date
) => {
  const actorOf = {
    PL: team.kwaku,
    DE: team.esi,
    AN: team.abena,
    CA: team.abena,
  } as const

  for (const role of roles) {
    await world.sign(team, actorOf[role], role, { workbook })
  }

  await world.submit(team, team.kwaku, now, workbook)
}

const changeP3Calculation = async (
  id: string,
  cells: Record<string, string | number>,
  day: number
) => {
  await world.ask(team, team.kwaku, {
    workbook: P3,
    now: at(day),
    reason: `Update ${id}`,
    screens: [MATH_GROUPS],
  })
  await world.reopen(team, team.lecturer, at(day))
  await edit(MATH_GROUPS, (payload) => ({
    ...payload,
    calculations: tableOf(payload, "calculations").map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  }))
  await world.tickAll(team, team.kwaku, P3)
  await signAndSubmit(P3, ["DE", "AN", "CA"], at(day + 1))
  await world.approve(team, team.lecturer, { workbook: P3, now: at(day + 1) })
}

describe("P4.2 Mesh & Parity submission, send-back, approval, marks and versions", () => {
  it("submits cleanly, leaves hidden calculations out of PDF and data, and refuses an empty canvas", async () => {
    const p42Id = await recordIdOf(MESH_PARITY)

    // PDF and Export data leave out the hidden inherited calculations field.
    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: p42Id },
    })

    expect(JSON.stringify(content.sections)).not.toContain("Model ID")
    expect(JSON.stringify(content.sections)).toContain("6.004")

    const { data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: p42Id },
    })

    expect(data.fields.some(({ key }) => key === "calculations")).toBe(false)
    expect("calculations" in data.payload).toBe(false)
    expect(data.worked_out).toMatchObject({
      meshesConverged: "5 of 5",
      largestDelta: "2.783%",
      parityPassed: "5 of 5",
      largestVariance: "2.931%",
    })

    // Emptying the canvas blocks submission.
    const keptCanvas = (await shown(MESH_PARITY)).values.meshCanvas!

    await edit(MESH_PARITY, (payload) => ({ ...payload, meshCanvas: null }))
    expect(
      (await world.view(team, team.kwaku, P4)).screens.find(
        ({ toolId }) => toolId === MESH_PARITY
      )?.wrong
    ).toBe(1)
    expect(
      await refused(signAndSubmit(P4, ["PL", "DE", "AN"], at(3)))
    ).toBeDefined()

    // Restore canvas -> first submission works.
    await edit(MESH_PARITY, (payload) => ({
      ...payload,
      meshCanvas: keptCanvas,
    }))
    await signAndSubmit(P4, ["PL", "DE", "AN"], at(3))
    expect((await world.view(team, team.kwaku, P4)).state).toBe("in_review")
  })

  it("uses a changed 02C calculation after a send-back in both checks and wrong answers, and keeps picks when purpose changes", async () => {
    // First submit, then send back.
    await signAndSubmit(P4, ["PL", "DE", "AN"], at(6))
    await world.sendBack(
      team,
      team.lecturer,
      "Recheck torque calculation in P3.",
      at(7),
      P4
    )

    // Rename purpose of MM-3 in P3 through an approved change: pick stays valid and shows new purpose.
    await changeP3Calculation("MM-3", { purpose: "Main shaft shear stress" }, 8)

    const p42 = await shown(MESH_PARITY)
    const parityField = p42.tool.fields.find(({ key }) => key === "parity")!

    expect(
      parityField.type === "table" &&
        parityField.columns.find(({ key }) => key === "calculation")
    ).toMatchObject({
      options: expect.arrayContaining(["MM-3: Main shaft shear stress"]),
    })
    expect(
      (await world.view(team, team.kwaku, P4)).screens.find(
        ({ toolId }) => toolId === MESH_PARITY
      )?.wrong
    ).toBe(0)

    // Change MM-3 torque so its hand result increases far away from 6.18 -> G-4.4 fails on the sent-back draft!
    await changeP3Calculation("MM-3", { torque: 50 }, 10)

    const afterTorque = await world.view(team, team.kwaku, P4)

    expect(
      afterTorque.checks.find(({ id }) => id === "G-4.4")?.problem
    ).toBe("More than 5% apart: PAR-01.")

    // Change MM-5 so its result is 0, and pick MM-5 on PAR-01 -> wrong answer counted AND submit refused!
    await changeP3Calculation(
      "MM-5",
      { shellRadius: 152.5, drumRadius: 150, runout: 0.5 },
      13
    )
    await edit(MESH_PARITY, (payload) => ({
      ...payload,
      parity: tableOf(payload, "parity").map((row) =>
        row.id === "PAR-01" ? { ...row, calculation: "MM-5" } : row
      ),
    }))

    const withZero = await world.view(team, team.kwaku, P4)

    expect(
      withZero.screens.find(({ toolId }) => toolId === MESH_PARITY)?.wrong
    ).toBe(1)
    expect(withZero.checks.find(({ id }) => id === "G-4.4")?.problem).toBe(
      "Not complete: PAR-01."
    )
    expect(
      await refused(signAndSubmit(P4, ["PL", "DE", "AN"], at(14)))
    ).toBeDefined()
  })

  it("freezes hand results and limits on approval, opens P5, marks P4 on P3 change, and preserves version 1", async () => {
    // Submit and approve P4 -> locks P4 and opens P5 (02E).
    await signAndSubmit(P4, ["PL", "DE", "AN"], at(6))
    await world.approve(team, team.lecturer, { workbook: P4, now: at(7) })

    const states = await phasesOf(database, team.id)

    expect(states.find(({ workbook }) => workbook === P4)?.state).toBe(
      "approved"
    )
    expect(states.find(({ workbook }) => workbook === "02E")?.state).toBe(
      "open"
    )

    // Now change MM-3 in P3 through an approved change AND change both P4.2 limits to 1%.
    await changeP3Calculation("MM-3", { torque: 50 }, 8)
    await world.setLimit(team, "mesh_change_limit", "1")
    await world.setLimit(team, "hand_calc_difference_limit", "1")

    // The approved P4 still shows its OLD hand results, OLD limits and OLD passing checks!
    const approvedView = await world.view(team, team.kwaku, P4)
    const g43 = approvedView.checks.find(({ id }) => id === "G-4.3")!
    const g44 = approvedView.checks.find(({ id }) => id === "G-4.4")!

    expect(g43.found).toBe("5 of 5, largest delta 2.783%")
    expect(g43.problem).toBeUndefined()
    expect(g44.found).toBe("5 of 5, largest variance 2.931%")
    expect(g44.problem).toBeUndefined()

    const approvedP42 = await shown(MESH_PARITY)

    expect(tableOf(approvedP42.worked, "parity")[0]).toMatchObject({
      handResult: "6.004",
      variance: "2.931%",
      result: "Pass",
    })
    expect(approvedP42.worked.meshLimit).toBe("Below 5%")
    expect(approvedP42.worked.parityLimit).toBe("At most 5%")

    // P4 is marked as using changed data from 02C-P5a.3-4 calculations.
    const openMarks = approvedView.marks.open

    expect(openMarks).toHaveLength(1)
    expect(openMarks[0]!.changes).toContainEqual(
      expect.objectContaining({
        field: "calculations",
        label: "Calculations",
        screen: expect.objectContaining({ toolId: MATH_GROUPS }),
        usedIn: expect.arrayContaining([MESH_PARITY]),
      })
    )

    // Now change P4 and approve version 2 (restore limits to 5% and update PAR-01 FEA to match new hand result ~9.431 MPa).
    await world.setLimit(team, "mesh_change_limit", "5")
    await world.setLimit(team, "hand_calc_difference_limit", "5")
    await world.ask(team, team.kwaku, {
      workbook: P4,
      now: at(12),
      reason: "Update PAR-01 for revised shaft torque",
      screens: [MESH_PARITY],
    })
    await world.reopen(team, team.lecturer, at(12))

    // Open for change picks up the new MM-3 hand result (~9.431 MPa).
    const openForChangeP42 = await shown(MESH_PARITY)
    const newHand = Number(tableOf(openForChangeP42.worked, "parity")[0]!.handResult)

    expect(newHand).toBeGreaterThan(9)

    await edit(MESH_PARITY, (payload) => ({
      ...payload,
      parity: tableOf(payload, "parity").map((row) =>
        row.id === "PAR-01" ? { ...row, feaResult: newHand } : row
      ),
    }))
    await answerMark({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        markId: openMarks[0]!.id,
        reason: "Updated PAR-01 FEA result to match revised shaft torque.",
      },
      now: at(15),
    })
    await world.tickAll(team, team.kwaku, P4)
    await signAndSubmit(P4, ["PL", "DE", "AN"], at(16))
    await world.approve(team, team.lecturer, { workbook: P4, now: at(16) })

    // Version 1 STILL shows the old numbers, old limits and old passing checks!
    const v1 = await readVersion({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: P4, version: "1" },
    })

    expect(v1.checks.find(({ id }) => id === "G-4.4")).toMatchObject({
      found: "5 of 5, largest variance 2.931%",
    })

    const v1P42 = await shown(MESH_PARITY, "1")

    expect(tableOf(v1P42.worked, "parity")[0]).toMatchObject({
      handResult: "6.004",
      variance: "2.931%",
      result: "Pass",
    })
    expect(v1P42.worked.meshLimit).toBe("Below 5%")
    expect(v1P42.worked.parityLimit).toBe("At most 5%")
  })
})
