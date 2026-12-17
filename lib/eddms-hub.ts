// D6.5.1, the EDDMS project hub, Workbook 6's first tool on Tier 1: the PM
// sets up the CAD project, its drafting deadlines, the title block every
// drawing carries and the codes every CAD file is named by.

export const EDDMS_HUB = "D6.5.1"

// What 1.0's Subject starts as; the PM can change it.
export const startingSubject = "3D Modeling & Manufacturing Documentation"

// 2.0's title block, in the sheet's order: the first two values fixed, the
// rest starting as the sheet's and changed by the PM.
export const titleBlock = [
  { variable: "Company Name", value: "IMHOGEN LTD", fixed: true },
  { variable: "Drawing Format", value: "A3 / A4 Landscape", fixed: true },
  { variable: "General Tolerances", value: "ISO 2768-mK", fixed: false },
  {
    variable: "Projection Method",
    value: "Third-Angle (ISO 5456-2)",
    fixed: false,
  },
  { variable: "Standard Units", value: "Millimeters (mm)", fixed: false },
  { variable: "Revision Code", value: "00 (Initial Release)", fixed: false },
] as const

// Key C's two starting element types: each prefix and asset type fixed, its
// template starting as the sheet's.
export const elementTypes = [
  {
    prefix: "A",
    asset: "Assembly or Sub-Assembly",
    template: ".iam (Standard or Weldment environment)",
  },
  {
    prefix: "P",
    asset: "Individual Fabricated or Sourced Part",
    template: ".ipt (Standard solid or Sheet Metal environment)",
  },
] as const

// The seven drafting phases, each with a deadline in 1.0.
export const draftingPhases = [
  { key: "representationDeadline", name: "Phase 1 (Representation)" },
  { key: "presentationDeadline", name: "Phase 2 (Presentation)" },
  { key: "sheetMetalDeadline", name: "Phase 3 (Sheet Metal)" },
  { key: "placementDeadline", name: "Phase 4 (Placement)" },
  { key: "bomDeadline", name: "Phase 5 (BOM / Lists)" },
  { key: "dimensioningDeadline", name: "Phase 6 (Dimensioning)" },
  { key: "notesDeadline", name: "Phase 7 (Description Notes)" },
] as const
