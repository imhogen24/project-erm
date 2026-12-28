import { defineTool } from "@imhogen/engine/tools/define-tool"

import { BUILD_SAFETY } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { NO, POWER_ON_CLEARED, POWER_ON_HOLD, YES } from "./lists"
import { deviationsTable, safetyTable } from "./tables"

const ofLog = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Deviation totals",
})

const ofClearance = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Power-on clearance",
})

// P6.2: where the finished machine differs from its drawings, the safety checks before
// it is switched on for the first time, and whether it may be. The worked-out cells,
// the totals and the clearance are in lib/build-safety.ts.
export const buildSafety = defineTool({
  id: BUILD_SAFETY,
  name: "Build & Safety",
  workbook: "02F",
  tier: "both",
  fields: [
    {
      key: "differs",
      label: "Does the machine differ from its drawings anywhere?",
      type: "select",
      options: [YES, NO],
      required: true,
    },
    deviationsTable,
    lastNumber("lastDeviation"),
    ofLog("deviationsCount", "Deviations"),
    ofLog("inCad", "In the CAD"),
    ofLog("openDeviations", "Open deviations"),
    safetyTable,
    lastNumber("lastCheck"),
    ofClearance("checksPassed", "Safety checks passed"),
    ofClearance("stepsComplete", "Build steps complete"),
    ofClearance("openSevere", "Open major or critical deviations"),
    {
      ...ofClearance("powerOn", "Power-on"),
      tones: { [POWER_ON_CLEARED]: "good", [POWER_ON_HOLD]: "bad" },
    },
    {
      key: "buildPhotos",
      label: "Prototype build and safety photos",
      type: "drawing",
      required: true,
    },
  ],
})
