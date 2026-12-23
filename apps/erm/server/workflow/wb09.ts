import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Quality assurance and testing opens on both tiers once D8.6, the
// Fabrication Completion Notice, locks. D9.1, the QA Officer's testing
// checklist, opens with it; a Fail row or a No keeps it from locking, so
// the tools after it stay closed. D9.2, the visual inspection, opens once
// D9.1 locks, with Run 1 the app starts (its `manyRecords.runs`); D9.3,
// the dimensional audit, once D9.2's first run locks, passed or failed,
// as the audits carry on while any rework is done; D9.4, the load and
// function tests, the same way once D9.3's first run locks. D9.5 holds the
// NCRs the app raises as a run of any of them locks with failed lines, and
// D9.6 the rework orders it starts as an NCR locks with a fix.
export const wb09: WorkbookMap = {
  workbook: "wb09",
  opens: { after: { all: ["D8.6"] } },
  tools: [
    { tool: "D9.1" },
    { tool: "D9.2", after: { all: ["D9.1"] } },
    { tool: "D9.3", after: { all: ["D9.2"] } },
    { tool: "D9.4", after: { all: ["D9.3"] } },
    { tool: "D9.5", after: { any: ["D9.2", "D9.3", "D9.4"] } },
    { tool: "D9.6", after: { all: ["D9.5"] } },
    { tool: "D9.7", after: { all: ["D9.4"] } },
    { tool: "D9.8", after: { all: ["D9.7"] } },
  ],
}
