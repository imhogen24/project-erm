// What the sheet of 02C fixes, and what its screens, their rules and its checks share.
// Data only, so a client file can too.

export const VERIFIED = "Verified"

export const PENDING = "Pending"

export const WIP = "WIP"

export const PASS = "Pass"

export const FAIL = "Fail"

// What a cell the app works out says while there is nothing to say.
export const NOTHING = "-"

// The fewest rows of each table.
export const LEAST = {
  requirements: 12,
  loads: 6,
  groups: 8,
  calculations: 8,
} as const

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
