import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PRE_TRIAL } from "@/lib/tool-id"

import { registerCopy } from "../instrument-picks"
import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { inspections } from "./pre-trial-tables"
import { TRIALS_CLEARED, TRIALS_ON_HOLD } from "./trial-clearance"

const CLEARANCE = "Trial clearance"

// P7.3: the safety inspection that must pass before anybody switches the rig on. The
// trials stay on hold until it, the criteria and the parts of the rig are cleared.
export const preTrial = defineTool({
  id: PRE_TRIAL,
  name: "Pre-Trial Inspection",
  workbook: "04G",
  tier: "both",
  fields: [
    registerCopy,
    ...registerFields(inspections, "lastInspection", CLEARANCE),
    {
      ...totalInWords("trials", "Trials"),
      section: CLEARANCE,
      tones: { [TRIALS_CLEARED]: "good" },
      warns: { startsWith: TRIALS_ON_HOLD },
    },
    {
      key: "rigPhotos",
      label: "As-built benchtop PoC rig & safety inspection photos",
      type: "drawing",
      required: true,
    },
  ],
})
