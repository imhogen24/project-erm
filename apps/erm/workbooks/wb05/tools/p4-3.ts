import { defineTool } from "@imhogen/engine/tools/define-tool"

// The ten evaluation criteria, as the sheet writes them, its spelling fixed.
export const criteria = [
  "Are the material properties, modulus of elasticity and the maximum allowable yield stress the correct material properties to be considering?",
  "Are the safe operating latitude and sensitivity of the parameters known?",
  "Have the failure modes been identified?",
  "Can the technology be manufactured with known processes?",
  "Does hardware exist that demonstrates positive answers to the preceding four questions?",
  "Is the technology controllable throughout the product's life cycle?",
  "Are the maintenance and repair requirements well defined and feasible?",
  "Are the operational constraints (e.g temperature, pressure, vibration) clearly defined and manageable?",
  "Are the scalability and upgradability of the technology feasible and economical?",
  "Are the system's interfaces (HS,TS,) intuitive, standardized and compatible?",
]

export const controlPoints = [
  ["Normalization", "All scores must be 0–1 scale"],
  ["Consistency", "Same criteria used for all concepts"],
  ["Justification", "All scores must be justified"],
  ["Completeness", "All criteria must be evaluated"],
  ["Approval", "Must be approved before P4.4"],
]

const unit = { min: 0, max: 1, decimals: 2 }

// P4.3, the Believe evaluation matrix, Workbook 5 Tier 1. It opens once
// P4.2b locks. The AE scores Knowledge and Confidence for each criterion
// and synthesis; the syntheses start as the locked P4.2a's concepts and the
// AE may add more. The app works out each Believe value, each synthesis's
// total and what it means (packages/engine/src/fields/score-grid.ts). The AE marks exactly one
// synthesis Selected, with remarks for each, names who is responsible for
// each control checkpoint, and submits. The HE approves it, which locks
// it, or sends it back.
export const p43 = defineTool({
  id: "P4.3",
  name: "Believe Evaluation Matrix",
  workbook: "wb05",
  tier: 1,
  fields: [
    {
      key: "evaluation",
      label: "EVALUATION CRITERIA",
      type: "scoreGrid",
      required: true,
      rowLabel: "Criterion",
      rows: criteria,
      groupName: "synthesis",
      groupsName: "syntheses",
      groupsFrom: { tool: "P4.2a", field: "synthesis", conceptName: "concept" },
      scores: [
        { key: "knowledge", label: "Knowledge", ...unit },
        { key: "confidence", label: "Confidence", ...unit },
      ],
      believe: {
        label: "Believe",
        knowledge: "knowledge",
        confidence: "confidence",
      },
      totalLabel: "Total Believe Score",
      summary: {
        label: "DECISION SUMMARY",
        idLabel: "Concept ID",
        scoreLabel: "Believe Score",
        bands: {
          label: "Risk",
          ranges: [
            { atLeast: 0.8, meaning: "Highly reliable concept" },
            { atLeast: 0.6, meaning: "Promising but needs validation" },
            { atLeast: 0.4, meaning: "High uncertainty" },
            { meaning: "Not viable" },
          ],
        },
        decision: {
          label: "Decision",
          options: ["Selected", "Not Selected"],
          exactlyOne: "Selected",
        },
        remarks: { label: "Remarks" },
      },
    },
    {
      key: "controlCheckpoints",
      label: "CONTROL CHECKPOINTS",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: controlPoints.map(([controlPoint, requirement]) => ({
        controlPoint: controlPoint!,
        requirement: requirement!,
      })),
      columns: [
        { key: "controlPoint", label: "Control Point", type: "text" },
        { key: "requirement", label: "Requirement", type: "text" },
        {
          key: "responsible",
          label: "Responsible",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: { from: "project" },
        },
      ],
    },
  ],
})
