import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Workbook 11 opens on both tiers once D9.8, the Delivery Authorization
// Notice, locks, at the same time as Workbook 10. D11.1, the Dispatch
// Schedule & Transport Waybill, is the first tool; D11.2, the Post-Transit
// Inspection Log, opens once the machine has left (D11.1 locked), and D11.3,
// the Site Acceptance & Training Record, once it arrived whole (D11.2
// locked). D11.4, the Final Handover Certificate, opens once the client
// accepted the machine and its operators' training (D11.3 locked), and
// D11.5, the Final Billing Authorization, the last, once the machine is
// handed over (D11.4 locked).
export const wb11: WorkbookMap = {
  workbook: "wb11",
  opens: { after: { all: ["D9.8"] } },
  tools: [
    { tool: "D11.1" },
    { tool: "D11.2", after: { all: ["D11.1"] } },
    { tool: "D11.3", after: { all: ["D11.2"] } },
    { tool: "D11.4", after: { all: ["D11.3"] } },
    { tool: "D11.5", after: { all: ["D11.4"] } },
  ],
}
