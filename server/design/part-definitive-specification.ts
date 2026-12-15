import type { JsonObject } from "@/db/schema"

// P5b.2, Part Definitive Specification, the second tool of Workbook 5's
// P5b folder.
export const PART_DEFINITIVE_SPECIFICATION = "P5b.2"

// Where P5b.2 starts before the AE saves anything: one empty part block with
// one empty failure mode row.
export function partDefinitiveSpecificationStart(): JsonObject {
  return {
    parts: [
      {
        material: "",
        materialTreatment: "",
        strengthAnalysisRef: "",
        stateOfAssembly: "",
        cadFileName: "",
        cadProjectName: "",
        manufacturingNotes: "",
        toleranceNotes: "",
        partSketch: "",
        failureModes: [{ failureMode: "" }],
      },
    ],
  }
}
