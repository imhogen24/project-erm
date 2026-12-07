import type { WorkbookMap } from "./map"

// Engineering design opens once D4.8 is locked. Tier 3 projects skip it.
// CATK1.1, the design brief, opens with it, CATK1.2, the life phase
// analysis, once CATK1.1 locks, CATK1.3, the requirements by life phase,
// once CATK1.2 locks, CATK1.4, the technical and system requirements, once
// CATK1.3 locks, CATK1.5, the environmental and regulatory
// requirements, once CATK1.4 locks, CATK1.6, the design specifications
// with the P2 design plan strategy, once CATK1.5 locks, CATK1.7, the
// design execution plan, once CATK1.6 locks, CATK2.1, the transformation
// process diagram, once CATK1.7 locks, and CATK2.2, the technical operations
// process, once CATK2.1 locks.
export const wb05: WorkbookMap = {
  workbook: "wb05",
  opens: { after: { all: ["D4.8"] }, tracks: ["Tier_1"] },
  tools: [
    { tool: "CATK1.1" },
    { tool: "CATK1.2", after: { all: ["CATK1.1"] } },
    { tool: "CATK1.3", after: { all: ["CATK1.2"] } },
    { tool: "CATK1.4", after: { all: ["CATK1.3"] } },
    { tool: "CATK1.5", after: { all: ["CATK1.4"] } },
    { tool: "CATK1.6", after: { all: ["CATK1.5"] } },
    { tool: "CATK1.7", after: { all: ["CATK1.6"] } },
    { tool: "CATK2.1", after: { all: ["CATK1.7"] } },
    { tool: "CATK2.2", after: { all: ["CATK2.1"] } },
  ],
}
