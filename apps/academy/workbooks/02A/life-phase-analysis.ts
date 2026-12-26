import { defineTool } from "@imhogen/engine/tools/define-tool"

import { activityColumns, lifePhases, operatorColumns } from "./fixed-rows"
import { LIFE_PHASE_ANALYSIS } from "@/lib/tool-id"

type Typed = typeof activityColumns | typeof operatorColumns

// One row for each life phase, the columns the team types, and at the end
// whether all of them are filled in.
const ofEveryPhase = (
  { key, label }: { key: string; label: string },
  typed: Typed,
  check: { key: string; label: string }
) => ({
  key,
  label,
  type: "table" as const,
  required: true,
  onlyFixedRows: true,
  fixedRows: lifePhases.map((lifePhase) => ({ lifePhase })),
  columns: [
    { key: "lifePhase", label: "Life Phase", type: "text" as const },
    ...typed.map((column) => ({ ...column, required: true })),
    {
      ...check,
      type: "text" as const,
      systemFilled: true,
      computed: {
        rowFilled: typed.map((column) => column.key),
        says: "Yes",
        otherwise: "No",
      },
    },
  ],
})

// P1.2: what happens to the product in each phase of its life, and who and what
// takes part in it.
export const lifePhaseAnalysis = defineTool({
  id: LIFE_PHASE_ANALYSIS,
  name: "Life Phase Analysis",
  workbook: "02A",
  tier: "both",
  fields: [
    ofEveryPhase(
      { key: "activities", label: "All 10 lifecycle phases" },
      activityColumns,
      { key: "mapped", label: "Mapped?" }
    ),
    ofEveryPhase(
      { key: "operators", label: "Operator interaction matrix" },
      operatorColumns,
      { key: "complete", label: "Complete?" }
    ),
  ],
})
