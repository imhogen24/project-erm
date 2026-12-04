import { defineTool } from "@/server/tools/define-tool"

const references = "Reference documents"

// The ten phases of the product's life both tables start on, as the sheet
// names them. The LE adds any more after them.
export const lifePhases = [
  "Planning & Design",
  "Material Sourcing",
  "Manufacturing/Fabrication",
  "Assembly",
  "Transportation",
  "Installation",
  "Operation/Use",
  "Maintenance/Repair",
  "Failure Mode",
  "Disposal/End-of-Life",
]

const lifePhase = {
  key: "lifePhase",
  label: "Life Phase",
  type: "text",
  required: true,
} as const

// A column the LE types in, filled before CATK1.2 can be submitted.
function typed(key: string, label: string) {
  return { key, label, type: "text", required: true } as const
}

// The life phase analysis, the second tool of Workbook 5, on Tier 1 only,
// opened once CATK1.1 locks. The LE fills in both tables, each starting on
// the ten life phases, which stay, with any phases the LE adds after them,
// and submits once every cell but Notes is filled. The HE approves it, which
// locks it, or sends it back.
export const catk12 = defineTool({
  id: "CATK1.2",
  name: "Life Phase Analysis",
  workbook: "wb05",
  tier: 1,
  fields: [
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
      key: "lifePhaseAnalysis",
      label: "LIFE PHASE ANALYSIS TABLE",
      type: "table",
      required: true,
      lockedRows: lifePhases,
      columns: [
        lifePhase,
        typed("activityDescription", "Activity Description"),
        typed("systemInteraction", "System Interaction"),
        typed("conditions", "Conditions (Operating/External)"),
        typed("inputs", "Inputs"),
        typed("outputs", "Outputs"),
        typed("risks", "Risks/Issues Observed"),
        { key: "notes", label: "Notes", type: "text" },
      ],
    },
    {
      key: "interactionAnalysis",
      label: "INTERACTION ANALYSIS",
      type: "table",
      required: true,
      lockedRows: lifePhases,
      columns: [
        lifePhase,
        typed("humanInteraction", "Human System Interaction"),
        typed("technicalInteraction", "Technical System Interaction"),
        typed("environmentalInteraction", "Environmental Interaction"),
        typed("informationFlow", "Information Flow"),
        typed("managementInteraction", "Management Interaction"),
      ],
    },
    {
      key: "controlCheckpoints",
      label: "CONTROL CHECKPOINTS",
      type: "table",
      readOnly: true,
      fixedRows: [
        ["Completeness", "All life phases must be filled", "Engineer/Designer"],
        ["Clarity", "Activities must be clearly described", "Reviewer"],
        [
          "Depth",
          "Interactions and risks must be identified",
          "Technical Lead",
        ],
        ["Approval", "Must be reviewed before CATK1.3", "Program Lead"],
      ].map(([controlPoint, requirement, responsible]) => ({
        controlPoint: controlPoint!,
        requirement: requirement!,
        responsible: responsible!,
      })),
      columns: [
        { key: "controlPoint", label: "Control Point", type: "text" },
        { key: "requirement", label: "Requirement", type: "text" },
        { key: "responsible", label: "Responsible", type: "text" },
      ],
    },
  ],
})
