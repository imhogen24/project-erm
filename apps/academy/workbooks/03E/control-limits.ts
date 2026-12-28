import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONTROL_LIMITS } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { total } from "../totals"
import { interlocks, variables } from "./tables"

const ofVariables = "Variable totals"

const ofInterlocks = "Interlock totals"

// P5.1: the values that must be watched with the limits at which the line warns or stops,
// and the automatic actions that keep it safe. The rules are in lib/control-limits.ts.
export const controlLimits = defineTool({
  id: CONTROL_LIMITS,
  name: "Control & Limits",
  workbook: "03E",
  tier: "both",
  fields: [
    ...registerFields(variables, "lastVariable", ofVariables),
    {
      ...total("variablesWithSis", "Variables with SIS"),
      section: ofVariables,
    },
    ...registerFields(interlocks, "lastInterlock", ofInterlocks),
    {
      ...total("interlocksWithSis", "Interlocks with SIS"),
      section: ofInterlocks,
    },
  ],
})
