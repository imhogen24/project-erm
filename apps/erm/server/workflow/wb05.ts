import type { WorkbookMap } from "@imhogen/engine/workflow/map"

// Engineering design opens once D4.8 is locked. Tier 3 projects skip it.
// P1.1, the design brief, opens with it, and each tool after it once the
// one before it locks: P1.2, the life phase analysis, P1.3, the life phase
// requirements, P1.4, the system-based requirements, P1.5, the
// environmental and regulatory requirements, P1.6, the master design
// specification, P2.1, the design work planning and strategy, P2.2, the
// design execution plan, P3a.1, the transformation process diagram,
// P3a.2, the technical operations process, P3a.3, the technical process
// diagram the LE draws by hand, P3b.1, the complete function structure,
// P3b.2, the evoked function structure, and P3b.3, the TS function structure
// diagram the LE draws by hand. The sheet's tabs were numbered
// CATK1.1 to CATK2.2 before; P1.6 and P2.1 were one tool, CATK1.6.
//
// The tools whose number has a letter before the dot sit in that letter's
// folder in the side tree, such as P3a.1 in P3a. A letter after the number,
// as in P4.1a, is part of the tool's name only.
export const wb05: WorkbookMap = {
  workbook: "wb05",
  opens: { after: { all: ["D4.8"] }, tracks: ["Tier_1"] },
  folders: [
    { id: "P3a", label: "P3a — Establish the transformation process" },
    { id: "P3b", label: "P3b — Establish the TS-function structure" },
    { id: "P5a", label: "P5a — Establish the constructional structure (1)" },
    { id: "P5b", label: "P5b — Establish the constructional structure (2)" },
  ],
  tools: [
    { tool: "P1.1" },
    { tool: "P1.2", after: { all: ["P1.1"] } },
    { tool: "P1.3", after: { all: ["P1.2"] } },
    { tool: "P1.4", after: { all: ["P1.3"] } },
    { tool: "P1.5", after: { all: ["P1.4"] } },
    { tool: "P1.6", after: { all: ["P1.5"] } },
    { tool: "P2.1", after: { all: ["P1.6"] } },
    { tool: "P2.2", after: { all: ["P2.1"] } },
    { tool: "P3a.1", folder: "P3a", after: { all: ["P2.2"] } },
    { tool: "P3a.2", folder: "P3a", after: { all: ["P3a.1"] } },
    { tool: "P3a.3", folder: "P3a", after: { all: ["P3a.2"] } },
    { tool: "P3b.1", folder: "P3b", after: { all: ["P3a.3"] } },
    { tool: "P3b.2", folder: "P3b", after: { all: ["P3b.1"] } },
    { tool: "P3b.3", folder: "P3b", after: { all: ["P3b.2"] } },
    { tool: "P4.1a", after: { all: ["P3b.3"] } },
    { tool: "P4.1b", after: { all: ["P4.1a"] } },
    { tool: "P4.2a", after: { all: ["P4.1b"] } },
    { tool: "P4.2b", after: { all: ["P4.2a"] } },
    { tool: "P4.3", after: { all: ["P4.2b"] } },
    { tool: "P4.4a", after: { all: ["P4.3"] } },
    { tool: "P4.4b", after: { all: ["P4.4a"] } },
    { tool: "P4.5a", after: { all: ["P4.4b"] } },
    { tool: "P4.5b", after: { all: ["P4.5a"] } },
    { tool: "P5a.1", folder: "P5a", after: { all: ["P4.5b"] } },
    { tool: "P5a.2", folder: "P5a", after: { all: ["P5a.1"] } },
    { tool: "P5a.3", folder: "P5a", after: { all: ["P5a.2"] } },
    { tool: "P5a.4", folder: "P5a", after: { all: ["P5a.3"] } },
    { tool: "P5a.5", folder: "P5a", after: { all: ["P5a.4"] } },
    { tool: "P5b.1", folder: "P5b", after: { all: ["P5a.5"] } },
    { tool: "P5b.2", folder: "P5b", after: { all: ["P5b.1"] } },
    { tool: "P6.1", after: { all: ["P5b.2"] } },
    { tool: "P6.2", after: { all: ["P6.1"] } },
  ],
}
