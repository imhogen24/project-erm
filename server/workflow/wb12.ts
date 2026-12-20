import type { WorkbookMap } from "./map"

// Workbook 12 opens on both tiers once D10.6 (Delivery & Handover Notice) and
// D11.5 (Final Billing Authorization) are both locked. D12.1, the Operator
// Training Syllabus & Schedule, is the first tool.
export const wb12: WorkbookMap = {
  workbook: "wb12",
  opens: { after: { all: ["D10.6", "D11.5"] } },
  tools: [{ tool: "D12.1" }],
}
