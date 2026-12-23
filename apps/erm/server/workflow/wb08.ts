import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Fabrication opens on both tiers once D7.7, the IO's inventory ledger and
// handover, locks. D8.2, the Workshop Supervisor's tooling and setup
// checklist, opens with the workbook, and the WS starts one per shift (its
// `manyRecords`, raised for a picked day). D8.3, the shift's safety
// briefing, opens once any D8.2 locks, and the WS starts one for each
// shift whose D8.2 is locked (its `needsLocked`). D8.1, the shift's work
// order, opens once any D8.3 locks, one for each shift whose D8.3 is.
// D8.4, the routing traveler, opens with the workbook too, and the WS starts
// one per batch, named as they type it. D8.5, the QA Officer's in-process
// check, opens with the workbook too, one per inspection of a D8.4 batch.
// D8.6, the Fabrication Completion Notice, opens with the workbook too: its
// submit and signatures wait on the D8.4 and D8.5 records themselves
// (server/fabrication/completion.ts), and Workbook 9 opens when it locks.
export const wb08: WorkbookMap = {
  workbook: "wb08",
  opens: { after: { all: ["D7.7"] } },
  tools: [
    { tool: "D8.2" },
    { tool: "D8.3", after: { all: ["D8.2"] } },
    { tool: "D8.1", after: { all: ["D8.3"] } },
    { tool: "D8.4" },
    { tool: "D8.5" },
    { tool: "D8.6" },
  ],
}
