import { defineTool } from "@imhogen/engine/tools/define-tool"

import { EDDMS_QA } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { drawingsTable, redlinesTable } from "./drawing-tables"

const ofSheets = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Drawing sheets totals",
})

const ofLog = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Redline and parity log totals",
})

// P6.3: every drawing through the seven gates, the log of the checks on them, and
// the drawing of the whole machine. The worked-out cells, totals and extra rules
// are in lib/drawing-qa.ts.
export const eddmsQa = defineTool({
  id: EDDMS_QA,
  name: "EDDMS 7-Gate & QA",
  workbook: "02E",
  tier: "both",
  fields: [
    drawingsTable,
    lastNumber("lastDrawing"),
    ofSheets("sheetsReady", "Sheets ready"),
    ofSheets("shareReady", "Share ready"),
    { ...ofSheets("donePerGate", "Done per gate"), type: "longText" },
    redlinesTable,
    lastNumber("lastCheck"),
    ofLog("checksPassed", "Passed"),
    ofLog("openFixes", "Open fixes"),
    {
      key: "generalAssembly",
      label: "General assembly and critical details",
      type: "drawing",
      required: true,
    },
  ],
})
