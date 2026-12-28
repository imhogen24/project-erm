import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CLOSED,
  DONE,
  drawingGates,
  FAIL,
  NOT_APPLICABLE,
  PASS,
  PENDING_FIX,
  WIP,
} from "@/workbooks/02E/drawing-tables"

// The 8 drawings and 6 checks of P6.3 EDDMS 7-Gate & QA from the sheet 02E, used by
// the sample project (rdp-423.ts) and the tests of phase 02E.

const drawingId = (index: number) => `DWG-${String(index + 1).padStart(2, "0")}`

const checkId = (index: number) => `QA-${String(index + 1).padStart(2, "0")}`

type DrawingTuple = [title: string, sheetMetal: string]

// In sheet order. A welded or turned part has no sheet metal.
const drawingRows: DrawingTuple[] = [
  ["IGA-CP-000 General Assembly & Ballooned BOM (1-18)", NOT_APPLICABLE],
  ["IGA-CP-FRM-001 Base Frame Weldment & Feet", NOT_APPLICABLE],
  ["IGA-CP-FRM-002 Top Deck & Peeler Hopper (SS304)", DONE],
  ["IGA-CP-PLR-001/002 Peeling Drum & Ø25 g6 Shaft", NOT_APPLICABLE],
  ["IGA-CP-GRT-001/002 Grating Drum & Hub (H7/k6)", DONE],
  ["IGA-CP-FED-001 Pusher Chute & Spring Guide", DONE],
  ["IGA-CP-SAF-001 2.0 mm SS304 Guard (OPT-03 Sync)", DONE],
  ["IGA-CP-COL-001 Catch Tray & Motor Mount Plate", DONE],
]

// The guard, whose last two gates are still in work on the sheet.
const GUARD = 6

const allSheets = drawingRows.map((_, index) => drawingId(index)).join(", ")

const drawings: JsonObject[] = drawingRows.map(([title, sheetMetal]) => ({
  title,
  revision: "A",
  ...Object.fromEntries(drawingGates.map(({ key }) => [key, DONE])),
  sheetMetal,
}))

const redlines: JsonObject[] = [
  {
    focusArea: "1. View Arrangements",
    sheets: allSheets,
    item: "ISO 5456-2 views",
    finding: "Third-Angle projection symbols & section cuts verified",
    owner: "DE",
  },
  {
    focusArea: "2. Dimensional Accuracy",
    sheets: "DWG-04",
    item: "Peeler Shaft (Ø25 g6)",
    finding: "H7/g6 bearing seat, R1.5 keyway fillet & GD&T verified",
    owner: "DE",
  },
  {
    focusArea: "3. Technical Notes",
    sheets: "DWG-02, DWG-03, DWG-08",
    item: "Hygiene & Welds",
    finding: "Ra <=1.6 µm food-contact finish & continuous TIG notes",
    owner: "DE",
  },
  {
    focusArea: "4. Styling & Format",
    sheets: allSheets,
    item: "A3 Landscape",
    finding: "Line weights, centerlines & balloon numbering consistent",
    owner: "DE",
  },
  {
    focusArea: "2. Dimensional Accuracy",
    sheets: "DWG-07",
    item: "Belt/Drum Guard (OPT-03)",
    finding: "Update flat-pattern callout to 2.0 mm SS304 + 3rd mount boss",
    owner: "CA",
  },
  {
    focusArea: "5. Title Block & BOM",
    sheets: "DWG-01",
    item: "Against P6.1 Master BOM",
    finding: "18 BOM lines, Rev A & part numbers match P6.1 100%",
    owner: "CA",
  },
].map((row) => ({ ...row, result: PASS, status: CLOSED, action: "None" }))

// The check of the guard, which failed on the sheet.
const GUARD_CHECK = 4

const withRow = (
  rows: readonly JsonObject[],
  at: number,
  cells: JsonObject
): JsonObject[] =>
  rows.map((row, index) => (index === at ? { ...row, ...cells } : row))

// P6.3 with every drawing ready and every redline closed, ready to pass to
// saveScreen (the server gives kept IDs), without its drawing.
export const sampleDrawingQaReady: JsonObject = { drawings, redlines }

// The same as on the sheet, with the guard in work and its redline open.
export const sampleDrawingQa: JsonObject = {
  drawings: withRow(drawings, GUARD, { dimensions: WIP, notes: WIP }),
  redlines: withRow(redlines, GUARD_CHECK, {
    result: FAIL,
    status: PENDING_FIX,
    action: "Re-issue Dims & Notes",
  }),
}

// One of the two with its kept IDs filled in, for pure tests.
export const drawingQaSaved = (
  payload: JsonObject,
  canvas: JsonObject
): JsonObject => ({
  drawings: tableOf(payload, "drawings").map((row, index) => ({
    ...row,
    id: drawingId(index),
  })),
  lastDrawing: drawings.length,
  redlines: tableOf(payload, "redlines").map((row, index) => ({
    ...row,
    id: checkId(index),
  })),
  lastCheck: redlines.length,
  generalAssembly: canvas,
})
