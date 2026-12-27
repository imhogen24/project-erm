import { access } from "node:fs/promises"
import path from "node:path"

import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import { itemGridProblems, itemGridsOf } from "@imhogen/engine/fields/item-grid"
import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { demoFileAddress } from "@/lib/demo-files"
import {
  demoAnswersByTool,
  demoPhaseTree,
  demoPhaseView,
  demoScreenView,
  DEMO_LIMITS,
  DEMO_TOOL_IDS,
} from "@/lib/demo-project"
import { limitedRowProblems } from "@/lib/limited-rows"
import { liveValues, problemsIn } from "@/lib/live-values"
import {
  DEMO_PROJECT_ID,
  phasePath,
  projectPath,
  toolPath,
} from "@/lib/project-paths"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"

describe("the public demo's data and calculations", () => {
  it("maps the fixed ID demo to /demo without changing real project addresses", () => {
    expect(projectPath(DEMO_PROJECT_ID)).toBe("/demo")
    expect(phasePath(DEMO_PROJECT_ID, "02A")).toBe("/demo/phases/02A")
    expect(toolPath(DEMO_PROJECT_ID, "02A-P1.6")).toBe("/demo/tools/02A-P1.6")
    expect(projectPath("real-id")).toBe("/projects/real-id")
  })

  it("passes validation of all 14 screens with no wrong answers", async () => {
    expect(DEMO_TOOL_IDS).toHaveLength(14)

    for (const toolId of DEMO_TOOL_IDS) {
      const view = await demoScreenView(toolId)

      expect(view, toolId).toBeDefined()

      const checked = validateRecord(
        toolId,
        withoutLastNumbers(toolId, view!.values),
        { forSubmit: true }
      )

      expect(checked.ok ? [] : checked.errors, `validateRecord(${toolId})`).toEqual([])
      expect(
        problemsIn(toolId, view!.values, view!.around),
        `problemsIn(${toolId})`
      ).toEqual([])
      expect(
        limitedRowProblems(toolId, view!.values, DEMO_LIMITS),
        `limitedRowProblems(${toolId})`
      ).toEqual([])

      for (const grid of itemGridsOf(view!.tool.fields)) {
        expect(
          itemGridProblems(grid, view!.values),
          `itemGridProblems(${toolId}, ${grid.key})`
        ).toEqual([])
      }
    }
  })

  it("works out all P1 checks as passed and fails only G-2.7 on RSK-C4 in P2", () => {
    const p1 = demoPhaseView("02A")

    expect(p1.checks.length).toBeGreaterThan(0)
    expect(p1.checks.every((check) => check.problem === undefined)).toBe(true)
    expect(p1.signOffs.every((row) => row.decision === "Approved")).toBe(true)

    const p2 = demoPhaseView("02B")
    const failed = p2.checks.filter((check) => check.problem !== undefined)

    expect(p2.checks.map((check) => check.id)).toEqual([
      "G-2.1",
      "G-2.2",
      "G-2.3",
      "G-2.4",
      "G-2.5",
      "G-2.6",
      "G-2.7",
    ])
    expect(failed).toEqual([
      expect.objectContaining({
        id: "G-2.7",
        problem: "Still open: RSK-C4.",
      }),
    ])
    expect(p2.signOffs.every((row) => row.decision === "Pending")).toBe(true)
  })

  it("works out Believe scores, Pugh totals, screening verdicts and C1 winner", async () => {
    const synthesis = (await demoScreenView(CONCEPT_SYNTHESIS))!

    const synthesisWorked = liveValues(
      CONCEPT_SYNTHESIS,
      synthesis.values,
      synthesis.around
    )

    const conceptRows = z
      .array(z.object({ verdict: z.string() }))
      .parse(synthesisWorked?.concepts)

    expect(conceptRows.map(({ verdict }) => verdict)).toEqual([
      "Pass",
      expect.stringMatching(/^Conditional/),
      expect.stringMatching(/^Fail/),
    ])

    const choice = (await demoScreenView(BELIEVE_AND_PUGH))!

    const choiceWorked = liveValues(
      BELIEVE_AND_PUGH,
      choice.values,
      choice.around
    )

    expect(choiceWorked?.result).toEqual([
      expect.objectContaining({
        concept: expect.stringMatching(/^C1 /),
        screening: "Pass",
        believe: "0.831",
        pugh: "4.79",
        result: "Winner",
      }),
      expect.objectContaining({
        concept: expect.stringMatching(/^C2 /),
        screening: expect.stringMatching(/^Conditional/),
        believe: "0.628",
        pugh: "3.82",
        result: "-",
      }),
      expect.objectContaining({
        concept: expect.stringMatching(/^C3 /),
        screening: expect.stringMatching(/^Fail/),
        believe: "0.665",
        pugh: "3.59",
        result: "-",
      }),
    ])
  })

  it("points every drawing in the demo at an existing public file and never /api/files/", async () => {
    const answers = demoAnswersByTool()
    const references: string[] = []

    for (const payload of answers.values()) {
      for (const value of Object.values(payload)) {
        const drawing = drawingOfValue(value)

        if (drawing) {
          references.push(drawing.image, drawing.scene)
        }
      }
    }

    expect(references).toHaveLength(12)

    for (const ref of references) {
      const address = demoFileAddress("demo-record", ref)

      expect(address).toMatch(/^\/seed-files\/.+\.(png|json)$/)
      expect(address).not.toContain("/api/files/")

      await expect(
        access(path.join(process.cwd(), "public", address))
      ).resolves.toBeUndefined()
    }
  })

  it("lists all seven product design phases in the menu with only 02A and 02B open", () => {
    const tree = demoPhaseTree()

    expect(tree.workbooks).toHaveLength(7)
    expect(tree.workbooks[0]?.tools).toHaveLength(8)
    expect(tree.workbooks[1]?.tools).toHaveLength(6)
    expect(tree.workbooks.slice(2).every((wb) => wb.tools.length === 0)).toBe(
      true
    )
    expect(tree.workbooks.slice(2).every((wb) => wb.page === undefined)).toBe(
      true
    )
  })
})
