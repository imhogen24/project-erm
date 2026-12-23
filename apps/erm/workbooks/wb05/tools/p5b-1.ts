import { defineTool } from "@imhogen/engine/tools/define-tool"

import { constructionalLayoutFields } from "./p5a-5"

// P5b.1, Definitive Constructional Layout, Workbook 5 Tier 1. It opens once
// P5a.5 locks. The Assigned Engineer draws the definitive constructional
// structure for each constructional group: 3D sketches and parts
// decomposition for CAD modelling, one canvas per group. The HE writes the
// Review Notes and approves it, which locks it, or sends it back.
export const p5b1 = defineTool({
  id: "P5b.1",
  name: "Definitive Constructional Layout",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: constructionalLayoutFields({
    drawingKey: "definitiveConstructionalStructure",
    drawingLabel:
      "Definitive Constructional Structure (3D Sketches and parts decomposition for CAD Modelling)",
  }),
})
