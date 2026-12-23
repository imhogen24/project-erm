import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Workbook 12 opens on both tiers once the machine is handed over and
// documented (D10.6 locked) and its final billing is authorized (D11.5
// locked), in whichever order they lock. D12.1, the Operator Training
// Syllabus & Schedule, is the first tool; D12.2, an Operator Competency Log
// for each operator trained on D11.3, opens once D12.1 locks; D12.3, the
// Post-Delivery Support Tracker, once the first of them locks; D12.4, the
// Final Operational Audit Report, once D12.3 locks; D12.5, the Project
// Ledger Closure & Archival Record, once D12.4 locks.
export const wb12: WorkbookMap = {
  workbook: "wb12",
  opens: { after: { all: ["D10.6", "D11.5"] } },
  tools: [
    { tool: "D12.1" },
    { tool: "D12.2", after: { all: ["D12.1"] } },
    { tool: "D12.3", after: { all: ["D12.2"] } },
    { tool: "D12.4", after: { all: ["D12.3"] } },
    { tool: "D12.5", after: { all: ["D12.4"] } },
  ],
}
