import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { ASSY_TREE, EDDMS_QA, MASTER_BOM } from "@/lib/tool-id"
import { sampleDrawingQaReady } from "@/samples/drawings"
import { YES } from "@/workbooks/02E/lists"

// The 18 parts of P6.1 Master BOM, the 15 nodes of P6.2 Assy Tree (L0-L4), and
// the 3 hotspots of P4.3 FEA Results & Opt from the sheets 02D and 02E. Used by
// the sample project (rdp-423.ts), the public website's sample report, and the
// tests of phase 02E.

type PartTuple = [
  partNumber: string,
  name: string,
  subAssembly: string,
  level: "L1" | "L2" | "L3" | "L4",
  quantity: number,
  makeBuy: "Make" | "Buy",
  material: string,
  unitMass: number,
  unitCost: number,
]

const masterBomRows: PartTuple[] = [
  [
    "IGA-CP-FRM-001",
    "Base Frame Weldment (40x40x3 SHS)",
    "Frame Assy",
    "L2",
    1,
    "Make",
    "S235JR Mild Steel",
    13.8,
    390,
  ],
  [
    "IGA-CP-FRM-002",
    "Hygienic Top Deck & Peeler Hopper",
    "Frame Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    5.8,
    360,
  ],
  [
    "IGA-CP-PLR-001",
    "Abrasive Peeling Drum (Ø280x400 mm)",
    "Peeler Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    4.6,
    310,
  ],
  [
    "IGA-CP-PLR-002",
    "Peeler Drive Shaft (Ø25 g6, R1.5 Keyway)",
    "Peeler Assy",
    "L2",
    1,
    "Make",
    "AISI 316L SS",
    2,
    195,
  ],
  [
    "COTS-UCP205",
    "Pillow Block Bearing Unit (UCP205)",
    "Peeler Assy",
    "L2",
    4,
    "Buy",
    "Cast Iron / Steel",
    0.85,
    85,
  ],
  [
    "IGA-CP-GRT-001",
    "Perforated Grating Drum (Ø220 mm)",
    "Grater Assy",
    "L2",
    1,
    "Make",
    "AISI 420 SS",
    2.4,
    280,
  ],
  [
    "IGA-CP-GRT-002",
    "Grater Shaft & Hub Flange (H7/k6)",
    "Grater Assy",
    "L2",
    1,
    "Make",
    "AISI 316L SS",
    1.7,
    185,
  ],
  [
    "IGA-CP-FED-001",
    "Pusher Chute & Spring Guide",
    "Feed Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    2.6,
    190,
  ],
  [
    "COTS-MTR-1KW",
    "Electric Motor (1.0 kW, 1400 rpm, 1-ph)",
    "Drive Assy",
    "L2",
    1,
    "Buy",
    "COTS Assembly",
    9.8,
    760,
  ],
  [
    "IGA-CP-DRV-001",
    "Slotted Motor Mount Plate (5 mm + Ribs)",
    "Drive Assy",
    "L2",
    1,
    "Make",
    "S235JR Mild Steel",
    1.9,
    95,
  ],
  [
    "COTS-VBLT-A38",
    "V-Belt & Pulley Transmission Set",
    "Drive Assy",
    "L2",
    1,
    "Buy",
    "Cast Iron / Rubber",
    1.6,
    145,
  ],
  [
    "IGA-CP-SAF-001",
    "2.0 mm SS304 Belt & Drum Guard (OPT-03)",
    "Safety Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    1.85,
    165,
  ],
  [
    "IGA-CP-SAF-002",
    "Interlock Hopper Lid & Latch",
    "Safety Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    1.2,
    115,
  ],
  [
    "COTS-SW-IP54",
    "IP54 E-Stop & DOL Starter Enclosure",
    "Electrical Assy",
    "L2",
    1,
    "Buy",
    "Polycarb / Steel",
    1.1,
    155,
  ],
  [
    "COTS-CBL-3G25",
    "3G2.5 Power Cord & Gland Kit",
    "Electrical Assy",
    "L2",
    1,
    "Buy",
    "Copper / PVC",
    0.6,
    70,
  ],
  [
    "IGA-CP-COL-001",
    "Removable Pulp & Starch Catch Tray",
    "Collection Assy",
    "L2",
    1,
    "Make",
    "AISI 304 SS",
    1.75,
    160,
  ],
  [
    "COTS-FT-RUB4",
    "Anti-Vibration Leveling Feet (M10)",
    "Frame Assy",
    "L2",
    4,
    "Buy",
    "Rubber / Steel",
    0.15,
    20,
  ],
  [
    "COTS-FST-A2",
    "A2-70 Stainless Fastener Kit (M8/M10)",
    "Standard HW",
    "L2",
    1,
    "Buy",
    "A2-70 SS",
    0.9,
    130,
  ],
]

const bomId = (index: number) => `BOM-${String(index + 1).padStart(2, "0")}`

const nodeId = (index: number) => `ND-${String(index + 1).padStart(2, "0")}`

const rawParts: JsonObject[] = masterBomRows.map(
  ([
    partNumber,
    name,
    subAssembly,
    level,
    quantity,
    makeBuy,
    material,
    unitMass,
    unitCost,
  ]) => ({
    partNumber,
    name,
    subAssembly,
    level,
    quantity,
    makeBuy,
    material,
    unitMass,
    unitCost,
  })
)

const rawChanges: JsonObject[] = [
  { hotspot: "OPT-01", partsChanged: "BOM-04", inPartsList: YES },
  { hotspot: "OPT-02", partsChanged: "BOM-10", inPartsList: YES },
  { hotspot: "OPT-03", partsChanged: "BOM-12", inPartsList: YES },
]

// The hotspots of 02D-P4.3 as saved (with kept IDs), inherited by 02E-P6.1.
export const sampleHotspots: JsonObject[] = [
  {
    id: "OPT-01",
    loadCase: "SIM-01",
    hotspot: "Drum shaft keyway",
    change:
      "Increased keyway shoulder fillet from R0.5 to R1.5 mm (Kt reduced)",
    factorBefore: 2.15,
    owner: "DE, AN",
    status: "Closed — Pass",
  },
  {
    id: "OPT-02",
    loadCase: "SIM-06",
    hotspot: "Motor mount plate",
    change: "Added 2x 5 mm triangular gusset ribs beneath motor flange",
    factorBefore: 3.1,
    owner: "DE, AN",
    status: "Closed — Pass",
  },
  {
    id: "OPT-03",
    loadCase: "SIM-05",
    hotspot: "Drum guard, 24.2 Hz",
    change: "Thickened SS304 hood 1.5 -> 2.0 mm & added 3rd mount tab (>45 Hz)",
    factorBefore: 1.65,
    owner: "DE, AN",
    status: "Closed — Pass",
  },
]

// P6.1 Master BOM ready to pass to saveScreen (the server gives kept IDs).
export const sampleMasterBom: JsonObject = {
  parts: rawParts,
  changes: rawChanges,
}

// The same, with kept IDs and inherited hotspots filled in, for pure tests.
export const sampleMasterBomSaved: JsonObject = {
  hotspots: sampleHotspots,
  parts: rawParts.map((row, index) => ({ ...row, id: bomId(index) })),
  lastPart: rawParts.length,
  changes: rawChanges,
}

// Kept under the earlier export name for the public website's sample report.
export const sampleParts: JsonObject = sampleMasterBom

type NodeTuple = [
  parent: string,
  partNumber: string,
  description: string,
  parts: string,
]

// The 15 nodes of P6.2 Assy Tree (L0-L4) in sheet order, renumbered ND-01..ND-15.
const treeRows: NodeTuple[] = [
  [
    "-",
    "IGA-CP-000",
    "Automated Cassava Peeler & Grater Prototype (Top Assembly)",
    "",
  ],
  [
    "ND-01",
    "SUB-FRM-100",
    "Base Frame, Top Deck & Leveling Feet Sub-Assembly",
    "",
  ],
  [
    "ND-02",
    "IGA-CP-FRM-001/002",
    "40x40x3 SHS Weldment + AISI 304 Hopper + 4x M10 Feet",
    "BOM-01, BOM-02, BOM-17",
  ],
  [
    "ND-01",
    "SUB-PLR-200",
    "Abrasive Peeling Drum, Shaft & Bearings Sub-Assembly",
    "",
  ],
  [
    "ND-04",
    "IGA-CP-PLR-001/002",
    "Ø280x400 mm Drum + Ø25 g6 Shaft + 2x UCP205 Bearings",
    "BOM-03, BOM-04, BOM-05",
  ],
  ["ND-01", "SUB-GRT-300", "Perforated Grating Drum & Hub Sub-Assembly", ""],
  [
    "ND-06",
    "IGA-CP-GRT-001/002",
    "Ø220 mm AISI 420 Grater Drum + Shaft + 2x UCP205",
    "BOM-05, BOM-06, BOM-07",
  ],
  ["ND-01", "SUB-FED-400", "Pusher Chute & Spring Feed Guide Sub-Assembly", ""],
  [
    "ND-08",
    "IGA-CP-FED-001",
    "AISI 304 Pusher Chute & Spring Return Guide",
    "BOM-08",
  ],
  [
    "ND-01",
    "SUB-DRV-500",
    "Electric Motor, Slotted Mount & V-Belt Drive Sub-Assembly",
    "",
  ],
  [
    "ND-10",
    "COTS-MTR-1KW/VBLT",
    "1.0 kW Motor + Ribbed Mount Plate + A38 V-Belt Set",
    "BOM-09, BOM-10, BOM-11",
  ],
  [
    "ND-01",
    "SUB-SAF-600",
    "2.0 mm SS304 Belt/Drum Guard (OPT-03) & Hopper Interlock",
    "",
  ],
  [
    "ND-12",
    "IGA-CP-SAF-001/002",
    "OPT-03 2.0 mm SS304 Guard + Interlock Lid & Latch",
    "BOM-12, BOM-13",
  ],
  [
    "ND-01",
    "SUB-COL-700",
    "IP54 Electrical Enclosure, Catch Tray & Fastener Kit",
    "",
  ],
  [
    "ND-14",
    "COTS-SW-IP54/COL",
    "IP54 E-Stop/DOL Box + 3G2.5 Cord + Catch Tray + A2-70 Kit",
    "BOM-14, BOM-15, BOM-16, BOM-18",
  ],
]

const rawNodes: JsonObject[] = treeRows.map(
  ([parent, partNumber, description, parts]) => {
    const row: JsonObject = {
      parent,
      partNumber,
      description,
      quantity: 1,
      synced: YES,
      locked: YES,
    }

    return parts === "" ? row : { ...row, parts }
  }
)

// P6.2 Assy Tree (L0-L4) ready to pass to saveScreen (without its drawing).
export const sampleAssyTree: JsonObject = {
  nodes: rawNodes,
}

// A minimal drawing value for tests that submit 02E without uploading a file.
export const samplePartsDrawing: JsonObject = {
  scene: "file:00000000-0000-4000-8000-000000000001",
  image: "file:00000000-0000-4000-8000-000000000002",
}

// The same tree, with kept IDs and a drawing filled in, for pure tests.
export const sampleAssyTreeSaved: JsonObject = {
  nodes: rawNodes.map((row, index) => ({ ...row, id: nodeId(index) })),
  lastNode: rawNodes.length,
  explodedView: samplePartsDrawing,
}

// Minimal 02D-P4.3 record payload holding the hotspots that 02E-P6.1 inherits.
export const sampleFeaHotspotsPayload: JsonObject = {
  hotspots: sampleHotspots,
  lastHotspot: sampleHotspots.length,
}

// Sets or clears Quote or Data Sheet on the first part of a Master BOM payload.
export function partWithDocument(
  payload: JsonObject,
  document: string
): JsonObject {
  const [first = {}, ...others] = tableOf(payload, "parts")
  const row: JsonObject = { ...first, document }

  if (document === "") {
    delete row.document
  }

  return { ...payload, parts: [row, ...others] }
}

// Complete set of answers for phase 02E, used by testing.ts and e2e helpers, with
// every drawing ready and every redline closed.
export function samplePartsPhase({
  bom = sampleMasterBom,
  tree = { ...sampleAssyTree, explodedView: samplePartsDrawing },
  qa = { ...sampleDrawingQaReady, generalAssembly: samplePartsDrawing },
}: {
  bom?: JsonObject
  tree?: JsonObject
  qa?: JsonObject
} = {}): readonly (readonly [string, JsonObject])[] {
  return [
    [MASTER_BOM, bom],
    [ASSY_TREE, tree],
    [EDDMS_QA, qa],
  ]
}
