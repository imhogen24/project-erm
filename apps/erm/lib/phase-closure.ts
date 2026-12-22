// D6.11, Project Phase Closure Notice: the PM closes Workbook 6 and hands
// the project to fabrication, once the client accepted a round's D6.10.
export const PHASE_CLOSURE = "D6.11"

export const PENDING = "Pending"

export const DONE = "Done"

export const taskStatuses = [PENDING, DONE]

export const YES = "Yes"

export const yesNo = [YES, "No"]

// 2.0's three closing tasks and who does each, as the sheet has them.
export const closingTasks = [
  {
    task: 'Have all native CAD files been locked to "Read-Only" to prevent accidental edits?',
    assignee: "Lead Engineer",
  },
  {
    task: "Has the final Bill of Materials (BOM) been exported for Procurement?",
    assignee: "Project Manager",
  },
  {
    task: "Has Finance been notified to issue the next milestone invoice (if applicable)?",
    assignee: "Project Manager",
  },
]
