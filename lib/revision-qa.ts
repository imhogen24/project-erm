// D6.9, Revision QA Sign-off: once a round's D6.8 locks, the Lead Draftsman
// checks the revised package against four fixed points. A Fail sends D6.8
// back to the AE; all Pass goes to the Head of Engineering, who signs.
export const REVISION_QA = "D6.9"

export const PASS = "Pass"

export const FAIL = "Fail"

export const passOrFail = [PASS, FAIL]

export const YES = "Yes"

export const NO = "No"

export const yesNo = [YES, NO]

// The sheet's four checks of 2.0, which stay on every check.
export const revisionChecks = [
  {
    point:
      "Do the updated CAD files explicitly match the exact requests from D6.7?",
  },
  {
    point:
      "Did the revisions introduce any new dimensional clashes or interferences?",
  },
  {
    point:
      "Is the updated Bill of Materials (BOM) accurate and synced with the new CAD?",
  },
  {
    point: "Are manufacturing drawings fully dimensioned with standard GD&T?",
  },
]
