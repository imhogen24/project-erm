import type { WorkbookMap } from "./map"

// Drafting and detailing opens once P6.2, Workbook 5's last tool, is
// locked. Tier 3 projects skip it. D6.5.1, the EDDMS project hub, opens with
// it, and D6.5.2a, the standard parts, once it locks. The D6.5.x tools,
// the sheet's "workbook 6a", sit in the Drafting folder of the side tree.
export const wb06: WorkbookMap = {
  workbook: "wb06",
  opens: { after: { all: ["P6.2"] }, tracks: ["Tier_1"] },
  folders: [{ id: "drafting", label: "Drafting" }],
  tools: [
    { tool: "D6.5.1", folder: "drafting" },
    { tool: "D6.5.2a", after: { all: ["D6.5.1"] }, folder: "drafting" },
  ],
}
