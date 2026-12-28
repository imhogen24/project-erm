import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PARAMS_AND_SAFETY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { copies, parameters, safety } from "./settings-tables"

const SETTING_TOTALS = "Parameter totals"

const SAFETY_TOTALS = "Safety totals"

// P7.2: the settings the line is run at, those of P5 read from there, then the
// protective equipment and how a machine is locked, and the pictures of it all.
export const paramsAndSafety = defineTool({
  id: PARAMS_AND_SAFETY,
  name: "Params PPE & LOTO",
  workbook: "03G",
  tier: "both",
  fields: [
    ...copies,
    ...registerFields(parameters, "lastParameter", SETTING_TOTALS),
    {
      ...totalInWords("limitsUsed", "P5 limits used"),
      section: SETTING_TOTALS,
    },
    ...registerFields(safety, "lastSafety", SAFETY_TOTALS),
    { ...totalInWords("openGaps", "Open gaps"), section: SAFETY_TOTALS },
    {
      key: "visualGuides",
      label: "Visual SOP photo-guides & LOTO tag-out diagram",
      type: "drawing",
      required: true,
    },
  ],
})
