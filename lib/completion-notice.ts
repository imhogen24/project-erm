// D8.6, Fabrication Completion Notice: the Workshop Supervisor closes
// fabrication once every batch is signed off and cleared, the QA Officer
// and the Lead Engineer sign, and the machine goes to testing.
export const COMPLETION_NOTICE = "D8.6"

export const PENDING = "Pending"

export const DONE = "Done"

export const pendingOrDone = [PENDING, DONE]

export { NO, YES, yesNo } from "@/lib/routing-traveler"

// The sheet's 2.0 rows the Supervisor answers, the travelers first, which
// the app checks against the project's D8.4 records.
export const supervisorChecks = [
  {
    task: "Are all D8.4 Fabrication Travelers signed off and collected?",
    assignee: "Supervisor",
  },
  {
    task: "Is the physical machine clean?",
    assignee: "Supervisor",
  },
  {
    task: "Have all unused raw materials been returned to the D7 Inventory Ledger?",
    assignee: "Supervisor",
  },
]

// The sheet's 2.0 row the QA Officer answers, which the app checks against
// the project's D8.5 records.
export const qaChecks = [
  {
    task: "Have all D8.5 In-Process QC rework items been fully resolved?",
    assignee: "QA Officer",
  },
]

// The row of the Supervisor's table that says every traveler is signed off.
export const TRAVELERS_ROW = 0
