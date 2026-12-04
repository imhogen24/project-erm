import type { WorkbookMap } from "./map"

// Engineering design opens once D4.8 is locked. Tier 3 projects skip it.
// CATK1.1, the design brief, opens with it.
export const wb05: WorkbookMap = {
  workbook: "wb05",
  opens: { after: { all: ["D4.8"] }, tracks: ["Tier_1"] },
  tools: [{ tool: "CATK1.1" }],
}
