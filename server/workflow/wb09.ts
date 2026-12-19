import type { WorkbookMap } from "./map"

// Quality assurance and testing opens on both tiers once D8.6, the
// Fabrication Completion Notice, locks. D9.1, the QA Officer's testing
// checklist, opens with it; a Fail row or a No keeps it from locking, so
// the tools after it stay closed.
export const wb09: WorkbookMap = {
  workbook: "wb09",
  opens: { after: { all: ["D8.6"] } },
  tools: [{ tool: "D9.1" }],
}
