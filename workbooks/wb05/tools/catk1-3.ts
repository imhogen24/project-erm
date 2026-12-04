import { defineTool } from "@/server/tools/define-tool"

const references = "Reference documents"

// CATK1.2's life phase table, which CATK1.3's rows start from, its Source
// lists and every row of which a requirement must come from.
const lifePhases = {
  tool: "CATK1.2",
  field: "lifePhaseAnalysis",
  column: "lifePhase",
}

// A column the LE writes, filled before CATK1.3 can be submitted.
function typed(key: string, label: string) {
  return { key, label, type: "text", required: true } as const
}

// A read-only table shown exactly as the sheet writes it.
function sheetTable(
  key: string,
  label: string,
  columns: [string, string][],
  rows: string[][],
  beside = false
) {
  return {
    key,
    label,
    type: "table",
    readOnly: true,
    ...(beside && { beside }),
    fixedRows: rows.map((row) =>
      Object.fromEntries(
        columns.map(([column], index) => [column, row[index]!])
      )
    ),
    columns: columns.map(([column, columnLabel]) => ({
      key: column,
      label: columnLabel,
      type: "text" as const,
    })),
  } as const
}

// The requirements by life phase, the third tool of Workbook 5, on Tier 1
// only, opened once CATK1.2 locks. The table starts on one row per life
// phase on CATK1.2, numbered LP-001 onwards; the LE writes at least one
// requirement for each phase, adding rows as needed, and submits once every
// cell is filled and every CATK1.2 phase is the source of a row. The HE
// approves it, which locks it, or sends it back.
export const catk13 = defineTool({
  id: "CATK1.3",
  name: "Requirements by Life Phase",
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
      key: "requirements",
      label: "LIFE PHASE REQUIREMENTS TABLE",
      type: "table",
      required: true,
      covers: {
        column: "source",
        allOf: lifePhases,
        message: "Every life phase on CATK1.2 needs a requirement",
      },
      columns: [
        {
          key: "requirementId",
          label: "Requirement ID",
          type: "text",
          numbered: { prefix: "LP-", digits: 3 },
        },
        typed("lifePhase", "Life Phase"),
        {
          key: "statement",
          label: "Requirement Statement",
          type: "longText",
          required: true,
        },
        {
          key: "requirementType",
          label: "Requirement Type",
          type: "select",
          required: true,
          options: ["Functional", "Non-Functional", "Constraint", "Safety"],
        },
        {
          key: "priority",
          label: "Priority (F/S/W)",
          type: "select",
          required: true,
          options: ["F", "S", "W"],
        },
        {
          key: "source",
          label: "Source (CATK1.2 Ref)",
          type: "select",
          required: true,
          options: [],
          optionsFrom: lifePhases,
        },
        typed("rationale", "Rationale/Justification"),
        typed("acceptanceCriteria", "Acceptance Criteria"),
      ],
    },
    sheetTable(
      "writingGuide",
      "REQUIREMENT WRITING GUIDE",
      [
        ["goodRequirement", "Good Requirement"],
        ["example", "Example"],
      ],
      [
        [
          "Clear & Specific",
          "System shall be operable by one person without external assistance",
        ],
        [
          "Measurable",
          "System shall withstand load of 50kg without deformation",
        ],
        ["Testable", "System shall be assembled within 10 minutes"],
      ]
    ),
    sheetTable(
      "typeGuide",
      "REQUIREMENT TYPE GUIDE",
      [
        ["type", "Type"],
        ["description", "Description"],
      ],
      [
        ["Functional", "What the system must do"],
        ["Non-Functional", "Performance or quality attributes"],
        ["Constraint", "Limitations (cost, time, materials)"],
      ],
      true
    ),
    sheetTable(
      "controlCheckpoints",
      "CONTROL CHECKPOINTS",
      [
        ["controlPoint", "Control Point"],
        ["requirement", "Requirement"],
        ["responsible", "Responsible"],
      ],
      [
        ["Completeness", "All life phases must have requirements", "Engineer"],
        ["Clarity", "Requirements must be well written", "Reviewer"],
        [
          "Traceability",
          "Must link to CATK1.2 observations",
          "Data/Design Lead",
        ],
        ["Approval", "Must be approved before CATK1.4", "Program Lead"],
      ]
    ),
  ],
})
