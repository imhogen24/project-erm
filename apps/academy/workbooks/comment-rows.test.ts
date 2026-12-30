import { commentTablesOf } from "@imhogen/engine/comments/comment-rows"
import { rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { describe, expect, it } from "vitest"

import { allChapters } from "@/lib/thesis"
import { slideScreens } from "@/lib/tool-id"
import "@/lib/tools"

import { allTools } from "."

describe("comments on the rows of every screen", () => {
  it("are taken by the tables with fixed rows and those that keep their IDs", () => {
    expect(
      Object.fromEntries(
        allTools.map(({ id }) => [id, commentTablesOf(id)] as const)
      )
    ).toEqual({
      "02A-P1.1": ["stakeholders", "boundary"],
      "02A-P1.2": ["activities", "operators"],
      "02A-P1.3": ["requirements"],
      "02A-P1.4": ["requirements"],
      "02A-P1.5": ["requirements"],
      "02A-P1.6": ["specifications", "conflicts"],
      "02A-P2.1": ["steps"],
      "02A-P2.2": ["cycles"],
      "02B-P3a": ["operands", "stages"],
      "02B-P3b": ["functions", "evokedFunctions"],
      "02B-P4.1": ["matrix"],
      "02B-P4.2": ["concepts", "path"],
      "02B-P4.3": ["believe", "pugh", "risks"],
      "02B-P4.4-4.5": ["organs"],
      "02C-P5a.1-2": ["requirements", "loads"],
      "02C-P5a.3-4": ["groups", "calculations"],
      "02C-P5a.5": ["overallSize", "zones"],
      "02C-P5b.1-2": ["parts"],
      "02C-S02.3.3": ["cad", "dfma"],
      "02D-P4.1": ["materials", "cases"],
      "02D-P4.2": ["meshStudy", "parity"],
      "02D-P4.3": ["results", "hotspots"],
      "02E-P6.1": ["parts"],
      "02E-P6.2": ["nodes"],
      "02E-P6.3": ["drawings", "redlines"],
      "02F-P6.1": ["kits", "steps"],
      "02F-P6.2": ["deviations", "checks"],
      "02F-P6.3": ["tests", "changeOrders"],
      "02G-P7.1": ["specifications", "audits"],
      "02G-P7.3": ["hours"],
      "03A-P1.1": ["boundaries", "stakeholders", "sipoc"],
      "03A-P1.2": ["observations", "issues"],
      "03A-P1.3": ["steps"],
      "03A-P1.4": ["corrections"],
      "03C-P3.1": ["designBasis", "otherParameters", "unitOperations"],
      "03B-P2.1": ["stations"],
      "03B-P2.2": ["trials", "oee", "limitations"],
      "03B-P2.3": ["takt", "findings"],
      "03B-P2.4": ["actions"],
      "03C-P3.2": ["streams"],
      "03C-P3.3": ["energyBalances", "seasonalFactors"],
      "03C-P3.4": [],
      "03D-P4.1": ["equipment"],
      "03D-P4.2": ["datasheets"],
      "03D-P4.3": ["equipmentDemand", "otherConsumers"],
      "03D-P4.4": ["infrastructure", "civilTies"],
      "03E-P5.1": ["variables", "interlocks"],
      "03E-P5.2": ["instruments", "sheets", "channels"],
      "03E-P5.3": ["hazards"],
      "03E-P5.4": ["layers"],
      "03F-P6.1": ["zones", "pairs"],
      "03F-P6.2": ["layouts", "moves", "criteria"],
      "03F-P6.3": ["calibration", "scenarios"],
      "03G-P7.1": ["sops", "steps"],
      "03G-P7.2": ["parameters", "safety"],
      "03G-P7.3": ["corrections", "release"],
      "03H-P8.1": ["audits"],
      "03H-P8.3": ["hours"],
      "04A-P1.1": ["problems", "gaps"],
      "04A-P1.2": ["stakeholders", "boundaries"],
      "04A-P1.3": ["objectives", "questions"],
      "04A-P1.4": ["clarifications"],
      "04B-P2.1": ["objectives", "protocols"],
      "04B-P2.2": ["sources", "limitations"],
      "04B-P2.3": ["instruments"],
      "04B-P2.4": ["readings"],
      "04B-P2.5": ["parameters"],
      "04C-P3.1": ["reviews", "searches"],
      "04C-P3.2": ["sources"],
      "04C-P3.3": ["evidence", "priorArt"],
      "04C-P3.4": ["themes", "gaps"],
      "04D-P4.1": ["boundaries", "criteria"],
      "04D-P4.2": ["alternatives", "rawData"],
      "04D-P4.3": ["scores", "tradeoffs"],
      "04D-P4.4": ["scenarios", "scenarioScores", "gaps"],
      "04E-P5.1": ["requirements", "approaches"],
      "04E-P5.2": ["subsystems", "gaps"],
      "04E-P5.3": ["costs", "readiness"],
      "04E-P5.4": ["risks"],
      "04F-P6.1": [
        "factors",
        "measures",
        "derived",
        "hypotheses",
        "runs",
        "levels",
      ],
      "04F-P6.2": ["checks", "uncertainty"],
      "04F-P6.3": ["log", "reached", "measured", "derived"],
      "04F-P6.4": ["ncrs"],
      "04G-P7.1": ["boundaries", "criteria"],
      "04G-P7.2": ["architecture", "parts"],
      "04G-P7.3": ["inspections"],
      "04G-P7.4": ["rigInputs", "trials", "inputsSet", "readings", "issues"],
      "04G-P7.5": ["evaluations"],
      "04H-P8.1": ["audits"],
      "04H-P8.3": ["limits", "hours", "handoffs", "designTargets", "lineBasis"],
      // The sections of a chapter can be moved, so they are known only by their place.
      ...Object.fromEntries(allChapters.map(({ toolId }) => [toolId, []])),
      // So can the slides.
      ...Object.fromEntries(slideScreens.map((toolId) => [toolId, []])),
    })
  })

  // Or the comments of the two rows would mix.
  it("never find two fixed rows of one table with the same first value", () => {
    for (const { id, fields } of allTools) {
      for (const field of fields) {
        // Nobody writes a read-only one, and it takes no comments.
        if (field.type !== "table" || !field.fixedRows || field.readOnly) {
          continue
        }

        const column = rowKeyColumn(field)
        const keys = field.fixedRows.map((row) => row[column ?? ""])

        expect(keys, `${id} ${field.key}`).not.toContain(undefined)
        expect(new Set(keys).size, `${id} ${field.key}`).toBe(keys.length)
      }
    }
  })

  it("have their button in the first cell of a row, after its number if it has one", () => {
    for (const { id, fields } of allTools) {
      for (const field of fields) {
        if (field.type === "table" && commentTablesOf(id).includes(field.key)) {
          const [first] = field.columns.filter(
            ({ numbered }) => numbered !== true
          )

          expect(rowKeyColumn(field)).toBe(first!.key)
        }
      }
    }
  })
})
