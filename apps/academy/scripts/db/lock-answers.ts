import type { JsonObject } from "@/db/schema"
import { PORTFOLIO_LOCK } from "@/lib/tool-id"
import { DELIVERABLE_PHASES } from "@/workbooks/02G/parity-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"

// The six rows of the sheet, tab P7.3 of 02G.
const hours: [
  estimated: number,
  actual: number,
  difficulty: string,
  lesson: string,
  note: string,
][] = [
  [
    12,
    13.5,
    "Medium",
    "The ten life phases and a specification with nothing left open prevented scope creep in the middle of the semester",
    "Keep the matrix of ten life phases in the first cycle",
  ],
  [
    14,
    15,
    "Medium",
    "The function structure and the Believe matrix kept us from drawing in CAD too early",
    "Keep the Believe limit of 0.80 strict",
  ],
  [
    18,
    17.5,
    "High",
    "Eight calculations (MM-1 to MM-8) sized the shaft and frame cleanly before the simulation",
    "Have the Shigley formulas at hand",
  ],
  [
    16,
    19,
    "High",
    "Modal FEA caught the guard resonance at 24.8 Hz before workshop cutting",
    "Flag a modal check for more than 1000 rpm",
  ],
  [
    15,
    14.5,
    "Medium",
    "The seven drawing gates caught missing weld and hygiene finish notes",
    "Run the drawing check before the DXF export",
  ],
  [
    19,
    21,
    "High",
    "The build and the washdown test caught the spacer that swells (ECO-P6-01)",
    "Plan 20 hours for the workshop and the tests",
  ],
]

export const sampleHours: JsonObject[] = hours.map(
  ([estimated, actual, difficulty, lesson, note], index) => ({
    phase: DELIVERABLE_PHASES[index]!.phase,
    lesson,
    note,
    estimated,
    actual,
    difficulty,
  })
)

// P7.3 filled in, with the slides from public/seed-files.
export const lockScreen = (
  by: SeedPerson,
  slides: string
): SeedScreens["records"][number] => ({
  by,
  toolId: PORTFOLIO_LOCK,
  values: { hours: sampleHours },
  pdfs: [{ field: "slides", name: slides }],
})
