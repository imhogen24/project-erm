import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FUNCTION_STRUCTURE, ORGANS } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { FROZEN, LEAST } from "./fixed-rows"

// P4.4 and P4.5: the parts of the machine that carry out its functions, and where
// they sit. Frozen? locks nothing: it says that the team is done with that organ.
export const organs = defineTool({
  id: ORGANS,
  name: "Organ & Topology",
  workbook: "02B",
  tier: "both",
  fields: [
    // Worked out from the other screens (lib/concept-choice.ts).
    {
      key: "winningConcept",
      label: "Winning concept",
      type: "text",
      systemFilled: true,
    },
    {
      key: "organs",
      label: "Function-ranged organ structure",
      type: "table",
      required: true,
      startsWithRow: LEAST.organs,
      leastRows: LEAST.organs,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "ORG ID",
          type: "text",
          numbered: { prefix: "ORG-", digits: 2, keptIn: "lastOrgan" },
        },
        {
          key: "name",
          label: "Organ Group Name",
          type: "text",
          required: true,
        },
        {
          key: "functions",
          label: "Assigned FIDs / EFIDs",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: ["functions", "evokedFunctions"].map((field) => ({
            tool: FUNCTION_STRUCTURE,
            field,
            column: "id",
            describedBy: "name",
          })),
          showUnpicked: "Functions not in any organ",
          required: true,
        },
        { key: "zone", label: "Spatial Zone", type: "text", required: true },
        {
          key: "surfaces",
          label: "Action Surfaces & Interfaces",
          type: "longText",
          required: true,
        },
        {
          key: "rule",
          label: "Spatial / Topological Rule",
          type: "text",
          required: true,
        },
        {
          key: "sourcing",
          label: "COTS / Custom",
          type: "text",
          required: true,
        },
        {
          key: "frozen",
          label: "Frozen?",
          type: "select",
          options: [FROZEN, "No"],
          startsAs: "No",
          required: true,
        },
      ],
    },
    lastNumber("lastOrgan"),
    total("organCount", "Organ groups"),
    totalInWords("frozenCount", "Frozen"),
    {
      key: "arrangementSketch",
      label: "Spatial & topological arrangement sketch",
      type: "drawing",
      required: true,
    },
    {
      key: "organSchematic",
      label: "Final function-ranged organ structure schematic",
      type: "drawing",
      required: true,
    },
  ],
})
