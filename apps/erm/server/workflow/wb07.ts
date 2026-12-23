import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Procurement opens on both tiers once the design is done: after D6.11, the
// PM's phase closure notice, on Tier 1, and after T3.D4.8a on Tier 3, which
// skips Workbooks 5 and 6. Each tool waits only for the tool the other
// track never has, so `any` holds on each track by its own tool. D7.1, the
// AE's bill of materials, opens with the workbook; D7.2, the PO's buying
// plan, once D7.1 locks; D7.3, the PO's requests for quotation, once D7.2
// locks, after which the PO raises as many as needed (its `manyRecords`);
// D7.4, the PO's vendor comparisons, once any RFQ locks, one per category;
// D7.5, the purchase orders, once any comparison locks, each started by
// the app as its comparison locks (its `startsOnLock`); D7.6, the incoming
// inspections, once any order is sent, the first of each started as its
// order locks and each follow-up as a delivery locks short; D7.7, the IO's
// inventory ledger, the last tool, once every D7.2 category has a locked
// delivery, so every order is sent and has arrived at least once.
export const wb07: WorkbookMap = {
  workbook: "wb07",
  opens: { after: { any: ["D6.11", "T3.D4.8a"] } },
  tools: [
    { tool: "D7.1" },
    { tool: "D7.2", after: { all: ["D7.1"] } },
    { tool: "D7.3", after: { all: ["D7.2"] } },
    { tool: "D7.4", after: { all: ["D7.3"] } },
    { tool: "D7.5", after: { all: ["D7.4"] } },
    { tool: "D7.6", after: { all: ["D7.5"] } },
    { tool: "D7.7", after: { all: ["D7.6"] }, everyRecordOf: "D7.6" },
  ],
}
