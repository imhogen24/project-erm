import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Workbook 13 opens on both tiers once D12.4 locks. MDS.1.1 is the first
// tool; nothing waits on Workbook 13.
export const wb13: WorkbookMap = {
  workbook: "wb13",
  opens: { after: { all: ["D12.4"] } },
  tools: [
    { tool: "MDS.1.1" },
    { tool: "MDS.1.2", after: { all: ["MDS.1.1"] } },
    { tool: "MDS.1.3", after: { all: ["MDS.1.2"] } },
  ],
}
