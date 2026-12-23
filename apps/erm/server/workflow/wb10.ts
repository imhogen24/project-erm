import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Workbook 10 opens on both tiers once D9.8, the Delivery Authorization
// Notice, locks. D10.1, the As-Built Modification Record, is the first
// tool; D10.2, the Technical Authoring Tracker, follows it, then D10.3, the
// Final Technical Data Package Manifest, D10.4, the Digital Archiving &
// Vault Lock Record, D10.5, the R&D Lessons Learned Log, and D10.6, the
// Delivery & Handover Notice, which closes it.
export const wb10: WorkbookMap = {
  workbook: "wb10",
  opens: { after: { all: ["D9.8"] } },
  tools: [
    { tool: "D10.1" },
    { tool: "D10.2", after: { all: ["D10.1"] } },
    { tool: "D10.3", after: { all: ["D10.2"] } },
    { tool: "D10.4", after: { all: ["D10.3"] } },
    { tool: "D10.5", after: { all: ["D10.4"] } },
    { tool: "D10.6", after: { all: ["D10.5"] } },
  ],
}
