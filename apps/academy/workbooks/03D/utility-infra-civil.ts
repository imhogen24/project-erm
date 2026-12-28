import { defineTool } from "@imhogen/engine/tools/define-tool"

import { UTILITY_INFRA_CIVIL } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { civilTiesTable, infrastructureTable } from "./utilities"

// P4.4: utility buffer storage, standby generation, compressors, filtration, and civil
// foundation/drainage tie-in exclusions. Sums and checks are in lib/utility-balance.ts.
export const utilityInfraCivil = defineTool({
  id: UTILITY_INFRA_CIVIL,
  name: "Utility Infra & Civil",
  workbook: "03D",
  tier: "both",
  fields: [
    infrastructureTable,
    lastNumber("lastInfra"),
    civilTiesTable,
    lastNumber("lastCivil"),
    totalInWords("infraLocked", "Infrastructure locked"),
    totalInWords("civilConfirmed", "Civil ties confirmed"),
  ],
})
