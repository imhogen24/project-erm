// D9.1, QA Testing Checklist: before testing starts, the QA Officer checks
// the documents, drawings and test tools are ready, and signs.
export const QA_CHECKLIST = "D9.1"

export const PASS = "Pass"

export const FAIL = "Fail"

export const passOrFail = [PASS, FAIL]

export { NO, YES, yesNo } from "@/lib/routing-traveler"

// The sheet's five 2.0 items, each with where it is kept.
export const prepChecks = [
  {
    item: "Original Project Brief & Pr-Set",
    location: "Digital Vault / PDM",
  },
  {
    item: "Locked 2D Manufacturing Drawings",
    location: "Document Control System",
  },
  {
    item: "Dimensional Testing Tools (Calipers, Micrometers)",
    location: "QA Tool Crib",
  },
  {
    item: "Load Testing Equipment (Load Cells, Weights)",
    location: "Testing Bay",
  },
  {
    item: 'Red "DO NOT USE" NCR Tags',
    location: "QA Supply Desk",
  },
]
