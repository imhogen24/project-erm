import type { JsonObject } from "@/db/schema"

// P4.2 Mesh & Parity of the cassava peeler sample project. The mesh convergence rows
// come from the sheet 02D (SIM-01 to SIM-05, leaving SIM-06 without a mesh study).
// The parity rows compare FEA against the actual 02C hand calculations of this machine
// (MM-3, MM-6, MM-4, MM-2, MM-7), all within 5%.

const meshRow = (
  loadCase: string,
  mediumNodes: number,
  fineNodes: number,
  mediumStress: number,
  fineStress: number
): JsonObject => ({
  loadCase,
  mediumNodes,
  fineNodes,
  mediumStress,
  fineStress,
})

const parityRow = (calculation: string, feaResult: number): JsonObject => ({
  calculation,
  feaResult,
})

export const sampleMeshParity: JsonObject = {
  meshStudy: [
    meshRow("SIM-01", 18400, 42600, 44.2, 45.1),
    meshRow("SIM-02", 24200, 56800, 52.4, 53.9),
    meshRow("SIM-03", 19800, 45200, 26.8, 27.5),
    meshRow("SIM-04", 31200, 68400, 19.6, 20.1),
    meshRow("SIM-05", 16500, 38900, 118.2, 121),
  ],
  parity: [
    parityRow("MM-3", 6.18),
    parityRow("MM-6", 0.217),
    parityRow("MM-4", 33),
    parityRow("MM-2", 31.95),
    parityRow("MM-7", 3.72),
  ],
}
