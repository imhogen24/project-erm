import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import { FUNCTION_STRUCTURE, ORGANS } from "@/lib/tool-id"
import { sampleFunctions, sampleOrgans } from "@/samples/concepts"
import { checkedScreenSuggestions } from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import type { ScreenAiAnswer } from "@/server/ai-check/schema"
import { withStarts } from "@/server/limits/read-limits"

import { functionStructure } from "./function-structure"
import { organs } from "./organs"
import { NOTHING_JOINS_THESE_TWO, organsAiCheck } from "./organs-ai"

const resolved = screenAiCheckOf(ORGANS)!

function makeData(overrides?: { organs?: JsonObject[] }) {
  const organRows = (overrides?.organs ?? tableOf(sampleOrgans, "organs")).map(
    (row, index) => ({
      ...row,
      id: row.id ?? `ORG-0${index + 1}`,
    })
  )

  const functions = tableOf(sampleFunctions, "functions").map((row, index) => ({
    ...row,
    id: `FID-${String(index + 1).padStart(2, "0")}`,
  }))

  const evokedFunctions = tableOf(sampleFunctions, "evokedFunctions").map(
    (row, index) => ({
      ...row,
      id: `EFID-${String(index + 1).padStart(2, "0")}`,
    })
  )

  const values: JsonObject = {
    winningConcept: "SECRET WINNING CONCEPT C1",
    organs: organRows,
    arrangementSketch: { elements: [{ text: "SECRET ARRANGEMENT SKETCH" }] },
    organSchematic: { elements: [{ text: "SECRET ORGAN SCHEMATIC" }] },
  }

  const funcValues: JsonObject = {
    functions,
    evokedFunctions,
    blockDiagram: { elements: [{ text: "SECRET BLOCK DIAGRAM" }] },
  }

  return { values, funcValues }
}

function runCheck(
  data: ReturnType<typeof makeData>,
  answer: ScreenAiAnswer
) {
  const otherScreens = {
    [FUNCTION_STRUCTURE]: { tool: functionStructure, values: data.funcValues },
  }

  const material = materialOfScreen({
    screen: { tool: organs, values: data.values },
    otherScreens,
    rule: organsAiCheck,
  })!

  const now = snapshotOfScreen({
    screen: { tool: organs, values: data.values },
    otherScreens,
    rule: organsAiCheck,
  })

  return {
    material,
    kept: checkedScreenSuggestions(answer, {
      rule: resolved.rule,
      kinds: resolved.kinds,
      material,
      now,
      findings: [],
      earlier: [],
    }),
  }
}

describe("02B-P4.4-4.5 Organ & Topology AI rules", () => {
  it("sends organs without Frozen?, winningConcept or drawings, plus function IDs and names only", () => {
    const data = makeData()

    const material = materialOfScreen({
      screen: { tool: organs, values: data.values },
      otherScreens: {
        [FUNCTION_STRUCTURE]: {
          tool: functionStructure,
          values: data.funcValues,
        },
      },
      rule: organsAiCheck,
    })!

    // Sent columns of organs.
    expect(material.text).toContain("ORG-07")
    expect(material.text).toContain("2.2 kW motor + dual V-belt + UCP206 bearings")
    expect(material.text).toContain("FID-07")
    expect(material.text).toContain("Transmit Drive Torque")
    expect(material.text).toContain("EFID-01")
    expect(material.text).toContain("Seal Hopper Splash")

    // Omitted: Frozen?, winningConcept, drawings, and non-name function columns.
    expect(material.text).not.toContain("frozen")
    expect(material.text).not.toContain("Frozen?")
    expect(material.text).not.toContain("SECRET WINNING CONCEPT")
    expect(material.text).not.toContain("SECRET ARRANGEMENT SKETCH")
    expect(material.text).not.toContain("SECRET ORGAN SCHEMATIC")
    expect(material.text).not.toContain("SECRET BLOCK DIAGRAM")
    expect(material.text).not.toContain("Batch capacity")
  })

  it("keeps the ORG-07 / ORG-05 Nothing joins these two example as a note, never a change", () => {
    const data = makeData({
      organs: tableOf(sampleOrgans, "organs").map((row, index) =>
        index === 6
          ? { ...row, surfaces: "2.2 kW motor on a slotted base" }
          : row
      ),
    })

    const { kept } = runCheck(data, {
      suggestions: [
        {
          kind: NOTHING_JOINS_THESE_TWO,
          mode: "change",
          table: "organs",
          row: "ORG-07",
          secondRow: "ORG-05",
          cells: [
            {
              cell: "surfaces",
              value: "2.2 kW motor on a slotted base with V-belt to drum",
            },
          ],
          why: "ORG-07 drives the machine and ORG-05 is the grating drum, but neither names the surface or part that joins them.",
          quote: "2.2 kW motor on a slotted base",
        },
      ],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: NOTHING_JOINS_THESE_TWO,
      mode: "note",
      tableKey: "organs",
      rowId: "ORG-07",
      secondRowId: "ORG-05",
      cells: {},
      quote: "2.2 kW motor on a slotted base",
    })
  })

  it("drops Nothing joins these two without a second row or with the same row twice", () => {
    const data = makeData({
      organs: tableOf(sampleOrgans, "organs").map((row, index) =>
        index === 6
          ? { ...row, surfaces: "2.2 kW motor on a slotted base" }
          : row
      ),
    })

    const { kept } = runCheck(data, {
      suggestions: [
        {
          kind: NOTHING_JOINS_THESE_TWO,
          mode: "note",
          table: "organs",
          row: "ORG-07",
          secondRow: null,
          cells: [{ cell: "surfaces", value: null }],
          why: "No surface connects ORG-07.",
          quote: "2.2 kW motor on a slotted base",
        },
        {
          kind: NOTHING_JOINS_THESE_TWO,
          mode: "note",
          table: "organs",
          row: "ORG-07",
          secondRow: "ORG-07",
          cells: [{ cell: "surfaces", value: null }],
          why: "Same row named twice.",
          quote: "2.2 kW motor on a slotted base",
        },
      ],
    })

    expect(kept).toEqual([])
  })

  it("hides the note as soon as ORG-07 surfaces changes or either row is removed", () => {
    const data = makeData({
      organs: tableOf(sampleOrgans, "organs").map((row, index) =>
        index === 6
          ? { ...row, surfaces: "2.2 kW motor on a slotted base" }
          : row
      ),
    })

    const stored = [
      {
        id: "sug-1",
        entryKind: "note" as const,
        title: "Nothing joins these two",
        place: {
          type: "rowCell" as const,
          field: "organs",
          rowId: "ORG-07",
          column: "surfaces",
          secondRow: { field: "organs", rowId: "ORG-05" },
        },
        why: "Neither names the belt or shaft that joins them.",
        quote: "2.2 kW motor on a slotted base",
        held: {
          surfaces: "2.2 kW motor on a slotted base",
          "second:surfaces": "2 mm perforated SS304 drum + adjustable plate",
        },
      },
    ]

    const around = { limits: withStarts({}), records: {} }

    expect(
      reconcileScreenAi({
        resolved,
        tool: organs,
        values: data.values,
        around,
        stored,
      })
    ).toHaveLength(1)

    // Changing ORG-07 surfaces makes the note go.
    const changed = {
      ...data.values,
      organs: tableOf(data.values, "organs").map((row) =>
        row.id === "ORG-07"
          ? { ...row, surfaces: "2.2 kW motor + V-belt to ORG-05 drum shaft" }
          : row
      ),
    }

    expect(
      reconcileScreenAi({
        resolved,
        tool: organs,
        values: changed,
        around,
        stored,
      })
    ).toEqual([])

    // Removing ORG-05 makes the note go.
    const removed = {
      ...data.values,
      organs: tableOf(data.values, "organs").filter((row) => row.id !== "ORG-05"),
    }

    expect(
      reconcileScreenAi({
        resolved,
        tool: organs,
        values: removed,
        around,
        stored,
      })
    ).toEqual([])
  })
})
