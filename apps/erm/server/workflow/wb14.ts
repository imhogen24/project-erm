import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Workbook 14, the KeyShot rendering of the CAD model, opens on Tier 1 once
// D6.5.2, the master model decomposition, locks. Tier 3 projects skip it, as
// they skip Workbook 6's drafting. RND.D1.1, the rendering execution
// tracker, is the first tool, then RND.D1.2, the LE's quality gates, once it
// locks, then RND.D1.3, the catalogue of the final renders, once RND.D1.2
// locks. Nothing waits on Workbook 14.
export const wb14: WorkbookMap = {
  workbook: "wb14",
  opens: { after: { all: ["D6.5.2"] }, tracks: ["Tier_1"] },
  tools: [
    { tool: "RND.D1.1" },
    { tool: "RND.D1.2", after: { all: ["RND.D1.1"] } },
    { tool: "RND.D1.3", after: { all: ["RND.D1.2"] } },
  ],
}
