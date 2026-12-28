import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"

import type { Around } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { register } from "@/samples/test-data"
import {
  proofAnswers,
  sampleFailedEval,
  sampleFailedTrials,
} from "@/scripts/db/seed-proof"

// The sample answers of P7.1 to P7.5 as a save keeps them, for the tests of all five.

const saved = (toolId: string): JsonObject =>
  withGivenIds(
    toolId,
    undefined,
    proofAnswers.find((each) => each.toolId === toolId)!.values
  )

export const PROOF = saved(PROOF_AND_BOUNDARY)

export const RIG = saved(RIG_AND_BOM)

export const INSPECTION: JsonObject = { ...saved(PRE_TRIAL), ...register }

export const TRIALS = saved(TRIAL_LOG)

export const EVAL = saved(POC_EVAL)

export const FAILED_TRIALS = withGivenIds(
  TRIAL_LOG,
  undefined,
  sampleFailedTrials
)

export const FAILED_EVAL = withGivenIds(POC_EVAL, undefined, sampleFailedEval)

export const CAP = 12_500

// The five screens as the server reads them.
export const proofWork = ({
  proof = PROOF,
  rig = RIG,
  inspection = INSPECTION,
  trials = TRIALS,
  evaluation = EVAL,
  cap = CAP,
  minTrials = startingLimits.min_trial_runs,
  maxOpenIssues = startingLimits.max_open_poc_issues,
  targetTrl = startingLimits.target_exit_trl,
}: {
  proof?: JsonObject
  rig?: JsonObject
  inspection?: JsonObject
  trials?: JsonObject
  evaluation?: JsonObject
  cap?: number | null
  minTrials?: number | null
  maxOpenIssues?: number | null
  targetTrl?: number | null
} = {}): Around => ({
  limits: {
    ...startingLimits,
    max_poc_budget: cap,
    min_trial_runs: minTrials,
    max_open_poc_issues: maxOpenIssues,
    target_exit_trl: targetTrl,
  },
  records: {
    [PROOF_AND_BOUNDARY]: proof,
    [RIG_AND_BOM]: rig,
    [PRE_TRIAL]: inspection,
    [TRIAL_LOG]: trials,
    [POC_EVAL]: evaluation,
  },
})
