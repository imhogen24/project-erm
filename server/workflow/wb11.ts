import type { WorkbookMap } from "./map"

// Workbook 11 opens on both tiers once D9.8, the Delivery Authorization
// Notice, locks, at the same time as Workbook 10. D11.1, the Dispatch
// Schedule & Transport Waybill, is the first tool; D11.2, the Post-Transit
// Inspection Log, opens once the machine has left (D11.1 locked).
export const wb11: WorkbookMap = {
  workbook: "wb11",
  opens: { after: { all: ["D9.8"] } },
  tools: [{ tool: "D11.1" }, { tool: "D11.2", after: { all: ["D11.1"] } }],
}
