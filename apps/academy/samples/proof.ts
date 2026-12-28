import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"

import type { Around } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { PRE_TRIAL, PROOF_AND_BOUNDARY, RIG_AND_BOM } from "@/lib/tool-id"
import { register } from "@/samples/test-data"
import { proofAnswers } from "@/scripts/db/seed-proof"

// The sample answers of P7.1 to P7.3 as a save keeps them, for the tests of all three.

const saved = (toolId: string): JsonObject =>
  withGivenIds(
    toolId,
    undefined,
    proofAnswers.find((each) => each.toolId === toolId)!.values
  )

export const PROOF = saved(PROOF_AND_BOUNDARY)

export const RIG = saved(RIG_AND_BOM)

export const INSPECTION: JsonObject = { ...saved(PRE_TRIAL), ...register }

export const CAP = 12_500

// The three screens as the server reads them.
export const proofWork = ({
  proof = PROOF,
  rig = RIG,
  inspection = INSPECTION,
  cap = CAP,
}: {
  proof?: JsonObject
  rig?: JsonObject
  inspection?: JsonObject
  cap?: number | null
} = {}): Around => ({
  limits: { ...startingLimits, max_poc_budget: cap },
  records: {
    [PROOF_AND_BOUNDARY]: proof,
    [RIG_AND_BOM]: rig,
    [PRE_TRIAL]: inspection,
  },
})
