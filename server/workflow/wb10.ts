import type { WorkbookMap } from "./map"

// Workbook 10 opens on both tiers once D9.8, the Delivery Authorization
// Notice, locks. D10.1, the As-Built Modification Record, is the first
// tool.
export const wb10: WorkbookMap = {
  workbook: "wb10",
  opens: { after: { all: ["D9.8"] } },
  tools: [{ tool: "D10.1" }],
}
