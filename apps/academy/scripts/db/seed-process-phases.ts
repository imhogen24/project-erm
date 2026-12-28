import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"

import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "./sample-capacity"
import type { SeedPerson, SeedScreens } from "./seed-data"
import {
  sampleGemba,
  sampleReview,
  sampleScope,
  sampleSequence,
} from "./seed-process"

// Every screen of 03A and of 03B, complete, for a sample or a test that needs both
// approved with their answers (fillScreens).

export const mappingRecords = (by: SeedPerson): SeedScreens["records"] => [
  {
    by,
    toolId: SCOPE_AND_SIPOC,
    values: sampleScope,
    drawings: [{ field: "boundaryDiagram", picture: "process-boundary" }],
  },
  {
    by,
    toolId: GEMBA_AND_ISSUES,
    values: sampleGemba,
    drawings: [{ field: "evidencePhotos", picture: "gemba-floor" }],
  },
  {
    by,
    toolId: PROCESS_SEQUENCE,
    values: sampleSequence,
    drawings: [{ field: "valueStreamMap", picture: "value-stream-map" }],
  },
  { by, toolId: STAKEHOLDER_REVIEW, values: sampleReview },
]

export const capacityRecords = (by: SeedPerson): SeedScreens["records"] => [
  { by, toolId: CAPACITY_BASIS, values: sampleBasis },
  { by, toolId: TIME_STUDY, values: sampleStudy },
  {
    by,
    toolId: TAKT_AND_TOC,
    values: sampleTaktAndToc,
    drawings: [{ field: "evidenceCanvas", picture: "gemba-floor" }],
  },
  { by, toolId: CONSTRAINT_REPORT, values: sampleConstraintReport },
]
