import { defineTool } from "@/server/tools/define-tool"

const overview = "PROJECT OVERVIEW"

const references = "Reference documents"

const projectPeople = { from: "project" } as const

// A select of people has no options of its own.
const peopleOnly: string[] = []

// A select of the project's people: everyone holding a role on it.
function person(key: string, label: string, required = false) {
  return {
    key,
    label,
    type: "select",
    options: peopleOnly,
    optionsFromPeople: projectPeople,
    ...(required && { required }),
  } as const
}

function text(key: string, label: string, required = false) {
  return { key, label, type: "text", ...(required && { required }) } as const
}

function longText(key: string, label: string, required = false) {
  return {
    key,
    label,
    type: "longText",
    ...(required && { required }),
  } as const
}

function date(key: string, label: string, required = false) {
  return { key, label, type: "date", ...(required && { required }) } as const
}

// The five design phases, CATK1 to CATK5, as the sheet names them. The
// phase plan holds exactly these rows.
export const designPhases = [
  "CATK1 (Problem Definition)",
  "CATK2 (Concept Development)",
  "CATK3 (Design & CAD)",
  "CATK4 (Manufacturing Prep)",
  "CATK5 (Validation & Output)",
]

export const linkedTools = ["CATK1", "CATK2", "CATK3", "CATK4", "CATK5"]

export const gates = ["G1", "G2", "G3", "G4", "G5"]

// Each linked tool's phase, and each gate's: G1 closes CATK1, G5 CATK5.
const phaseOfTool = Object.fromEntries(
  linkedTools.map((tool, index) => [tool, designPhases[index]!])
)

const phaseOfGate = Object.fromEntries(
  gates.map((gate, index) => [gate, designPhases[index]!])
)

// The six milestones the table starts on, each with its gate.
export const milestones: [string, string][] = [
  ["Design Brief Approved", "G1"],
  ["Requirements Approved", "G1"],
  ["Concept Approved", "G2"],
  ["CAD Approved", "G3"],
  ["Integration Approved", "G4"],
  ["Final Validation", "G5"],
]

export const resourceTypes = [
  "Human Resources",
  "Tools & Software",
  "Materials",
  "Budget",
]

export const metrics = [
  "Time (Days)",
  "Task Completion Rate (%)",
  "Rework Count",
  "Quality Score",
]

export const meetingTypes = [
  "Project Review",
  "Technical Review",
  "Gate Review",
]

export const controlPoints: [string, string][] = [
  ["Alignment", "Must align with Design specifications"],
  ["Strategy Link", "Must reflect P2 strategy decisions"],
  ["Completeness", "All phases and tasks must be defined"],
  ["Feasibility", "Time and cost must be realistic"],
  ["Approval", "Must be approved before Design Execution"],
]

const progress = ["Pending", "In Progress", "Completed"]

const levels = ["Low", "Medium", "High"]

// The design execution plan, the seventh tool of Workbook 5, on Tier 1
// only, opened once CATK1.6 locks. The LE plans the design phases with
// their dates and owners, the tasks, each starting on its linked phase's
// dates, the milestones, each due when its gate's phase ends, the
// resources, risks, performance targets, meetings and changes, and who is
// responsible for each control checkpoint, then submits. The HE approves
// it, which locks it, or sends it back.
export const catk17 = defineTool({
  id: "CATK1.7",
  name: "Design Execution Plan",
  workbook: "wb05",
  tier: 1,
  fields: [
    {
      ...longText("projectObjective", "Project Objective", true),
      section: overview,
    },
    {
      ...longText("scopeDefinition", "Scope Definition", true),
      section: overview,
    },
    {
      ...longText("keyDeliverables", "Key Deliverables", true),
      section: overview,
    },
    {
      ...longText("successCriteria", "Success Criteria", true),
      section: overview,
    },
    {
      key: "phasePlan",
      label: "PROJECT PHASE PLAN",
      type: "table",
      required: true,
      prefilledRows: designPhases,
      columns: [
        text("phase", "Phase"),
        longText("description", "Description"),
        date("startDate", "Start Date", true),
        { ...date("endDate", "End Date", true), notBefore: "startDate" },
        {
          key: "durationDays",
          label: "Duration (Days)",
          type: "number",
          systemFilled: true,
          computed: { daysFrom: "startDate", to: "endDate" },
        },
        person("owner", "Owner", true),
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Not Started", "In Progress", "Completed"],
        },
      ],
    },
    {
      key: "tasks",
      label: "TASK BREAKDOWN STRUCTURE",
      type: "table",
      required: true,
      startsWithRow: 5,
      columns: [
        { ...text("tid", "TID"), numbered: true },
        text("taskName", "Task Name", true),
        {
          key: "linkedTool",
          label: "Linked Tool (CATK)",
          type: "select",
          required: true,
          options: linkedTools,
        },
        longText("description", "Description"),
        {
          ...date("startDate", "Start Date", true),
          followsRowOf: {
            table: "phasePlan",
            by: "linkedTool",
            match: "phase",
            column: "startDate",
            map: phaseOfTool,
          },
        },
        {
          ...date("endDate", "End Date", true),
          notBefore: "startDate",
          followsRowOf: {
            table: "phasePlan",
            by: "linkedTool",
            match: "phase",
            column: "endDate",
            map: phaseOfTool,
          },
        },
        person("owner", "Owner", true),
        {
          key: "dependency",
          label: "Dependency",
          type: "select",
          options: ["None"],
          optionsFromRows: { prefix: "Task " },
        },
        { key: "status", label: "Status", type: "select", options: progress },
      ],
    },
    {
      key: "milestones",
      label: "MILESTONES & GATES",
      type: "table",
      fixedRows: milestones.map(([milestone, linkedGate]) => ({
        milestone,
        linkedGate,
      })),
      columns: [
        text("milestone", "Milestone"),
        {
          key: "linkedGate",
          label: "Linked Gate (G1–G5)",
          type: "select",
          options: gates,
        },
        longText("deliverable", "Deliverable"),
        {
          ...date("dueDate", "Due Date"),
          followsRowOf: {
            table: "phasePlan",
            by: "linkedGate",
            match: "phase",
            column: "endDate",
            map: phaseOfGate,
          },
        },
        {
          key: "approvalRequired",
          label: "Approval Required (Yes/No)",
          type: "select",
          options: ["Yes", "No"],
        },
        person("approver", "Approver"),
        { key: "status", label: "Status", type: "select", options: progress },
      ],
    },
    {
      key: "resources",
      label: "RESOURCE PLAN",
      type: "table",
      fixedRows: resourceTypes.map((resourceType) => ({ resourceType })),
      columns: [
        text("resourceType", "Resource Type"),
        longText("description", "Description"),
        person("assignedTo", "Assigned To"),
        text("availability", "Availability"),
        text("remarks", "Remarks"),
      ],
    },
    {
      key: "risks",
      label: "RISK MANAGEMENT",
      type: "table",
      startsWithRow: true,
      columns: [
        text("risk", "Risk"),
        {
          key: "likelihood",
          label: "Likelihood (Low/Med/High)",
          type: "select",
          options: levels,
        },
        { key: "impact", label: "Impact", type: "select", options: levels },
        text("mitigation", "Mitigation Strategy"),
        person("owner", "Owner"),
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Open", "Mitigated", "Closed"],
        },
      ],
    },
    {
      key: "performance",
      label: "PERFORMANCE TRACKING",
      type: "table",
      fixedRows: metrics.map((metric) => ({ metric })),
      columns: [
        text("metric", "Metric"),
        text("target", "Target"),
        text("actual", "Actual"),
        {
          key: "variance",
          label: "Variance",
          type: "text",
          systemFilled: true,
          computed: { difference: "target", less: "actual" },
        },
        text("remarks", "Remarks"),
      ],
    },
    {
      key: "communication",
      label: "COMMUNICATION PLAN",
      type: "table",
      fixedRows: meetingTypes.map((meetingType) => ({ meetingType })),
      columns: [
        text("meetingType", "Meeting Type"),
        {
          ...text("frequency", "Frequency"),
          placeholders: meetingTypes.map(() => "E.g. Weekly"),
        },
        text("participants", "Participants"),
        text("purpose", "Purpose"),
      ],
    },
    {
      key: "changes",
      label: "CHANGE MANAGEMENT",
      type: "table",
      columns: [
        date("date", "Date"),
        text("changeDescription", "Change Description"),
        text("reason", "Reason"),
        text("impact", "Impact"),
        person("approvedBy", "Approved By"),
      ],
    },
    {
      key: "controlCheckpoints",
      label: "CONTROL CHECKPOINTS",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: controlPoints.map(([controlPoint, requirement]) => ({
        controlPoint,
        requirement,
      })),
      columns: [
        text("controlPoint", "Control Point"),
        text("requirement", "Requirement"),
        person("responsible", "Responsible", true),
      ],
    },
    {
      key: "needsAssessment",
      label: "D1.8 Needs Assessment Notes",
      type: "pdfPreview",
      source: { tool: "D1.8" },
      section: references,
    },
    {
      key: "draftScope",
      label: "D1.13 Draft Scope of Work",
      type: "pdfPreview",
      source: { tool: "D1.13" },
      section: references,
    },
    {
      key: "projectBrief",
      label: "D1.15 Project Brief & Draft Budget",
      type: "pdfPreview",
      source: { tool: "D1.15" },
      section: references,
    },
  ],
})
