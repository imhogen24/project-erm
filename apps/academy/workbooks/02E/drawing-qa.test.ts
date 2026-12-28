import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import {
  drawingsOf,
  FAILED_STAYS_OPEN,
  NO_GATE_APPLIES,
  redlineChecksOf,
} from "@/lib/drawing-qa"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { EDDMS_QA } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import {
  drawingQaSaved,
  sampleDrawingQa,
  sampleDrawingQaReady,
} from "@/samples/drawings"
import { samplePartsDrawing } from "@/samples/parts"

import { drawingGates } from "./drawing-tables"
import { eddmsQa } from "./eddms-qa"

const sheet = drawingQaSaved(sampleDrawingQa, samplePartsDrawing)

const ready = drawingQaSaved(sampleDrawingQaReady, samplePartsDrawing)

type Cells = Record<string, string>

const changed = (
  payload: JsonObject,
  table: "drawings" | "redlines",
  id: string,
  cells: Cells
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const drawing = (id: string, cells: Cells, from = ready) =>
  changed(from, "drawings", id, cells)

const redline = (id: string, cells: Cells, from = ready) =>
  changed(from, "redlines", id, cells)

const without = (table: "drawings" | "redlines", id: string): JsonObject => ({
  ...ready,
  [table]: tableOf(ready, table).filter((row) => row.id !== id),
})

const totals = (payload: JsonObject) => liveValues(EDDMS_QA, payload)!

const run = (id: string, payload: JsonObject | undefined) =>
  gateOf("02E")
    .checks.find((check) => check.id === id)!
    .run({ records: { [EDDMS_QA]: payload }, limits: startingLimits })

// The seven gates with this many on each answer, in that order.
const gates = (done: number, wip: number, notApplicable: number): Cells => {
  const answers = [
    ...Array.from({ length: done }, () => "Done"),
    ...Array.from({ length: wip }, () => "WIP"),
    ...Array.from({ length: notApplicable }, () => "N/A"),
  ]

  return Object.fromEntries(
    drawingGates.map(({ key }, index) => [key, answers[index]!])
  )
}

describe("a drawing", () => {
  it.each([
    [6, 0, 1, "7 of 7", "Ready for QA"],
    [7, 0, 0, "7 of 7", "Ready for QA"],
    [5, 2, 0, "5 of 7", "In Progress"],
    [0, 0, 7, "7 of 7", "In Progress"],
  ])(
    "with %d Done, %d WIP and %d N/A has %s gates and is %s",
    (done, wip, notApplicable, gatesDone, readyForQa) => {
      const payload = drawing("DWG-07", gates(done, wip, notApplicable))

      expect(tableOf(totals(payload), "drawings")[6]).toEqual({
        gatesDone,
        readyForQa,
      })
    }
  )

  it("on N/A at every gate says so at the first", () => {
    expect(problemsIn(EDDMS_QA, drawing("DWG-02", gates(0, 0, 7)))).toEqual([
      {
        field: "drawings",
        row: 1,
        column: "representation",
        message: NO_GATE_APPLIES,
      },
    ])
    expect(problemsIn(EDDMS_QA, drawing("DWG-02", gates(1, 0, 6)))).toEqual([])
  })
})

describe("the totals", () => {
  it("are those of the sheet", () => {
    expect(totals(sheet)).toMatchObject({
      sheetsReady: "7 of 8",
      shareReady: "87.5%",
      donePerGate:
        "1. Rep 8 of 8, 2. Pres 8 of 8, 3. Sht Metal 8 of 8, 4. Place 8 of 8, 5. BOM 8 of 8, 6. Dims 7 of 8, 7. Notes 7 of 8",
      checksPassed: "5 of 6",
      openFixes: "1",
    })
    expect(totals(ready)).toMatchObject({
      sheetsReady: "8 of 8",
      shareReady: "100.0%",
      checksPassed: "6 of 6",
      openFixes: "0",
    })
  })

  it("count nothing on a screen nobody has written in", () => {
    const wip = gates(0, 7, 0)

    const screens: JsonObject[] = [
      {},
      {
        drawings: Array.from({ length: 8 }, () => wip),
        redlines: Array.from({ length: 6 }, () => ({})),
      },
    ]

    for (const empty of screens) {
      expect(totals(empty)).toMatchObject({
        sheetsReady: "0 of 0",
        shareReady: "-",
        checksPassed: "0 of 0",
        openFixes: "0",
      })
    }
  })
})

describe("a check of the log", () => {
  it.each([
    ["Pass", "Closed", true, []],
    ["Pass", "Pending Fix", false, []],
    ["Fail", "Pending Fix", false, []],
    ["Fail", "Closed", false, [FAILED_STAYS_OPEN]],
  ])("on %s and %s", (result, status, isClosed, messages) => {
    const payload = redline("QA-05", { result, status })

    expect(redlineChecksOf(payload)[4]).toMatchObject({ isClosed })
    expect(run("G-5.7", payload).problem).toBe(
      isClosed ? undefined : "Not closed: QA-05."
    )
    expect(problemsIn(EDDMS_QA, payload)).toEqual(
      messages.map((message) => ({
        field: "redlines",
        row: 4,
        column: "status",
        message,
      }))
    )
  })

  it("is not closed while something in it is missing", () => {
    expect(redlineChecksOf(redline("QA-02", { action: "" }))[1]).toMatchObject({
      isComplete: false,
      isClosed: false,
    })
  })
})

describe("G-5.6, the seven gates", () => {
  it("passes with every drawing ready, with no file", () => {
    expect(run("G-5.6", ready)).toEqual({ found: "8 of 8" })
  })

  it("names what is not ready and not complete", () => {
    expect(run("G-5.6", sheet)).toEqual({
      found: "7 of 8",
      problem: "Not ready: DWG-07.",
    })
    expect(run("G-5.6", drawing("DWG-08", { revision: "" }, sheet))).toEqual({
      found: "6 of 8",
      problem: "Not complete: DWG-08. Not ready: DWG-07.",
    })
    expect(run("G-5.6", drawing("DWG-02", gates(0, 0, 7))).problem).toBe(
      "Not ready: DWG-02."
    )
  })

  it("names five at most", () => {
    const started = {
      ...ready,
      drawings: tableOf(ready, "drawings").map((row) => ({
        ...row,
        notes: "WIP",
      })),
    }

    expect(run("G-5.6", started).problem).toBe(
      "Not ready: DWG-01, DWG-02, DWG-03, DWG-04, DWG-05 and 3 more."
    )
  })

  it("says too few drawings first", () => {
    expect(run("G-5.6", without("drawings", "DWG-08"))).toEqual({
      found: "7 of 7",
      problem: "7 of 8 drawings.",
    })
    expect(run("G-5.6", undefined).problem).toBe("0 of 8 drawings.")
  })
})

describe("G-5.7, the redlines", () => {
  it("passes with every check closed", () => {
    expect(run("G-5.7", ready)).toEqual({ found: "6 of 6, 0 open" })
  })

  it("names what is not closed and not complete", () => {
    expect(run("G-5.7", sheet)).toEqual({
      found: "5 of 6, 1 open",
      problem: "Not closed: QA-05.",
    })
    expect(run("G-5.7", redline("QA-04", { finding: "" }, sheet))).toEqual({
      found: "4 of 6, 1 open",
      problem: "Not complete: QA-04. Not closed: QA-05.",
    })
  })

  it("names a focus area nobody checked", () => {
    expect(
      run("G-5.7", redline("QA-03", { focusArea: "4. Styling & Format" }))
        .problem
    ).toBe("Not checked: 3. Technical Notes.")
  })

  it("says too few checks first", () => {
    expect(run("G-5.7", without("redlines", "QA-02")).problem).toBe(
      "5 of 6 checks."
    )
    expect(run("G-5.7", undefined).problem).toMatch(
      /^0 of 6 checks\. Not checked: 1\. View Arrangements, /
    )
  })

  it("does not count a check of a drawing that was removed", () => {
    expect(run("G-5.7", without("drawings", "DWG-04")).problem).toBe(
      "Not complete: QA-01, QA-02, QA-04."
    )
  })
})

describe("what is wrong as it is typed", () => {
  const typed = (payload: JsonObject) =>
    typedProblems(EDDMS_QA, payload, eddmsQa)

  it("is nothing on the sheet, and on a screen nobody has written in", () => {
    expect(typed(sheet)).toEqual([])
    expect(
      typed({
        drawings: Array.from({ length: 8 }, () => gates(0, 7, 0)),
        redlines: Array.from({ length: 6 }, () => ({})),
      })
    ).toEqual([])
  })

  it("asks for at least 8 drawings and 6 checks", () => {
    expect(typed(without("drawings", "DWG-05"))).toContainEqual({
      field: "drawings",
      message: "Add at least 8 rows.",
    })
    expect(typed(without("redlines", "QA-06"))).toEqual([
      { field: "redlines", message: "Add at least 6 rows." },
    ])
  })

  it("keeps the pick of a renamed drawing, and refuses that of a removed one", () => {
    expect(typed(drawing("DWG-04", { title: "Shaft" }))).toEqual([])
    expect(typed(without("drawings", "DWG-04"))).toContainEqual({
      field: "redlines",
      row: 1,
      column: "sheets",
      message: "DWG-04 is not one of the options",
    })
  })
})

describe("for later phases", () => {
  it("the drawings and the log come from the saved answers alone", () => {
    expect(drawingsOf(sheet)[6]).toMatchObject({
      id: "DWG-07",
      revision: "A",
      gatesDone: 5,
      isReady: false,
      isComplete: true,
    })
    expect(redlineChecksOf(sheet)[2]).toMatchObject({
      id: "QA-03",
      sheets: ["DWG-02", "DWG-03", "DWG-08"],
      owners: ["DE"],
      isClosed: true,
    })
    expect(drawingsOf(undefined)).toEqual([])
    expect(redlineChecksOf(undefined)).toEqual([])
  })
})

describe("the definition", () => {
  it("asks for the canvas and not for a file, and offers no supervisor as owner", () => {
    const table = (key: string) => {
      const found = eddmsQa.fields.find((field) => field.key === key)

      return found?.type === "table" ? found : undefined
    }

    expect(table("drawings")).toMatchObject({
      startsWithRow: 8,
      leastRows: 8,
      confirmRemove: true,
    })
    expect(table("redlines")).toMatchObject({
      startsWithRow: 6,
      leastRows: 6,
      confirmRemove: true,
    })
    expect(
      table("drawings")!.columns.find(({ key }) => key === "file")!.required
    ).toBeFalsy()
    expect(
      table("redlines")!.columns.find(({ key }) => key === "owner")
    ).toMatchObject({ options: ["PL", "DE", "AN", "CA", "TE"] })
    expect(
      eddmsQa.fields.find(({ key }) => key === "generalAssembly")
    ).toMatchObject({ type: "drawing", required: true })
  })
})

describe("the end of the fifth phase", () => {
  it("has the five deliverables of the issue with their owners, and what each role signs for", () => {
    const { releases, signsFor } = gateOf("02E")

    expect(releases).toEqual([
      {
        id: "REL-01",
        deliverable: "Signed 2D Production Drawings (PDF)",
        owner: "CA",
      },
      {
        id: "REL-02",
        deliverable: "3D Assembly & Part STEP + Native Archive",
        owner: "CA",
      },
      {
        id: "REL-03",
        deliverable:
          "1:1 Laser / Sheet-Metal Flat-Pattern DXF Pack, or no part needs one",
        owner: "CA",
      },
      {
        id: "REL-04",
        deliverable: "P6.1 Costed Master BOM & P6.2 L0-L4 Assy Tree",
        owner: "PL",
      },
      {
        id: "REL-05",
        deliverable: "P4 V&V Sync Dossier & Superseded Draft Lock",
        owner: "AN",
      },
    ])
    expect(signsFor).toEqual({
      PL: "Parts list, assembly tree and release pack",
      DE: "Tolerances, hygiene notes and simulation changes",
      CA: "Seven gates, DXF and STEP files",
    })
  })
})
