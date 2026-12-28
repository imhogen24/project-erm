import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FEA_RESULTS } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { hotspotsTable, resultsTable } from "./tables"

const ofResults = { section: "Simulation result totals" }

const ofHotspots = { section: "Hotspot totals" }

// P4.3: what the simulation found for each load case of P4.1, and the weak spots that
// were changed and run again. The worked-out cells, the totals and what is wrong beyond
// the cells' own rules are in lib/simulation.ts.
export const feaResults = defineTool({
  id: FEA_RESULTS,
  name: "FEA Results & Opt",
  workbook: "02D",
  tier: "both",
  fields: [
    resultsTable,
    { ...totalInWords("casesPassed", "Cases passed"), ...ofResults },
    { ...totalInWords("lowestFactor", "Lowest FoS"), ...ofResults },
    { ...totalInWords("largestDeflection", "Largest deflection"), ...ofResults },
    { ...totalInWords("lowestMode", "Lowest first mode"), ...ofResults },
    hotspotsTable,
    lastNumber("lastHotspot"),
    { ...totalInWords("hotspotsClosed", "Closed"), ...ofHotspots },
    { ...total("hotspotsOpen", "Still open"), ...ofHotspots },
    {
      key: "contourPlots",
      label: "Stress, deformation and modal contour plots",
      type: "drawing",
      required: true,
    },
  ],
})
