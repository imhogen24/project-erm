import { defineTool } from "@imhogen/engine/tools/define-tool"

import { ASSY_TREE } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { nodesTable } from "./tables"

// P6.2: how the parts make up the machine from L0 to L4, the worked-out outline,
// and the exploded assembly view canvas. All levels, totals, outline and extra
// rules are in lib/assembly-tree.ts.
export const assyTree = defineTool({
  id: ASSY_TREE,
  name: "Assy Tree (L0-L4)",
  workbook: "02E",
  tier: "both",
  fields: [
    nodesTable,
    lastNumber("lastNode"),
    total("nodeCount", "Nodes"),
    totalInWords("matchingCount", "Matching"),
    totalInWords("lockedCount", "Locked"),
    totalInWords("partsInTree", "Parts in the tree"),
    {
      key: "outline",
      label: "Product structure",
      type: "longText",
      systemFilled: true,
      section: "Product structure",
    },
    {
      key: "explodedView",
      label: "Exploded assembly view",
      type: "drawing",
      required: true,
    },
  ],
})
