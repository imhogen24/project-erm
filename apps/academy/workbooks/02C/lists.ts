// What the sheet of 02C fixes, and what its screens, their rules and its checks share.
// Data only, so a client file can too.

export const VERIFIED = "Verified"

export const PENDING = "Pending"

export const WIP = "WIP"

export const PASS = "Pass"

export const FAIL = "Fail"

export const LOCKED = "Locked"

export const OPEN = "Open"

export const CLEAN = "Clean"

export const YES = "Yes"

export const NO = "No"

export const NOT_MET = "Not met"

// What a cell the app works out says while there is nothing to say.
export const NOTHING = "-"

// The fewest rows of each table.
export const LEAST = {
  requirements: 12,
  loads: 6,
  groups: 8,
  calculations: 8,
  zones: 6,
  parts: 10,
  cad: 6,
} as const

// The three fixed dimensions of overall machine size on Prelim Layout.
export const DIMENSIONS = [
  { dimension: "Length", zoneKey: "length", word: "length" },
  { dimension: "Width", zoneKey: "width", word: "width" },
  { dimension: "Height", zoneKey: "height", word: "height" },
] as const

// The five fixed DFMA and specification checks on CAD Clash & DFMA.
export const DFMA_ROWS = [
  {
    id: "DFM-01",
    criterion: "Part Count Consolidation",
    unit: "Parts",
  },
  {
    id: "DFM-02",
    criterion: "Fastener Standardization",
    unit: "Sizes",
  },
  {
    id: "DFM-03",
    criterion: "Maintenance Time",
    unit: "Minutes",
  },
  {
    id: "DFM-04",
    criterion: "Total Dry Machine Mass",
    unit: "kg",
  },
  {
    id: "DFM-05",
    criterion: "Guard Interlock & Edges",
    target: "100",
    unit: "% Done",
  },
] as const

export type DfmaId = (typeof DFMA_ROWS)[number]["id"]

export const COMPLETE = "Complete"

// When a requirement is complete, as on Master Design Spec: every cell is filled in, and
// none says TBD or the like.
export const completeRule = {
  rowFilled: [
    "group",
    "statement",
    "links",
    "propertyClass",
    "tolerance",
    "priority",
    "method",
  ],
  noStandIns: true as const,
  says: COMPLETE,
  otherwise: "TBD or gap",
}
